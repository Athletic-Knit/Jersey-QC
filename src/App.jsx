// ── Jersey QC: every screen of the app ───────────────────────────────────────
// One file holds the station (sign-in, the order screen, the camera, the result
// screens, the roster table and every dialog), the packer's and sorter's
// variants of it, and the supervisor board. It draws and wires; the rules live
// in src/lib (matching in match.js and scanpolicy.js, rosters and boxes in
// roster.js, labels in labels.js and printjobs.js, the hub in hub.js, saving in
// persist.js, the self-check and inspection in vigilance.js) and the floor's
// settings in src/config.js. Styles are inline; all state is in App, at the end.
//
// Map, in file order:
//   shared styles and small parts    Pill, ScreenKeys (on-screen keys), Kbd
//   station chrome                   IdleWatch, RosterRow, CompareDays, ResumeModal
//   sign-in and order setup          SignInModal, BinByPicker, JerseyTypePicker,
//                                    UnfinishedOrders, OrderSetupModal
//   on the result screens            LivePreview, ManualEntryForm
//   supervisor board                 PhotoThumbs, PhotoLightbox, OrderView, RouteTag,
//                                    UnfinishedPile, SupervisorPanel
//   the result screens               CandidateRow, ScanOverlay
//   station dialogs                  ResultCard, SettingsPanel, BinSetupModal (set out
//                                    boxes), ReplayFinder, StillOutModal, PackingScreen
//                                    (the one Packing screen), IssuesModal, HistoryModal,
//                                    BlanksModal, FinishedModal, PrintModal,
//                                    FinishOrderModal, RosterCompleteModal
//   App                              state, scan flow (doRunScan), result actions,
//                                    order start and finish, the station layout
import { useState, useRef, useCallback, useEffect, useLayoutEffect, useMemo, memo, Fragment, lazy, Suspense, createContext, useContext } from "react";
import { flushSync } from "react-dom";
import { setBinBase, getBinBase, countWords, lastPassedText, isBlankRow, SCAN_WORDS, COUNT_WORDS, parseCSV, parseExcel, normaliseRosterRows, buildBinMap, binFor, binEntries, groupEntries, keyOfRow, binCount, binFieldOf, binOfRow, binContents, closeBin, boxNameWithCarried, bySize, dropFromClosed, listReprinted, putInClosed, clearLeft, inBin, binOrder, boxParts, twoPartBox, modernBins, BIN_BY, displayColumns, extraColumns, CORE_COLUMNS, orderNumberOf , nextRowId, teamKey, sortRoster, ROSTER_SORTS, rosterChoices, rosterMatches, shortages, jerseyList, carriedParts, blankGroups, sortCandidates, lastSizeRank, lastSizeLetter, shortSize, goalieSize, asGoalie, isGoalieSize, sizeChoiceGroups, LIST_SORTS, shipWithOf, orderList, shipParts, shipJoin, shipNorm, shipPress, shipRemove, ALL_KEY, BLANK_KEY, openBoxKeys, isCarriedKey, typedRoster, allBlank, SIZE_GROUPS, subsOf, boxOfPart, subKeyOfRow, moveBox, mapEntries, partFieldOf, packable, withBoxes, explicitBins, putInBox, openBoxWith, outOfBox, packCounts, addCarriedBox } from "./lib/roster.js";
import { repeatsOfOrder, repeatLine } from "./lib/repeats.js";
import MeasureOverlay from "./MeasureOverlay.jsx";
import { learnTable, loadTable, calibrate as calibrateCamera } from "./lib/measurecam.js";
import { findMatches, differingFields, isDone } from "./lib/match.js";
import { stationList } from "./lib/queue.js";
import { normNum, norm, nameMatches, letterDiff, diffWords } from "./lib/text.js";
import { summarise, summariseLog, exportRosterXLSX, exportLogCSV, exportDaySheetXLSX, exportCompareXLSX, localTimeStamp, localDateStamp, readRows } from "./lib/export.js";
import { labelsOfSession, saveSession, loadSession, clearSession, saveSettings, loadSettings, saveSignIn, loadSignIn, clearSignIn, rememberName, shrinkDataUrl, downscaleImage, frameForUpload, cropDataUrl, rotateDataUrl } from "./lib/persist.js";
import { buildDamageRows, exportDamageReportXLSX, buildNotConfirmedRows, exportNotConfirmedXLSX } from "./lib/damage.js";
import { createAwayWatch } from "./lib/attention.js";
import { playTone } from "./lib/audio.js";
import { readJersey, uprightRotation } from "./lib/vision.js";
import { sampleFrame, createMotionGate } from "./lib/motion.js";
import { createVigilance, reconcile, turnMatters, settleTurned, createInspection, inspectLabel, checksFor, withHandTag } from "./lib/vigilance.js";
import { checksOfReason } from "./lib/checks.js";
import { checksForOrder, typesOf, typeLabel, menuKinds, constructionFromForm, constructionFromParagon, cleanOrderConstruction, cleanOrderCounts, styleInfo } from "./lib/construction.js";
import { readOrderPdf } from "./lib/orderpdf.js";
import { touchDay, addDaySpell, dayTotals, dayOf, allowed, APP_BREAKS, SHIFT_MIN } from "./lib/dayclock.js";
import { askConfirm, askText } from "./lib/ask.js";
import { goFull, leaveFull, toggleFull as toggleFullKept } from "./lib/fullscreen.js";
import { hub, stationId, snapshotOf, stationUse, holdPrints, setPrintRolls, rollFor, cachedFloorConfig, loadFloorConfig, operatorsFrom, checkPin, hasOwnPin, stationLabelSet, stationPrintRules, setOrderLabels, orderLabelState, labelStateOf, refreshFloorConfig, labelSetOf, LABELS_NONE } from "./lib/hub.js";
import { printsOn, labelsFor } from "./lib/printrules.js";
import { lookupNotes, webColours } from "./lib/orderlookup.js";
// The open-items lists (openItemsParts keys) as the print rules name their labels.
const OPEN_PART_TYPE = { missing: "missing", damaged: "damagedList", extras: "extras" };
import { baseSettings, effectiveSettings, recordOwn, loadOwn, applyOnce, saveOwn, loadFloorInUse, saveFloorInUse } from "./lib/floorsettings.js";
import { applyTheme, THEMES } from "./lib/theme.js";
import { orderDone, doneAt, eventsAsLog, orderOfLedger, isRead, notRead } from "./lib/ledgerview.js";
import { outOf, outList, outGroups, jerseyWords, dropOrder, listOrders, applyCheckOff, kindOfRole, kindOfSession, kindOfEntry, moveLocalToServer } from "./lib/orderstore.js";
import akLogo from "./assets/ak-logo.jpg";
import { card, FONT_UI, FONT_READ, FONT_DISPLAY, btnPri, btnGhost, btnSm, inputSt, labelSt, titleSt, errSt, bigBtn, STICKY_HEAD, stationLabel, attnIcon, attnColour, attnSeverity, bySeverity, GONE_MS, qcInUse, constructionStop } from "./shared.js";
import { brandName } from "./lib/brand.js";
import { replaySteps, findReplayRow, sameReplayRow, placeholderFrame } from "./lib/replay.js";
import { PRIOR as BOX_PRIOR, BOXES, predictBox, binCounts, blindBox, loadOf, weightOf, piecesFromWeight, estimateOn, ownBox, countOff } from "./lib/boxmodel.js";
import { duplicateOptions } from "./lib/dupoptions.js";
import { HELP_GROUPS, HELP_SCREENS, helpFor, helpTopic, searchHelp, whatsNew, helpParts, helpSteps, helpScreenOfOverlay } from "./lib/help.js";
import { matchRead, screenFor, tapOnly, holdBack } from "./lib/scanpolicy.js";
import { journalEntry, openJournal, endJournal, endOpen, reopenJournal, resumeJournal, unsettled, settleEntry, unsettleEntry, settleByRow, unsettleByRow, settleRescanned, isRowless, trimJournal, missedFor, readsForRow, likelyHere, SETTLED, SCREEN_WORDS, ENDED_WORDS } from "./lib/scanjournal.js";
import { flagLabel, listChunks, cleanSpots, printJobSafe, isTallTicket, labelSize as labelDots, DEFAULT_FLAG_LABEL_SIZE } from "./lib/labels.js";
// The hub's count of a print includes the copies (printJob), so the status line needs no note about them.
import { nowStep, orderComplete, listIds, isExtraEntry, extraKind, extraBox, extraRow, extrasIn } from "./lib/packing.js";
import { openItemsParts, labelSig, sigWithoutCount, signoffJobs, lateRows, boxStateWords, finishPrintWords } from "./lib/printjobs.js";
// What the end-of-order printing has printed (2 Dec 2026), as saved with the order; an order saved before has none.
// `paper`: { [box]: what its OUTSIDE labels said when they printed (labelSig; until 3 Dec 2026 every label of the box,
// the count label too: sigWithoutCount reads such a record without it) };
// "*" = printed, what it said unknown (an order saved before this record existed). `inside`: { [box]: the garments its
// packing list named when it printed (insideSig), at Box done since 3 Dec 2026; it prints again by
// itself only when what is in the box changed. `open`: each open-items list as it printed. `signoff`: the sign-off ticket.
// `shipped` (only once an order has shipped short, the owner, 3 Dec 2026): { ids, of, at }, the garments whose box
// paperwork printed at that Finish, and how many garments shipped. Those boxes are final: they never print again
// by themselves, and a garment that comes later gets paperwork of its own.
// `ship` (floor note 30, 8 Dec 2026): { before, others } as the outside labels printed "Box X of Y" (shipwith.js shipPlace):
// the Print menu prints a box's outside label again with the same "of Y".
// What the screens call the garments not done yet (floor note 1, 7 Dec 2026): "to scan", or "to count" on an order whose
// garments have no name and no number (roster.js countWords). The station sets it from its roster around the packing,
// still-out and finish screens; the board's order view from the order's rows.
const WordsContext = createContext(SCAN_WORDS);
const useWords = () => useContext(WordsContext);
const NO_PRINTED = Object.freeze({ paper: Object.freeze({}), inside: Object.freeze({}), open: Object.freeze({}), signoff: "" });
// The inside labels of a box as the record keeps them: the garments in it (the wording, "4 more in Box 2", may change
// after it printed without the box changing: no reprint for that).
const insideSig = rows => listIds((rows || []).filter(r => !r.carried)).join("|");
// A box's labels split: inside (the packing list) and outside (the box face pair).
const insideOf = labels => labels.filter(l => l?.kind !== "boxface"), outsideOf = labels => labels.filter(l => l?.kind === "boxface");
// A box's own labels only, for the Print menu's box lists: NOT IN BOX is the company's, for the order form, never for
// the box (the owner, 2 Dec 2026: the customer must not learn what was missing); the Missing list prints it apart.
const forTheBox = labels => labels.filter(l => !/^NOT IN BOX/.test(l?.head || ""));
// The record as saved with an order (`s` the whole saved session). An order saved BEFORE the record existed (2 Dec 2026)
// printed a box's paperwork at Box done or with Print list: its closed boxes and the boxes in its old `listPrinted`
// count as printed, so its first Finish does not print them a second time (the review of 2 Dec 2026).
const printedOf = (p, s = null) => {
  if (!p || typeof p !== "object") {
    const was = [...(s?.closedBins || []).filter(c => (c?.ids || []).length).map(c => c.bin), ...Object.keys(s?.listPrinted || {})];
    return { paper: Object.fromEntries(was.map(b => [String(b), "*"])), inside: Object.fromEntries(was.map(b => [String(b), "*"])), open: {}, signoff: "" };
  }
  const paper = Array.isArray(p.paper) ? Object.fromEntries(p.paper.map(b => [String(b), "*"])) : p.paper && typeof p.paper === "object" ? { ...p.paper } : {};
  // An order saved before `inside` (3 Dec 2026): a box whose paperwork printed printed its inside labels with it.
  const inside = p.inside && typeof p.inside === "object" ? { ...p.inside } : Object.fromEntries(Object.keys(paper).map(b => [b, "*"]));
  const shipped = p.shipped && typeof p.shipped === "object" && Array.isArray(p.shipped.ids) ? { ...p.shipped, ids: p.shipped.ids.map(String) } : null;
  const ship = p.ship && typeof p.ship === "object" && Number.isFinite(p.ship.before) && Number.isFinite(p.ship.others) ? { before: p.ship.before, others: p.ship.others } : null;
  return { paper, inside, open: p.open && typeof p.open === "object" ? { ...p.open } : {}, signoff: typeof p.signoff === "string" ? p.signoff : "", ...(shipped ? { shipped } : {}), ...(ship ? { ship } : {}) };
};
import { photoSet, photoCaption } from "./lib/photoset.js";
import { A4_SECTIONS, a4Sections, a4Html } from "./lib/a4.js";
import { shipmentFaces, shipmentWhereJobs, shipmentWhereLines } from "./lib/shipfaces.js";
import { followRenumber } from "./lib/shipments.js";
import { packListLabel } from "./lib/packlabels.js";
import { shipWithInfo, shipBoxTotal, shipWithWords, shipPlace, shipWithFromCarried, shipWaitJobs } from "./lib/shipwith.js";
import { packBoxes, teamLabelJobs, boxListJobs, boxListLabels, boxFaceJobs, flagJobs, packFromRecord, damagedItems, damagedBoxLabel, orderSummary, missingJobs, notInBox, notInBoxJobs, teamsNotInBoxJobs, extrasJobs, extraItems, damagedListJobs, isLastBox, openParts, openWords } from "./lib/printjobs.js";
import { MODEL, EFFORT, THINKING, SEND_MAX_PX, OPERATORS, CHECKS, JERSEY_TYPES, jerseyTypeOf, jerseyTypeLabel, reasonGroupsFor, reasonsFor, setFlagCatalogue, flagOf, ROLES, STATIONS, stationOf, PIN_REQUIRED, DEFAULT_SETTINGS, severityOf, reasonCategory, FIXED_AT_STATION, GARMENT_MENU, DEFAULT_ORDER_GARMENT, LABEL_ROLLS } from "./config.js";
import { garment as garmentShape, garmentOf, garmentView, toView, fromView, spotAt, spotWords, rosterGarment, orderGarmentOf, SIDES, sideLabel, MAX_SPOTS, MARKS_LIMIT, GARMENT_GROUPS, stopSpot, styleKind } from "./lib/garments.js";


const S_PASS    = "pass";
const S_FLAGGED = "flagged";
const S_MANUAL  = "manual";
// A jersey that comes back (the owner, 20 Nov 2026: the loop was open): one flagged that
// is back from repair, or one marked missing that turned up. `cameBack` on a row the
// matcher sees: { was: "flag", reason } or { was: "missing" }.
const backWords = b => (b?.was === "flag" ? `Back from repair${b.reason ? " — it was flagged: " + b.reason : ""}` : "Found — it was marked missing");
// Its open flag or missing line in the log is closed when it passes.
const closeOpenFor = (log, id, resolution) => log.map(l => (l.match?._id === id && (l.status === S_FLAGGED || l.status === "missing" || l.status === "short") && !l.resolution ? { ...l, resolution } : l));

// A key code as the screens show it on a key cap: "KeyR" → "R", "ArrowUp" → "↑".
function formatKey(code) {
  if (!code) return "?";   // a key that has no setting yet (older saved settings) must never crash the screen
  const map = {
    ShiftRight: "RShift", ShiftLeft: "LShift",
    ControlRight: "RCtrl", ControlLeft: "LCtrl",
    AltRight: "RAlt", AltLeft: "LAlt",
    Space: "Space", Enter: "Enter", Tab: "Tab",
    ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
  };
  if (map[code]) return map[code];
  if (code.startsWith("Key"))   return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  return code;
}

// ── Shared styles ─────────────────────────────────────────────────────────────
const headChip = { padding: "6px 12px", fontSize: 14, background: "var(--k-head-chip)" };   // a button on the station's dark header band: a chip of its own
const codeSt   = { background: "var(--k-field)", padding: "2px 8px", borderRadius: 4, fontSize: 14 };
const thSt     = { padding: "10px 12px", textAlign: "left", fontSize: 14, fontWeight: 700, color: "var(--k-ink-3)" };
const tdSt     = { padding: "10px 12px", color: "var(--k-ink-1)", fontSize: 18 };
const titleBig  = { ...titleSt, fontWeight: 800, fontStyle: "italic" };                                                   // the big screen titles
const modalBg   = { position: "fixed", inset: 0, background: "var(--k-page)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", overflowY: "auto" };
const modalCard = { background: "var(--k-card)", borderRadius: 10, border: "1px solid var(--k-rule)", padding: 40, width: 560, maxWidth: "90vw" };

// A log entry's colour by its status: green passed, red flagged, amber undone or missing.
function statusColor(s) {
  if (s === S_PASS)    return "var(--k-green)";
  if (s === S_FLAGGED) return "var(--k-red)";
  if (s === S_MANUAL)  return "var(--k-ink-3)";
  if (s === "undo" || s === "missing" || s === "short") return "var(--k-amber)";
  return "var(--k-ink-4)";
}

// A small rounded count in the header ("3 By hand"); `active` fills it, when it is the filter shown.
export function Pill({ color, children, onClick, active = false, alert = false, title, big = false }) {
  // The brand's status tag: a coloured dot and a word, never the colour alone. The selected
  // filter is outlined and tinted in its own colour.
  return (
    <span onClick={onClick} title={title} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: active || alert ? `color-mix(in srgb, ${color} 16%, var(--k-card))` : "var(--k-card)", color: alert ? "var(--k-red-ink)" : "var(--k-ink-1)", fontFamily: FONT_DISPLAY, fontSize: big || 15, fontWeight: 700, padding: big ? "0.2em 0.7em" : "3px 11px", borderRadius: big ? 999 : 20, border: active || alert ? `2px solid ${color}` : "1px solid var(--k-rule)", margin: active || alert ? -1 : 0, whiteSpace: "nowrap", cursor: onClick ? "pointer" : "default", userSelect: "none" }}>
      {/* `big`: a font size (the count screen's X/Y Pass, 9 Dec 2026); the dot grows with it. */}
      <span aria-hidden="true" style={{ width: big ? "0.5em" : 10, height: big ? "0.5em" : 10, borderRadius: "50%", background: color, flexShrink: 0 }} />
      {children}
    </span>
  );
}

// The Athletic Knit logo and "Jersey QC". The logo is a colour picture on white: bare in the
// light theme, on a white tile in the dark one (.ak-logo in index.css decides, so nothing re-renders).
// The name is sized and placed from the logo's height (brandName in src/lib/brand.js), so it lines up with
// the logo's "Athletic Knit" at every size.
export function BrandMark({ height = 28, title = "Jersey QC", color = "var(--k-blue)", style }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10, minWidth: 0, ...style }}>
      <img src={akLogo} alt="Athletic Knit" className="ak-logo" style={{ height, width: "auto", display: "block", flexShrink: 0 }} />
      {title ? <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, ...brandName(height), color, whiteSpace: "nowrap" }}>{title}</span> : null}
    </span>
  );
}
// The logo and the app's name in the top-left corner of a full-screen card that covers the station's
// header (Packing, Print, the team labels, the done screen …; the owner, 30 Nov 2026: the logo and
// what app it is on every page). Absolute, so it adds no height, and every click goes through it.
// The card needs position: relative (or sticky) and room above its first line (its top padding).
function CardBrand({ top = 10, left = 16 }) {
  return (
    <div style={{ position: "absolute", top, left, pointerEvents: "none", zIndex: 1 }}>
      <BrandMark height={20} />
    </div>
  );
}
// The letterhead of the big cards before work (sign-in, the order screen): a white band across the
// card's top in both themes, a brand-blue rule under it, the logo on the left and the app's name and a
// line on the right (the co-op, 27 Nov 2026). The logo is a JPEG on white, so the white belongs to the
// band and dark mode shows no white patch around it. The band's colours are the light brand set on
// purpose. `pad`: the card's padding, top and sides, which the band reaches over.
function Letterhead({ line, pad = [24, 32] }) {
  const [v, h] = pad;
  return (
    <div style={{ margin: `-${v}px -${h}px 20px`, padding: `14px ${h}px`, background: "#FFFFFF", borderBottom: "3px solid #00519B", borderRadius: "10px 10px 0 0", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px 24px", flexWrap: "wrap" }}>
      <img src={akLogo} alt="Athletic Knit" style={{ height: 44, width: "auto", display: "block", flexShrink: 0 }} />
      <div style={{ textAlign: "right", marginLeft: "auto" }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 30, lineHeight: 1, color: "#00519B", whiteSpace: "nowrap" }}>Jersey QC Scanner</div>
        <div style={{ fontSize: 16, color: "#55607A", marginTop: 4 }}>{line}</div>
      </div>
    </div>
  );
}

// ── On-screen keys ───────────────────────────────────────────────────────────
// The stations have a mouse and four programmed keys, no keyboard. Anything
// that must be typed (the PIN, a jersey entered by hand) gets these keys under
// the field. "digits" is a numeric pad; "full" adds the letters and a dash for
// names and sizes; "search" is "full" with a space bar and Clear, for a search
// box (the roster table's, the Print menu's). Presses do not steal focus from
// the field. `typeKey` is what a press does to the text in the field.
// eslint-disable-next-line react-refresh/only-export-components
export const typeKey = (v, k) => (k === "⌫" ? v.slice(0, -1) : k === "⌧" ? "" : k === "␣" ? (v && !v.endsWith(" ") ? v + " " : v) : v + k);
const KEY_ROWS = {
  digits: [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["⌫", "0", "⏎"]],
  shipdigits: [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["⌫", "0", ","], ["⏎"]],   // the ship-with field: "," ends a number and starts the next
  full:  [["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"], ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"], ["A", "S", "D", "F", "G", "H", "J", "K", "L", "-"], ["Z", "X", "C", "V", "B", "N", "M", "⌫", "⏎"]],
  search: [["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"], ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"], ["A", "S", "D", "F", "G", "H", "J", "K", "L", "-"], ["Z", "X", "C", "V", "B", "N", "M", "⌫"], ["⌧", "␣", "⏎"]],
};
const KEY_NAMES = { "␣": "Space", "⌧": "Clear", ",": "Next number" };
// `fit`: every key shares the row, so the keys never run wider than the box they sit in (the board's Assign an order,
// whose columns are narrower than the letters at their usual size; the co-op, 4 Dec 2026).
export function ScreenKeys({ layout = "digits", onKey, onEnter, enterLabel = "OK", fit = false }) {
  const rows = KEY_ROWS[layout] || KEY_ROWS.digits;
  const wide = fit || layout === "digits" || layout === "shipdigits";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10, userSelect: "none" }}>
      {rows.map((r, i) => (
        <div key={i} style={{ display: "flex", gap: 6, justifyContent: "center" }}>
          {r.map(k => (
            <button key={k} type="button" onMouseDown={e => e.preventDefault()} onClick={() => (k === "⏎" ? onEnter?.() : onKey(k))}
              style={{ flex: wide ? (fit && k === "␣" ? 3 : fit && (k === "⌧" || k === "⏎") ? 1.5 : 1) : "0 0 auto", minWidth: wide ? 0 : k === "␣" ? 230 : k === "⌧" || (k === "⏎" && layout === "search") ? 96 : 44, padding: wide ? (fit ? "10px 0" : "12px 0") : "10px 0", borderRadius: 8, border: "1px solid var(--k-rule-3)", background: k === "⏎" ? "var(--k-blue)" : k === "⌫" || k === "⌧" ? "var(--k-rule-2)" : "var(--k-field)", color: k === "⏎" ? "var(--k-on-blue)" : "var(--k-ink-0)", fontSize: k === "⏎" || KEY_NAMES[k] ? 15 : 20, fontWeight: 700, cursor: "pointer" }}>
              {k === "⏎" ? enterLabel : KEY_NAMES[k] || k}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

// The "Ships with" field of both order forms (the station's and the supervisor's send-roster): every
// number is a chip with an ✕, the number being typed is in the box, and the keypad has "Next number"
// (a comma goes in by itself after every six digits too). `value` is the text, "264248, 264249", that
// `orderList` reads.
// `keysInline` false: the keypad is drawn elsewhere by the form (the station's order setup puts it in its right
// column, so the page does not grow; the co-op, 30 Nov 2026); `onFocusChange` says when the cursor comes and goes,
// and `inputRef` lets that keypad's Done leave the box.
// `screenKeys` false: no keypad at all (the supervisor's board has a real keyboard; the owner, 3 Dec 2026).
// `chips`: number -> { tone, words } (lib/shipcheck.js): the board's Assign form checks each number (the owner, 10 Dec 2026).
const CHIP_TONES = {
  ok: ["var(--k-bg-green)", "var(--k-green-ink)", "var(--k-green)"], found: ["var(--k-bg-sky)", "var(--k-sky-ink-3)", "var(--k-sky)"],
  missing: ["var(--k-bg-red)", "var(--k-red-ink)", "var(--k-red)"], unchecked: ["var(--k-bg-amber)", "var(--k-amber-ink-2)", "var(--k-amber)"],
  looking: ["var(--k-bg-sky)", "var(--k-sky-ink-3)", "var(--k-sky)"],
};
// A ship-with order packed outside Jersey QC (the user, 11 Dec 2026): under Ships with on Assign an order and the station's
// order setup, and on the Packing screen's Ships with panel, one row a ship-with order with two buttons (15 Dec 2026, the
// user: only "Type its Qnty" and "Roster"). Both open the order-packed-outside form (OutsideOrderDialog): `onOpen(number,
// { start: "qty" })` types the order's quantities by size first, `onOpen(number, { start: "roster", file })` takes them from
// a roster file; then the form asks whether the order is boxed or packed yet. `done`: number -> true when it is saved as
// packed outside already (its button opens the boxes). `roster`: false leaves the Roster column out.
export function PackedOutsideButtons({ numbers = [], onOpen, done = {}, big = false, roster = true }) {
  if (!numbers.length || !onOpen) return null;
  const fs = big ? 17 : 15;
  const btn = { padding: big ? "8px 14px" : "5px 12px", borderRadius: 999, border: "1px solid var(--k-blue)", background: "var(--k-card)", color: "var(--k-blue-ink)", fontWeight: 700, fontSize: fs, cursor: "pointer", whiteSpace: "nowrap" };
  return (
    <table data-testid="packed-outside" style={{ borderCollapse: "collapse", marginTop: 8, fontSize: fs }}>
      <thead><tr style={{ color: "var(--k-ink-3)", textAlign: "left" }}>
        <th style={{ padding: "4px 8px 4px 0", fontWeight: 700 }}>Ships with</th>
        <th colSpan={roster ? 2 : 1} style={{ padding: "4px 8px", fontWeight: 700 }}>Its garments</th>
      </tr></thead>
      <tbody>
        {numbers.map(n => (
          <tr key={n} data-testid={`ship-row-${n}`} style={{ borderTop: "1px solid var(--k-rule)" }}>
            <td style={{ padding: "6px 8px 6px 0", fontWeight: 800 }}>{n}</td>
            <td style={{ padding: "6px 8px" }}>
              <button type="button" onClick={() => onOpen(String(n), { start: done[n] ? "boxes" : "qty" })} data-testid={`packed-outside-${n}`} title={`Type order ${n}'s quantities by size`} style={btn}>{done[n] ? "✎ Its boxes" : "📦 Type its Qnty"}</button>
            </td>
            {roster && <td style={{ padding: "6px 8px" }}>
              <label style={{ ...btn, display: "inline-block" }} title={`Order ${n}'s roster file`}>
                📂 Roster
                <input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls" data-testid={`ship-roster-${n}`} style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onOpen(String(n), { start: "roster", file: f }); }} />
              </label>
            </td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ShipWithField({ value, onChange, placeholder, keysInline = true, screenKeys = true, onFocusChange, inputRef, chips }) {
  const [keys, setKeys] = useState(false);
  const ownRef = useRef(null), ref = inputRef || ownRef;
  const { done, cur } = shipParts(value);
  return (
    <div>
      <div style={{ ...inputSt, display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", padding: "6px 10px" }}>
        {done.map((n, i) => { const chip = chips?.[n], [bg, ink, line] = CHIP_TONES[chip?.tone] || CHIP_TONES.found; return (
          <span key={i + n} data-testid={`ship-chip-${n}`} data-tone={chip?.tone || ""} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: bg, color: ink, border: `1px solid ${line}`, borderRadius: 14, padding: "3px 4px 3px 11px", fontSize: 16, fontWeight: 700 }}>
            {chip ? chip.words : n}
            <button type="button" aria-label={`Remove ${n}`} onMouseDown={e => e.preventDefault()} onClick={() => onChange(shipRemove(value, i))}
              style={{ border: "none", background: "color-mix(in srgb, currentColor 14%, transparent)", color: ink, borderRadius: "50%", width: 24, height: 24, fontSize: 14, lineHeight: 1, cursor: "pointer", padding: 0 }}>✕</button>
          </span>
        ); })}
        <input ref={ref} value={cur} inputMode="numeric" placeholder={done.length ? "next number" : placeholder}
          onChange={e => onChange(shipNorm(shipJoin(done, e.target.value)))}
          onKeyDown={e => {
            if (e.key === "Backspace" && !cur && done.length) { e.preventDefault(); onChange(shipPress(value, "⌫")); }
            else if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.currentTarget.blur(); }   // leave the box, like the search box; the keypad goes with it
          }}
          onFocus={() => { setKeys(true); onFocusChange?.(true); }} onBlur={() => { setKeys(false); onFocusChange?.(false); }}
          style={{ flex: 1, minWidth: 130, border: "none", outline: "none", background: "transparent", color: "var(--k-ink-1)", fontSize: 17, padding: "5px 2px" }} />
      </div>
      {keys && keysInline && screenKeys && <ScreenKeys layout="shipdigits" onKey={k => onChange(shipPress(value, k))} onEnter={() => ref.current?.blur()} enterLabel="Done" />}
    </div>
  );
}

// A key cap drawn beside a button's label, so the operator sees which key does it.
export function Kbd({ light, children }) {
  return (
    <kbd style={{ background: light ? "color-mix(in srgb, var(--k-strong) 12%, transparent)" : "var(--k-kbd-bg)", border: light ? "1px solid color-mix(in srgb, var(--k-strong) 30%, transparent)" : "1px solid var(--k-kbd-line)", padding: "3px 9px", borderRadius: 6, fontSize: 15, fontWeight: 700 }}>
      {children}
    </kbd>
  );
}

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
// The damage spots allowed on Where is the damage: the floor's (admin panel → Inspection counts → Damage marks), else 5.
const maxSpots = () => { const n = Number(cachedFloorConfig()?.inspection?.marks); return Number.isInteger(n) && n >= 1 ? Math.min(n, MARKS_LIMIT) : MAX_SPOTS; };

// ── Idle watch ───────────────────────────────────────────────────────────────
// Two clocks. The notice appears when nobody has touched the station — no
// key, click or tap — for IDLE_AFTER_MIN minutes, and any touch hides it
// again; someone working a stubborn jersey never sees it. The number on it
// is the other clock: minutes since the last scanned jersey, which only the
// next scan resets. So a key press makes the notice go away, but the next
// time the station sits untouched it is back with the whole time since that
// last scan. Input passes through the notice, so the scan key still scans.
// Each spell is handed back when a scan ends it.
const IDLE_AFTER_MIN = 5;   // 5 minutes (UAT, 15 Dec 2026; it was 3)
// Two steps back (the owner, 2 Dec 2026): while the idle screen is up no key or tap reaches the station;
// the first press asks "Back at work?" (✓ Yes = Enter, No = Esc; the owner, 3 Dec 2026: no "Back from a
// break" any more, breaks are not counted for now), and the spell is "idle". `onIdle`: the idle screen just came up (the station
// puts a result screen left up aside, so a pedal press after a break cannot pass it); `left`: what was
// put aside, asked about after the answer (bring it back to pass it, or leave it under Not confirmed).
export // `away` ({ kind: "break" | "lunch", since }): the operator said "☕ Going on break" (rolling breaks): the
// screen is up at once, and the spell is that kind; `onAway` changes the kind (lunch) or ends it (null).
// `busy`: the operator is cleaning (Clean it now), packing or on Still out (floor notes, 7 Dec 2026): the idle
// screen never comes up then, and that time counts as working.
function IdleWatch({ pulse, onSpell, onIdle = null, left = null, onLeft = null, away = null, onAway = null, busy = false }) {
  const busyRef = useRef(busy);
  useEffect(() => { busyRef.current = busy; }, [busy]);
  const lastScan = useRef(0);
  const lastTouch = useRef(0);
  const shownMin = useRef(0);                                              // minutes on the notice now up, 0 when hidden
  const [idle, setIdle] = useState(null);                                  // { minutes, since, pulse } while the notice is up
  const pulseRef = useRef(pulse);
  const onSpellRef = useRef(onSpell);
  const onIdleRef = useRef(onIdle);
  const [step, setStep] = useState(null);                                   // null: the notice; "ask": Back at work?; "left": the screen left up
  const stepRef = useRef(null);
  const leftRef = useRef(left);
  const onLeftRef = useRef(onLeft);
  const awayRef = useRef(away);
  const onAwayRef = useRef(onAway);
  useEffect(() => { onSpellRef.current = onSpell; onIdleRef.current = onIdle; leftRef.current = left; onLeftRef.current = onLeft; awayRef.current = away; onAwayRef.current = onAway; }, [onSpell, onIdle, left, onLeft, away, onAway]);
  const go = s => { stepRef.current = s; setStep(s); };
  // Back: the spell is over, named. A result put aside is asked about next.
  const back = useCallback(kind => {
    const now = Date.now(), aw = awayRef.current, since = aw ? aw.since : lastScan.current || now;
    onSpellRef.current?.({ start: since, end: now, minutes: Math.floor((now - since) / 60000), kind: aw ? aw.kind : kind });
    if (aw) onAwayRef.current?.(null);
    lastScan.current = now; lastTouch.current = now; shownMin.current = 0;
    if (leftRef.current) { go("left"); return; }
    go(null); setIdle(null);
  }, []);
  const closeLeft = useCallback(bring => { onLeftRef.current?.(bring); go(null); setIdle(null); }, []);

  useEffect(() => {                                                        // a scan landed: the spell, if any, is over
    const now = Date.now();
    const min = lastScan.current ? Math.floor((now - lastScan.current) / 60000) : 0;
    if (min >= IDLE_AFTER_MIN && !stepRef.current && shownMin.current) onSpellRef.current?.({ start: lastScan.current, end: now, minutes: min, kind: "idle" });   // a scan with no answer given (the hub's report, a replay)
    lastScan.current = now; lastTouch.current = now; shownMin.current = 0; pulseRef.current = pulse;   // a notice from before this scan no longer renders
  }, [pulse]);

  useEffect(() => {
    // While the idle screen is up it takes every key first: nothing behind it scans, confirms or moves.
    const key = e => {
      if (!shownMin.current && !stepRef.current && !awayRef.current) { lastTouch.current = Date.now(); return; }
      e.preventDefault(); e.stopImmediatePropagation();
      if (!stepRef.current) { go("ask"); return; }
      if (stepRef.current === "ask") { if (e.key === "Enter" || e.code === "Enter") back("idle"); else if (e.key === "Escape") go(null); return; }
      if (stepRef.current === "left") { if (e.key === "Enter" || e.code === "Enter") closeLeft(true); else if (e.key === "Escape") closeLeft(false); }
    };
    const touch = () => { if (!shownMin.current && !stepRef.current) lastTouch.current = Date.now(); };
    window.addEventListener("keydown", key, true);
    const evs = ["pointerdown", "touchstart", "wheel"];
    evs.forEach(e => window.addEventListener(e, touch, true));
    const tick = setInterval(() => {
      const now = Date.now();
      if (busyRef.current && !shownMin.current && !stepRef.current) { lastTouch.current = now; lastScan.current = now; return; }   // cleaning, packing, Still out: working
      if (now - lastTouch.current < IDLE_AFTER_MIN * 60000) return;        // someone is working here
      const min = Math.floor((now - lastScan.current) / 60000);
      if (min !== shownMin.current) {
        if (!shownMin.current) { playTone("scan"); onIdleRef.current?.(); }
        shownMin.current = min; setIdle({ minutes: min, since: lastScan.current, pulse: pulseRef.current });
      }
    }, 5000);
    return () => { window.removeEventListener("keydown", key, true); evs.forEach(e => window.removeEventListener(e, touch, true)); clearInterval(tick); };
  }, [back, closeLeft]);

  if (!away && (!idle || (idle.pulse !== pulse && !step))) return null;
  const big = { ...btnPri, fontSize: 26, padding: "16px 30px", borderRadius: 14 };
  const soft = { ...btnGhost, fontSize: 22, padding: "14px 24px", borderRadius: 14, background: "var(--k-field)", color: "var(--k-ink-1)" };
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 2500, background: "var(--k-amber)", color: "var(--k-on-blue)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontFamily: FONT_UI, textAlign: "center", padding: 24 }} onClick={() => { if (!stepRef.current) go("ask"); }} data-testid="idle-screen">
      {!step && !away && <>
        {/* No minutes on it (the owner, 2 Dec 2026): operators never see the time; the board does. */}
        <div style={{ fontSize: "clamp(56px, 12vw, 140px)", fontWeight: 900, lineHeight: 1, margin: "16px 0" }}>Station idle</div>
        <div style={{ fontSize: 22, fontWeight: 700, opacity: 0.9 }}>Press Enter or tap to come back</div>
      </>}
      {!step && away && <div data-testid="on-break">
        <div style={{ fontSize: "clamp(56px, 12vw, 140px)", fontWeight: 900, lineHeight: 1, marginBottom: 16 }}>{away.kind === "lunch" ? "🍽 At lunch" : "☕ On break"}</div>
        <div style={{ fontSize: 22, fontWeight: 700, opacity: 0.9, marginBottom: 20 }}>Nothing is scanned until you come back. Press Enter or tap to come back.</div>
        <button type="button" style={soft} onClick={e => { e.stopPropagation(); onAwayRef.current?.({ ...away, kind: away.kind === "lunch" ? "break" : "lunch" }); }}>{away.kind === "lunch" ? "☕ It is a break, not lunch" : "🍽 It is my lunch"}</button>
      </div>}
      {step === "ask" && <div data-testid="idle-ask">
        <div style={{ fontSize: "clamp(40px, 7vw, 72px)", fontWeight: 900, marginBottom: 24 }}>Back at work?</div>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", justifyContent: "center" }}>
          <button type="button" style={big} onClick={() => back("idle")}>✓ Yes</button>
          <button type="button" style={soft} onClick={() => go(null)}>No</button>
        </div>
      </div>}
      {step === "left" && left && <div data-testid="idle-left" style={{ maxWidth: 900 }}>
        <div style={{ fontSize: "clamp(32px, 5vw, 56px)", fontWeight: 900, marginBottom: 12 }}>{left.label} was left on the screen, NOT confirmed</div>
        <div style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>It is not passed. Is it in the box?</div>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", justifyContent: "center" }}>
          <button type="button" style={big} onClick={() => closeLeft(true)}>Yes: bring the screen back to pass it</button>
          <button type="button" style={soft} onClick={() => closeLeft(false)}>No: leave it, I will scan it again</button>
        </div>
      </div>}
    </div>
  );
}

// One row of the station's roster table. Memoised: on a 500-jersey order the
// table is 500 rows with a menu each, and rebuilding all of them on every
// render of the app (several a scan) held the screen for most of a second
// (measured 11 Nov 2026). A row is rebuilt only when its own jersey changes.
// Each row is coloured by its status and striped, every other row a shade darker, so a long roster reads like
// a spreadsheet (the co-op, 27 Nov 2026): green passed (by hand too), red flagged, sky missing, greys not scanned.
const rowTone = s => (s === "pass" || s === "manual" ? "pass" : s === "flag" ? "flag" : s === "missing" || s === "short" ? "miss" : "todo");
const RosterRow = memo(function RosterRow({ r, cols, hasBins, bin, canSupervise, onMark, alt = false }) {
  return (
    <tr style={{
      background: `var(--k-row-${rowTone(r.scanned)}${alt ? "-alt" : ""})`,
      borderBottom: "1px solid var(--k-rule)",
    }}>
      <td style={{ ...tdSt, textAlign: "center" }}>
        {r.scanned === "pass" ? "✅" : r.scanned === "flag" ? "🛑" : r.scanned === "manual" ? "✍" : r.scanned === "missing" ? "❓" : r.scanned === "short" ? "📦" : <span style={{ color: "var(--k-ink-5)" }}>—</span>}
      </td>
      {cols.map(c => (
        <td key={c} style={{ ...tdSt, fontFamily: FONT_READ, fontWeight: c === "size" || c === "number" ? 700 : 400, color: c === "size" ? "var(--k-amber-ink)" : "var(--k-ink-1)" }}>{c === "size" ? shortSize(r[c]) : r[c]}</td>
      ))}
      {hasBins && <td style={{ ...tdSt, color: r.scanned === "flag" ? "var(--k-red-ink)" : "var(--k-blue-ink)", fontWeight: 700, whiteSpace: "nowrap" }}>{r.scanned === "flag" ? "Damaged" : bin !== null ? `Box ${bin}` : "—"}</td>}
      <td style={{ ...tdSt, padding: "2px 6px" }}>
        {/* A flagged jersey that is back from repair, or a missing one that turned up, passes from
            here when the camera cannot read it (the owner, 20 Nov 2026). A supervisor still gets
            Un-check on a flagged row. */}
        <select value={["missing", "short"].includes(r.scanned) ? "missing" : ""}
          onChange={e => onMark(r, e.target.value)}
          style={{ background: "var(--k-field)", color: "var(--k-ink-2)", border: "1px solid var(--k-rule-3)", borderRadius: 6, fontSize: 14, padding: "5px 8px" }}>
          <option value="">—</option>
          {DEMO_ON && !r.scanned && <option value="demopass">✓ Pass it (demo)</option>}
          {(!r.scanned || ["missing", "short"].includes(r.scanned)) && <option value="missing">Missing</option>}
          {["missing", "short"].includes(r.scanned) && <option value="back">✓ Found — pass it</option>}
          {r.scanned === "flag" && <option value="back">🔧 Back from repair — pass it</option>}
          {(r.scanned === "pass" || r.scanned === "manual") && <option value="flag">🚩 Flag / damage</option>}
          {(r.scanned === "pass" || r.scanned === "manual" || (r.scanned === "flag" && canSupervise)) && <option value="unscan">Un-check</option>}
        </select>
      </td>
    </tr>
  );
});

// ── Compare days (the supervisor's board) ────────────────────────────────────
// One workbook over a range of days from the hub's ledger: a row per day, per
// operator, per station, per part of the day, and the defect categories day by
// day. `days` is every day the hub has; the range starts on the last seven.
export function CompareDays({ days = [], stationLabel, onProblem }) {
  const known = [...days].sort();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to,   setTo]   = useState("");
  const [busy, setBusy] = useState(false);
  const first = from || known[Math.max(0, known.length - 7)] || "", last = to || known[known.length - 1] || "";
  const run = () => {
    if (!first || !last) return;
    setBusy(true);
    hub.ledgerRange(first <= last ? first : last, first <= last ? last : first)
      .then(r => { if (!(r.days || []).length) { onProblem?.("No scans on record between those two days."); return; } exportCompareXLSX(r.days, stationLabel, undefined, { categoryOf: reasonCategory }); })
      .catch(() => onProblem?.("Could not fetch those days from the hub."))
      .finally(() => setBusy(false));
  };
  const dateSt = { ...inputSt, fontSize: 13, padding: "6px 8px" };
  if (known.length < 2) return null;
  return (
    <div style={{ marginBottom: 16 }}>
      <button onClick={() => setOpen(o => !o)} title="One Excel file over several days: each day, each operator, each station, morning against afternoon, and the defect categories day by day"
        style={{ ...bigBtn, fontSize: 13, marginBottom: open ? 8 : 0, background: "transparent", border: "1px solid var(--k-blue)", color: "var(--k-blue-ink-2)" }}>⬇ Compare days (Excel) {open ? "▲" : "▼"}</button>
      {open && (
        <div style={{ padding: 10, borderRadius: 8, border: "1px solid var(--k-rule)", background: "var(--k-page)" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <label style={{ ...labelSt, marginBottom: 0 }}>From<input type="date" value={first} min={known[0]} max={known[known.length - 1]} onChange={e => setFrom(e.target.value)} style={dateSt} /></label>
            <label style={{ ...labelSt, marginBottom: 0 }}>To<input type="date" value={last} min={known[0]} max={known[known.length - 1]} onChange={e => setTo(e.target.value)} style={dateSt} /></label>
          </div>
          <button onClick={run} disabled={busy || !first || !last} style={{ ...bigBtn, fontSize: 13, background: "var(--k-blue)", color: "var(--k-on-blue)", opacity: busy ? 0.6 : 1 }}>{busy ? "Fetching…" : "Download the comparison"}</button>
          <div style={{ fontSize: 12, color: "var(--k-ink-3b)", marginTop: 6 }}>The hub keeps {known.length} {known.length === 1 ? "day" : "days"}: {known[0]} to {known[known.length - 1]}.</div>
        </div>
      )}
    </div>
  );
}

// ── Resume modal ──────────────────────────────────────────────────────────────
// A saved order found at sign-in: resume it or discard it. An order of the
// other kind (a sorter's for an inspector, or the other way) can only be set
// aside under Unfinished orders (the owner, 19 Nov 2026).
function ResumeModal({ session, onResume, onDiscard, role = "", onSetAside, onSignOut, error = "" }) {
  const done = outOf(session.roster).done;   // passed or by hand, as Finish later counts it: a missing or flagged jersey is not done (code review, low finding)
  // A sorter's order is not an inspector's, and the other way round (the owner, 19 Nov 2026).
  const kind = kindOfSession(session);
  if (role && kind !== kindOfRole(role)) return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-page)", zIndex: 2100, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "relative", background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-amber)", padding: 40, width: 600, maxWidth: "90vw", textAlign: "center" }}>
        <CardBrand />
        <div style={{ ...titleSt, fontSize: 28, marginBottom: 8 }}>Order {session.orderNumber || "—"} is {kind === "sorter" ? "a sorting order" : "an inspection order"}</div>
        <div style={{ fontSize: 17, color: "var(--k-ink-2)", marginBottom: 20, lineHeight: 1.4 }}>
          It was started by {session.operatorName || "someone"} as {kind === "sorter" ? "a sorter" : "an inspector"} ({done} of {session.roster.length} done). Only {kind === "sorter" ? "a sorter" : "an inspector"} can continue it.
          {" "}Set it aside to keep it under Unfinished orders for {kind === "sorter" ? "a sorter" : "an inspector"}, and start your own order here.
        </div>
        {error && <div style={{ ...errSt, marginBottom: 14 }}>{error}</div>}
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <button onClick={onSetAside} style={{ ...btnPri, fontSize: 18, padding: "14px 26px", background: "var(--k-amber)", color: "var(--k-page)" }}>⏸ Set it aside</button>
          <button onClick={onSignOut} style={{ ...btnGhost, fontSize: 17, padding: "14px 22px" }}>Sign out</button>
        </div>
      </div>
    </div>
  );
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-page)", zIndex: 2100, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "relative", background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-blue)", padding: 40, width: 560, maxWidth: "90vw", textAlign: "center" }}>
        <CardBrand />
        <div style={{ fontSize: 48, marginBottom: 8 }}>🔄</div>
        <div style={{ ...titleSt, fontSize: 30, marginBottom: 6 }}>Resume order {session.orderNumber || "—"}?</div>
        <div style={{ fontSize: 17, color: "var(--k-ink-2)", marginBottom: 4 }}>
          {done} of {session.roster.length} garments done · {session.log.length} scans · started by {session.operatorName || "an unknown operator"}
        </div>
        <div style={{ fontSize: 15, color: "var(--k-ink-3)", marginBottom: 24 }}>Saved {new Date(session.savedAt).toLocaleString()}</div>
        {/* The scan journal (review, 30 Nov 2026): reads never passed or flagged, a result on the screen when the page went among them. */}
        {(() => { const j = Array.isArray(session.journal) ? session.journal : []; const n = j.filter(e => e.ended === null).length + unsettled(j).length; return n ? (
          <div style={{ fontSize: 17, color: "var(--k-amber-ink-2)", fontWeight: 700, marginBottom: 18, lineHeight: 1.4 }}>⚠ {n} {n === 1 ? "garment was" : "garments were"} read and never passed or flagged. Resume to check {n === 1 ? "it" : "them"} under Not confirmed; Start a new order sends {n === 1 ? "it" : "them"} to the supervisor's board first.</div>
        ) : null; })()}
        {error && <div style={{ ...errSt, marginBottom: 14 }}>{error}</div>}
        <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
          <button onClick={onResume} style={{ ...btnPri, fontSize: 19, padding: "14px 32px" }}>▶ Resume</button>
          <button onClick={onDiscard} style={{ ...btnGhost, fontSize: 17, padding: "14px 22px" }}>Start a new order</button>
        </div>
      </div>
    </div>
  );
}

// ── Sign-in (once per shift) ──────────────────────────────────────────────────
// Which station this page is, from ?station= in the address ("" when none).
const urlStation = () => { try { return new URLSearchParams(window.location.search).get("station") || ""; } catch { return ""; } };
// The replay is ours, never the floor's (the owner, 19 Nov 2026): it runs only where VITE_REPLAY=1, which
// the development and testing servers set (vite.config.stage.js; the owner, 20 Nov 2026: on the testing
// server without a special link) and the floor's vite.config.js never does. The floor runs Vite in dev mode
// too, so DEV is not enough.
const REPLAY_ON = import.meta.env.VITE_REPLAY === "1";
// The demo tools (the co-op, 3 Dec 2026): "✓ Pass it (demo)" in the roster's Mark menu and the demo orders in
// Replay an order. VITE_DEMO is set by vite.config.stage.js on development only (and the feature server): never testing or production.
const DEMO_ON = import.meta.env.VITE_DEMO === "1";
// A replay started from the order screen ("Replay an order") is kept for the tab, so a reload carries on.
const REPLAY_KEY = "jerseyqc.replayRun";
const storedReplay = () => { try { return JSON.parse(sessionStorage.getItem(REPLAY_KEY) || "null"); } catch { return null; } };
const storeReplay = run => { try { if (run) sessionStorage.setItem(REPLAY_KEY, JSON.stringify(run)); else sessionStorage.removeItem(REPLAY_KEY); } catch { /* too big or blocked: this tab only */ } };
// Replay (development only, src/lib/replay.js): ?replay=<order> on the station
// page, kept in sessionStorage so the sign-in's reload does not lose it.
const replayRequested = () => { try { const q = new URLSearchParams(window.location.search).get("replay"); if (q) sessionStorage.setItem("jerseyqc.replay", q); return sessionStorage.getItem("jerseyqc.replay") || ""; } catch { return ""; } };
// Switch this page to a station: the address changes and the page reloads, so
// the saved order, the sign-in and the hub id all follow the station.
const goToStation = id => { const u = new URL(window.location.href); u.searchParams.set("station", id); window.location.href = u.toString(); };

// Sign-in is two steps: the role, then — for an inspector — which station.
// Each inspection station has its own PIN; packer and supervisor have a role
// PIN. The page's ?station= says where it is: station1..3 for inspectors,
// "packing" for the packer, "supervisor" for the supervisor's board.
// Admin (the co-op, 27 Nov 2026): a choice on the sign-in screen that opens the admin panel
// (?view=admin), where the panel's own password (JQC_ADMIN_PASSWORD, checked by the server) is
// the gate. It is not a floor role: no PIN, no name, no station, nothing in ROLES.
const ADMIN_CHOICE = { id: "admin", label: "Admin" };
// The sign-in card's body under the role row: as tall as the PIN and its keypad, so it keeps one height whatever role is picked.
const SIGNIN_BODY_MIN = 296;
const ROLE_CHOICES = [...ROLES, ADMIN_CHOICE];
const openAdminPanel = () => { const u = new URL(window.location.href); u.search = "?view=admin"; u.hash = ""; window.location.href = u.toString(); };
// The head of a long dialog (its title and Close) stays at the top while the
// list under it scrolls, like a frozen header row in Excel (the owner, 19 Nov
// 2026: no keyboard on the floor, so Esc was a scroll to the end and a click).
const BLOCKED_ROLES = [];   // shown, but not signable (the packer was, until it was built: 16 Dec 2026)
const roleOfStation = id => stationOf(id) ? "inspector" : id === "packing" ? "packer" : id === "supervisor" ? "supervisor" : "";
const atStation = role => role === "inspector" || role === "sorter";   // signs in at a station, with the station's PIN
const pageFor = (role, station) => atStation(role) ? station : role === "packer" ? "packing" : "supervisor";

function SignInModal({ onSignIn, initial, onCancel, title }) {   // onCancel + title: hand the station to another operator without losing the order
  const here = urlStation();
  const [role,    setRole]    = useState(roleOfStation(here) || initial?.role || "inspector");
  const [station, setStation] = useState(stationOf(here) ? here : STATIONS[0].id);
  const [pin,   setPin]   = useState("");
  // The names: the admin panel's list when it set one (kept from the last fetch, fetched again
  // as this screen opens), else VITE_OPERATORS (phase 2, 26 Nov 2026).
  const [operators, setOperators] = useState(() => operatorsFrom(cachedFloorConfig(), OPERATORS));
  const [name, setName] = useState(() => (initial?.name || "") || operators[0] || "");
  const [nameChoice, setNameChoice] = useState(() => (initial?.name && !operators.includes(initial.name) ? "other" : (initial?.name || operators[0] || "other")));   // "Other": someone sent to this station for the day   // a name from the list, or "other" with the field below
  const choiceRef = useRef(nameChoice);
  useEffect(() => { choiceRef.current = nameChoice; }, [nameChoice]);
  const [pinFocus, setPinFocus] = useState(false);   // only the field's highlight follows focus; the keypad is always there
  const [error, setError] = useState(null);
  // Admin (the co-op, 27 Nov 2026): signed in to the panel already → only "Open the admin panel";
  // else its name and password right here (the panel's own /login, which sets its cookie).
  const [adminS, setAdminS] = useState(null);      // null: asking; { setup, signedIn, name }; { missing: true }: no admin panel on this server
  const [adminName, setAdminName] = useState(() => { try { return localStorage.getItem("jerseyqc.admin.name") || ""; } catch { return ""; } });
  const [adminPw, setAdminPw] = useState("");
  useEffect(() => {
    if (role !== ADMIN_CHOICE.id) return;
    let on = true;
    fetch("/api/admin/session", { credentials: "same-origin" })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(String(r.status))))
      .then(j => { if (on) setAdminS(j && typeof j.setup === "boolean" ? j : { missing: true }); })
      .catch(() => { if (on) setAdminS({ missing: true }); });
    return () => { on = false; };
  }, [role]);
  const adminSignIn = async () => {
    if (!adminName.trim()) { setError("Type your name: it goes in the change log."); return; }
    if (!adminPw) { setError("Type the admin password."); return; }
    const r = await fetch("/api/admin/login", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: adminName.trim(), password: adminPw }) });
    let j = {}; try { j = await r.json(); } catch { /* empty */ }
    if (!r.ok) { setAdminPw(""); setError(j.error || `The server answered ${r.status}.`); return; }
    try { localStorage.setItem("jerseyqc.admin.name", adminName.trim()); } catch { /* fine */ }
    openAdminPanel();
  };
  useEffect(() => {
    let on = true;
    loadFloorConfig().then(c => {
      if (!on) return;
      const next = operatorsFrom(c, OPERATORS);
      setOperators(next);
      // The name picked is no longer on the list (and was not typed under Other): the first one.
      const ch = choiceRef.current;
      if (ch !== "other" && !next.includes(ch)) { setNameChoice(next[0] || "other"); setName(next[0] || ""); }
    }).catch(() => {});   // the hub is away: the names kept from last time, or .env.local's
    return () => { on = false; };
  }, []);
  // Which stations are live right now, and from where: refreshed every 5 s.
  const [use, setUse] = useState({});
  useEffect(() => {
    let on = true;
    const load = () => hub.stations().then(a => { if (on) setUse(stationUse(a)); }).catch(() => {});
    load(); const t = setInterval(load, 5000);
    return () => { on = false; clearInterval(t); };
  }, []);
  const busyBy = id => { const u = use["st-" + id]; return u && u.live && !u.mine ? (u.operator || "someone") : ""; };
  const roleDef = ROLE_CHOICES.find(r => r.id === role);
  const isAdmin = role === ADMIN_CHOICE.id;
  const stDef   = stationOf(station);
  const pinOwner = atStation(role) ? stDef : roleDef;      // whose PIN opens this page
  const ownPin = atStation(role) && hasOwnPin(name);       // the operator's own PIN instead (UAT, 15 Dec 2026)
  const target   = pageFor(role, station);                      // where the page should be for this choice
  // A new sign-in moves the page to the chosen station or board (reload, so the
  // saved order, the sign-in and the hub id follow); a take-over keeps it.
  const pickRole    = r  => { setRole(r.id); setError(null); if (r.id === ADMIN_CHOICE.id) return; const t = pageFor(r.id, station); if (!atStation(r.id) && t !== here && !onCancel) goToStation(t); };
  const pickStation = id => { setStation(id); if (id !== here && !onCancel) goToStation(id); };

  // The PIN is checked by the server (phase 7, checkPin in hub.js): the page holds none.
  const [checking, setChecking] = useState(false);
  const checkingRef = useRef(false);
  const submit = async () => {
    if (checkingRef.current) return;
    if (isAdmin) {
      if (!adminS || adminS.missing || !adminS.setup) return;
      if (adminS.signedIn) { openAdminPanel(); return; }
      checkingRef.current = true; setChecking(true);
      try { await adminSignIn(); } catch (e) { setError(`The server did not answer (${e.message}).`); } finally { checkingRef.current = false; setChecking(false); }
      return;
    }
    if (PIN_REQUIRED) {
      // A name with a PIN of its own signs in with it, not the station's (UAT, 15 Dec 2026); the rest as before.
      const own = ownPin;
      if (own && !name.trim()) { setError("Please enter your name."); return; }
      checkingRef.current = true; setChecking(true);
      const r = await checkPin(pinOwner.id, pin, own ? { operator: name.trim() } : {}).finally(() => { checkingRef.current = false; setChecking(false); });
      if (!r.ok) { setError(r.error === "Wrong PIN." ? "Wrong PIN for " + (own ? name.trim() : pinOwner.label) + "." : r.error); return; }
    }
    if (!name.trim()) { setError("Please enter your name."); return; }
    if (atStation(role) && !onCancel && busyBy(station)) { setError(`${stDef.label} is in use by ${busyBy(station)} on another PC. Pick a free station, or sign out on that PC first.`); return; }
    // The page is not on the chosen station yet (opened from the bare address):
    // it has to reload there. Save the sign-in for that station FIRST, or the
    // reload throws the name and PIN away and the operator has to do it twice.
    if (target !== here && !onCancel) { rememberName(name); saveSignIn({ role, name: name.trim() }, target); goToStation(target); return; }
    rememberName(name);
    onSignIn({ role, name: name.trim(), station: target });
  };
  const onEnter = e => { if (e.key === "Enter") submit(); };

  return (
    <div style={modalBg}>
      {/* Two columns, so the whole sign-in fits one screen with no scrolling:
          who and where on the left with the Sign in button, the PIN and its
          keypad on the right. On a narrow screen the columns stack. */}
      <div style={{ ...modalCard, padding: "24px 32px", width: 940, maxWidth: "94vw", maxHeight: "96%", overflowY: "auto", boxSizing: "border-box" }}>
        <Letterhead line={title || "Sign in once per shift"} />
        {/* The role row is the same on every choice (the co-op, 27 Nov 2026: switching roles must not move or
            resize what every choice shares): full width under the letterhead, so each tile has room for its word.
            The card keeps one width and one body height whatever is picked; only the part under the row changes. */}
        <div style={{ marginBottom: 18 }}>
          <label style={labelSt}>Role</label>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${ROLE_CHOICES.length},minmax(0,1fr))`, gap: 10 }}>
            {ROLE_CHOICES.map(r => {
              const blocked = BLOCKED_ROLES.includes(r.id);   // under development: nobody signs in as it
              const on = role === r.id;
              return (
              <button key={r.id} onClick={blocked ? undefined : () => pickRole(r)} disabled={!!onCancel && r.id !== role} aria-disabled={blocked || undefined} aria-pressed={on} title={blocked ? "Under development" : undefined}
                style={{ ...btnGhost, minHeight: 64, padding: "8px 12px", fontSize: 18, fontWeight: on ? 700 : 600, lineHeight: 1.15, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", borderWidth: on ? 2 : 1, borderColor: on ? "var(--k-blue)" : "var(--k-rule-2)", color: on ? "var(--k-strong)" : "var(--k-ink-2)", background: on ? "var(--k-tint-blue)" : "transparent", opacity: blocked || (onCancel && !on) ? 0.45 : 1, cursor: blocked ? "not-allowed" : "pointer" }}>
                {r.label}{blocked && <span style={{ fontSize: 12, fontWeight: 400, marginTop: 3 }}>under development</span>}
              </button>
              );
            })}
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "16px 32px", alignItems: "stretch", minHeight: SIGNIN_BODY_MIN }}>
        <div style={{ flex: "1 1 340px", minWidth: 0, display: "flex", flexDirection: "column" }}>
        {atStation(role) && (
          <div style={{ marginBottom: 12 }}>
            <label style={labelSt}>Which station?</label>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${STATIONS.length},1fr)`, gap: 10 }}>
              {STATIONS.map(s => { const by = busyBy(s.id); return (
                <button key={s.id} onClick={() => pickStation(s.id)} disabled={!!onCancel && s.id !== station} title={by ? `In use by ${by} on another PC` : ""}
                  style={{ ...btnGhost, minHeight: 56, padding: "8px 10px", fontSize: 17, fontWeight: station === s.id ? 700 : 600, borderWidth: station === s.id ? 2 : 1, borderColor: station === s.id ? (by ? "var(--k-red)" : "var(--k-blue-ink)") : by ? "var(--k-tint-red-line)" : "var(--k-rule-2)", color: station === s.id ? "var(--k-strong)" : by ? "var(--k-red-ink)" : "var(--k-ink-3)", background: station === s.id ? (by ? "var(--k-tint-red)" : "var(--k-tint-blue)") : "transparent", opacity: onCancel && s.id !== station ? 0.4 : 1 }}>
                  {s.label}{by && <div style={{ fontSize: 13, fontWeight: 400, color: "var(--k-red-ink)", marginTop: 2 }}>in use · {by}</div>}
                </button>
              ); })}
            </div>
            {busyBy(station) && <div style={{ fontSize: 14, color: "var(--k-red-ink)", marginTop: 6 }}>{stDef?.label} is in use by {busyBy(station)} on another PC right now.</div>}
          </div>
        )}
        {isAdmin && adminS && !adminS.missing && adminS.setup && adminS.signedIn && (
          <div style={{ marginBottom: 14, fontSize: 17, color: "var(--k-ink-2)" }}>Signed in as <strong style={{ color: "var(--k-strong)" }}>{adminS.name}</strong></div>
        )}
        {isAdmin && adminS && !adminS.missing && adminS.setup && !adminS.signedIn && (
          <div style={{ marginBottom: 14 }}>
            <label style={labelSt} htmlFor="adm-name">Your name</label>
            <input id="adm-name" value={adminName} onChange={e => setAdminName(e.target.value)} onKeyDown={onEnter} autoComplete="username" style={inputSt} />
          </div>
        )}
        {isAdmin && adminS && (adminS.missing || !adminS.setup) && (
          <div style={errSt}>{adminS.missing ? "This server has no admin panel." : "The admin panel is not set up on this server: JQC_ADMIN_PASSWORD is not in its .env.local."}</div>
        )}
        {!isAdmin && <div style={{ marginBottom: 14 }}>
          <label style={labelSt}>Your name</label>
          <select value={nameChoice} onChange={e => { const v = e.target.value; setNameChoice(v); setName(v === "other" ? "" : v); }} style={{ ...inputSt, cursor: "pointer" }}>
            {operators.map(n => <option key={n} value={n}>{n}</option>)}
            <option value="other">Other</option>
          </select>
          {/* "Other": the operator's own name, typed on the screen's keys (the stations have no keyboard).
              It used to sign them in as the literal name "Other" (code review, low finding). */}
          {nameChoice === "other" && (
            <>
              <input value={name} onChange={e => setName(e.target.value)} placeholder="Type your name" style={{ ...inputSt, marginTop: 8 }} />
              <div style={{ marginTop: 6 }}><ScreenKeys layout="search" onKey={k => setName(v => typeKey(v, k))} onEnter={submit} enterLabel="Sign in" /></div>
            </>
          )}
        </div>}
        <div style={{ marginTop: "auto" }} />
        {error && <div style={errSt}>{error}</div>}
        {(() => { const off = checking || (isAdmin && (!adminS || adminS.missing || !adminS.setup)); return (
        <button onClick={submit} disabled={off} style={off ? { ...bigBtn, opacity: 0.6 } : bigBtn}>{checking ? (isAdmin ? "Signing in…" : "Checking the PIN…") : isAdmin ? (adminS?.signedIn ? "Open the admin panel →" : "Sign in to the admin panel →") : onCancel ? "Take over →" : "Sign in →"}</button>
        ); })()}
        {onCancel && <button onClick={onCancel} style={{ ...btnGhost, width: "100%", marginTop: 8 }}>← Back, keep the current operator</button>}
        </div>
        {isAdmin && (
          <div style={{ flex: "1 1 300px", minWidth: 0 }}>
            {adminS && !adminS.missing && adminS.setup && !adminS.signedIn && <>
              <label style={labelSt} htmlFor="adm-pw">Admin password</label>
              <input id="adm-pw" type="password" value={adminPw} onChange={e => setAdminPw(e.target.value)} onKeyDown={onEnter} autoComplete="current-password" autoFocus style={inputSt} />
            </>}
          </div>
        )}
        {PIN_REQUIRED && !isAdmin && (
          <div style={{ flex: "1 1 300px", minWidth: 0 }}>
            <label style={labelSt}>{ownPin ? `${name.trim()}'s PIN` : "PIN"}</label>
            <input type="password" inputMode="numeric" value={pin} onChange={e => setPin(e.target.value)} placeholder="••••" autoFocus onKeyDown={onEnter} onFocus={() => setPinFocus(true)} onBlur={() => setPinFocus(false)} style={{ ...inputSt, borderColor: pinFocus ? "var(--k-blue-ink)" : inputSt.borderColor }} />
            <ScreenKeys layout="digits" onKey={k => setPin(v => (k === "⌫" ? v.slice(0, -1) : (v + k).slice(0, 8)))} onEnter={submit} enterLabel="Sign in" />
          </div>
        )}
        </div>
      </div>
    </div>
  );
}

// ── Order setup (every order; no PIN) ─────────────────────────────────────────
// How the order is sorted at the station: a bin per team, a bin per size, or none.
export function BinByPicker({ value, onChange }) {
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {BIN_BY.map(t => (
        <button key={t.id} type="button" onClick={() => onChange(t.id)} aria-pressed={value === t.id} title={t.hint}
          style={{ ...btnGhost, padding: "9px 14px", fontSize: 16, borderColor: value === t.id ? "var(--k-blue-ink)" : "var(--k-rule-3)", background: value === t.id ? "var(--k-tint-blue)" : "transparent", color: value === t.id ? "var(--k-blue-ink-2)" : "var(--k-ink-2)", fontWeight: value === t.id ? 700 : 400 }}>
          {t.label} <span style={{ fontSize: 14, color: "var(--k-ink-3)", fontWeight: 400 }}>· {t.hint}</span>
        </button>
      ))}
    </div>
  );
}

// ECHL / ECHL replica / Sublimated as buttons; "" = not set. The flag reasons
// follow the type; with none set the station offers every reason but the
// Sublimation ones, which come only on a sublimated order (the user, 1 Dec 2026).
// ── How the order is made (the owner, 2 Dec 2026; src/lib/construction.js) ─────────────────────
// The admin panel's construction settings, or the app's own: the types, the styles, the checks.
// The words an order's construction stops on (a type no check names), or "".
// The order's construction: the Paragon order form PDF fills it (order number, customer and the garment
// too, through `onForm`), and each line can be tapped. No text box: the stations have no keyboard.
export function ConstructionPicker({ value, onChange, onForm }) {
  const qc = useMemo(() => qcInUse(), []);
  const [status, setStatus] = useState(null);
  const v = value || { build: [], deco: [], stock: null, style: "", what: "" };
  const toggle = (k, id) => { const s = new Set(v[k] || []); if (s.has(id)) s.delete(id); else s.add(id); onChange(cleanOrderConstruction({ ...v, [k]: [...s] })); };
  const chip = (on, label, onClick, key) => (
    <button key={key} type="button" onClick={onClick} aria-pressed={on}
      style={{ ...btnGhost, padding: "7px 12px", fontSize: 15, borderColor: on ? "var(--k-blue-ink)" : "var(--k-rule-3)", background: on ? "var(--k-tint-blue)" : "transparent", color: on ? "var(--k-blue-ink)" : "var(--k-ink-2)", fontWeight: on ? 700 : 500 }}>{on ? "✓ " : ""}{label}</button>
  );
  const readPdf = async e => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setStatus({ busy: true, text: `Reading ${f.name}…` });
    try {
      const form = await readOrderPdf(f);
      const c = constructionFromForm(qc, form);
      onChange(cleanOrderConstruction(c)); onForm?.(form, c);
      const what = [form.order && `order ${form.order}`, c.style && `style ${c.style}${c.what ? ` (${c.what})` : ""}`, typesOf(c).map(t => typeLabel(qc, t)).join(", "), c.stock ? "from stock" : "custom"].filter(Boolean).join(" · ");
      setStatus({ text: `Read ${what}. Check it below.` });
    } catch (err) { setStatus({ fail: true, text: `Could not read that PDF: ${err.message}` }); }
  };
  const stop = constructionStop(v);
  const row = { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginTop: 6 };
  const lab = { width: 110, fontSize: 14, color: "var(--k-ink-3)" };
  return (
    <div data-testid="construction-picker">
      <label style={{ ...btnGhost, display: "inline-flex", gap: 8, alignItems: "center", padding: "8px 14px", fontSize: 15, cursor: "pointer" }}>
        📄 Paragon order form (PDF)
        <input type="file" accept=".pdf,application/pdf" onChange={readPdf} style={{ display: "none" }} data-testid="order-pdf" />
      </label>
      {status && <div role={status.fail ? "alert" : "status"} style={{ fontSize: 14, marginTop: 4, color: status.fail ? "var(--k-red-ink)" : "var(--k-ink-2)" }}>{status.text}</div>}
      {v.style && <div style={{ fontSize: 14, marginTop: 4, color: "var(--k-ink-2)" }}>Style {v.style}{v.what ? ` · ${v.what}` : ""}{styleInfo(qc, v.style)?.isCustom ? ` (custom ${styleInfo(qc, v.style).of})` : ""}</div>}
      <div style={row}><span style={lab}>How it is made</span>{qc.types.filter(t => t.part === "build").map(t => chip((v.build || []).includes(t.id), t.label, () => toggle("build", t.id), t.id))}</div>
      <div style={row}><span style={lab}>Decorated with</span>{qc.types.filter(t => t.part === "decoration").map(t => chip((v.deco || []).includes(t.id), t.label, () => toggle("deco", t.id), t.id))}</div>
      <div style={row}><span style={lab}>Comes from</span>{chip(v.stock === true, "Stock", () => onChange(cleanOrderConstruction({ ...v, stock: v.stock === true ? null : true })), "stock")}{chip(v.stock === false, "Made to order", () => onChange(cleanOrderConstruction({ ...v, stock: v.stock === false ? null : false })), "custom")}</div>
      {stop && <div role="alert" data-testid="construction-stop" style={{ marginTop: 6, fontSize: 14, fontWeight: 700, color: "var(--k-red-ink)" }}>{stop}</div>}
    </div>
  );
}

// ── An order's inspection counts, set by the supervisor (the owner, 2 Dec 2026) ─────────────────
// Over the floor's (the admin panel's Floor rules) for this order only: an important order can get a
// longer full inspection, spot checks more often, a longer double-check. Empty: the floor's.
const ORDER_COUNTS = [["full", "Inspect fully, first", 1, 20], ["every", "Spot check every", 1, 50], ["selfCheck", "Double-check after a mistake", 1, 20]];
const orderCounts = cleanOrderCounts;   // construction.js: whole numbers in range, or null
export function OrderCountsPicker({ value, onChange }) {
  return (
    <div data-testid="order-counts" style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
      {ORDER_COUNTS.map(([k, label, lo, hi]) => (
        <label key={k} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14 }}>{label}
          <input type="number" inputMode="numeric" min={lo} max={hi} placeholder="floor's" aria-label={label} value={value?.[k] ?? ""}
            onChange={e => onChange({ ...(value || {}), [k]: e.target.value === "" ? "" : Number(e.target.value) })}
            style={{ width: 80, padding: "6px 8px", borderRadius: 6, border: "1px solid var(--k-rule-3)", background: "var(--k-field)", color: "var(--k-ink-1)", fontSize: 15 }} />
        </label>
      ))}
    </div>
  );
}

// The station's day, timed in the background (the owner, 2 Dec 2026; src/lib/dayclock.js): never shown
// at the station, only reported to the hub for the supervisor's board, in whole minutes.
function shiftNow(now = Date.now()) {
  const d = touchDay(stationId(), now);   // a station reporting is at work: its day starts with its first report
  const sched = cachedFloorConfig()?.breaks || APP_BREAKS, t = dayTotals(d, now, sched), a = allowed(sched);
  const m = ms => Math.floor(ms / 60000);
  return { date: dayOf(now), worked: m(t.worked), breaks: m(t.breaks), lunch: m(t.lunch), idle: m(t.idle), allowedBreaks: a.paid, allowedLunch: a.unpaid };
}

export function JerseyTypePicker({ value, onChange }) {
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {JERSEY_TYPES.map(t => (
        <button key={t.id} type="button" onClick={() => onChange(value === t.id ? "" : t.id)} title={t.hint}
          style={{ ...btnGhost, padding: "9px 14px", fontSize: 16, borderColor: value === t.id ? "var(--k-blue-ink)" : "var(--k-rule-3)", background: value === t.id ? "var(--k-tint-blue)" : "transparent", color: value === t.id ? "var(--k-blue-ink-2)" : "var(--k-ink-2)", fontWeight: value === t.id ? 700 : 400 }}>
          {t.label} <span style={{ fontSize: 14, color: "var(--k-ink-3)", fontWeight: 400 }}>· {t.construction}</span>
        </button>
      ))}
    </div>
  );
}

// Do this order's garments carry the STOP patch below the collar (the co-op,
// 27 Nov 2026)? Picked on the order screen. On: the green screen says what the
// camera saw there. The read itself always reports it (vision.js, stop_sign).
// Tacking: the stitching round the neck (UAT, 14 Dec 2026). Yes adds "Bad or missing tacking"
// to the Thread damage flags; no adds nothing.
export function TackingPicker({ value, onChange }) {
  return <StopSignPicker value={value} onChange={onChange} labels={["No tacking", "🧵 Has tacking"]} />;
}
// Hand tag (UAT, 15 Dec 2026): Yes adds a "Hand tag" tick to every garment's checklist; no flag.
export function HandTagPicker({ value, onChange }) {
  return <StopSignPicker value={value} onChange={onChange} labels={["No hand tag", "🏷 Hand tag"]} />;
}
export function StopSignPicker({ value, onChange, labels = ["No STOP sign", "🛑 Has a STOP sign"] }) {
  const opts = [{ id: false, label: labels[0] }, { id: true, label: labels[1] }];
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {opts.map(o => (
        <button key={String(o.id)} type="button" onClick={() => onChange(o.id)} aria-pressed={value === o.id}
          style={{ ...btnGhost, padding: "9px 14px", fontSize: 16, borderColor: value === o.id ? "var(--k-blue-ink)" : "var(--k-rule-3)", background: value === o.id ? "var(--k-tint-blue)" : "transparent", color: value === o.id ? "var(--k-blue-ink-2)" : "var(--k-ink-2)", fontWeight: value === o.id ? 700 : 400 }}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// What the order's garments are, for the outline of the "where is the damage"
// step and the flag ticket (the plan, 23 Nov 2026): one button a kind, hockey
// by default. A roster whose rows mostly carry a known style picks it by itself.
export function GarmentPicker({ value, onChange }) {
  const v = orderGarmentOf(value);
  // One row a group (Hockey, Basketball, Baseball, Apparel: the owner, 26 Nov 2026).
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {GARMENT_GROUPS.map(group => (
        <div key={group} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
          <span style={{ flex: "0 0 92px", paddingTop: 11, fontSize: 13, fontWeight: 700, color: "var(--k-ink-3)", textTransform: "uppercase", letterSpacing: 1 }}>{group}</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {GARMENT_MENU.filter(g => g.group === group).map(g => (
            <button key={g.id} type="button" onClick={() => onChange(g.id)} aria-pressed={v === g.id}
              style={{ ...btnGhost, padding: "9px 14px", fontSize: 16, borderColor: v === g.id ? "var(--k-blue-ink)" : "var(--k-rule-3)", background: v === g.id ? "var(--k-tint-blue)" : "transparent", color: v === g.id ? "var(--k-blue-ink-2)" : "var(--k-ink-2)", fontWeight: v === g.id ? 700 : 400 }}>
              {g.label}
            </button>
          ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Unfinished orders (23, 24; the owner, 19 Nov 2026) ────────────────────
// Every order put aside with "Finish later", kept whole on the server: any
// station picks one up, one station at a time. The ones the supervisor gave to
// this station come first. Search by order number. What the supervisor checked
// off on the board is applied when the order is opened.
function UnfinishedOrders({ onPickUp, stationLabel, tall = false, role = "" }) {
  const mine = kindOfRole(role), me = stationId();
  const [list, setList] = useState(null);         // the server's entries (null: still asking)
  const [seenAt, setSeenAt] = useState(0);         // when the list came (a finished order is mentioned for a day only)
  const [q, setQ] = useState("");
  const [keys, setKeys] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const qRef = useRef(null);
  useEffect(() => {
    let on = true;
    const load = async () => {
      await moveLocalToServer(hub.parkOrder).catch(() => 0);   // any order still on this PC from before
      try { const r = await hub.unfinished({ all: true }); if (on) { setList(r.orders || []); setSeenAt(Date.now()); setErr(""); } }
      catch (e) { if (on) { setList(l => l || []); setErr(`The server did not answer (${e.message}). The unfinished orders are kept there: try again in a moment.`); } }
    };
    load(); const t = setInterval(load, 15000);
    return () => { on = false; clearInterval(t); };
  }, []);
  const term = q.trim();
  const match = e => !term || String(e.order).includes(term);
  const ofMine = (list || []).filter(e => kindOfEntry(e) === mine);
  const open = ofMine.filter(e => !e.closed && match(e))
    .sort((a, b) => ((b.assignedTo === me) - (a.assignedTo === me)) || ((b.updatedAt || 0) - (a.updatedAt || 0)));
  // An order the supervisor finished on the board is mentioned for a day, to the station that put it
  // aside or was given it, then no more (the owner, 20 Nov 2026: it showed every time, for 90 days).
  const closed = ofMine.filter(e => e.closed && match(e) && (e.station === me || e.assignedTo === me) && seenAt - (e.closed.at || 0) < 86400000);
  const other = (list || []).filter(e => !e.closed && kindOfEntry(e) !== mine).length;
  const pick = e => { setBusy(`Opening order ${e.order}…`); setErr(""); Promise.resolve(onPickUp({ hubEntry: e })).catch(x => setErr(x.message)).finally(() => setBusy("")); };
  const day = ms => new Date(ms).toLocaleDateString([], { day: "numeric", month: "short" });
  return (
    <div style={{ marginBottom: 12 }}>
      {!tall && <label style={labelSt}>Unfinished orders — pick one up again</label>}
      <input ref={qRef} value={q} onChange={e => setQ(e.target.value)} placeholder="Type an order number to find it" style={{ ...inputSt, width: "100%" }}
        onFocus={() => setKeys(true)} onBlur={() => setKeys(false)} />
      {keys && <ScreenKeys layout="digits" onKey={k => setQ(v => typeKey(v, k))} onEnter={() => qRef.current?.blur()} enterLabel="Done" />}
      {err && <div style={{ ...errSt, marginTop: 6 }}>{err}</div>}
      {busy && <div style={{ fontSize: 16, color: "var(--k-ink-3)", marginTop: 6 }}>{busy}</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 8, ...(tall ? {} : { maxHeight: 190, overflowY: "auto" }), marginTop: 8 }}>
        {list === null && <div style={{ fontSize: 16, color: "var(--k-ink-3b)" }}>Asking the server…</div>}
        {open.map(e => {
          const busyElsewhere = e.openOn && e.openOn.station !== me;
          const givenHere = e.assignedTo === me;
          return (
            <button key={e.id} onClick={() => !busyElsewhere && pick(e)} disabled={busyElsewhere}
              style={{ ...btnGhost, textAlign: "left", padding: "10px 14px", borderColor: givenHere ? "var(--k-blue-ink)" : "var(--k-amber)", color: "var(--k-ink-1)", opacity: busyElsewhere ? 0.5 : 1, cursor: busyElsewhere ? "not-allowed" : "pointer" }}>
              <div style={{ fontSize: 20, fontWeight: 900 }}>Order {e.order} <span style={{ fontWeight: 700, color: "var(--k-green-ink)" }}>· {e.done} of {e.total} done</span></div>
              <div style={{ fontSize: 16, color: "var(--k-ink-2)", marginTop: 2 }}>
                {(() => {
                  const g = e.out ? outGroups(e.out) : null;
                  const n = { flag: g ? g.flag.length : e.flagged, missing: g ? g.missing.length : e.missing, extra: g ? g.extra.length : 0, todo: g ? g.todo.length : e.toScan };
                  const parts = [n.flag ? <span key="f" style={{ color: "var(--k-red-ink)" }}>{n.flag} waiting on repair</span> : null,
                    n.missing ? <span key="m" style={{ color: "var(--k-amber-ink)" }}>{n.missing} missing</span> : null,
                    n.extra ? <span key="x" style={{ color: "var(--k-pink-ink)" }}>{n.extra} extra (flagged)</span> : null,
                    n.todo ? <span key="t">{n.todo} {countWords(e.out).not}</span> : null].filter(Boolean);
                  const named = g ? [...g.flag, ...g.missing].slice(0, 4).map(j => jerseyWords(j) + (j.status === "flag" && j.reason ? ` (${j.reason})` : j.status !== "flag" ? " (missing)" : "")) : [];
                  return <>Still out: {parts.reduce((a, x) => a.length ? [...a, " · ", x] : [x], [])}{named.length ? <div style={{ fontSize: 14, color: "var(--k-ink-3)" }}>{named.join(", ")}{g.flag.length + g.missing.length > 4 ? " …" : ""}</div> : null}</>;
                })()}
              </div>
              <div style={{ fontSize: 14, color: "var(--k-ink-3)", marginTop: 2 }}>
                Put aside on {stationLabel(e.station)} by {e.operator || "—"}, {day(e.parkedAt)}
                {givenHere && <span style={{ color: "var(--k-blue-ink)", fontWeight: 800 }}> · Given to this station by {e.assignedBy || "the supervisor"}</span>}
                {busyElsewhere && <span style={{ color: "var(--k-amber-ink)", fontWeight: 800 }}> · Open on {stationLabel(e.openOn.station)} right now</span>}
              </div>
            </button>
          );
        })}
        {list && !open.length && <div style={{ fontSize: 16, color: "var(--k-ink-3b)" }}>{term ? `No unfinished order ${term}.` : "No unfinished orders."}</div>}
        {closed.length > 0 && <div style={{ fontSize: 15, color: "var(--k-green-ink)" }}>✓ Finished by the supervisor on the board: {closed.map(e => e.order).join(", ")}</div>}
        {other > 0 && <div style={{ fontSize: 15, color: "var(--k-ink-3b)" }}>{other} more {other === 1 ? "is" : "are"} for {mine === "sorter" ? "an inspector" : "a sorter"}: only {mine === "sorter" ? "an inspector" : "a sorter"} sees {other === 1 ? "it" : "them"}.</div>}
      </div>
    </div>
  );
}

// The order screen, before every order: the order number, the roster file (or
// an order the supervisor sent, behind "Assigned orders"), the jersey type, how
// it is sorted into boxes, the orders it ships with, and the way to an
// unfinished order or (development and testing only) a replay.
// ── A non-rostered order: the sizes typed in (the co-op, 1 Dec 2026) ─────────
// Socks and other garments with no name or number come with an order number and no
// roster file: the operator types how many of each size. A size tile, then its
// quantity on the keypad, then Add; a size added again takes the new quantity; a
// chip's ✕ takes the size off. "Other size" types a size the tiles do not have.
function TypedSizesModal({ lines, item, onChange, onClose }) {
  const [size, setSize] = useState("");
  const [qty, setQty] = useState("");
  const [other, setOther] = useState(false);   // typing a size of its own on the keys
  // Goalie (the co-op, 1 Dec 2026: "40 A-XL and 3 goalie A-XL"): the size is written "A-XL Goalie", as
  // the rostered flags write a goalie garment, so it is a size of its own on every screen and label.
  const [goalie, setGoalie] = useState(false);
  useEffect(() => { const h = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } }; window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true); }, [onClose]);
  const n = parseInt(qty, 10);
  const full = size.trim() ? (goalie && !isGoalieSize(size.trim()) ? asGoalie(size.trim()) : size.trim()) : "";
  const had = lines.find(l => teamKey(l.size) === teamKey(full));
  const canAdd = !!full && n > 0;
  const add = () => {
    if (!canAdd) return;
    const k = teamKey(full);
    onChange([...lines.filter(l => teamKey(l.size) !== k), { size: full, qty: Math.min(n, 1000) }].sort((a, b) => bySize(a.size, b.size)));
    setSize(""); setQty(""); setOther(false);
  };
  const remove = s0 => { onChange(lines.filter(l => teamKey(l.size) !== teamKey(s0))); setSize(""); setQty(""); };
  const total = lines.reduce((t, l) => t + l.qty, 0);
  // A size on the tiles, a goalie one too ("A-XL Goalie" shows on the XL tile with Goalie on): not a tile of its own.
  const onTiles = v => { const k = teamKey(goalieSize(v) ? goalieSize(v).replace(/^([AYL])G-/, "$1-") : v).replace(/\s+goalie$/, ""); return SIZE_GROUPS.some(g => g.sizes.some(x => teamKey(`${g.key}-${x}`) === k)) || k === "osfa"; };
  const tile = (value, label) => {
    const on = !other && teamKey(size) === teamKey(value), had = lines.find(l => teamKey(l.size) === teamKey(goalie ? asGoalie(value) : value));
    return (
      <button key={value} type="button" onClick={() => { setOther(false); setSize(value); setQty(had ? String(had.qty) : ""); }} aria-label={`${goalie ? "Goalie " : ""}${value}`}
        style={{ ...btnGhost, minWidth: 64, padding: "8px 10px", fontSize: 18, fontWeight: 800, borderColor: on ? "var(--k-blue-ink)" : had ? "var(--k-green)" : "var(--k-rule-3)", background: on ? "var(--k-tint-blue)" : had ? "var(--k-tint-green)" : "transparent", color: "var(--k-strong)" }}>
        {label}{had ? <span style={{ display: "block", fontSize: 13, fontWeight: 700, color: "var(--k-green-ink)" }}>× {had.qty}</span> : null}
      </button>
    );
  };
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 2300, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-blue-ink)", padding: "22px 28px", maxWidth: 1100, width: "96vw", maxHeight: "96%", overflowY: "auto", boxSizing: "border-box" }}>
        <div style={STICKY_HEAD}>
          <div style={{ ...titleSt, fontSize: 30, flex: 1 }}>✎ Sizes and quantities{item ? <span style={{ fontSize: 20, fontWeight: 600, color: "var(--k-ink-3)" }}> · {item}</span> : null}</div>
          <button onClick={onClose} style={{ ...btnGhost, fontSize: 15 }}>Done <Kbd light>Esc</Kbd></button>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", margin: "12px 0", minHeight: 40 }}>
          {lines.length === 0 ? <span style={{ fontSize: 17, color: "var(--k-ink-3)" }}>No sizes yet: tap a size, type how many, then Add.</span> : lines.map(l => (
            <span key={l.size} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 6px 6px 14px", borderRadius: 999, border: "2px solid var(--k-green)", background: "var(--k-tint-green)", fontSize: 18, fontWeight: 800, color: "var(--k-strong)" }}>
              {shortSize(l.size)} × {l.qty}
              <button type="button" aria-label={`Remove ${l.size}`} title={`Remove ${shortSize(l.size)}`} onClick={() => remove(l.size)} style={{ ...btnGhost, padding: "4px 12px", fontSize: 17, fontWeight: 800, borderRadius: 999, borderColor: "var(--k-red)", color: "var(--k-red-ink)" }}>✕</button>
            </span>
          ))}
          {lines.length > 0 && <span style={{ fontSize: 18, fontWeight: 800, color: "var(--k-blue-ink-2)", marginLeft: "auto" }}>{lines.length} {lines.length === 1 ? "size" : "sizes"} · {total} pcs</span>}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))", gap: "8px 28px", alignItems: "start" }}>
          <div>
            {SIZE_GROUPS.map(g => (
              <div key={g.key} style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: "var(--k-ink-3)", marginBottom: 4 }}>{g.label}</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{g.sizes.map(x => tile(`${g.key}-${x}`, x))}</div>
              </div>
            ))}
            {/* A heading of its own, so OSFA does not look like a Ladies size (the co-op, 2 Dec 2026). */}
            <div style={{ fontSize: 14, fontWeight: 700, color: "var(--k-ink-3)", marginBottom: 4 }}>Other</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
              {tile("OSFA", "OSFA")}
              {lines.filter(l => !onTiles(l.size)).map(l => tile(l.size, l.size))}
              <button type="button" onClick={() => { setOther(true); setSize(""); setQty(""); }}
                style={{ ...btnGhost, padding: "8px 12px", fontSize: 16, borderColor: other ? "var(--k-blue-ink)" : "var(--k-rule-3)", background: other ? "var(--k-tint-blue)" : "transparent" }}>Other size</button>
            </div>
            <button type="button" aria-pressed={goalie} onClick={() => {
                // Another size now (A-XL and A-XL Goalie are two): its own quantity, or an empty box (the co-op, 1 Dec 2026).
                const g = !goalie, k = size.trim() ? teamKey(g && !isGoalieSize(size.trim()) ? asGoalie(size.trim()) : size.trim().replace(/\s+goalie$/i, "")) : "";
                const have = k ? lines.find(l => teamKey(l.size) === k) : null;
                setGoalie(g); setQty(have ? String(have.qty) : "");
              }}
              style={{ ...btnGhost, marginTop: 10, padding: "8px 14px", fontSize: 17, fontWeight: 700, borderColor: goalie ? "var(--k-blue-ink)" : "var(--k-rule-3)", background: goalie ? "var(--k-tint-blue)" : "transparent" }}>
              {goalie ? "☑" : "☐"} Goalie <span style={{ fontWeight: 400, fontSize: 14, color: "var(--k-ink-3)" }}>· the size picked is a goalie one (A-XL becomes AG-XL)</span>
            </button>
          </div>
          <div>
            {other ? (
              <>
                <label style={labelSt}>The size, as on the order form</label>
                <input value={size} readOnly placeholder="e.g. JUNIOR" style={inputSt} />
                <ScreenKeys layout="search" onKey={k => setSize(v => typeKey(v, k).toUpperCase())} onEnter={() => setOther(false)} enterLabel="Next" />
              </>
            ) : (
              <>
                <label style={labelSt}>{full ? `How many ${shortSize(full)}?` : "Tap a size first"}</label>
                <input value={qty} readOnly placeholder="0" style={{ ...inputSt, fontSize: 26, fontWeight: 800 }} />
                <ScreenKeys layout="digits" onKey={k => setQty(v => typeKey(v, k).replace(/\D/g, "").replace(/^0+/, "").slice(0, 4))} onEnter={add} enterLabel="Add" />
              </>
            )}
            <button type="button" onClick={add} disabled={!canAdd} style={{ ...bigBtn, marginTop: 10, opacity: canAdd ? 1 : 0.45, cursor: canAdd ? "pointer" : "default" }}>
              {canAdd ? `${had ? "Change" : "Add"} ${shortSize(full)} × ${n}` : "Add"}
            </button>
            {had && <button type="button" onClick={() => remove(full)} style={{ ...btnGhost, marginTop: 8, width: "100%", fontSize: 17, borderColor: "var(--k-red)", color: "var(--k-red-ink)" }}>✕ Remove {shortSize(full)} (× {had.qty})</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

// `initial`: the form as it was when the order was started, given back by "← Back" on the set-out screen (the owner,
// 1 Dec 2026), so nothing has to be typed or picked again. Every start hands the form on as `form`.
// What the order number found (OrderSetupModal's lookup): a card under the order number, or a line saying it is
// being looked up, was not found, or could not be asked. Nothing at all on a server without the lookup.
export function OrderLookupNote({ look, r, usingRoster }) {
  if (!look || look.state === "unavailable") return null;
  const line = (text, color = "var(--k-ink-3)") => <div data-testid="order-lookup" style={{ marginTop: 6, fontSize: 15, color, lineHeight: 1.35 }}>{text}</div>;
  if (look.state === "looking") return line(`⏳ Looking up order ${look.number} in Paragon and on the website…`);
  if (look.state === "none") return line(`Order ${look.number} is not in Paragon or on the website: load its roster file, or type the sizes.`, "var(--k-amber-ink-2)");
  if (look.state === "error" || !r) return line(`Could not look up order ${look.number}${look.note ? `: ${look.note}` : ""}. Load its roster file instead.`, "var(--k-amber-ink-2)");
  const o = r.order || {};
  const sizes = list => list.map(g => `${shortSize(g.size)} × ${g.qty}`).join(" · ");
  const bySize = {};
  for (const x of r.roster || []) bySize[x.size || "?"] = (bySize[x.size || "?"] || 0) + 1;
  const deco = [...new Set((r.decorations || []).map(d => d.words))];
  if (!deco.length) deco.push(...(r.website?.departments || []));   // the website's decoration departments (v1.1) when Paragon gave none
  const colours = webColours(r);
  const total = (r.garments || []).reduce((t, g) => t + g.qty, 0);
  return (
    <div data-testid="order-lookup" style={{ marginTop: 8, padding: "10px 14px", borderRadius: 10, border: "2px solid var(--k-green)", background: "var(--k-tint-green)", fontSize: 15, lineHeight: 1.45, color: "var(--k-strong)" }}>
      <div style={{ fontWeight: 800, fontSize: 16 }}>✓ Order {r.number} found{r.sources?.paragon ? " in Paragon" : ""}{r.sources?.paragon && r.sources?.website ? " and" : ""}{r.sources?.website ? " on the website" : ""}</div>
      {o.customer && <div>Customer: <b>{o.customer}</b>{o.team ? ` · team ${o.team}` : ""}</div>}
      {(o.due || o.type || o.rush) && <div>{o.due ? <>Due <b>{o.due}</b>{o.rush ? <b style={{ color: "var(--k-red)" }}> · RUSH</b> : null}</> : o.rush ? <b style={{ color: "var(--k-red)" }}>RUSH</b> : null}{o.due && o.type ? " · " : ""}{o.type}{o.status && o.status !== "issued" ? ` · ${o.status}` : ""}</div>}
      {total > 0 && <div>Paragon: {total} garments — {sizes(r.garments)}</div>}
      {r.roster?.length > 0 && <div>{usingRoster ? "Roster" : "Website roster"}: {r.roster.length} players — {Object.entries(bySize).map(([s, n]) => `${shortSize(s)} × ${n}`).join(" · ")}</div>}
      {!r.roster?.length && total > 0 && <div>No roster on the website: the sizes and quantities are filled in from Paragon.</div>}
      {deco.length > 0 && <div>Decoration: {deco.join(", ")}</div>}
      {colours && <div>Colours: {colours}</div>}
      {r.website?.repeat && <div>Website: {r.website.repeat}</div>}
      {(r.warnings || []).map((w, i) => <div key={i} style={{ color: "var(--k-amber-ink-2)", fontWeight: 700 }}>⚠ {w}</div>)}
    </div>
  );
}

function OrderSetupModal({ operatorName, role, xlsxReady, onStart, onSignOut, onPrint, onPickUp, onReplay, initial = null, stationLabel = id => String(id || "").replace(/^st-/, "") }) {
  const [showReplay, setShowReplay] = useState(false);   // development and testing only: replay a floor order
  const [order,   setOrder]   = useState(initial?.order ?? "");
  const [notes,   setNotes]   = useState(initial?.notes ?? "");
  const [customer, setCustomer] = useState(initial?.customer ?? "");     // printed on the box's outside label and the supervisor's Letter order summary; empty: the box's team name
  const [customerKeys, setCustomerKeys] = useState(false);   // on-screen keys under the customer while the cursor is in it
  const customerRef = useRef(null);
  const [jerseyType, setJerseyType] = useState(initial?.jerseyType ?? "");
  const [construction, setConstruction] = useState(initial?.construction ?? null);   // how the order is made (construction.js); the PDF or the supervisor's roster fills it
  const [rosterCounts, setRosterCounts] = useState(initial?.inspection ?? null);   // the supervisor's inspection counts for this order, from the roster
  const [stopSign, setStopSign] = useState(initial?.stopSign === true);   // the garments carry the STOP patch below the collar
  const [tacking, setTacking] = useState(initial?.tacking === true);      // stitching round the neck (UAT, 14 Dec 2026)
  const [handTag, setHandTag] = useState(initial?.handTag === true);      // a hand tag on each garment: a tick (UAT, 15 Dec 2026)
  const sortOnly = picked => picked?.noInspection === true;   // the supervisor sent it as "No inspection (sort only)" (note 23)
  const [garment, setGarment] = useState(initial?.garment || DEFAULT_ORDER_GARMENT);   // the outline of "where is the damage"; a roster of known styles picks it
  const garmentByHand = useRef(!!initial?.garment);   // picked on the screen: a roster file chosen later leaves it alone
  // Bins by team, by size, or none — the supervisor's roster brings its own. A new order is by size (floor notes,
  // 7 Dec 2026); a roster sent before then without a choice keeps by team, as it was sent.
  const [binBy, setBinBy] = useState(initial ? (initial.binBy || "team") : "size");
  const [file,    setFile]    = useState(initial?.file || null);
  const [error,   setError]   = useState(null);
  const [loading, setLoading] = useState(false);
  const [showUnfinished, setShowUnfinished] = useState(false);   // the unfinished orders, behind one button (the owner, 19 Nov 2026)
  const [showAssigned, setShowAssigned] = useState(false);       // the orders the supervisor sent, behind the button beside it
  useEffect(() => { if (!showAssigned) return; const h = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setShowAssigned(false); } }; window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true); }, [showAssigned]);
  const [unfinishedCount, setUnfinishedCount] = useState(0);
  useEffect(() => {
    if (!onPickUp) return;
    let on = true;
    const load = async () => {
      const n = await hub.unfinished().then(r => (r.orders || []).filter(e => kindOfEntry(e) === kindOfRole(role)).length).catch(() => null);
      if (on && n !== null) setUnfinishedCount(n);
    };
    load(); const t = setInterval(load, 15000);
    return () => { on = false; clearInterval(t); };
  }, [onPickUp, showUnfinished, role]);
  useEffect(() => { if (!showUnfinished) return; const h = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setShowUnfinished(false); } }; window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true); }, [showUnfinished]);
  const [orderKeys, setOrderKeys] = useState(false);   // on-screen keys under the order number while the cursor is in it: the stations have no keyboard
  const orderRef = useRef(null);
  const [shipKeys, setShipKeys] = useState(false);     // the cursor is in Ships with
  const shipRef = useRef(null);
  // The page keeps its size while typing (the co-op, 30 Nov 2026, as the sign-in page does): with the two columns side
  // by side, the keypad of the box being typed in takes the right column's place (the garment pickers come back with
  // Done); one column (a narrow screen): under its box, as before.
  const gridRef = useRef(null), leftColRef = useRef(null), rightColRef = useRef(null);
  const [sideBySide, setSideBySide] = useState(true);
  useLayoutEffect(() => {
    const g = gridRef.current; if (!g) return;
    const check = () => { const l = leftColRef.current, r = rightColRef.current; if (l && r) setSideBySide(r.offsetTop === l.offsetTop); };
    check();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(check); ro.observe(g);
    return () => ro.disconnect();
  }, []);
  const [hubRosters, setHubRosters] = useState([]);
  const [picked,  setPicked]  = useState(initial?.picked || null);     // a roster the supervisor sent
  const [shipText, setShipText] = useState(initial?.shipText ?? "");     // the orders this one ships with ("264248, 264249"), from the order form
  const fileRef = useRef(null);
  // A non-rostered order (the co-op, 1 Dec 2026): no roster file, the sizes and quantities typed in.
  const [typed, setTyped] = useState(initial?.typed === true);
  const [lines, setLines] = useState(Array.isArray(initial?.lines) ? initial.lines : []);   // [{ size, qty }]; ← Back on the set-out screen gives them back
  const [showSizes, setShowSizes] = useState(false);
  const itemName = garmentShape(garment).label;     // what the garments are, on the count screen and the lists: the garment picked
  const typedTotal = lines.reduce((t, l) => t + l.qty, 0);
  const chooseTyped = on => { typedByHand.current = on; setTyped(on); setError(null); if (on) { setFile(null); setPicked(null); setBinBy("size"); if (!lines.length) setShowSizes(true); } };
  const loadRef = useRef(() => {});   // the roster list refresh, for after a refused start

  // The order looked up as soon as its number is complete (Noam, 2 Dec 2026: "when an order number is entered
  // the details are filled automatically"): Paragon's order and the website's roster (db/lookup.js, on the
  // development and testing servers) fill what is still empty; what the operator chose stays. A roster file or
  // the supervisor's roster always wins over it. `look`: { number, state: looking | found | none | error |
  // unavailable, note }; a server without the lookup (the floor's today) answers 404 and nothing shows.
  const [looked, setLooked] = useState(initial?.looked || null);
  const [look, setLook] = useState(initial?.looked ? { number: initial.looked.number, state: "found" } : null);
  const lookSeq = useRef(0);
  const lookedNumber = useRef(initial?.looked?.number || "");   // the number last found: not asked again
  // What the lookup itself put in each box. Another order number replaces those values (or clears them when it
  // finds nothing); a value the operator changed since is theirs and stays (the mock order of 2 Dec 2026: the
  // customer of the order looked up first stayed on the next one).
  const filled = useRef(initial?.looked ? { ...(initial.filled || {}) } : {});
  // What is on the form right now, for an answer that comes back later (review, 2 Dec 2026): a roster file or the
  // supervisor's roster chosen meanwhile is never replaced by Paragon's sizes, an answer for a number no longer in
  // the box is thrown away, and "No roster" chosen by the operator stays.
  const now$ = useRef({ order, picked, file, typed });
  useEffect(() => { now$.current = { order, picked, file, typed }; });
  const typedByHand = useRef(initial?.typed === true && !initial?.looked);
  const fillFrom = r => {
    const o = r?.order || {}, was = filled.current, now = {};
    const take = (key, setter, value, empty = "") => {
      now[key] = value ?? empty;
      setter(cur => (cur === empty || (typeof cur === "string" && !cur.trim()) || (key in was && cur === was[key]) ? now[key] : cur));
    };
    take("customer", setCustomer, o.customer || "");
    take("jerseyType", setJerseyType, o.garmentType || "");
    take("notes", setNotes, lookupNotes(r));
    take("stopSign", setStopSign, !!o.stopSign, false);
    // How it is made, from Paragon's lines (2 Dec 2026): only while nothing was picked by hand or read off the PDF.
    take("construction", setConstruction, r ? constructionFromParagon(qcInUse(), r) : null, null);
    if (o.garmentKind && !garmentByHand.current) setGarment(orderGarmentOf(o.garmentKind));
    // No roster on the website but Paragon's sizes (a socks order): the order is a typed one, its sizes filled in.
    const lines0 = !r?.roster?.length && r?.garments?.length ? r.garments.map(g => ({ size: g.size, qty: g.qty })) : null;
    const sameLines = l => JSON.stringify(l) === JSON.stringify(was.lines || null);
    const rosterChosen = !!now$.current.file || !!now$.current.picked;
    if (lines0 && !rosterChosen && !typedByHand.current) { setTyped(true); setBinBy("size"); setLines(l => (!l.length || sameLines(l) ? lines0 : l)); now.lines = lines0; }
    else if (!lines0) {
      if (was.lines) { setLines(l => (sameLines(l) ? [] : l)); setTyped(t => (t && was.typed && !typedByHand.current ? false : t)); }
      if (r?.roster?.length && !typedByHand.current) setTyped(false);
    }
    now.typed = !!lines0;
    filled.current = now;
  };
  useEffect(() => {
    const num = order.trim();
    const seq = ++lookSeq.current;   // any change of number (or a roster picked) makes an answer still on its way stale
    if (picked || !/^\d{6,}$/.test(num) || lookedNumber.current === num) return;
    const t = setTimeout(async () => {
      setLook({ number: num, state: "looking" });
      try {
        const r = await hub.orderLookup(num);
        if (seq !== lookSeq.current || now$.current.order.trim() !== num || now$.current.picked) return;
        if (!r.found) { fillFrom(null); lookedNumber.current = ""; setLooked(null); setLook({ number: num, state: r.warnings?.length ? "error" : "none", note: (r.warnings || []).join(" ") }); return; }
        lookedNumber.current = num;
        setLooked(r); setLook({ number: num, state: "found" });
        fillFrom(r);
      } catch (e) {
        if (seq === lookSeq.current) setLook({ number: num, state: e.status === 404 ? "unavailable" : "error", note: e.message });
      }
    }, 450);
    return () => clearTimeout(t);
  }, [order, picked]);
  const lookedNow = looked && looked.number === order.trim() && !picked ? looked : null;

  // Rosters the supervisor has sent to the hub, if a hub is running.
  useEffect(() => {
    let on = true;
    // Only rosters sent to this station, or to any station — checked every few
    // seconds, so an order the supervisor sends while this screen is open appears by itself.
    const mine = stationId();
    const load = () => hub.rosters().then(r => { if (on) setHubRosters(stationList(r.rosters, mine)); }).catch(() => {});   // in queue order, as the supervisor put it (lib/queue.js)
    load();
    const t = setInterval(load, 5000);
    loadRef.current = load;
    return () => { on = false; clearInterval(t); };
  }, []);
  // An order another station is working on is shown, not offered: one station per order.
  const takenElsewhere = r => !!r.takenBy && r.takenBy.station !== stationId();

  // A chosen file is read at once for the order number it may carry, so the
  // field fills itself; the operator can still type over it.
  const handleFile = (e) => {
    const f = e.target.files[0];
    if (f) {
      setFile(f); setPicked(null); setError(null);
      (async () => {
        try {
          const parsed = /\.(xlsx|xls)$/i.test(f.name) ? await parseExcel(f) : parseCSV(await f.text());
          const n = orderNumberOf(parsed);
          if (n) setOrder(o => o.trim() || n);
          const sw = shipWithOf(parsed);
          if (sw.length) setShipText(t => t.trim() || shipNorm(sw.join(", ")));
          const g = rosterGarment(parsed);
          if (!garmentByHand.current) setGarment(g || DEFAULT_ORDER_GARMENT);   // a second file with no known style does not keep the first file's kind
        } catch { /* the Start button reports a bad file */ }
      })();
    }
    e.target.value = "";
  };

  const pickRoster = async (summary) => {
    try {
      const full = await hub.roster(summary.id);
      setPicked(full); setFile(null); setError(null); setShipText(shipNorm((full.shipWith || []).join(", ")));
      setOrder(full.orderNumber || ""); setNotes(full.notes || ""); setCustomer(full.customer || ""); setJerseyType(full.jerseyType || ""); setBinBy(full.binBy || "team"); setConstruction(cleanOrderConstruction(full.construction)); setRosterCounts(orderCounts(full.inspection));
      setGarment(orderGarmentOf(full.garment || rosterGarment(full.rows)));
      setTacking(full.tacking === true); setHandTag(full.handTag === true);
      setStopSign(full.stopSign === true);   // the supervisor's choice on the board (4 Dec 2026); the operator can still change it
    } catch (e) { setError("Could not fetch that roster: " + e.message); }
  };

  const canSupervise = role === "supervisor";
  // One start at a time. Enter in the order field reaches here while the button is greyed, and
  // a second start found the ship-with boxes already taken by the first and replaced its
  // result with none (code review M14). A ref, not state: two presses in one moment both see
  // the old state.
  const starting = useRef(false);
  const handleStart = async () => {
    if (starting.current) return;
    const stop = constructionStop(construction);
    if (stop) { setError(stop); return; }
    if (typed && !picked) {
      if (!order.trim()) { setError("Type the order number: a non-rostered order has no file to take it from."); return; }
      const rows = typedRoster(lines, { item: itemName });
      if (!rows.length) { setError("Type the sizes first: tap Sizes and quantities, a size, how many, then Add."); return; }
      setLoading(true); starting.current = true;
      try {
        const num = order.trim(), shipWith = orderList(shipText).filter(n => n !== num);
        const carried = await takeOpenBoxes({ order: num, shipWith, rows, binBy, station: stationId(), anyBy: true });
        onStart({ roster: rows, orderNumber: num, notes: notes.trim(), customer: customer.trim(), jerseyType: "", construction, stopSign: false, tacking, handTag, garment, binBy, rosterFile: `${itemName}: typed sizes (${rows.length} pcs)`, shipWith, carried, form: { order, notes, customer, jerseyType, construction, stopSign, tacking, handTag, garment, binBy, shipText, typed: true, lines, looked: lookedNow, filled: filled.current } });
      } catch (err) { setError("Could not start the order: " + err.message); setLoading(false); starting.current = false; }
      return;
    }
    // The website's roster, found by the order number (no file chosen, no supervisor's roster).
    if (!file && !picked && lookedNow?.roster?.length) {
      setLoading(true); starting.current = true;
      try {
        const rows = normaliseRosterRows(lookedNow.roster), num = order.trim(), shipWith = orderList(shipText).filter(n => n !== num);
        const carried = await takeOpenBoxes({ order: num, shipWith, rows, binBy, station: stationId() });
        onStart({ roster: rows, orderNumber: num, notes: notes.trim(), customer: customer.trim(), jerseyType, construction, stopSign, tacking, handTag, garment, binBy, rosterFile: `website roster of ${num} (${rows.length} garments)`, shipWith, carried, form: { order, notes, customer, jerseyType, construction, stopSign, tacking, handTag, garment, binBy, shipText, looked: lookedNow, filled: filled.current } });
      } catch (err) { setError("Could not start the order: " + err.message); setLoading(false); starting.current = false; }
      return;
    }
    if (!order.trim() && !picked) { setError("Enter the order number, or use a roster file that has it."); return; }
    if (!file && !picked) { setError(canSupervise ? "Upload a roster file, or pick one the supervisor sent." : "Pick the order the supervisor sent, or load a roster file."); return; }
    setLoading(true); starting.current = true;
    try {
      if (picked) {
        // Take the order on the hub first: if another station got there first, say who, and stop.
        try { await hub.takeRoster(picked.id, { station: stationId(), operator: operatorName }); }
        catch (e) {
          if (e.status === 409) { const t = e.body?.takenBy || {}; setError(`${stationLabel(t.station)} (${t.operator || "someone"}) is already working on order ${picked.orderNumber || ""}. One station works an order — ask the supervisor to release it from the board if that is wrong.`); setPicked(null); setLoading(false); starting.current = false; loadRef.current(); return; }
          /* no hub answer: start anyway, the station still works from the roster it has */
        }
        const rows = normaliseRosterRows(picked.rows), num = order.trim(), shipWith = orderList(shipText).filter(n => n !== num);
        // A non-rostered order typed on the board (4 Dec 2026) may go into a jersey order's open box, as one typed here does.
        const carried = await takeOpenBoxes({ order: num, shipWith, rows, binBy, station: stationId(), anyBy: allBlank(rows) });
        onStart({ roster: rows, orderNumber: num, notes: notes.trim(), customer: customer.trim(), jerseyType, construction, inspection: rosterCounts, stopSign, tacking, handTag, garment, binBy, rosterFile: `${picked.fileName || "roster"} (from ${picked.by || "supervisor"})`, hubRosterId: picked.id, shipWith, carried, noInspection: sortOnly(picked), editAt: picked.edit?.at || 0, form: { order, notes, customer, jerseyType, construction, stopSign, tacking, handTag, garment, binBy, shipText, picked, looked: lookedNow, filled: filled.current } }); return;
      }
      const isExcel = /\.(xlsx|xls)$/i.test(file.name);
      const parsed  = isExcel ? await parseExcel(file) : parseCSV(await file.text());
      if (parsed.length === 0) { setError("No valid rows found. The file needs a header row with name and/or number columns."); setLoading(false); starting.current = false; return; }
      const num = order.trim() || orderNumberOf(parsed) || file.name.replace(/\.[^.]+$/, ""), shipWith = orderList(shipText || shipWithOf(parsed).join(" ")).filter(n => n !== num);
      const carried = await takeOpenBoxes({ order: num, shipWith, rows: parsed, binBy, station: stationId() });
      onStart({ roster: parsed, orderNumber: num, notes: notes.trim(), customer: customer.trim(), jerseyType, construction, stopSign, tacking, handTag, garment, binBy, rosterFile: file.name, shipWith, carried, form: { order, notes, customer, jerseyType, construction, stopSign, tacking, handTag, garment, binBy, shipText, file, looked: lookedNow, filled: filled.current } });
    } catch (err) {
      setError("Failed to parse roster: " + err.message);
      setLoading(false); starting.current = false;
    }
  };
  const onEnter = e => { if (e.key === "Enter") handleStart(); };

  return (
    // The whole width of the screen (the owner, 30 Nov 2026: a narrow column in the middle with empty
    // space on both sides felt congested): the letterhead, the title row, the three order buttons in
    // one row, then two columns, the order on the left and the garment on the right. On a narrow
    // screen the columns stack (auto-fit). The card is centred with margin: auto, not by the
    // backdrop's align-items, so a card taller than the screen scrolls instead of losing its top.
    <div style={{ ...modalBg, alignItems: "flex-start", padding: "16px 0", boxSizing: "border-box" }}>
      <div style={{ ...modalCard, margin: "auto", width: 1360, maxWidth: "96vw", padding: "24px 36px 28px", boxSizing: "border-box" }}>
        <Letterhead line={`${operatorName} · ${cap(role || "")}`} pad={[24, 36]} />
        <div style={{ display: "flex", alignItems: "center", gap: "8px 12px", flexWrap: "wrap", marginBottom: 16 }}>
          <div style={{ ...titleBig, fontSize: 34, flex: 1, whiteSpace: "nowrap" }}>📋 Set up the order</div>
          {onPrint && <button onClick={onPrint} title="Print the labels of an order done before: find it by its number" style={{ ...btnGhost, padding: "8px 16px", fontSize: 16 }}>🖨 Print</button>}
          <button onClick={onSignOut} style={{ ...btnGhost, padding: "8px 16px", fontSize: 16 }}>Sign out</button>
        </div>
        {/* The orders the supervisor sent are behind a button, beside Unfinished orders (the owner,
            19 Nov 2026: they used to fill the top of this screen). Picked, the order takes that
            button's place in the row, with Change to pick another (30 Nov 2026: a bar of its own
            above the columns pushed Start order below a 1080p screen). */}
        <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
          {picked ? (
            <div style={{ flex: 1, minWidth: 0, padding: "5px 6px 5px 14px", borderRadius: 10, border: "2px solid var(--k-green)", background: "var(--k-tint-green)", display: "flex", alignItems: "center", gap: 10, boxSizing: "border-box" }}>
              <div style={{ flex: 1, minWidth: 0, fontSize: 18, fontWeight: 800, color: "var(--k-strong)", lineHeight: 1.2 }}>✓ Order {picked.orderNumber || "—"} <span style={{ fontWeight: 400, color: "var(--k-ink-3)" }}>· {picked.rows.length} garments · from {picked.by || "the supervisor"}</span>{sortOnly(picked) && <span data-testid="setup-sort-only" style={{ marginLeft: 10, color: "var(--k-violet)", fontWeight: 900 }}>· Sort only — no inspection</span>}</div>
              <button onClick={() => setShowAssigned(true)} title="The orders the supervisor sent to this station, or to any station" style={{ ...btnGhost, padding: "6px 14px", fontSize: 15, flexShrink: 0 }}>Change</button>
            </div>
          ) : (
            <button onClick={() => setShowAssigned(true)} title="The orders the supervisor sent to this station, or to any station" style={{ ...btnGhost, flex: 1, padding: "12px 14px", fontSize: 18, fontWeight: 800, borderColor: hubRosters.length ? "var(--k-blue-ink)" : "var(--k-rule-2)", color: hubRosters.length ? "var(--k-blue-ink-2)" : "var(--k-ink-3)" }}>📥 Assigned orders · {hubRosters.length}</button>
          )}
          {onReplay && <button onClick={() => setShowReplay(true)} title="Testing only: run a floor order again through these screens, from what the camera read then" style={{ ...btnGhost, flex: 1, padding: "12px 14px", fontSize: 18, fontWeight: 800, borderColor: "var(--k-purple-2)", borderStyle: "dashed", color: "var(--k-purple-ink)" }}>▶ Replay an order</button>}
          {onPickUp && <button onClick={() => setShowUnfinished(true)} title="Orders put aside with Finish later, and the ones the supervisor gave to this station" style={{ ...btnGhost, flex: 1, padding: "12px 14px", fontSize: 18, fontWeight: 800, borderColor: unfinishedCount ? "var(--k-amber)" : "var(--k-rule-2)", color: unfinishedCount ? "var(--k-amber-ink-2)" : "var(--k-ink-3)" }}>⏸ Unfinished orders · {unfinishedCount}</button>}
        </div>
        {showAssigned && (
          <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 2300, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-blue-ink)", padding: 30, maxWidth: 900, width: "94vw", maxHeight: "94%", overflowY: "auto", boxSizing: "border-box" }}>
              <div style={STICKY_HEAD}>
                <div style={{ ...titleSt, fontSize: 32, flex: 1 }}>📥 Assigned orders</div>
                <button onClick={() => setShowAssigned(false)} style={{ ...btnGhost, fontSize: 15 }}>Close <Kbd light>Esc</Kbd></button>
              </div>
              {hubRosters.length === 0 && (
                <div style={{ marginTop: 16, padding: "18px 16px", borderRadius: 10, border: "1px dashed var(--k-rule-3)", color: "var(--k-ink-2)", fontSize: 19, textAlign: "center", lineHeight: 1.4 }}>
                  No orders sent to you yet. When the supervisor sends one, it shows up here by itself.
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
              {hubRosters.map((r, i) => (
                <button key={r.id} onClick={() => { if (takenElsewhere(r)) return; pickRoster(r); setShowAssigned(false); }} disabled={takenElsewhere(r)}
                  title={takenElsewhere(r) ? `${stationLabel(r.takenBy.station)} is working on this order — one station per order` : undefined}
                  style={{ ...btnGhost, textAlign: "left", padding: "8px 12px", borderColor: picked?.id === r.id ? "var(--k-green)" : "var(--k-rule-2)", color: picked?.id === r.id ? "var(--k-strong)" : "var(--k-ink-3)", background: picked?.id === r.id ? "var(--k-tint-green)" : "transparent", opacity: takenElsewhere(r) ? 0.5 : 1, cursor: takenElsewhere(r) ? "not-allowed" : "pointer" }}>
                  <div style={{ fontSize: 17, fontWeight: 700 }}>Order {r.orderNumber || "—"} <span style={{ fontWeight: 400, color: "var(--k-ink-3)" }}>· {r.rowCount} garments · {r.fileName}{r.jerseyType ? ` · ${jerseyTypeLabel(r.jerseyType)}` : ""}{r.binBy && r.binBy !== "size" ? ` · ${BIN_BY.find(b => b.id === r.binBy)?.label.toLowerCase() || r.binBy}` : ""}</span>{i === 0 && !r.takenBy && <span style={{ fontWeight: 800, color: "var(--k-green-ink)", marginLeft: 8 }}>▶ Next</span>}{r.forStation && !r.takenBy && <span style={{ fontWeight: 700, color: "var(--k-blue-ink)", marginLeft: 8 }}>for this station</span>}{r.noInspection && <span style={{ fontWeight: 900, color: "var(--k-violet)", marginLeft: 8 }}>Sort only — no inspection</span>}</div>
                  <div style={{ fontSize: 14, color: "var(--k-ink-3)" }}>{r.by ? `sent by ${r.by} · ` : ""}{new Date(r.createdAt).toLocaleString()}</div>
                  {r.takenBy && <div style={{ fontSize: 14, fontWeight: 700, color: takenElsewhere(r) ? "var(--k-amber-ink)" : "var(--k-green-ink)" }}>{takenElsewhere(r) ? `⛔ In progress on ${stationLabel(r.takenBy.station)} · ${r.takenBy.operator || "—"} · since ${new Date(r.takenBy.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "↻ Started on this station — pick it to continue"}</div>}
                </button>
              ))}
              </div>
            </div>
          </div>
        )}
        {showReplay && (
          <ReplayFinder stationLabel={stationLabel} onClose={() => setShowReplay(false)}
            onPick={async run => {
              const when = new Date(run.lastSeen || run.firstSeen || Date.now()).toLocaleDateString();
              const rows = normaliseRosterRows(run.rows), binBy = run.binBy || "team", shipWith = run.shipWith || [];
              // A demo order carries its customer, STOP sign and ship-with orders, and takes the boxes those left open, as a start does.
              const carried = shipWith.length ? await takeOpenBoxes({ order: run.order, shipWith, rows, binBy, station: stationId(), anyBy: allBlank(rows) }).catch(() => []) : [];
              if (run.events?.length) onReplay({ name: run.order, events: run.events });   // a demo with no scans (the unrostered one) is counted by hand
              onStart({ roster: rows, orderNumber: run.order, notes: "", customer: run.customer || "", jerseyType: run.jerseyType || "", stopSign: !!run.stopSign, tacking: !!run.tacking, handTag: !!run.handTag, garment: run.garment || rosterGarment(run.rows), binBy, shipWith, carried,
                rosterFile: run.demo ? `demo order ${run.order}: ${run.what}` : `replay of ${run.order} (${stationLabel(run.station)}, ${when})` });
            }} />
        )}
        {showUnfinished && (
          <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 2300, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-amber)", padding: 30, maxWidth: 900, width: "94vw", maxHeight: "94%", overflowY: "auto", boxSizing: "border-box" }}>
              <div style={STICKY_HEAD}>
                <div style={{ ...titleSt, fontSize: 32, flex: 1 }}>⏸ Unfinished orders</div>
                <button onClick={() => setShowUnfinished(false)} style={{ ...btnGhost, fontSize: 15 }}>Close <Kbd light>Esc</Kbd></button>
              </div>
              <div style={{ marginTop: 12 }}><UnfinishedOrders tall role={role} onPickUp={x => Promise.resolve(onPickUp(x)).then(() => setShowUnfinished(false))} stationLabel={stationLabel} /></div>
            </div>
          </div>
        )}
        <div ref={gridRef} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 460px), 1fr))", gap: "4px 44px", alignItems: "start" }}>
        {/* Left: the order (number, customer, ships with, how it is sorted, the roster file). */}
        <div ref={leftColRef} style={{ minWidth: 0 }}>
        <div style={{ marginBottom: 14 }}>
          <label style={labelSt}>Order number</label>
          <input ref={orderRef} value={order} onChange={e => setOrder(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="From the roster file, or tap to type it" onKeyDown={onEnter} style={inputSt}
            onFocus={() => setOrderKeys(true)} onBlur={() => setOrderKeys(false)} />
          {orderKeys && !sideBySide && <ScreenKeys layout="digits" onKey={k => setOrder(v => typeKey(v, k))} onEnter={() => orderRef.current?.blur()} enterLabel="Done" />}   {/* order numbers are digits: a keypad, no letters (the owner, 17 Nov 2026) */}
          {!picked && <OrderLookupNote look={look?.number === order.trim() ? look : null} r={lookedNow} usingRoster={!file && !typed} />}
        </div>
        <div style={{ marginBottom: 14 }}>
          {/* The customer is printed on the box's outside label and the supervisor's Letter order summary (the owner, 25 Nov 2026); the supervisor's roster brings it, the Paragon site will fill it later. Empty: the box's team name. */}
          <label style={labelSt}>Customer <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— on the box's outside label; empty prints the team name{picked?.customer ? <span style={{ color: "var(--k-blue-ink)" }}> · set by the supervisor</span> : null}</span></label>
          <input ref={customerRef} value={customer} onChange={e => setCustomer(e.target.value)} placeholder="Tap to type it" onKeyDown={e => { if (e.key === "Enter") customerRef.current?.blur(); }} style={inputSt}
            onFocus={() => setCustomerKeys(true)} onBlur={() => setCustomerKeys(false)} />
          {customerKeys && !sideBySide && <ScreenKeys layout="search" onKey={k => setCustomer(v => typeKey(v, k))} onEnter={() => customerRef.current?.blur()} enterLabel="Done" />}
        </div>
        <div style={{ marginBottom: 14 }}>
          {/* Orders that ship together share boxes (the owner, 20 Nov 2026): a box that is not full is left open at Finish order for them. */}
          <label style={labelSt}>Ships with <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— the other order numbers on the order form; empty when it ships alone</span></label>
          {/* A number keypad only (the owner, 20 Nov 2026); a comma goes in by itself after every six digits, and "Next number" ends a shorter one. Each number is a chip with an ✕ (25 Nov 2026). */}
          <ShipWithField value={shipText} onChange={setShipText} placeholder="e.g. 264248" keysInline={!sideBySide} onFocusChange={setShipKeys} inputRef={shipRef} />
          {/* "Type its Qnty / Roster" for a ship-with order packed outside Jersey QC went on 16 Dec 2026 (shipments, step 6):
              the Packer packs such an order; the board's Orders tab still types one in afterwards. */}
        </div>
        <div style={{ marginBottom: 14 }}>
          <label style={labelSt}>Boxes — how the order is sorted{picked?.binBy ? <span style={{ color: "var(--k-blue-ink)", fontWeight: 400 }}> · set by the supervisor</span> : null}</label>
          <BinByPicker value={binBy} onChange={setBinBy} />
        </div>
        {/* The roster file and No roster share ONE row (the co-op, 1 Dec 2026: a row of its own for the choice
            made the order screen scroll; plain words, "No roster - type qty for each size"). */}
        <div style={{ marginBottom: 14 }}>
          <label style={labelSt}>{typed && !picked ? <>Sizes and quantities <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— “{itemName}”</span></> : hubRosters.length ? "Or a roster file" : "Roster file"}</label>
          <div style={{ display: "flex", gap: 8 }}>
            {typed && !picked ? (
              <div onClick={() => setShowSizes(true)} data-testid="typed-sizes"
                style={{ flex: 1, minWidth: 0, padding: "10px 12px", borderRadius: 8, border: `1px solid ${lines.length ? "var(--k-green)" : "var(--k-rule-2)"}`, background: "var(--k-field)", color: lines.length ? "var(--k-strong)" : "var(--k-ink-3)", fontSize: 17, cursor: "pointer", display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 20 }}>{lines.length ? "✓" : "✎"}</span>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{lines.length ? `${lines.map(l => `${shortSize(l.size)} × ${l.qty}`).join(" · ")}  —  ${typedTotal} pcs` : "Tap to type the qty for each size"}</span>
              </div>
            ) : (
              <div onClick={() => fileRef.current.click()}
                style={{ flex: 1, minWidth: 0, padding: "10px 12px", borderRadius: 8, border: `1px solid ${file ? "var(--k-green)" : "var(--k-rule-2)"}`, background: "var(--k-field)", color: file ? "var(--k-green)" : "var(--k-ink-3)", fontSize: 17, cursor: "pointer", display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 20 }}>{file ? "✓" : "📂"}</span>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file ? file.name : picked ? `Using the supervisor's roster (${picked.rows.length} garments)` : lookedNow?.roster?.length ? `Using the website's roster (${lookedNow.roster.length} garments) — or choose a file` : `Choose CSV${xlsxReady ? " or Excel" : ""} file`}</span>
              </div>
            )}
            {!picked && (
              <button type="button" onClick={() => chooseTyped(!typed)} aria-pressed={typed}
                style={{ ...btnGhost, flexShrink: 0, padding: "9px 14px", fontSize: 16 }}>
                {typed ? "📂 Roster file instead" : "✎ No roster - type qty for each size"}
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,.tsv,.txt" style={{ display: "none" }} onChange={handleFile} />
        </div>
        {showSizes && <TypedSizesModal lines={lines} item={itemName} onChange={setLines} onClose={() => setShowSizes(false)} />}
        </div>
        {/* Right: the garment (its type, for the flag reasons, and the outline for the damage); while a box on the left
            is being typed in, its keypad instead, so the page keeps its size (the co-op, 30 Nov 2026). */}
        <div ref={rightColRef} style={{ minWidth: 0 }}>
        {sideBySide && (orderKeys || customerKeys || shipKeys) ? (
          <div style={{ marginBottom: 14, maxWidth: orderKeys || shipKeys ? 560 : "none" }}>
            <label style={labelSt}>{orderKeys ? "Typing the order number" : customerKeys ? "Typing the customer" : "Typing the orders it ships with"} <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— Done when it is right; the garment choices come back</span></label>
            {orderKeys && <ScreenKeys layout="digits" onKey={k => setOrder(v => typeKey(v, k))} onEnter={() => orderRef.current?.blur()} enterLabel="Done" />}
            {customerKeys && <ScreenKeys layout="search" onKey={k => setCustomer(v => typeKey(v, k))} onEnter={() => customerRef.current?.blur()} enterLabel="Done" />}
            {shipKeys && <ScreenKeys layout="shipdigits" onKey={k => setShipText(v => shipPress(v, k))} onEnter={() => shipRef.current?.blur()} enterLabel="Done" />}
          </div>
        ) : (<>
        <div style={{ marginBottom: 14 }}>
          {/* No order-notes box here (the owner, 17 Nov 2026): the notes come with the supervisor's roster, when there are any. */}
          <label style={labelSt}>Garment type <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— sets the flag reasons and the reports; Sublimation faults only on Sublimated</span></label>
          <JerseyTypePicker value={jerseyType} onChange={setJerseyType} />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label style={labelSt}>How it is made <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— decides the checks on the green screen; the order form PDF fills it</span></label>
          <ConstructionPicker value={construction} onChange={setConstruction}
            onForm={(f, c) => { if (f.order && !order.trim()) setOrder(f.order); if (f.customer && !customer.trim()) setCustomer(f.customer); const k = c.style && styleKind(c.style); if (k && !garmentByHand.current) setGarment(k); }} />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label style={labelSt}>STOP sign <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— the red STOP patch; the camera says whether it is there</span></label>
          <StopSignPicker value={stopSign} onChange={setStopSign} />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label style={labelSt}>Tacking <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— stitching round the neck; Yes adds a tacking flag under Thread damage</span></label>
          <TackingPicker value={tacking} onChange={setTacking} />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label style={labelSt}>Hand tag <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— Yes adds a Hand tag tick on every garment</span></label>
          <HandTagPicker value={handTag} onChange={setHandTag} />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label style={labelSt}>Garment <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— the outline the operator taps to show where the damage is</span></label>
          <GarmentPicker value={garment} onChange={g => { garmentByHand.current = true; setGarment(g); }} />
        </div>
        </>)}
        </div>
        </div>
        {error && <div style={{ ...errSt, marginTop: 4 }}>{error}</div>}
        <button onClick={handleStart} disabled={loading} style={{ ...bigBtn, marginTop: 6, cursor: loading ? "wait" : "pointer", opacity: loading ? 0.7 : 1 }}>
          {loading ? "Loading…" : "Start order →"}
        </button>
      </div>
    </div>
  );
}

// ── Live camera window on the result screens, so the next jersey can be lined
// up while the green/yellow/red screen is still up. Same stream, second <video>.
function LivePreview({ stream, rotation }) {
  const ref = useRef(null);
  useEffect(() => {
    const v = ref.current; if (!v || !stream) return;
    v.srcObject = stream; v.play().catch(() => {});
    return () => { v.srcObject = null; };
  }, [stream]);
  if (!stream) return null;
  const box = { position: "absolute", bottom: 12, right: 12, width: "clamp(220px, 26vw, 380px)", borderRadius: 10, overflow: "hidden", border: "2px solid rgba(255,255,255,0.35)", background: "#000", boxShadow: "0 8px 24px rgba(0,0,0,0.5)" };
  return (
    <div style={box}>
      <div style={{ aspectRatio: "4 / 3", overflow: "hidden" }}>
        <video ref={ref} autoPlay muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover", transform: `rotate(${rotation || 0}deg)`, display: "block" }} />
      </div>
      <div style={{ position: "absolute", top: 8, left: 10, fontSize: 14, fontWeight: 700, color: "#fff", background: "rgba(0,0,0,0.6)", padding: "4px 10px", borderRadius: 10 }}>● Live — line up the next garment</div>
    </div>
  );
}

// ── The live camera, big, where the damage photo will be (the co-op, 25 Nov 2026) ──
// The FLAGGED screen's framing view: the same stream as the camera panel, as large
// as the room allows, so the operator sees what the photo will show before taking it.
function LiveFrame({ stream, rotation, maxWidth = "100%" }) {
  const ref = useRef(null);
  useEffect(() => {
    const v = ref.current; if (!v || !stream) return;
    v.srcObject = stream; v.play().catch(() => {});
    return () => { v.srcObject = null; };
  }, [stream]);
  return (
    <div style={{ position: "relative", height: "100%", maxWidth, display: "flex", alignItems: "center", justifyContent: "center" }}>
      {/* contain, never cover: the operator must see the whole frame the photo will keep */}
      <video ref={ref} autoPlay muted playsInline style={{ height: "100%", width: "auto", maxWidth: "100%", objectFit: "contain", transform: `rotate(${rotation || 0}deg)`, display: "block", borderRadius: 12, border: "3px solid var(--k-amber)", boxSizing: "border-box", background: "#000" }} />
      <div style={{ position: "absolute", top: 8, left: 10, fontSize: 16, fontWeight: 800, color: "#fff", background: "rgba(0,0,0,0.6)", padding: "4px 12px", borderRadius: 10 }}>● Live</div>
    </div>
  );
}

// ── Manual entry: the camera could not read it, or it is not on the roster ───
function ManualEntryForm({ detected, initial = null, teams, onSubmit, onBack }) {
  const [number, setNumber] = useState(initial?.number ?? detected?.number ?? "");
  const [name,   setName]   = useState(initial?.name ?? detected?.name ?? "");
  const [team,   setTeam]   = useState(initial?.team || "");   // none until the operator picks one: a team narrows the search
  const [error,  setError]  = useState(null);
  const [field,  setField]  = useState("number");   // which field the on-screen keys write into
  const setters = { number: setNumber, name: setName };
  const press = k => setters[field](v => (k === "⌫" ? v.slice(0, -1) : v + k));

  const submit = () => {
    if (!number.trim() && !name.trim()) { setError("Enter at least a number or a name."); return; }
    onSubmit({ number: number.trim(), name: name.trim(), size: "", team: team.trim() });
  };
  const onKey = e => {
    if (e.key === "Enter")  { e.preventDefault(); submit(); }
    if (e.key === "Escape") { e.preventDefault(); onBack(); }
  };
  const fieldSt = { ...inputSt, fontSize: 22, padding: "12px 14px" };

  return (
    <div style={{ width: "100%", maxWidth: 560, padding: "0 24px", boxSizing: "border-box" }}>
      <div style={{ fontSize: 56, textAlign: "center", lineHeight: 1 }}>✍</div>
      <div style={{ fontSize: "clamp(26px, 4vw, 40px)", fontWeight: 900, color: "var(--k-amber)", textAlign: "center", marginBottom: 18 }}>Enter the garment by hand</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 10, marginBottom: 10 }}>
        <div><label style={labelSt}>Number</label><input value={number} onChange={e => setNumber(e.target.value)} onKeyDown={onKey} onFocus={() => setField("number")} autoFocus inputMode="numeric" placeholder="##" style={{ ...fieldSt, borderColor: field === "number" ? "var(--k-amber)" : fieldSt.borderColor }} /></div>
        <div><label style={labelSt}>Name</label><input value={name} onChange={e => setName(e.target.value)} onKeyDown={onKey} onFocus={() => setField("name")} placeholder="as printed" style={{ ...fieldSt, fontFamily: FONT_READ, borderColor: field === "name" ? "var(--k-amber)" : fieldSt.borderColor }} /></div>
      </div>
      {teams.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <label style={labelSt}>Team</label>
          <select value={team} onChange={e => setTeam(e.target.value)} style={{ ...fieldSt, cursor: "pointer" }}>
            <option value="">Any team</option>
            {teams.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      )}
      {error && <div style={errSt}>{error}</div>}
      <ScreenKeys layout={field === "number" ? "digits" : "full"} onKey={press} onEnter={submit} enterLabel="Save" />
      <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 12 }}>
        <button onClick={submit} style={{ ...bigBtn, width: "auto", padding: "14px 30px", background: "var(--k-amber)", color: "var(--k-page)" }}>✓ Save <Kbd>Enter</Kbd></button>
        <button onClick={onBack} style={{ ...btnGhost, fontSize: 18, padding: "14px 22px" }}>← Back <Kbd light>Esc</Kbd></button>
      </div>
    </div>
  );
}

// ── Order view for the supervisor: the roster with every jersey's status, and
// the order's log, read from the hub's day ledger. Works for finished orders
// and for ones still running, without touching the station.
// The photos a flag carries: the scan (what the camera read) and the damage
// photos the operator took after flagging (red frame). Click to enlarge.
// Where the damage was marked (24 Nov 2026), beside a flag's photos on the
// board: the garment small, front and back, the spots numbered, read only; the
// words when the pointer rests on it. Nothing when no spot was marked.
export function FlagMarks({ item, height = 40 }) {
  if (!Array.isArray(item?.spots) || !item.spots.length) return null;
  const words = spotWords(item.garment, item.spots);
  return <div data-flag-marks="" style={{ flexShrink: 0 }}><GarmentMap kind={item.garment} spots={item.spots} height={height} captions={false} title={words ? `Where: ${words}` : "Where the damage was marked"} /></div>;
}
export function PhotoThumbs({ photo, damagePhotos = [], w = 80, h = 60, onOpen, caption = "" }) {
  const set = photoSet(photo, damagePhotos);
  if (!set.pics.length) return null;
  return (
    <div style={{ display: "flex", gap: 4, flexShrink: 0, flexWrap: "wrap" }}>
      {set.pics.map((p, i) => <img key={i} src={p.src} alt="" onClick={() => onOpen({ ...set, index: i, caption })} title={p.damage ? "Damage photo — click to enlarge" : "Click to enlarge"} style={{ width: w, height: h, objectFit: "cover", borderRadius: 4, cursor: "zoom-in", border: p.damage ? "2px solid var(--k-red)" : "1px solid color-mix(in srgb, var(--k-strong) 25%, transparent)" }} />)}
    </div>
  );
}

// A flag's photos, large (the owner, 25 Nov 2026: the supervisor could not see
// a small flaw). The picture is fitted to the screen; the mouse wheel or a
// pinch zooms about the pointer (1x to 6x), dragging moves it, a double click
// toggles fit / 2x, + − Fit and the arrow keys or ‹ › walk the flag's photos.
// Esc, ✕ or a click on the backdrop close it. `photo` is a photoSet() (or a
// single src, as the station's log passes). No library: one transform.
const ZOOM_MAX = 6;
const clampZoom = s => Math.min(ZOOM_MAX, Math.max(1, s));
export function PhotoLightbox({ photo, onClose }) {
  const set = typeof photo === "string" ? photoSet(photo) : photo;
  const pics = set.pics;
  const [idx, setIdx] = useState(Math.min(set.index || 0, Math.max(0, pics.length - 1)));
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });   // scale and the picture's offset from the centre, in px
  const stage = useRef(null);
  const pointers = useRef(new Map());                          // the pointers down, by id
  const drag = useRef({ moved: false, dist: 0, onImg: false });
  const fit = () => setView({ s: 1, x: 0, y: 0 });
  const go = d => { if (pics.length < 2) return; setIdx(i => (i + d + pics.length) % pics.length); fit(); };
  // Zoom by `k` about the point (px, py), given from the stage's centre: the point under the pointer stays under it.
  // From the scale in the state, not the one drawn, so wheel or pinch events that come faster than a render all count.
  const zoomBy = (k, px = 0, py = 0) => setView(v => { const s = clampZoom(v.s * k); if (s === 1) return { s: 1, x: 0, y: 0 }; const f = s / v.s; return { s, x: px - (px - v.x) * f, y: py - (py - v.y) * f }; });
  const centre = (x, y) => { const r = stage.current.getBoundingClientRect(); return [x - r.left - r.width / 2, y - r.top - r.height / 2]; };
  useEffect(() => {
    const h = e => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      else if (e.key === "ArrowLeft")  { e.stopPropagation(); go(-1); }
      else if (e.key === "ArrowRight") { e.stopPropagation(); go(1); }
      else if (e.key === "+" || e.key === "=") { e.stopPropagation(); zoomBy(1.5); }
      else if (e.key === "-") { e.stopPropagation(); zoomBy(1 / 1.5); }
    };
    window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true);
  });
  // The wheel needs a listener that may stop the page scrolling (React's is passive).
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const w = e => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.0015), ...centre(e.clientX, e.clientY)); };
    el.addEventListener("wheel", w, { passive: false }); return () => el.removeEventListener("wheel", w);
  });
  const down = e => { if (e.target.closest("[data-ctl]")) return; e.currentTarget.setPointerCapture?.(e.pointerId); pointers.current.set(e.pointerId, [e.clientX, e.clientY]); drag.current = { moved: false, dist: 0, onImg: e.target.tagName === "IMG" }; };
  const move = e => {
    const p = pointers.current; if (!p.has(e.pointerId)) return;
    const [ox, oy] = p.get(e.pointerId);
    p.set(e.pointerId, [e.clientX, e.clientY]);
    if (p.size === 1) {
      const dx = e.clientX - ox, dy = e.clientY - oy;
      if (Math.abs(dx) + Math.abs(dy) > 2) drag.current.moved = true;
      if (dx || dy) setView(v => v.s > 1 ? { ...v, x: v.x + dx, y: v.y + dy } : v);   // a fitted picture stays fitted
    } else if (p.size === 2) {                                  // a pinch: the distance between the two fingers is the zoom
      const [[ax, ay], [bx, by]] = [...p.values()];
      const after = Math.hypot(ax - bx, ay - by), before = drag.current.dist || after;
      drag.current.dist = after; drag.current.moved = true;
      zoomBy(after / before, ...centre((ax + bx) / 2, (ay + by) / 2));
    }
  };
  const up = e => { pointers.current.delete(e.pointerId); drag.current.dist = 0; };
  const onStageClick = e => { if (e.target.closest("[data-ctl]") || drag.current.onImg) return; if (!drag.current.moved) onClose(); };   // a click on the backdrop closes; one on the picture, or the end of a drag, does not
  const dbl = e => { if (e.target.closest("[data-ctl]")) return; if (view.s > 1) fit(); else zoomBy(2, ...centre(e.clientX, e.clientY)); };
  const pic = pics[idx];
  if (!pic) return null;
  const btn = { background: "rgba(21,29,51,0.92)", color: "#fff", border: "1px solid rgba(255,255,255,0.35)", borderRadius: 10, fontSize: 22, fontWeight: 800, padding: "8px 16px", cursor: "pointer", minWidth: 48 };
  const caption = [pic.damage ? `Damage photo ${pics.slice(0, idx + 1).filter(p => p.damage).length} of ${pics.filter(p => p.damage).length}` : "Scan photo", set.caption].filter(Boolean).join(" · ");
  return (
    <div ref={stage} onClick={onStageClick} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={dbl}
      style={{ position: "fixed", inset: 0, zIndex: 3000, background: "rgba(0,0,0,0.88)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", touchAction: "none", cursor: view.s > 1 ? "grab" : "zoom-out", userSelect: "none" }}>
      <img src={pic.src} alt="Flagged garment" draggable={false} style={{ maxWidth: "92vw", maxHeight: "86vh", borderRadius: 8, boxShadow: "0 12px 48px rgba(0,0,0,0.8)", transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, transformOrigin: "center", cursor: view.s > 1 ? "grab" : "zoom-in" }} />
      <div data-ctl="1" style={{ position: "absolute", top: 12, left: 0, right: 0, display: "flex", justifyContent: "center", alignItems: "center", gap: 10, pointerEvents: "none" }}>
        <div style={{ background: "rgba(0,0,0,0.7)", color: "#fff", padding: "8px 16px", borderRadius: 10, fontSize: 18, fontWeight: 700, maxWidth: "70vw" }}>{caption}{pics.length > 1 ? ` · ${idx + 1}/${pics.length}` : ""}</div>
      </div>
      <div data-ctl="1" style={{ position: "absolute", top: 12, right: 12, display: "flex", gap: 8 }}>
        <button onClick={() => zoomBy(1 / 1.5)} title="Zoom out (-)" style={btn}>−</button>
        <button onClick={() => zoomBy(1.5)} title="Zoom in (+)" style={btn}>+</button>
        <button onClick={fit} title="Fit the screen" style={{ ...btn, fontSize: 16 }}>Fit</button>
        <button onClick={onClose} title="Close (Esc)" style={btn}>✕</button>
      </div>
      {pics.length > 1 && <>
        <button data-ctl="1" onClick={() => go(-1)} title="Previous photo (←)" style={{ ...btn, position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", fontSize: 34, padding: "12px 18px" }}>‹</button>
        <button data-ctl="1" onClick={() => go(1)} title="Next photo (→)" style={{ ...btn, position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", fontSize: 34, padding: "12px 18px" }}>›</button>
      </>}
    </div>
  );
}

// ── Print on Letter (the owner, 30 Nov 2026; A4 until 4 Dec 2026) ─────────────────────────────────────
// The supervisor prints the order summary (with the two lines to sign), the
// Missing list, the DAMAGED list and the extras and duplicates on an office
// printer; the station no longer prints them on labels. The page is built by
// a4Html (src/lib/a4.js) and printed from a hidden frame, so the board itself
// is not what prints.
function printA4Page(html) {
  return new Promise((resolve, reject) => {
    try {
      const f = document.createElement("iframe");
      f.title = "Letter print"; f.setAttribute("aria-hidden", "true"); f.tabIndex = -1;
      Object.assign(f.style, { position: "fixed", left: "-10000px", top: "0", width: "210mm", height: "297mm", border: "0", opacity: "0", pointerEvents: "none" });
      document.body.appendChild(f);
      const doc = f.contentDocument; doc.open(); doc.write(html); doc.close();
      const waits = [...doc.images].filter(i => !i.complete).map(i => new Promise(r => { i.onload = r; i.onerror = r; }));
      Promise.race([Promise.all(waits), new Promise(r => setTimeout(r, 4000))]).then(() => {
        const w = f.contentWindow, gone = () => setTimeout(() => f.remove(), 1000);
        w.addEventListener("afterprint", gone, { once: true });
        w.focus(); w.print();
        setTimeout(() => f.isConnected && f.remove(), 120000);   // a browser that never says afterprint
        resolve();
      });
    } catch (e) { reject(e); }
  });
}
export function A4PrintDialog({ data, onClose, zIndex = 2000 }) {
  const [pick, setPick] = useState(() => new Set(A4_SECTIONS.filter(s => !s.off).map(s => s.id)));   // "Every garment by box" only when ticked (note 24)
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const many = { summary: null, missing: data.missing.length, damaged: data.damaged.length, extras: data.extras.length, jerseys: (data.jerseys || []).reduce((t, g) => t + g.count, 0) };
  const go = () => {
    setBusy(true); setErr("");
    const logoUrl = new URL(akLogo, window.location.href).href;
    printA4Page(a4Html(data, { logoUrl, pick: A4_SECTIONS.map(s => s.id).filter(id => pick.has(id)) }))
      .then(onClose).catch(() => setErr("Could not open the print window. Try again."))
      .finally(() => setBusy(false));
  };
  return (
    <div style={{ position: "fixed", inset: 0, zIndex, background: "var(--k-scrim-lite)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={e => { e.stopPropagation(); onClose(); }}>
      <div onClick={e => e.stopPropagation()} style={{ width: "min(440px, 100%)", background: "var(--k-page)", border: "1px solid var(--k-rule-2)", borderRadius: 12, padding: 20, color: "var(--k-ink-1)" }}>
        <div style={{ fontWeight: 900, fontSize: 18, marginBottom: 4 }}>🖨 Print on Letter · order {data.orderNumber}</div>
        <div style={{ fontSize: 13, color: "var(--k-ink-3)", marginBottom: 14 }}>On the office printer. Each part starts on a new page. A part with nothing in it prints "None."</div>
        {A4_SECTIONS.map(s => (
          <label key={s.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 4px", borderBottom: "1px solid var(--k-rule)", fontSize: 15, cursor: "pointer" }}>
            <input type="checkbox" checked={pick.has(s.id)} onChange={() => setPick(p => { const n = new Set(p); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n; })} style={{ width: 20, height: 20 }} />
            <span style={{ flex: 1, fontWeight: 700 }}>{s.title}</span>
            <span style={{ color: "var(--k-ink-4)", fontSize: 13 }}>{s.id === "summary" ? "with lines to sign" : many[s.id] === 0 ? "none" : `${many[s.id]} ${many[s.id] === 1 ? "garment" : "garments"}`}</span>
          </label>
        ))}
        {err && <div style={{ color: "var(--k-red-ink)", fontSize: 13, marginTop: 10 }}>{err}</div>}
        <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
          <button data-click-only onClick={go} disabled={busy || pick.size === 0} style={{ ...bigBtn, fontSize: 15, padding: 12, flex: 1, opacity: busy || pick.size === 0 ? 0.5 : 1 }}>{busy ? "Opening…" : "🖨 Print"}</button>
          <button onClick={onClose} style={{ ...btnGhost, padding: "10px 16px" }}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// Which record is the order, which events are its, and whether it is finished: src/lib/ledgerview.js.
// The board's Shipment card on an order (Arshil, 16 Dec 2026, step 5 of shipments and a Packer role): the orders that ship
// with it and where each is, the shipment's boxes (closed with their weight, open with who has them, what is in them),
// and, once complete, its "Box N of Y". A shipment the board's outside-order form completed has no station to print its
// labels: the supervisor prints them here, on the station picked under 🖨 Print (Labels print on), once (the hub's claim).
const PATH_WORDS = { inspected: "inspected", counted: "counted", packed: "packed by the Packer", outside: "packed outside Jersey QC" };
export function ShipmentCard({ order }) {
  const [card, setCard] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    const load = () => hub.shipment(String(order)).then(r => { if (on) setCard(r.card || null); }).catch(() => { if (on) setCard(null); });
    load(); const t = setInterval(load, 4000);
    return () => { on = false; clearInterval(t); };
  }, [order]);
  if (!card || (card.orders.length < 2 && !card.boxes.length)) return null;
  const at = (() => { try { return localStorage.getItem("jerseyqc.board.printAt") || STATIONS[0].id; } catch { return STATIONS[0].id; } })();
  const printAll = async () => {
    if (busy) return;
    setBusy(true); setMsg("");
    try {
      await hub.shipLabels(card.id, { station: "board" });
      const boxes = {};
      await Promise.all(card.labels.boxes.map(p => hub.shipBox(card.id, p.n).then(r => { boxes[p.n] = r.box; }).catch(() => {})));
      const orders = card.orders.map(o => o.order);
      const labels = [...shipmentFaces(card.labels, boxes, { me: String(order) }), ...(orders.length > 1 ? shipmentWhereJobs(card.labels, { orders, placeName: stationLabel }) : [])];
      let count = 0, printer = "";
      for (const c of listChunks(labels, 100)) { const r = await hub.printLabels(c, { kind: "binlist", station: at }); count += Number.isFinite(r?.count) ? r.count : c.length; printer = r?.printer || printer; }
      setMsg(`Printed every box's Box N of Y and where each box is: ${count} ${count === 1 ? "label" : "labels"} on ${printer || stationLabel(at)}.`);
    } catch (e) { setMsg(e?.body?.printedBy ? `Printed already at ${stationLabel(e.body.printedBy)}.` : `Did not print: ${e?.message || "no answer from the server"}.`); }
    setBusy(false);
  };
  // Every order finished and boxes still open (the last order was typed in here, or a station let its boxes go): nobody
  // else will close them. "Box done here": its weight if there is a scale, closed on the hub, its packing list printed on
  // the picked station; the last one completes the shipment and its Box N of Y print (simulation of 16 Dec 2026).
  const closeHere = async b => {
    if (busy) return;
    const w = await askText(`Weight of Box ${b.n} in lb (leave it blank with no scale)`, "");
    if (w === null) return;
    setBusy(true); setMsg("");
    try {
      const box = (await hub.shipBox(card.id, b.n)).box;
      const r = await hub.shipBoxDo(card.id, b.n, "close", { station: "board", weight: Number(w) || null });
      if (r?.card) setCard(r.card);
      const rows = (box.items || []).map((it, i) => ({ ...it, _id: `${it.order}|${it.id}|${i}`, scanned: "pass" }));
      const list = packListLabel(rows, { bin: String(b.n), orderNumber: [...new Set(rows.map(x => x.order))].join("+"), by: "team" });
      await hub.printLabels([list], { kind: "binlist", station: at }).catch(() => {});
      setMsg(`Box ${b.n} closed; its packing list printed on ${stationLabel(at)}.`);
      if (r?.completed) { setBusy(false); setCard(r.card); return; }
    } catch (e) { setMsg(`Box ${b.n} was not closed: ${e?.message || "no answer from the server"}.`); }
    setBusy(false);
  };
  const where = b => b.state === "closed" ? `closed${b.closedBy?.station ? ` at ${stationLabel(b.closedBy.station)}` : ""}` : b.holder ? `open at ${stationLabel(b.holder)}` : "open · let go";
  return (
    <div data-testid="board-shipment" style={{ marginTop: 14, padding: "12px 16px", borderRadius: 12, border: "2px solid var(--k-sky)", display: "grid", gap: 6 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "baseline", flexWrap: "wrap" }}>
        <strong style={{ fontSize: 19 }}>🚚 Shipment · {card.orders.length} {card.orders.length === 1 ? "order" : "orders"} · {card.boxes.length} {card.boxes.length === 1 ? "box" : "boxes"}</strong>
        {card.complete
          ? <span style={{ fontWeight: 800, color: "var(--k-green-ink)" }}>Complete · Box N of {card.y}{card.labelsPrinted ? " · labels printed" : " · labels not printed yet"}</span>
          : <span style={{ color: "var(--k-ink-2)" }}>{card.waiting.length ? `Waiting for ${card.waiting.join(", ")}` : card.mustClose?.length ? `Box ${card.mustClose.join(", ")} to close` : ""}</span>}
        {card.stale && !card.complete && <span style={{ color: "var(--k-amber-ink)", fontWeight: 700 }}>Opened again: its labels said "of {card.stale.y}"; they print again when it completes</span>}
      </div>
      {card.orders.map(o => (
        <div key={o.order} data-testid="board-shipment-order" style={{ fontSize: 16 }}>
          {o.state === "finished" ? "✓" : o.state === "running" ? "●" : "○"} <strong>{o.order}</strong>{" "}
          {o.state === "finished" ? "finished" : o.state === "running" ? (o.station ? `on ${stationLabel(o.station)}` : "running") : "not started"}
          {o.path ? <span style={{ color: "var(--k-ink-3)" }}> · {PATH_WORDS[o.path] || o.path}</span> : null}
        </div>
      ))}
      {card.boxes.length > 0 && (
        <table style={{ borderCollapse: "collapse", fontSize: 15, marginTop: 4 }}>
          <tbody>
            {card.boxes.map(b => (
              <tr key={b.n} data-testid="board-shipment-box">
                <td style={{ padding: "3px 10px 3px 0", fontWeight: 800 }}>Box {b.n}{card.complete && card.labels ? ` of ${card.y}` : ""}</td>
                <td style={{ padding: "3px 10px", color: b.state === "open" ? "var(--k-blue-ink)" : "var(--k-ink-2)" }}>{where(b)}</td>
                <td style={{ padding: "3px 10px", color: "var(--k-ink-2)" }}>{(b.parts || []).map(p => `${p.order} · ${p.n}`).join("; ")}</td>
                <td style={{ padding: "3px 0 3px 10px", color: "var(--k-ink-2)" }}>{b.weight !== null ? `${b.weight} lb` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!card.complete && card.mustClose?.length > 0 && (
        <div data-testid="board-shipment-must-close" style={{ padding: "8px 12px", borderRadius: 10, border: "2px solid var(--k-red)", background: "var(--k-tint-red-faint)", display: "grid", gap: 6 }}>
          <strong style={{ color: "var(--k-red-ink)" }}>Every order is finished, and {card.mustClose.map(n => `Box ${n}`).join(", ")} {card.mustClose.length === 1 ? "is" : "are"} still open: close {card.mustClose.length === 1 ? "it" : "them"} (here, or Box done at a station).</strong>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{card.mustClose.map(n => <button key={n} data-click-only data-testid={`board-shipment-close-${n}`} onClick={() => closeHere(card.boxes.find(b => b.n === n))} disabled={busy} style={{ ...btnGhost, fontSize: 15, padding: "6px 12px" }}>Box {n} done here</button>)}</div>
        </div>
      )}
      {card.complete && !card.labelsPrinted && <div><button data-click-only data-testid="board-shipment-print" onClick={printAll} disabled={busy} style={{ ...btnGhost, fontSize: 16, padding: "8px 14px" }}>🖨 Print every box's Box N of Y · on {stationLabel(at)}</button></div>}
      {msg && <div role="status" style={{ fontSize: 15, color: "var(--k-ink-2)" }}>{msg}</div>}
    </div>
  );
}

// "Possible batch problem: Twill peeling ×3 (Navy)" (repeats.js, 11 Dec 2026): the same defect on three or more jerseys
// of an order. A line on the board's order list and order view; no pop-up, sound or notification (the owner, 4 Nov 2026).
function RepeatLines({ repeats, big = false }) {
  if (!repeats?.length) return null;
  return (
    <div data-testid="repeat-lines" style={{ display: "grid", gap: 4, marginTop: 4 }}>
      {repeats.map(g => (
        <div key={`${g.reason}|${g.team}`} style={{ fontSize: big ? 15 : 12, fontWeight: 700, padding: big ? "6px 10px" : "3px 8px", borderRadius: 8, background: "var(--k-tint-amber)", color: "var(--k-amber-ink-2)", justifySelf: "start" }}>{repeatLine(g)}</div>
      ))}
    </div>
  );
}
export function OrderView({ station, order, run = 0, stationLabel, onClose, onDownload, onPhoto = () => {}, date = "", initialTab = "summary", zIndex = 1900 }) {
  const [data, setData] = useState(null);     // { rec, events }
  const [tab,  setTab]  = useState(initialTab || "summary");   // the summary as the operator sees it comes first (the owner, 25 Nov 2026)
  const [err,  setErr]  = useState(null);
  const [a4,   setA4]   = useState(false);   // the Print on Letter dialog
  useEffect(() => {
    let on = true;
    // The run asked for (else the newest, M12) and its events from EVERY day (30 Nov 2026: an order
    // repaired on a later day lost its earlier flags here); the scan journal's reads apart.
    const load = () => hub.orderLedger({ station, order, run, date }).then(l => {
      if (!on) return;
      const { rec, events } = orderOfLedger(l, station, order, run);
      setData({ rec, events: events.filter(notRead), reads: events.filter(isRead) });
    }).catch(() => on && setErr("Could not fetch this order from the hub."));
    load();
    const t = setInterval(load, 5000);   // a running order keeps updating
    return () => { on = false; clearInterval(t); };
  }, [station, order, run, date]);
  useEffect(() => { const h = e => { if (e.key === "Escape") { if (a4) setA4(false); else onClose(); } }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose, a4]);

  const rec = data?.rec, rows = rec?.rows || [];
  const words = countWords(rows);   // an order of garments with no name and no number is counted, not scanned
  const events = useMemo(() => data?.events || [], [data]);
  // The reads never passed, flagged or settled (the scan journal): newest first, with the box to look in.
  const notConf = useMemo(() => readRows(data?.reads || []).filter(r => r.notConfirmed).reverse(), [data]);
  // The Letter pages, from the same record and flag events as the summary; built while the dialog is open.
  const a4Data = useMemo(() => a4 && rec && rec.rows?.length ? a4Sections(packFromRecord({ ...rec, flags: events.filter(e => e.status === "flagged") }), {
    stationLabel, date, finishedAt: orderDone(rec) ? doneAt(rec) : null, firstSeen: rec.firstSeen,
  }) : null, [a4, rec, events, date, stationLabel]);
  // The summary the operator sees (Passed with its box, Failed with its reason, Missing), from the hub's record of the order
  // and its flag events, through the same functions as the station's screen; the rates from the order's events.
  const sumView = useMemo(() => rec && rec.rows?.length ? {
    summary: orderSummary(packFromRecord({ ...rec, flags: events.filter(e => e.status === "flagged") })),
    stats: summarise(events),
  } : null, [rec, events]);
  const c = rec?.counts || {}; const total = c.total ?? rows.length; const done = total - (c.remaining ?? 0);
  const latestByRow = new Map(); [...events].reverse().forEach(e => { if (e.rowId !== undefined && e.rowId !== null) latestByRow.set(e.rowId, e); });
  const label = s => ({ pass: "PASS", flag: "FLAGGED", manual: "BY HAND", missing: "MISSING", short: "SHORT-SHIPPED" }[s] || words.not);
  const colour = s => s === "pass" ? "var(--k-green)" : s === "flag" ? "var(--k-red)" : s === "manual" ? "var(--k-amber-ink)" : s === "missing" || s === "short" ? "var(--k-amber-ink)" : "var(--k-ink-5)";
  const evColour = s => s === "pass" ? "var(--k-green)" : s === "flagged" ? "var(--k-red)" : s === "manual" ? "var(--k-amber-ink)" : s === "undo" ? "var(--k-amber-ink)" : "var(--k-ink-3)";
  const hm = t => t ? new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  const flaggedRows = rows.filter(r => r.scanned === "flag"), byHandRows = rows.filter(r => r.scanned === "manual");
  const offRoster = events.filter(e => e.status === "flagged" && e.offRoster);
  const th = { textAlign: "left", fontSize: 10, color: "var(--k-ink-4)", textTransform: "uppercase", letterSpacing: 0.5, padding: "6px 8px", borderBottom: "1px solid var(--k-rule)", position: "sticky", top: 0, background: "var(--k-page)" };
  const td = { padding: "6px 8px", borderBottom: "1px solid var(--k-card)", fontSize: 13, verticalAlign: "top" };
  return (
    <div style={{ position: "fixed", inset: 0, zIndex, background: "var(--k-scrim-lite)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{ width: "min(1100px, 100%)", height: "min(820px, 100%)", background: "var(--k-page)", border: "1px solid var(--k-rule-2)", borderRadius: 12, display: "flex", flexDirection: "column", overflow: "hidden", color: "var(--k-ink-1)" }}>
        <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--k-rule)", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 900, fontSize: 18 }}>Order {order} <span style={{ fontWeight: 400, color: "var(--k-ink-4)", fontSize: 14 }}>· {stationLabel(station)} · {rec?.operator || "—"}{rec?.jerseyType ? <span style={{ color: "var(--k-blue-ink-2)" }}> · {jerseyTypeLabel(rec.jerseyType)}</span> : null}</span></div>
            <div style={{ fontSize: 12, color: "var(--k-ink-3)", marginTop: 2 }}>
              {rec ? <>{done} / {total} done · {c.pass ?? 0} pass · <span style={{ color: c.flag ? "var(--k-red-ink)" : undefined }}>{c.flag ?? 0} flagged</span> · <span style={{ color: c.manual ? "var(--k-amber-ink-2)" : undefined }}>{c.manual ?? 0} by hand</span>{offRoster.length ? <> · <span style={{ color: "var(--k-red-ink)" }}>{offRoster.length} not on roster</span></> : null}{notConf.length ? <> · <span style={{ color: "var(--k-amber-ink-2)", fontWeight: 700 }}>Not confirmed · {notConf.length}</span></> : null} · started {hm(rec.firstSeen)}{orderDone(rec) ? <> · <span style={{ color: "var(--k-green)", fontWeight: 700 }}>finished {hm(doneAt(rec))}</span>{c.remaining > 0 ? <span style={{ color: "var(--k-amber-ink-2)" }}> with {c.remaining} {words.not}</span> : null}</> : <> · in progress</>}{rec.notes ? <> · notes: <span style={{ color: "var(--k-amber-ink-2)" }}>{rec.notes}</span></> : null}</> : err || "Loading…"}
            </div>
          </div>
          {rows.length > 0 && <button onClick={() => setA4(true)} title="The order summary with lines to sign, the Missing list, the DAMAGED list and the extras and duplicates, on Letter paper (8.5 x 11 in) on the office printer" style={{ ...btnGhost, padding: "6px 12px" }}>🖨 Print on Letter</button>}
          <button onClick={() => onDownload({ station, order, run: rec?.run || run, operator: rec?.operator, date })} style={{ ...btnGhost, padding: "6px 12px", borderColor: "var(--k-green)", color: "var(--k-green-ink)" }}>⬇ Order sheet (Excel)</button>
          {events.some(e => e.status === "flagged") && <button onClick={() => exportDamageReportXLSX(buildDamageRows(events, { stationLabel, typeLabel: jerseyTypeLabel }), { name: order, title: `Damage report — order ${order}` }).catch(e => setErr(e.message))} title="Every flagged garment of this order with its photo" style={{ ...btnGhost, padding: "6px 12px", borderColor: "var(--k-red)", color: "var(--k-red-ink)" }}>⬇ Damage report</button>}
          {notConf.length > 0 && <button onClick={() => exportNotConfirmedXLSX(buildNotConfirmedRows(data?.reads || [], { stationLabel }), { name: order, title: `Not confirmed — order ${order}` }).catch(e => setErr(e.message))} title="Every garment of this order the camera read and nobody passed or flagged, with its picture and the box to look in" style={{ ...btnGhost, padding: "6px 12px", borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)" }}>⬇ Not confirmed</button>}
          <button onClick={onClose} style={{ ...btnGhost, padding: "6px 12px" }}>✕ Close <Kbd light>Esc</Kbd></button>
        </div>
        <div style={{ display: "flex", gap: 0, borderBottom: "1px solid var(--k-rule)", flexShrink: 0 }}>
          {[["summary", "Summary"], ["roster", `Roster (${rows.length})`], ["problems", `Problems (${flaggedRows.length + byHandRows.length + offRoster.length})`], ["reads", `Not confirmed (${notConf.length})`], ["log", `Log (${events.length})`]].map(([id, t]) => (
            <button key={id} onClick={() => setTab(id)} style={{ background: "transparent", border: 0, borderBottom: `2px solid ${tab === id ? "var(--k-blue)" : "transparent"}`, color: tab === id ? "var(--k-blue-ink)" : "var(--k-ink-3)", padding: "10px 18px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{t}</button>
          ))}
        </div>
        <div style={{ flex: 1, overflow: "auto" }}>
          {rec && !rows.length && <div style={{ padding: 24, color: "var(--k-amber-ink-2)" }}>The hub has no garment list for this order — the station reported it before today's update. The station's Export has the sheet; reload the station page so future orders come through.</div>}
          {!rec && !err && <div style={{ padding: 24, color: "var(--k-ink-4)" }}>Loading…</div>}
          {!rec && err && <div style={{ padding: 24, color: "var(--k-red-ink)" }}>{err}</div>}
          {sumView && tab === "summary" && (
            <div style={{ padding: "14px 18px" }}>
              <div style={{ display: "flex" }}><WordsContext.Provider value={words}><SummaryCounts summary={sumView.summary} stats={sumView.stats} /></WordsContext.Provider></div>
              {c.flag > 0 && <div style={{ fontSize: 14, color: "var(--k-red-ink)", marginTop: 4 }}>{c.flag} flagged</div>}
              <RepeatLines repeats={repeatsOfOrder(data?.events || [])} big />
              <ShipmentCard order={order} />
              <WordsContext.Provider value={words}><OrderSummaryBody summary={sumView.summary} bins={(rec.binSummary || []).map(b => { const lo = b.open && (rec.leftOpen || []).find(x => String(x.bin) === String(b.bin)); return lo ? { ...b, leftOpen: lo } : b; })} /></WordsContext.Provider>
            </div>
          )}
          {rec && rows.length > 0 && (tab === "roster" || tab === "problems") && (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Status</th><th style={th}>Name</th><th style={th}>Number</th><th style={th}>Team</th><th style={th}>Size</th><th style={th}>Box</th><th style={th}>What happened</th><th style={th}>Inspector · time</th>{tab === "problems" && <th style={th}>Photo</th>}</tr></thead>
              <tbody>
                {(tab === "roster" ? rows : rows.filter(r => r.scanned === "flag" || r.scanned === "manual")).map((r, i) => {
                  const e = latestByRow.get(r._id);
                  return (
                    <tr key={r._id ?? i} style={{ background: r.scanned === "flag" ? "var(--k-tint-red-faint)" : r.scanned === "manual" ? "var(--k-tint-amber-faint)" : "transparent" }}>
                      <td style={{ ...td, color: colour(r.scanned), fontWeight: 700, whiteSpace: "nowrap" }}>{label(r.scanned)}</td>
                      <td style={{ ...td, fontFamily: FONT_READ }}>{r.name || "—"}</td><td style={{ ...td, fontWeight: 700 }}>{r.number}</td><td style={td}>{r.team || ""}</td><td style={{ ...td, color: "var(--k-amber-ink-2)" }}>{shortSize(r.size) || ""}</td>
                      <td style={{ ...td, color: "var(--k-blue-ink)" }}>{rec.bins && binOfRow(rec.bins, rec.closedBins, r) !== null ? `Box ${binOfRow(rec.bins, rec.closedBins, r)}` : ""}</td>
                      <td style={{ ...td, color: "var(--k-ink-2)" }}>{e?.status === "flagged" && <><RouteTag item={e} /> </>}{e?.reason || ""}{e?.resolution ? <div style={{ color: "var(--k-ink-3)", fontSize: 12 }}>→ {e.resolution}</div> : null}</td>
                      <td style={{ ...td, color: "var(--k-ink-4)", fontSize: 12, whiteSpace: "nowrap" }}>{e ? `${e.operator || ""} · ${String(e.t).slice(11)}` : ""}</td>
                      {tab === "problems" && <td style={td}><div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}><PhotoThumbs damagePhotos={e?.damagePhotos} w={120} h={90} onOpen={onPhoto} caption={photoCaption(r.number, r.name, e?.reason)} />{e?.status === "flagged" && <FlagMarks item={e} />}</div></td>}
                    </tr>
                  );
                })}
                {tab === "problems" && offRoster.map((e, i) => (
                  <tr key={"off" + i} style={{ background: "var(--k-tint-red-faint)" }}>
                    <td style={{ ...td, color: "var(--k-red)", fontWeight: 700, whiteSpace: "nowrap" }}>NOT ON ROSTER</td>
                    <td style={{ ...td, fontFamily: FONT_READ }}>{e.name || "—"}</td><td style={{ ...td, fontWeight: 700 }}>{e.number}</td><td style={td}>{e.team || ""}</td><td style={{ ...td, color: "var(--k-amber-ink-2)" }}>{shortSize(e.size) || ""}</td><td style={td}></td>
                    <td style={{ ...td, color: "var(--k-ink-2)" }}><RouteTag item={e} /> {e.reason}{e.resolution ? <div style={{ color: "var(--k-ink-3)", fontSize: 12 }}>→ {e.resolution}</div> : null}</td>
                    <td style={{ ...td, color: "var(--k-ink-4)", fontSize: 12, whiteSpace: "nowrap" }}>{e.operator || ""} · {String(e.t).slice(11)}</td>
                    <td style={td}><div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}><PhotoThumbs damagePhotos={e.damagePhotos} w={120} h={90} onOpen={onPhoto} caption={photoCaption(e.number, e.name, e.reason)} /><FlagMarks item={e} /></div></td>
                  </tr>
                ))}
                {tab === "problems" && flaggedRows.length + byHandRows.length + offRoster.length === 0 && <tr><td colSpan={9} style={{ ...td, color: "var(--k-green)", padding: 18 }}>No problems on this order — nothing went to the supervisor and nothing was entered by hand.</td></tr>}
              </tbody>
            </table>
          )}
          {rec && tab === "reads" && (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Read at</th><th style={th}>Camera read</th><th style={th}>Screen</th><th style={th}>How it ended</th><th style={th}>Garment it would be</th><th style={th}>Box to look in</th><th style={th}>Inspector</th><th style={th}>Photo</th></tr></thead>
              <tbody>
                {notConf.map((r, i) => (
                  <tr key={r.id ?? i} style={{ background: "var(--k-tint-amber-faint)" }}>
                    <td style={{ ...td, color: "var(--k-ink-4)", whiteSpace: "nowrap" }}>{String(r.t).slice(11)}</td>
                    <td style={{ ...td, fontWeight: 700, fontFamily: FONT_READ }}>{r.read}</td>
                    <td style={td}>{r.screenWords}</td><td style={{ ...td, color: "var(--k-amber-ink-2)" }}>{r.endedWords}</td>
                    <td style={td}>{r.would || r.candidates}</td><td style={{ ...td, color: "var(--k-blue-ink)" }}>{r.box !== null && r.box !== "" ? `Box ${r.box}` : ""}</td>
                    <td style={{ ...td, color: "var(--k-ink-3)" }}>{r.operator}</td>
                    <td style={td}><PhotoThumbs photo={r.photo} w={120} h={90} onOpen={onPhoto} caption={photoCaption(r.number, r.name, `Not confirmed: ${r.endedWords}`)} /></td>
                  </tr>
                ))}
                {notConf.length === 0 && <tr><td colSpan={8} style={{ ...td, color: "var(--k-green)", padding: 18 }}>Every read of this order was passed, flagged or settled.</td></tr>}
              </tbody>
            </table>
          )}
          {rec && tab === "log" && (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Time</th><th style={th}>What</th><th style={th}>Garment</th><th style={th}>Reason / note</th><th style={th}>Resolution</th><th style={th}>Inspector</th></tr></thead>
              <tbody>
                {events.map((e, i) => (
                  <tr key={e.id ?? i}>
                    <td style={{ ...td, color: "var(--k-ink-4)", whiteSpace: "nowrap" }}>{String(e.t).slice(11)}</td>
                    <td style={{ ...td, color: evColour(e.status), fontWeight: 700, textTransform: "uppercase", fontSize: 11 }}>{e.status === "flagged" && e.offRoster ? "not on roster" : e.status === "undo" ? "un-checked" : e.status}</td>
                    <td style={td}>#{e.number}{e.name ? <> · <span style={{ fontFamily: FONT_READ }}>{e.name}</span></> : ""}{e.size ? ` · ${shortSize(e.size)}` : ""}</td>
                    <td style={{ ...td, color: "var(--k-ink-2)" }}>{e.reason}</td><td style={{ ...td, color: "var(--k-ink-3)" }}>{e.resolution}</td><td style={{ ...td, color: "var(--k-ink-3)" }}>{e.operator}</td>
                  </tr>
                ))}
                {events.length === 0 && <tr><td colSpan={6} style={{ ...td, color: "var(--k-ink-4)", padding: 18 }}>No scans recorded for this order on the hub.</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </div>
      {a4Data && <A4PrintDialog data={a4Data} onClose={() => setA4(false)} />}
    </div>
  );
}

// ── Supervisor view: every station live, and rosters to send ─────────────────
// "st-line2" (from ?station=line2) reads as "Line 2"; any other id as itself.

// How an attention item looks on the board: by-hand and missing/short are
// amber questions, a flag is a red stop.
// How much an item weighs: a flag by where it goes (REMAKE over DECORATION and
// STITCHER over CLEANING over DECIDE); by-hand, missing and short are light.
// Open items come before resolved ones, then the heavier, then the newer.
// The board's tag on an open item (REMAKE, STITCHER, SIGN OFF…), filled when it weighs most.
export function RouteTag({ item, size = 10 }) {
  const s = attnSeverity(item);
  const hot = s.weight >= 4;
  return <span title={s.route || ""} style={{ fontSize: size, fontWeight: 800, letterSpacing: 0.5, padding: "1px 6px", borderRadius: 4, background: hot ? s.colour : `color-mix(in srgb, ${s.colour} 13.33%, transparent)`, color: hot ? "var(--k-strong)" : s.colour, border: `1px solid color-mix(in srgb, ${s.colour} 40%, transparent)`, whiteSpace: "nowrap", flexShrink: 0, verticalAlign: "middle" }}>{s.tag}</span>;
}
// A station that has not reported for this long steps back off the cards.
// Someone is "at the board" for this long after the last mouse or key.
// ── The unfinished pile, on the board (23–25; the owner, 19 Nov 2026) ──────
// Every order a station parked with "Finish later": search by order number,
// assign one to a station (it appears on that station's order screen), or
// check off the jerseys still out — ticked ones count as passed, "checked off
// by supervisor", in the order and the reports; with none left the order is
// closed. The whole order is on the server's disk; this lists the small entries.
// `onView(entry)` (UAT, 14 Dec 2026: a supervisor could only send an unfinished order to a station): 👁 View opens the
// order view on it; the entry's `key` is station|order|run, the run of its ledger record.
export function UnfinishedPile({ by, onClose, initialQ = "", onView = null, paused = false }) {
  const [list, setList] = useState(null), [q, setQ] = useState(initialQ), [err, setErr] = useState("");
  const [open, setOpen] = useState(null);           // the entry being checked off
  const [seenAt, setSeenAt] = useState(0);          // when the list was last loaded (how long each order has waited)
  const [ticked, setTicked] = useState(new Set());
  const [confirm, setConfirm] = useState(false);
  const load = useCallback(() => hub.unfinished(q.trim() ? { q: q.trim() } : {}).then(r => { setList(r.orders || []); setSeenAt(Date.now()); setErr(""); }).catch(e => setErr(`The hub did not answer: ${e.message}`)), [q]);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);
  useEffect(() => { const h = e => { if (paused) return; if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } }; window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true); }, [onClose, paused]);   // paused: an order viewed over it has Esc
  const act = p => p.then(load).catch(e => setErr(e.message));
  const entry = (list || []).find(e => e.id === open);
  const statusWord = { flag: "at repair", missing: "missing", short: "short", todo: SCAN_WORDS.not, extra: "extra, not on the order" };
  const jkey = j => (j.rowId !== null && j.rowId !== undefined ? String(j.rowId) : "x" + j.xid);   // a row, or an extra jersey's log entry
  // confirm: "pass" (back and good) or "short" (the order ships without them)
  const checkOff = () => {
    const as = confirm === "short" ? "short" : "pass";
    const all = ticked.size === entry.out.length;
    act(hub.checkOffUnfinished(entry.id, all ? { all: true, by, as } : { ids: [...ticked], by, as }).then(() => { setConfirm(false); setTicked(new Set()); if (all) setOpen(null); }));
  };
  const waited = e => (e.parkedAt && seenAt ? Math.max(0, Math.floor((seenAt - e.parkedAt) / 86400000)) : 0);   // days since it was put aside, as of the last load
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 2100, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-amber)", padding: 30, maxWidth: 1100, width: "96vw", maxHeight: "94%", overflowY: "auto", boxSizing: "border-box" }}>
        <div style={STICKY_HEAD}>
          <div style={{ ...titleSt, fontSize: 32 }}>⏸ Unfinished orders{list ? ` · ${list.length}` : ""}</div>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search order number" style={{ ...inputSt, flex: 1, minWidth: 160, fontSize: 16 }} />
          <button onClick={onClose} style={{ ...btnGhost, fontSize: 15 }}>Close <Kbd light>Esc</Kbd></button>
        </div>
        {err && <div style={{ ...errSt, marginTop: 10 }}>{err}</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}>
          {list === null && <div style={{ color: "var(--k-ink-3)" }}>Loading…</div>}
          {list && !list.length && <div style={{ color: "var(--k-ink-3b)", fontSize: 16, padding: 8 }}>{q.trim() ? "No unfinished order with that number." : "No unfinished orders."}</div>}
          {(list || []).map(e => (
            <div key={e.id} style={{ borderRadius: 12, border: `2px solid ${open === e.id ? "var(--k-amber)" : "var(--k-rule-2)"}`, background: "var(--k-field)", padding: "12px 16px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div style={{ fontSize: 22, fontWeight: 900 }}>Order {e.order}</div>
                <div style={{ fontSize: 15, color: "var(--k-ink-2)", flex: 1, minWidth: 220 }}>
                  {e.done}/{e.total} done{e.flagged ? <> · <span style={{ color: "var(--k-red-ink)" }}>{e.flagged} flagged</span></> : null}{e.missing ? <> · <span style={{ color: "var(--k-amber-ink)" }}>{e.missing} missing</span></> : null}{e.toScan ? <> · {e.toScan} {countWords(e.out).not}</> : null}
                  <div style={{ fontSize: 13, color: "var(--k-ink-3)" }}><span style={{ fontWeight: 800, color: waited(e) >= 5 ? "var(--k-red-ink)" : waited(e) >= 2 ? "var(--k-amber-ink)" : "var(--k-ink-3)" }}>{waited(e) ? `waiting ${waited(e)} day${waited(e) === 1 ? "" : "s"}` : "put aside today"}</span> · put aside on {stationLabel(e.station)} by {e.operator || "—"} · {new Date(e.parkedAt).toLocaleDateString()}{e.assignedTo ? <span style={{ color: "var(--k-blue-ink)", fontWeight: 700 }}> · assigned to {stationLabel(e.assignedTo)}</span> : null}{e.openOn ? <span style={{ color: "var(--k-green-ink)", fontWeight: 700 }}> · open on {stationLabel(e.openOn.station)} now <button onClick={() => act(hub.releaseUnfinished(e.id))} title="Free it, so another station can open it" style={{ ...btnGhost, fontSize: 12, padding: "1px 8px", marginLeft: 4 }}>Free it</button></span> : null}{e.checkedOff?.length ? ` · ${e.checkedOff.length} checked off` : ""}</div>
                </div>
                <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {STATIONS.map(s => (
                    <button key={s.id} onClick={() => act(e.assignedTo === "st-" + s.id ? hub.releaseUnfinished(e.id) : hub.assignUnfinished(e.id, "st-" + s.id, by))} title={e.assignedTo === "st-" + s.id ? "Take it back from this station" : `Send it to ${s.label}: it shows on that station's order screen`}
                      style={{ ...btnGhost, fontSize: 14, padding: "6px 10px", borderColor: e.assignedTo === "st-" + s.id ? "var(--k-blue-ink)" : "var(--k-rule-2)", color: e.assignedTo === "st-" + s.id ? "var(--k-strong)" : "var(--k-ink-3)", background: e.assignedTo === "st-" + s.id ? "var(--k-tint-blue)" : "transparent" }}>
                      → {s.label}
                    </button>
                  ))}
                  {onView && <button data-testid={`pile-view-${e.order}`} onClick={() => { const [station, , run] = String(e.key || "").split("|"); onView({ station: station || e.station, order: e.order, run: Number(run) || e.run || 0 }); }} title="See the order: its garments, flags, boxes and log" style={{ ...btnGhost, fontSize: 14, padding: "6px 12px", borderColor: "var(--k-blue)", color: "var(--k-blue-ink)" }}>👁 View</button>}
                  <button disabled={!!e.openOn && open !== e.id} onClick={() => { setOpen(o => (o === e.id ? null : e.id)); setTicked(new Set()); setConfirm(false); }} title={e.openOn ? `Open on ${stationLabel(e.openOn.station)} now: Free it first (the station may be passing these garments)` : "Settle the garments still out: back and good, or ship short"} style={{ ...btnGhost, fontSize: 14, padding: "6px 12px", borderColor: "var(--k-green)", color: "var(--k-green-ink-2)", opacity: e.openOn && open !== e.id ? 0.4 : 1 }}>{open === e.id ? "▲ Close" : "✓ Settle"}</button>
                </span>
              </div>
              {open === e.id && entry && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 15, color: "var(--k-ink-2)", marginBottom: 8 }}>Tick garments, then: <strong>Back and good</strong> — they count as passed ("checked off by supervisor"). <strong>Ship short</strong> — the order goes without them. An extra garment (not on the order) is closed either way. When none is left the order is closed.</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 6 }}>
                    {entry.out.map(j => (
                      <label key={jkey(j)} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 8, background: ticked.has(jkey(j)) ? "var(--k-tint-green)" : "var(--k-page)", border: `1px solid ${ticked.has(jkey(j)) ? "var(--k-green)" : "var(--k-rule)"}`, cursor: "pointer" }}>
                        <input type="checkbox" checked={ticked.has(jkey(j))} onChange={() => setTicked(t => { const n = new Set(t); if (n.has(jkey(j))) n.delete(jkey(j)); else n.add(jkey(j)); return n; })} style={{ width: 20, height: 20 }} />
                        <strong style={{ fontFamily: FONT_DISPLAY, fontSize: 20 }}>#{j.number || "—"}</strong>
                        {j.name && <span style={{ fontFamily: FONT_READ }}>{j.name}</span>}
                        {j.size && <span style={{ color: "var(--k-green-ink)", fontWeight: 700 }}>{shortSize(j.size)}</span>}
                        {j.team && <span style={{ color: "var(--k-ink-3)" }}>{j.team}</span>}
                        <span style={{ marginLeft: "auto", fontSize: 12, color: j.status === "flag" ? "var(--k-red-ink)" : j.status === "todo" ? "var(--k-ink-3)" : j.status === "extra" ? "var(--k-pink-ink)" : "var(--k-amber-ink)" }}>{(j.status === "todo" ? countWords([j]).not : statusWord[j.status]) || j.status}{j.reason ? `: ${j.reason}` : ""}</span>
                      </label>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" }}>
                    <button onClick={() => setTicked(t => (t.size === entry.out.length ? new Set() : new Set(entry.out.map(jkey))))} style={{ ...btnGhost, fontSize: 15 }}>{ticked.size === entry.out.length ? "Untick all" : "Tick all"}</button>
                    {!confirm && <button disabled={!ticked.size} onClick={() => setConfirm("pass")} style={{ ...btnPri, fontSize: 16, padding: "10px 18px", background: "var(--k-green)", color: "var(--k-page)", opacity: ticked.size ? 1 : 0.4 }}>✓ Back and good · {ticked.size}</button>}
                    {!confirm && <button disabled={!ticked.size} onClick={() => setConfirm("short")} style={{ ...btnGhost, fontSize: 16, padding: "10px 18px", borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)", opacity: ticked.size ? 1 : 0.4 }}>📦 Ship short · {ticked.size}</button>}
                    {confirm && (
                      <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <span style={{ fontSize: 16, fontWeight: 800 }}>{confirm === "short" ? "Ship the order without" : "Check off"} {ticked.size} of {entry.out.length}{ticked.size === entry.out.length ? " and close the order" : ""}?</span>
                        <button onClick={checkOff} style={{ ...btnPri, fontSize: 16, padding: "10px 18px", background: "var(--k-green)", color: "var(--k-page)" }}>✓ Yes</button>
                        <button onClick={() => setConfirm(false)} style={{ ...btnGhost, fontSize: 15 }}>Cancel</button>
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// The supervisor board: a card per station (live), the items that need the
// supervisor, rosters to send, the orders of a chosen day with their sheets,
// and the unfinished pile. A supervisor's sign-in is this and
// nothing else.
function SupervisorPanel({ operatorName, onSignOut, onHelp }) {
  const [showPile, setShowPile] = useState(false);   // the unfinished orders
  const [pileCount, setPileCount] = useState(0);
  useEffect(() => { let on = true; const load = () => hub.unfinished().then(r => { if (on) setPileCount((r.orders || []).length); }).catch(() => {}); load(); const t = setInterval(load, 15000); return () => { on = false; clearInterval(t); }; }, []);
  const [data,    setData]    = useState(() => ({ stations: [], now: Date.now() }));
  const [rosters, setRosters] = useState([]);
  const [orders,  setOrders]  = useState([]);     // every order any station worked on the chosen day (from the hub's ledger)
  const [openOrder, setOpenOrder] = useState(null);   // { station, order } shown in the order view
  // Looking back: "" is today; a date is a past day the hub still keeps (90
  // days; photos on the newest 14). The orders list, the order view, the day
  // sheet and the damage report all follow it. The station cards are always now.
  const [day,  setDay]  = useState("");
  const [days, setDays] = useState([]);
  // A range of days instead of one ({ from, to }, both included): the orders of every day in it,
  // from the hub's slim ledger (no rosters). Each order keeps its own day, so Open order and the
  // order sheet fetch that day.
  const [range, setRange] = useState(null);
  const [pickMode, setPickMode] = useState("");   // "" | "date" | "range": the date fields are showing
  const [pickFrom, setPickFrom] = useState(""), [pickTo, setPickTo] = useState("");
  useEffect(() => {
    // `on`: an answer for a day (or range) no longer picked is dropped. A slow answer for the day picked
    // before used to land after the new day's and replace its orders (code review, low finding).
    let on = true;
    const load = range
      ? () => hub.ledgerRange(range.from, range.to).then(r => {
          if (!on) return;
          const all = {};
          (r.days || []).forEach(d => (d.orders || []).forEach(o => { const k = `${o.station}|${o.order}|${o.run || 0}`; if (!all[k] || (o.lastSeen || 0) >= (all[k].lastSeen || 0)) all[k] = { ...o, date: d.date }; }));
          setOrders(Object.values(all)); if (r.known) setDays(r.known);
        }).catch(() => {})
      : () => hub.ledger(day).then(l => { if (!on) return; setOrders((l.orders || []).map(o => ({ ...o, date: day }))); setDays(l.days || []); }).catch(() => {});
    load();
    const t = setInterval(load, 20000);
    return () => { on = false; clearInterval(t); };
  }, [day, range]);
  const [fullScreen, setFullScreen] = useState(() => !!document.fullscreenElement);
  useEffect(() => { const h = () => setFullScreen(!!document.fullscreenElement); document.addEventListener("fullscreenchange", h); return () => document.removeEventListener("fullscreenchange", h); }, []);
  const toggleFull = toggleFullKept;   // remembered: the next tap puts full screen back after a print or a file chooser (fullscreen.js)
  // The same QC Results workbook the station exports, built from what the hub holds.
  // `o.date`: the day the order view or the orders list is showing ("" = today), never the
  // board's own day when the order came from a range of days (code review M11).
  // The order's events from every day it ran (30 Nov 2026), newest first as a station's log is,
  // and its reads (the Scans sheet and the Summary's Not confirmed block).
  const downloadOrderSheet = (o) => hub.orderLedger({ station: o.station, order: o.order, run: o.run || 0, date: o.date ?? day }).then(l => {
    const got = orderOfLedger(l, o.station, o.order, o.run || 0);
    const rec = got.rec || o;
    const rows = rec.rows || [];
    if (!rows.length) { setMsg(`The hub has no garment list for order ${o.order} on ${stationLabel(o.station)} — that station last reported before today's update, or the order was done before it. Press Export on the station for its sheet; reload the station page so future orders come through.`); return; }
    const log = eventsAsLog(got.events);   // status included: the Summary sheet counts by it (M10); the reads are left out
    exportRosterXLSX(rows, log, { orderNumber: rec.order, operatorName: rec.operator, notes: rec.notes || "", jerseyType: jerseyTypeLabel(rec.jerseyType), idleSpells: rec.idle?.spells || [], awaySpells: rec.away?.spells || [], bins: rec.binSummary || [], categoryOf: reasonCategory, reads: got.events.filter(isRead) }, displayColumns(rows), row => binOfRow(rec.bins, rec.closedBins, row));
  }).catch(() => setMsg("Could not fetch that order from the hub."));
  const [order,   setOrder]   = useState("");
  const [notes,   setNotes]   = useState("");
  const [customer, setCustomer] = useState("");   // printed on the box's outside label and the supervisor's Letter order summary
  const [jerseyType, setJerseyType] = useState("");
  const [construction, setConstruction] = useState(null);   // how the order is made: the order form PDF fills it (construction.js)
  const [counts, setCounts] = useState({});                  // this order's inspection counts (empty: the floor's, from the admin panel)
  const [garment, setGarment] = useState(DEFAULT_ORDER_GARMENT);   // the outline of "where is the damage" at the station
  const garmentByHand = useRef(false);   // picked on the form: a roster file chosen later leaves it alone
  const [binBy,   setBinBy]   = useState("size");   // how the station sorts the order: a bin per team, per size, or none (by size unless chosen: floor notes, 7 Dec 2026)
  const [file,    setFile]    = useState(null);
  const [target,  setTarget]  = useState("");     // station id to send the roster to; "" = any station may take it
  const [shipText, setShipText] = useState("");   // the orders it ships with, from the order form
  const [msg,     setMsg]     = useState(null);
  const [bigPhoto, setBigPhoto] = useState(null); // a flag photo shown large
  const [hubDown, setHubDown] = useState(null);   // when the hub stopped answering, or null
  const [helpCalls, setHelpCalls] = useState({ calls: [], skew: 0 });   // stations calling the supervisor from Help; skew: the hub's clock minus this PC's
  const fileRef = useRef(null);

  const refresh = useCallback(() => {
    hub.stations().then(d => {
      setData(d); setHubDown(null);
    }).catch(() => setHubDown(t => t || Date.now()));
    hub.rosters().then(r => setRosters(r.rosters || [])).catch(() => {});
    hub.helpCalls().then(r => setHelpCalls({ calls: r.calls || [], skew: (r.now || Date.now()) - Date.now() })).catch(() => {});
  }, []);
  // Stations calling the supervisor from Help (the owner, 1 Dec 2026): a red strip above the cards, the card in red,
  // and a tone (three rising notes) when a call comes in and every minute until someone taps On my way. The board
  // is otherwise silent (4 Nov 2026); a call is the one sound it makes, by the owner's decision of 1 Dec 2026.
  const calls = helpCalls.calls;
  const callOf = id => calls.find(c => c.station === id) || null;
  const callMin = c => Math.max(0, Math.round((Date.now() + helpCalls.skew - c.at) / 60000));
  const toned = useRef({});
  useEffect(() => {
    const now = Date.now(); let ring = false;
    for (const c of calls) {
      if (c.coming) continue;
      const last = toned.current[c.station] || 0;
      if (now - last >= 60000) { toned.current[c.station] = now; ring = true; }
    }
    for (const k of Object.keys(toned.current)) if (!calls.some(c => c.station === k && !c.coming)) delete toned.current[k];
    if (ring) playTone("call");
  }, [calls]);
  const answerCall = (c, coming) => (coming ? hub.helpComing(c.station, operatorName) : hub.endHelpCall(c.station, "done")).then(refresh).catch(() => setMsg("Could not update the hub."));
  const markCarriedDone = (stationIdValue, key) => hub.clearCarried(stationIdValue, key).then(refresh).catch(() => setMsg("Could not update the hub."));
  const removeStation = async s => { if (await askConfirm(`Remove ${stationLabel(s.id)} · ${s.operatorName || "—"} from the board? It comes back by itself if that station reports again.`)) hub.removeStation(s.id).then(refresh).catch(() => setMsg("Could not update the hub.")); };
  useEffect(() => { refresh(); const t = setInterval(refresh, 4000); return () => clearInterval(t); }, [refresh]);

  // One send at a time: a double click sent the roster twice and every station was offered it twice (code review M14).
  const sending = useRef(false);
  const send = async () => {
    if (sending.current) return;
    if (!order.trim()) { setMsg("Type the order number first — stations list rosters by it."); return; }
    if (!file) { setMsg("Choose a roster file first."); return; }
    const stop = constructionStop(construction);
    if (stop) { setMsg(stop); return; }
    sending.current = true;
    try {
      const isExcel = /\.(xlsx|xls)$/i.test(file.name);
      const rows = isExcel ? await parseExcel(file) : parseCSV(await file.text());
      if (!rows.length) { setMsg("No valid rows in that file."); return; }
      await hub.sendRoster({ orderNumber: order.trim(), notes: notes.trim(), customer: customer.trim(), jerseyType, construction, inspection: orderCounts(counts), garment, binBy, fileName: file.name, rows, by: operatorName, forStation: target, shipWith: orderList(shipText || shipWithOf(rows).join(" ")).filter(n => n !== order.trim()) });
      const to = target ? `${stationLabel(target)} only` : "every station";
      setMsg(`Sent ${file.name} — ${rows.length} garments for order ${order.trim()} to ${to}. It shows on the order screen there.`);
      setFile(null); setOrder(""); setNotes(""); setCustomer(""); setJerseyType(""); setConstruction(null); setCounts({}); setGarment(DEFAULT_ORDER_GARMENT); garmentByHand.current = false; setBinBy("size"); setShipText(""); refresh();
    } catch (e) { setMsg("Could not send: " + e.message); }
    finally { sending.current = false; }
  };

  const age = s => Math.round((data.now - s.updatedAt) / 1000);
  const openOn = s => (s.attention || []).filter(a => !a.resolution).length + (s.carried || []).length;
  // Stations gone for hours (a test PC, a station shut down for the day) step
  // back into one quiet strip, so the live ones stand out and their old open
  // items do not count against the day.
  const parked = data.stations.filter(s => age(s) * 1000 > GONE_MS);
  const active = data.stations.filter(s => age(s) * 1000 <= GONE_MS);
  const openCount = active.reduce((n, s) => n + openOn(s), 0);
  const parkedOpen = parked.reduce((n, s) => n + openOn(s), 0);
  const pct = s => s.counts?.total ? Math.round(((s.counts.total - s.counts.remaining) / s.counts.total) * 100) : 0;
  const todayStr   = data.today || new Date().toLocaleDateString("en-CA");
  const todayTotal = data.stations.reduce((n, s) => n + (s.day?.date === todayStr ? s.day.done : 0), 0);
  const liveCount  = active.filter(s => age(s) <= 30 && !s.signedOut).length;   // a station signed out is not live (M8)
  const fmtMin = m => m == null ? "—" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
  const byName = (a, b) => stationLabel(a.id).localeCompare(stationLabel(b.id), undefined, { numeric: true });

  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-page)", zIndex: 1800, display: "flex", flexDirection: "column", color: "var(--k-ink-1)", fontFamily: FONT_UI }}>
      <div style={{ background: "var(--k-card)", borderBottom: "1px solid var(--k-rule)", padding: "10px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
        <div><div style={{ display: "flex", alignItems: "center", gap: 12, fontWeight: 800, fontSize: 15 }}><BrandMark height={26} /> <span style={{ fontWeight: 700 }}>Supervisor · stations</span> {calls.length > 0 && <Pill alert color="var(--k-red)">🙋 {calls.length} calling</Pill>} {openCount > 0 && <Pill color="var(--k-red)">{openCount} need you</Pill>}</div><div style={{ fontSize: 13, color: "var(--k-ink-3)" }}><strong style={{ color: "var(--k-ink-1)", fontSize: 15 }}>{todayTotal}</strong> {todayTotal === 1 ? "garment" : "garments"} today · {liveCount} of {active.length} {active.length === 1 ? "station" : "stations"} live{parked.length ? ` · ${parked.length} not reporting` : ""}</div></div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button onClick={() => setShowPile(true)} title="Orders parked with Finish later: search, assign to a station, check off" style={{ ...btnGhost, padding: "6px 12px", borderColor: pileCount ? "var(--k-amber)" : "var(--k-rule-2)", color: pileCount ? "var(--k-amber-ink-2)" : "var(--k-blue)" }}>⏸ Unfinished · {pileCount}</button>
          <button onClick={toggleFull} title={fullScreen ? "Leave full screen (Esc also works)" : "Full screen: hides the browser's tabs and address bar (F11 does the same)"} style={{ ...btnGhost, padding: "6px 12px" }}>{fullScreen ? "⛶ Exit" : "⛶ Full screen"}</button>
          {onHelp && <button onClick={onHelp} title="Help: the board, sending rosters, reports, the Unfinished pile" data-testid="help-board" style={{ ...btnGhost, padding: "6px 14px", fontWeight: 800 }}>❓ Help</button>}
          <button onClick={onSignOut} title="End your shift on this PC" style={{ ...btnGhost, padding: "6px 14px" }}>Sign out</button>
        </div>
      </div>
      {showPile && <UnfinishedPile by={operatorName} onClose={() => setShowPile(false)} />}
      {hubDown && (
        <div style={{ background: "var(--k-red)", color: "var(--k-on-red)", padding: "10px 16px", fontSize: 14, fontWeight: 700, display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          <span>⚠ The hub stopped answering at {new Date(hubDown).toLocaleTimeString()} — nothing below is live. Stations keep scanning on their own. Is the server window still open on the host PC?</span>
          <button onClick={refresh} style={{ ...btnGhost, padding: "4px 10px", color: "var(--k-on-red)", borderColor: "var(--k-on-red)" }}>Retry</button>
        </div>
      )}
      {calls.map(c => (
        <div key={c.station} data-testid="help-call" style={{ background: c.coming ? "var(--k-tint-amber)" : "var(--k-red)", color: c.coming ? "var(--k-amber-ink-3)" : "var(--k-on-red)", borderBottom: "1px solid var(--k-rule)", padding: "10px 16px", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", flexShrink: 0 }}>
          <span style={{ fontSize: 19, fontWeight: 900 }}>🙋 {stationLabel(c.station)} needs help</span>
          <span style={{ fontSize: 14 }}>{c.operator || "—"}{c.screen ? ` · on the ${c.screen}` : ""}{c.topic ? ` · reading "${c.topic}"` : ""}{c.order ? ` · order ${c.order}` : ""} · {callMin(c) < 1 ? "just now" : `${callMin(c)} min ago`}{c.coming ? ` · ${c.coming.by || "someone"} is on the way` : ""}</span>
          <span style={{ flex: 1 }} />
          {!c.coming && <button onClick={() => answerCall(c, true)} title="Tell the station someone is coming; the tone stops" style={{ ...btnSm, background: "var(--k-card)", color: "var(--k-blue-ink-2)", border: "2px solid var(--k-card)" }}>On my way</button>}
          <button onClick={() => answerCall(c, false)} title="The problem is sorted: the call is taken off the board and the station" style={{ ...btnSm, background: "transparent", color: "inherit", border: "2px solid currentColor" }}>Done</button>
        </div>
      ))}
      {openOrder && <OrderView station={openOrder.station} order={openOrder.order} run={openOrder.run || 0} date={openOrder.date ?? day} stationLabel={stationLabel} onClose={() => setOpenOrder(null)} onDownload={downloadOrderSheet} onPhoto={setBigPhoto} />}
      {bigPhoto && <PhotoLightbox photo={bigPhoto} onClose={() => setBigPhoto(null)} />}
      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gridAutoRows: "max-content", gap: 12, alignContent: "start" }}>{/* max-content rows: the station cards were squeezed to a strip to fit the orders list (27 in board, 19 Nov 2026) */}
          {data.stations.length === 0 && <div style={{ color: "var(--k-ink-4)", padding: 24 }}>No station has reported yet. A station appears here within a few seconds of starting an order.</div>}
          {(orders.length > 0 || days.length > 1 || day || range) && (
            <div style={{ gridColumn: "1 / -1", order: 99, marginTop: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
                <div style={{ fontWeight: 800, fontSize: 14 }}>Orders {range ? `${range.from} to ${range.to}` : day ? `on ${day}` : "today"} ({orders.length})</div>
                <select value={range ? "__range" : pickMode === "date" ? "__date" : day} title="Look back at a day the hub still keeps (90 days; photos on the newest 14), a date you pick, or a range of dates"
                  onChange={e => { const v = e.target.value; if (v === "__date") { setPickMode("date"); setPickFrom(day || todayStr); } else if (v === "__range") { setPickMode("range"); setPickFrom(range?.from || todayStr); setPickTo(range?.to || todayStr); } else { setPickMode(""); setRange(null); setDay(v); } }}
                  style={{ ...inputSt, width: "auto", fontSize: 12, padding: "3px 8px" }}>
                  <option value="">Today</option>
                  {days.filter(d => d !== todayStr).slice().reverse().map(d => <option key={d} value={d}>{d}</option>)}
                  <option value="__date">Pick a date</option>
                  <option value="__range">A range of dates</option>
                </select>
                {pickMode === "date" && (
                  <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                    <input type="date" value={pickFrom} max={todayStr} onChange={e => setPickFrom(e.target.value)} style={{ ...inputSt, width: "auto", fontSize: 12, padding: "3px 8px" }} />
                    <button onClick={() => { if (pickFrom) { setRange(null); setDay(pickFrom === todayStr ? "" : pickFrom); setPickMode(""); } }} style={{ ...btnPri, padding: "3px 12px", fontSize: 12 }}>Show</button>
                  </span>
                )}
                {pickMode === "range" && (
                  <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                    <input type="date" value={pickFrom} max={todayStr} onChange={e => setPickFrom(e.target.value)} style={{ ...inputSt, width: "auto", fontSize: 12, padding: "3px 8px" }} />
                    <span style={{ fontSize: 12, color: "var(--k-ink-3)" }}>to</span>
                    <input type="date" value={pickTo} max={todayStr} onChange={e => setPickTo(e.target.value)} style={{ ...inputSt, width: "auto", fontSize: 12, padding: "3px 8px" }} />
                    <button onClick={() => { if (pickFrom && pickTo) { const [a, b] = pickFrom <= pickTo ? [pickFrom, pickTo] : [pickTo, pickFrom]; setRange({ from: a, to: b }); setPickMode(""); } }} style={{ ...btnPri, padding: "3px 12px", fontSize: 12 }}>Show</button>
                  </span>
                )}
                {(day || range) && <button onClick={() => { setDay(""); setRange(null); setPickMode(""); }} style={{ ...btnGhost, padding: "3px 10px", fontSize: 12 }}>Back to today</button>}
              </div>
              {orders.length === 0 && <div style={{ color: "var(--k-ink-4)", fontSize: 13, padding: "6px 0 10px" }}>No orders on this day.</div>}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {orders.slice().sort((a, b) => ((orderDone(a) ? 1 : 0) - (orderDone(b) ? 1 : 0)) || ((b.lastSeen || 0) - (a.lastSeen || 0))).map(o => {   /* in progress first, then the newest */
                  const c = o.counts || {}; const total = c.total ?? 0; const done = total - (c.remaining ?? 0); const finished = orderDone(o);
                  const hm = t => t ? new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
                  return (
                    <div key={`${o.station}|${o.order}|${o.run || 0}`} style={{ ...card, padding: "8px 12px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 700 }}>Order {o.order} <span style={{ fontWeight: 400, color: "var(--k-ink-4)" }}>· {stationLabel(o.station)} · {o.operator || "—"}</span></div>
                        <div style={{ fontSize: 11, color: "var(--k-ink-3)" }}>
                          <strong style={{ color: "var(--k-ink-1)" }}>{done} / {total}</strong> done
                          {c.flag > 0 && <span style={{ color: "var(--k-red-ink)" }}> · {c.flag} flagged</span>}
                          {c.manual > 0 && <span style={{ color: "var(--k-amber-ink-2)" }}> · {c.manual} by hand</span>}
                          {" · "}{finished ? <span style={{ color: "var(--k-green)", fontWeight: 700 }}>finished {hm(doneAt(o))}{c.remaining > 0 ? ` · ${c.remaining} ${countWords(o.rows).not}` : ""}</span> : `in progress · started ${hm(o.firstSeen)}`}
                        </div>
                        <RepeatLines repeats={o.repeats} />
                      </div>
                      <button onClick={() => setOpenOrder({ station: o.station, order: o.order, run: o.run || 0, date: o.date })} title="Open this order: roster with statuses, problems, and the log" style={{ ...btnGhost, padding: "4px 10px", fontSize: 12, borderColor: "var(--k-blue-ink)", color: "var(--k-blue-ink-2)" }}>Open order</button>
                      <button onClick={() => downloadOrderSheet(o)} title="The QC Results workbook for this order: every garment with its status, reason, resolution, inspector and time" style={{ ...btnGhost, padding: "4px 10px", fontSize: 12, borderColor: "var(--k-green)", color: "var(--k-green-ink)" }}>⬇ Order sheet</button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {parked.length > 0 && (
            <div style={{ gridColumn: "1 / -1", order: 98, marginTop: 8, ...card, padding: "8px 12px", opacity: 0.75 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--k-ink-3)" }}>Not reporting for over {Math.round(GONE_MS / 3600000)} hours ({parked.length}) — stepped back so the live stations stand out{parkedOpen > 0 ? `; ${parkedOpen} old open ${parkedOpen === 1 ? "item" : "items"} on them` : ""}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                {parked.slice().sort(byName).map(s => (
                  <span key={s.id} style={{ fontSize: 12, color: "var(--k-ink-2)", display: "inline-flex", gap: 8, alignItems: "center", padding: "3px 4px 3px 10px", border: "1px solid var(--k-rule-2)", borderRadius: 6 }}>
                    {stationLabel(s.id)} · {s.operatorName || "—"} · order {s.orderNumber || "—"} · last seen {fmtMin(Math.round(age(s) / 60))} ago{openOn(s) > 0 && <span style={{ color: "var(--k-red-ink)" }}>· {openOn(s)} open</span>}
                    <button onClick={() => setOpenOrder({ station: s.id, order: s.orderNumber, run: s.orderRun || 0 })} disabled={!s.orderNumber} title="Open its last order" style={{ ...btnGhost, padding: "2px 8px", fontSize: 11, opacity: s.orderNumber ? 1 : 0.4 }}>Open</button>
                    <button onClick={() => removeStation(s)} title="Take it off the board" style={{ ...btnGhost, padding: "2px 8px", fontSize: 11 }}>Remove</button>
                  </span>
                ))}
              </div>
            </div>
          )}
          {active.slice().sort(byName).map(s => {   /* a fixed order: cards must not jump as reports arrive */
            const stale = age(s) > 30, call = callOf(s.id);
            return (
              <div key={s.id} id={"card-" + s.id} style={{ ...card, padding: 14, border: call ? "3px solid var(--k-red)" : `1px solid ${stale ? "var(--k-rule-2)" : s.counts?.flag ? "var(--k-red)" : "var(--k-rule)"}`, opacity: stale && !call ? 0.6 : 1 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <div style={{ fontWeight: 800, fontSize: 17 }}><span style={{ color: "var(--k-blue-ink)" }}>{stationLabel(s.id)}</span> · {s.operatorName || "—"}</div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    {call && <Pill alert color="var(--k-red)">🙋 {call.coming ? "help on the way" : "needs help"} · {callMin(call)} min</Pill>}
                    <div style={{ fontSize: 11, color: s.signedOut ? "var(--k-ink-3)" : stale ? "var(--k-red-ink)" : "var(--k-green)" }}>{s.signedOut ? `signed out ${new Date(s.signedOut.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : stale ? `last seen ${fmtMin(Math.round(age(s) / 60))} ago` : "● live"}</div>
                    {(stale || orderDone(s)) && (
                      <button onClick={() => removeStation(s)}
                        title="Take this card off the board" style={{ ...btnGhost, padding: "5px 12px", fontSize: 14 }}>Remove</button>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 13, color: "var(--k-ink-3)", marginTop: 2, display: "flex", alignItems: "center", gap: 10 }}>
                  <span>Order <strong style={{ color: "var(--k-ink-1)" }}>{s.orderNumber || "—"}</strong></span>
                  {s.counts?.total > 0 && !stale && (
                    <button onClick={async () => { const n = await askText(`Order number for ${stationLabel(s.id)} · ${s.operatorName || "—"}:`, /^\d+$/.test(s.orderNumber || "") ? s.orderNumber : "", { inputMode: "numeric" }); if (n && n.trim()) hub.setOrder(s.id, { orderNumber: n.trim(), by: operatorName }).then(() => { setMsg(`${stationLabel(s.id)} takes order number ${n.trim()} on its next report.`); refresh(); }).catch(() => setMsg("Could not update the hub.")); }}
                      title="Give the order running on this station its number (only the supervisor can)" style={{ ...btnGhost, padding: "5px 12px", fontSize: 14 }}>{s.orderNumber && s.setOrder ? `→ ${s.setOrder.orderNumber}…` : "Set number"}</button>
                  )}
                  {s.orderNumber && s.counts?.total > 0 && (
                    <button onClick={() => setOpenOrder({ station: s.id, order: s.orderNumber, run: s.orderRun || 0 })} title="Open this order: every garment with its status, what was flagged and why, and the log" style={{ ...btnGhost, padding: "5px 12px", fontSize: 14, borderColor: "var(--k-blue-ink)", color: "var(--k-blue-ink-2)" }}>Open order</button>
                  )}
                </div>
                <div style={{ height: 8, background: "var(--k-field)", borderRadius: 4, marginTop: 10, overflow: "hidden" }}><div style={{ height: "100%", width: `${pct(s)}%`, background: orderDone(s) ? "var(--k-green)" : "var(--k-blue)" }} /></div>
                <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
                  {s.counts?.total > 0
                    ? <div style={{ fontSize: 26, fontWeight: 900, lineHeight: 1, marginRight: 6 }}>{(s.counts?.total ?? 0) - (s.counts?.remaining ?? 0)}<span style={{ fontSize: 14, color: "var(--k-ink-4)", fontWeight: 600 }}> / {s.counts?.total ?? 0}</span></div>
                    : <div style={{ fontSize: 15, fontWeight: 700, color: "var(--k-blue-ink)", marginRight: 6 }}>Waiting for an order</div>}
                  <Pill color="var(--k-green)">{s.counts?.pass ?? 0} pass</Pill>
                  {s.counts?.flag > 0 && <Pill color="var(--k-red)">{s.counts.flag} flagged</Pill>}
                  {s.counts?.manual > 0 && <Pill color="var(--k-amber)">{s.counts.manual} by hand</Pill>}
                  {(s.counts?.missing > 0 || s.counts?.short > 0) && <Pill color="var(--k-amber)">{(s.counts.missing || 0) + (s.counts.short || 0)} missing/short</Pill>}
                  {/* Reads never passed or flagged (the scan journal, 30 Nov 2026): the order view's Not confirmed tab has each with its picture and box */}
                  {s.counts?.notConfirmed > 0 && <Pill color="var(--k-amber)" onClick={s.orderNumber ? () => setOpenOrder({ station: s.id, order: s.orderNumber, run: s.orderRun || 0 }) : undefined} title={`Read by the camera and never passed or flagged:\n${(s.notConfirmed || []).slice(0, 8).map(n => `${n.time.slice(11, 16)} ${n.read}${n.box !== null && n.box !== undefined ? " · Box " + n.box : ""}`).join("\n")}`}>Not confirmed · {s.counts.notConfirmed}</Pill>}
                </div>
                <div style={{ fontSize: 12, color: "var(--k-ink-3)", marginTop: 8 }}>
                  <strong style={{ color: "var(--k-ink-1)" }}>{s.day?.date === todayStr ? s.day.done : 0}</strong> today
                  {!(s.counts?.total > 0)
                    ? " · signed in, no order yet — send one with the form"
                    : orderDone(s)
                    ? <> · <span style={{ color: "var(--k-green)", fontWeight: 700 }}>order done</span></>
                    : stale ? " · pace unknown — not reporting"
                      : s.rate ? <> · <strong style={{ color: "var(--k-ink-1)" }}>{Math.round(s.rate)}</strong>/h · about {fmtMin(s.etaMin)} left</>
                        : " · pace shows after a few minutes"}
                </div>
                {s.lastScan && <div style={{ fontSize: 11, color: "var(--k-ink-4)", marginTop: 4 }}>Now at: {lastPassedText(s)} · {s.lastScan.time.slice(11)}</div>}
                {s.shift?.date === todayStr && <div data-testid="board-shift" title={`A shift is ${SHIFT_MIN} min with two paid 10-min breaks. The station times its day in the background; operators do not see it.`} style={{ fontSize: 12, color: "var(--k-ink-3)", marginTop: 4 }}>
                  ⏱ Today <strong style={{ color: "var(--k-ink-1)" }}>{fmtMin(s.shift.worked)}</strong> working · breaks <strong style={{ color: s.shift.breaks > (s.shift.allowedBreaks ?? 20) ? "var(--k-red-ink)" : "var(--k-ink-1)" }}>{fmtMin(s.shift.breaks)}</strong>{s.shift.lunch ? <> · lunch <strong style={{ color: s.shift.lunch > (s.shift.allowedLunch ?? 30) ? "var(--k-red-ink)" : "var(--k-ink-1)" }}>{fmtMin(s.shift.lunch)}</strong></> : null} · idle {fmtMin(s.shift.idle)}
                </div>}
                {s.attention?.length > 0 && (
                  <div style={{ marginTop: 10, borderTop: "1px solid var(--k-rule)", paddingTop: 8 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: "var(--k-red-ink)", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>Needs you ({s.attention.filter(a => !a.resolution).length || s.attention.length})</div>{/* open items; with none open (all accepted or fixed at the station) the number of items shown (review, 25 Nov 2026) */}
                    {s.attention.length > 3 && <div style={{ fontSize: 11, color: "var(--k-ink-4)", marginBottom: 3 }}>the three that weigh most — the rest are in the order</div>}
                    {s.attention.slice().sort(bySeverity).slice(0, 3).map((a, i) => (
                      <div key={i} style={{ fontSize: 12, marginBottom: 3, display: "flex", gap: 8, alignItems: "flex-start" }}>
                        <PhotoThumbs photo={a.photo} damagePhotos={a.damagePhotos} w={56} h={42} onOpen={setBigPhoto} caption={[a.jersey, a.reason].filter(Boolean).join(" · ")} />
                        {a.status === "flagged" && <FlagMarks item={a} height={36} />}
                        <div>
                          <RouteTag item={a} /> <span style={{ color: attnColour(a.status), fontWeight: 700 }}>{attnIcon(a.status)} {a.jersey}</span>
                          <span style={{ color: "var(--k-ink-3)" }}> — {a.reason}{a.resolution ? ` → ${a.resolution}` : ""}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {s.carried?.length > 0 && (
                  <div style={{ marginTop: 10, borderTop: "1px solid var(--k-rule)", paddingTop: 8 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: "var(--k-amber-ink)", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>Still open from earlier orders ({s.carried.length})</div>
                    <div style={{ maxHeight: 220, overflowY: "auto" }}>{/* up to 50: they scroll in the card, so one station does not stretch the whole row */}
                    {s.carried.map(c => (
                      <div key={c.key} style={{ fontSize: 12, marginBottom: 4, display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                        <span><span style={{ color: attnColour(c.status), fontWeight: 700 }}>{attnIcon(c.status)} {c.jersey}</span><span style={{ color: "var(--k-ink-3)" }}> — order {c.order} · {c.reason}</span></span>
                        <button onClick={() => markCarriedDone(s.id, c.key)} title="Dealt with — remove from this list" style={{ ...btnGhost, padding: "5px 12px", fontSize: 14, flexShrink: 0 }}>Done</button>
                      </div>
                    ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div style={{ width: 340, flexShrink: 0, borderLeft: "1px solid var(--k-rule)", padding: 14, overflowY: "auto" }}>
          <button onClick={() => hub.ledger(day).then(l => exportDaySheetXLSX(l, stationLabel, undefined, { categoryOf: reasonCategory })).catch(() => setMsg("Could not fetch the day's scans from the hub."))}
            title="One Excel file for the whole day, every station: garments per hour, time per garment, flag rate, each operator, defects by category, every scan" style={{ ...bigBtn, fontSize: 14, marginBottom: 8, background: "var(--k-green)", color: "var(--k-page)" }}>⬇ Day sheet (Excel) — {day ? day : `${todayTotal} ${todayTotal === 1 ? "garment" : "garments"} so far`}</button>
          <button onClick={() => hub.ledger(day).then(l => exportDamageReportXLSX(buildDamageRows(l.events || [], { stationLabel, typeLabel: jerseyTypeLabel }), { name: "day_" + (l.date || ""), title: `Damage report — ${l.date || "today"}, every station` })).catch(e => setMsg(e.message || "Could not fetch the day's flags from the hub."))}
            title="Every flagged garment of the day, every station, with its photo (photos are kept 14 days)" style={{ ...bigBtn, fontSize: 13, marginBottom: 8, background: "transparent", border: "1px solid var(--k-red)", color: "var(--k-red-ink)" }}>⬇ Damage report (Excel, with photos){day ? ` — ${day}` : ""}</button>
          <button onClick={() => hub.ledger(day).then(l => exportNotConfirmedXLSX(buildNotConfirmedRows(l.events || [], { stationLabel }), { name: "day_" + (l.date || ""), title: `Not confirmed — ${l.date || "today"}, every station` })).catch(e => setMsg(e.message || "Could not fetch the day's reads from the hub."))}
            title="Every garment the camera read today and nobody passed or flagged, every station, with its picture and the box to look in" style={{ ...bigBtn, fontSize: 13, marginBottom: 16, background: "transparent", border: "1px solid var(--k-amber)", color: "var(--k-amber-ink-2)" }}>⬇ Not confirmed (Excel, with photos){day ? ` — ${day}` : ""}</button>
          <CompareDays days={days} stationLabel={stationLabel} onProblem={setMsg} />
          <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>Send a roster</div>
          <div style={{ marginBottom: 10 }}>
            <label style={labelSt}>Send to</label>
            <select value={target} onChange={e => setTarget(e.target.value)} style={{ ...inputSt, fontSize: 13 }}>
              <option value="">Any station — first to take it</option>
              {data.stations.slice().sort((a, b) => stationLabel(a.id).localeCompare(stationLabel(b.id), undefined, { numeric: true })).map(s => (
                <option key={s.id} value={s.id}>{stationLabel(s.id)} · {s.operatorName || "—"}{age(s) > 30 ? " (not reporting)" : !(s.counts?.total > 0) ? " (waiting for an order)" : ` (on order ${s.orderNumber || "—"})`}</option>
              ))}
            </select>
            {data.stations.length === 0 && <div style={{ fontSize: 11, color: "var(--k-ink-4)", marginTop: 4 }}>Stations appear here once they have signed in and started once today.</div>}
          </div>
          <div style={{ marginBottom: 10 }}><label style={labelSt}>Order number</label><input value={order} onChange={e => setOrder(e.target.value)} placeholder="e.g. 25" style={inputSt} /></div>
          <div style={{ marginBottom: 10 }}><label style={labelSt}>Ships with <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— other order numbers on the order form; their boxes are filled together</span></label><ShipWithField value={shipText} onChange={setShipText} placeholder="e.g. 264248 (read from the file when it says)" /></div>
          <div style={{ marginBottom: 10 }}><label style={labelSt}>Customer <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— on the box's outside label and the supervisor's Letter summary; empty prints the team name</span></label><input value={customer} onChange={e => setCustomer(e.target.value)} placeholder="e.g. Source for Sports" style={inputSt} /></div>
          <div style={{ marginBottom: 10 }}><label style={labelSt}>Order notes</label><textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="remarks from the order paper" style={{ ...inputSt, resize: "vertical", fontSize: 13 }} /></div>
          <div style={{ marginBottom: 10 }}><label style={labelSt}>Garment type <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— sets the station's flag reasons; Sublimation faults only on Sublimated</span></label><JerseyTypePicker value={jerseyType} onChange={setJerseyType} /></div>
          <div style={{ marginBottom: 10 }}><label style={labelSt}>Garment <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— the outline the station marks the damage on</span></label><GarmentPicker value={garment} onChange={g => { garmentByHand.current = true; setGarment(g); }} /></div>
          <div style={{ marginBottom: 10 }}><label style={labelSt}>Inspection for this order <span style={{ color: "var(--k-ink-3b)", fontWeight: 400 }}>— empty: the floor's counts; an important order can get more</span></label><OrderCountsPicker value={counts} onChange={setCounts} /></div>
          <div style={{ marginBottom: 10 }}><label style={labelSt}>Boxes — how the station sorts it</label><BinByPicker value={binBy} onChange={setBinBy} /></div>
          <div style={{ marginBottom: 12 }}>
            <label style={labelSt}>Roster file</label>
            <div onClick={() => fileRef.current.click()} style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${file ? "var(--k-green)" : "var(--k-rule-2)"}`, background: "var(--k-field)", color: file ? "var(--k-green)" : "var(--k-ink-4)", fontSize: 13, cursor: "pointer" }}>{file ? "✓ " + file.name : "📂 Choose CSV or Excel"}</div>
            <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,.tsv,.txt" style={{ display: "none" }} onChange={e => {
              const f = e.target.files[0];
              if (f) {
                setFile(f);
                (async () => { try { const rows = /\.(xlsx|xls)$/i.test(f.name) ? await parseExcel(f) : parseCSV(await f.text()); const n = orderNumberOf(rows), sw = shipWithOf(rows), g = rosterGarment(rows); if (n) setOrder(o => o.trim() || n); if (sw.length) setShipText(t => t.trim() || shipNorm(sw.join(", "))); if (!garmentByHand.current) setGarment(g || DEFAULT_ORDER_GARMENT); } catch { /* Send reports a bad file */ } })();
              }
              e.target.value = "";
            }} />
          </div>
          <button onClick={send} style={{ ...bigBtn, fontSize: 14 }}>Send to stations</button>
          {msg && <div style={{ fontSize: 12, color: "var(--k-ink-3)", marginTop: 10 }}>{msg}</div>}
          <div style={{ fontWeight: 800, fontSize: 13, margin: "22px 0 8px" }}>Rosters sent ({rosters.length}) <span style={{ fontWeight: 400, color: "var(--k-ink-4)" }}>· one station per order; a finished order leaves this list</span></div>
          {rosters.map(r => (
            <div key={r.id} style={{ ...card, padding: "8px 10px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 17, fontWeight: 700 }}>Order {r.orderNumber || "—"} <span style={{ fontWeight: 400, color: "var(--k-ink-3)" }}>· {r.rowCount}</span>{r.takenBy ? <span style={{ fontWeight: 600, color: "var(--k-green-ink)", marginLeft: 6 }}>· on {stationLabel(r.takenBy.station)} · {r.takenBy.operator || "—"}</span> : r.forStation ? <span style={{ fontWeight: 600, color: "var(--k-blue-ink)", marginLeft: 6 }}>→ {stationLabel(r.forStation)}</span> : <span style={{ fontWeight: 400, color: "var(--k-ink-4)", marginLeft: 6 }}>· waiting · any station</span>}</div>
                <div style={{ fontSize: 11, color: "var(--k-ink-4)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.fileName} · sent {new Date(r.createdAt).toLocaleTimeString()}{r.takenBy ? ` · started ${new Date(r.takenBy.at).toLocaleTimeString()}` : ""}</div>
              </div>
              <span style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                {r.takenBy && <button onClick={() => hub.releaseRoster(r.id).then(refresh).catch(() => {})} title="Let another station take this order (the station that has it keeps working until it finishes)" style={{ ...btnGhost, padding: "2px 8px", fontSize: 11, borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)" }}>Release</button>}
                <button onClick={() => hub.removeRoster(r.id).then(refresh).catch(() => {})} style={{ ...btnGhost, padding: "2px 8px", fontSize: 11 }}>Remove</button>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Scan overlay ──────────────────────────────────────────────────────────────
// Every screen is a list of options: the Confirm key selects the highlighted
// one, the Navigate key (or ↑↓) moves the highlight. The first option is always
// the safe default, so the Select key pressed again and again keeps the rhythm and a bad photo can always be
// retried without writing a record.

// Two columns, filled row by row, when there are
// more than three rows; the list uses the whole panel and scrolls only when
// both columns are full. The rows run in likelihood order reading left to
// right, top to bottom, and Down follows that reading order (9 Nov 2026).
function twoColumns(n) {
  return n > 3
    ? { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, alignItems: "stretch" }   // row by row: 1st and 2nd across the top, 3rd and 4th under them. The two tiles of a row are the same height: a one-line tile beside a two-line one used to leave a gap under it (17 Nov 2026)
    : { display: "flex", flexDirection: "column", gap: 8 };
}
// The arrow that marks the highlighted tile. Only the arrow: the key's name
// ("← Enter") took enough width to wrap long labels onto a second line (owner,
// 17 Nov 2026). It is on every tile and only hidden when the tile is not the
// highlighted one, so its room is kept and highlighting never changes how a
// label wraps. The highlighted tile grows a hair instead.
const hintSt = (on, accent, gap = 12) => ({ fontSize: 20, color: accent, fontWeight: 700, whiteSpace: "nowrap", marginLeft: gap, visibility: on ? "visible" : "hidden" });
const liftSt = on => ({ transform: on ? "scale(1.012)" : "none", transition: "transform 90ms ease-out", position: "relative", zIndex: on ? 1 : 0 });

// A tile of the pick list: ONE line (the owner, 24 Nov 2026, after two
// mockups: on a by-team order every row had the same number, so the team had
// become the big line and "#2" sat small and grey, and operators were lost; a
// tile with number, name, team and size all big was "a lot of information").
//   left    the NUMBER, always, as big as the SIZE box, white, on a fixed width
//           so the middles of the tiles line up ("—" for a jersey with no number);
//   middle  the name and the team on one modest line, "LEACH · 10U"; a row with
//           no name (a 500-jersey order was numbers only) is just the team. What
//           tells the rows apart (`diff`, differingFields) is amber, the number
//           never is. Extra columns small after it; the Flagged / Already passed
//           badge on the same line; a came-back row gets a small line above it;
//   right   the SIZE box, as big as the number: on a by-team order the size tag
//           is all the operator checks (the owner, 19 Nov 2026), then the arrow.
// `big`: a one-column list (three rows or fewer) draws its text a fifth
// bigger — the tiles are narrower there and the room is to spare (23 Nov 2026).
// `seenName` (the name read, or typed with `seenBy` "typed"): when the tile's
// name is that name misspelt, the letters that differ are marked on it and a
// small line says what differs (`letterDiff` in text.js; the co-op, 2 Dec 2026:
// a roster STEPHEENSON for a garment STEPHENSON gave no hint of what was wrong).
// Exported for its test (src/__tests__/candidate-row.test.jsx).
export function CandidateRow({ c, diff = [], extraCols = [], selected, disabled, accent, big = false, sizeBig = false, seenName = "", seenBy = "camera", onClick, onHover }) {
  const number = String(c.number ?? "").trim();
  const name   = String(c.name ?? "").trim();
  // UAT, 14 Dec 2026: on an order sorted by size the tile shows no team and no style (any row of the number and
  // size will do there), and an extra column (style, colour…) shows only when it tells the rows on the list apart.
  const team   = sizeBig ? "" : String(c.team ?? "").trim();
  const extras = sizeBig ? [] : extraCols.filter(k => c[k] && diff.includes(k));
  const size   = shortSize(String(c.size || "").trim());
  const px  = n => Math.round(n * (big ? 1.2 : 1));
  const letters = disabled || !name ? null : letterDiff(seenName, name);
  // Amber on what tells the rows apart: the team when the teams differ (on a
  // by-team list the names differ too, some rows having none, and the team is
  // the one that matters); the name only when the teams are the same, and not
  // when its differing letters are marked (they say it more exactly).
  const hue = f => disabled ? "var(--k-ink-4)" : f === "name" && letters ? undefined : diff.includes(f) && !(f === "name" && diff.includes("team")) ? accent : undefined;
  // Back from repair, or found after it was marked missing (the owner, 20 Nov 2026: two #35 on the list,
  // one not scanned and one back from repair, and nothing told them apart): a blue bar and a line.
  const back = !disabled && c.cameBack ? c.cameBack : null;
  const bigFont = big ? "clamp(41px, 4.3vw, 62px)" : "clamp(34px, 3.6vw, 52px)";   // the number and the size box
  // On a by-size order the size is what the operator picks by (the owner, 25 Nov 2026): its box is the biggest thing on the tile.
  const sizeFont = sizeBig ? (big ? "clamp(55px, 5.8vw, 84px)" : "clamp(46px, 4.9vw, 70px)") : bigFont;
  return (
    <div onClick={disabled ? undefined : onClick} onMouseEnter={disabled ? undefined : onHover} data-sel={selected ? "1" : undefined}
      style={{ display: "flex", alignItems: "center", gap: 12, padding: big ? "8px 16px 8px 18px" : "6px 14px 6px 16px", borderRadius: 14, minWidth: 0, border: `3px solid ${disabled ? "color-mix(in srgb, var(--k-strong) 8%, transparent)" : selected ? accent : "color-mix(in srgb, var(--k-strong) 12%, transparent)"}`, background: disabled ? "color-mix(in srgb, var(--k-strong) 2%, transparent)" : selected ? "var(--k-tint-amber)" : "color-mix(in srgb, var(--k-strong) 4%, transparent)", cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.45 : 1, ...(back ? { boxShadow: "inset 10px 0 0 var(--k-sky)", paddingLeft: 24 } : {}), ...liftSt(selected && !disabled) }}>
      <span style={{ fontFamily: FONT_DISPLAY, fontSize: bigFont, fontWeight: 900, lineHeight: 1, color: disabled || !number ? "var(--k-ink-4)" : "var(--k-strong)", whiteSpace: "nowrap", minWidth: "1.4em", flexShrink: 0 }}>{/* 1.4em holds "#22", so the middles of two-digit tiles line up; a three-digit number widens its own zone (the middle is narrow beside the camera, so no room is kept for digits that are not there) */}
        {number ? <><span style={{ fontSize: "0.6em", fontWeight: 800, opacity: 0.7 }}>#</span>{number}</> : "—"}
      </span>
      <div style={{ minWidth: 0, flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 2 }}>
        {back && <span style={{ fontSize: px(17), fontWeight: 900, color: "var(--k-sky-ink)", lineHeight: 1.1 }}>{back.was === "flag" ? `🔧 Back from repair${back.reason ? " — was: " + back.reason : ""}` : "✓ Was marked missing — found"}</span>}
        {(name || team || extras.length > 0 || disabled) && (
          <span data-head={big ? "1" : undefined} style={{ fontSize: big ? "clamp(22px, 2vw, 29px)" : "clamp(18px, 1.7vw, 24px)", fontWeight: 700, lineHeight: 1.1, color: disabled ? "var(--k-ink-4)" : "var(--k-ink-1)", ...(big ? { whiteSpace: "nowrap", overflow: "hidden" } : { overflowWrap: "normal", wordBreak: "normal", overflow: "hidden", maxHeight: "2.3em" }) }}>{/* never a letter a line (UAT, 14 Dec 2026: "Style: H850-BUF610C" ran down the tile one letter at a time) */}{/* beside the camera a two-column tile leaves the middle ~150 px: a long name then wraps at the dot, the team under it. big: one line, so the list's measurement can tell when the text no longer fits (ScanOverlay drops `big` then) */}
            {name && <span data-name="1" style={{ fontFamily: FONT_READ, color: hue("name") }}>{letters
              ? letters.parts.map((p, i) => p.kind === "same" ? <span key={i}>{p.t}</span>
                : p.kind === "missing"
                  ? <span key={i} data-letter="missing" title={`${seenBy === "typed" ? "Typed" : "The camera saw"} ${p.t} here`} style={{ display: "inline-block", width: "0.16em", minWidth: 3, height: "0.9em", margin: "0 0.06em", verticalAlign: "-0.05em", borderRadius: 2, background: accent }} />
                  : <span key={i} data-letter={p.kind} style={{ background: accent, color: "var(--k-page)", borderRadius: 4, padding: "0 0.08em", textDecoration: "underline", textUnderlineOffset: "0.12em" }}>{p.t}</span>)
              : name}</span>}
            {name && team && " · "}
            {team && <span style={{ color: hue("team") }}>{team}</span>}
            {extras.map(k => <span key={k} style={{ fontSize: px(16), color: hue(k) || "var(--k-ink-2)", marginLeft: name || team ? 10 : 0, whiteSpace: "nowrap" }}>{cap(k)}: {c[k]}</span>)}
            {disabled && (c.scanned === "flag"
              ? <span style={{ fontSize: px(17), color: "var(--k-red-ink)", marginLeft: name || team ? 12 : 0 }}>🚩 Flagged</span>
              : <span style={{ fontSize: px(17), color: "var(--k-green)", marginLeft: name || team ? 12 : 0 }}>✓ Already passed</span>)}
          </span>
        )}
        {letters && <span data-diff-words="1" style={{ fontSize: px(16), fontWeight: 800, color: "var(--k-amber-ink-2)", lineHeight: 1.1 }}>{diffWords(letters, seenBy)}</span>}
      </div>
      {size && (
        <span style={{ fontFamily: FONT_DISPLAY, fontSize: sizeFont, fontWeight: 900, lineHeight: 1, letterSpacing: 1, whiteSpace: "nowrap", padding: "6px 14px", borderRadius: 12, border: `3px solid ${disabled ? "color-mix(in srgb, var(--k-strong) 10%, transparent)" : "var(--k-tint-amber-line)"}`, background: disabled ? "transparent" : "var(--k-tint-amber)", color: disabled ? "var(--k-ink-4)" : "var(--k-strong)", flexShrink: 0 }}>{size}</span>
      )}
      {!disabled && <span style={hintSt(selected, accent, 0)} aria-hidden="true">←</span>}
    </div>
  );
}

// ── The garment, front and back, with the damage marked ──────────────────────
// Drawn from src/lib/garments.js, the same shapes the flag ticket prints. On
// the "where is the damage" screen (`onTap`) a tap on the garment adds a spot
// and a tap on a spot takes it off; elsewhere (the FLAGGED screen, History, the
// last result) it only shows the marks. Spots are numbered 1–3 over both sides
// in the order they were marked, as on the ticket. Its size: `fit` { cqh, cqw }
// (each side at most that much of the screen's container) or `height` in px.
// `stackFit` { cqh, cqw }: the same for front ABOVE back; the map measures its
// container and stacks when that draws the garment bigger (the wide drawings,
// a hockey jersey or a hoodie with its arms out, the owner's SVGs of 26 Nov 2026).
// A component at module level, never inside ScanOverlay (see optionButton).
const LOCATE_QUIET_MS = 450;   // the Select key is ignored this long after the locate step opens or its highlight is moved
const DOUBLE_TAP_MS = 400;                         // see GarmentMap's `remove`
const SPOT_R = 7;                                  // a spot's radius, in viewBox units (the garment is 100 tall)
function GarmentMap({ kind, spots = [], onTap, onRemove, fit = null, stackFit = null, height = 120, captions = true, title }) {
  const g = garmentShape(kind), view = garmentView(g.id);
  const ratio = view.vbW / view.vbH;
  const boxRef = useRef(null);
  const [stacked, setStacked] = useState(false);
  useLayoutEffect(() => {
    if (!fit || !stackFit) return;
    let c = boxRef.current?.parentElement;
    while (c && getComputedStyle(c).containerType === "normal") c = c.parentElement;
    if (!c) return;
    const measure = () => {
      const W = c.clientWidth / 100, H = c.clientHeight / 100;
      const beside = Math.min(fit.cqh * H, fit.cqw * W / ratio), above = Math.min(stackFit.cqh * H, stackFit.cqw * W / ratio);
      setStacked(above > beside * 1.05);
    };
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);                // it reports once at once, then on every resize
    ro.observe(c);
    return () => ro.disconnect();
  }, [fit?.cqh, fit?.cqw, stackFit?.cqh, stackFit?.cqw, ratio]); // eslint-disable-line react-hooks/exhaustive-deps
  const stack = !!(stacked && fit && stackFit), f = stack ? stackFit : fit;
  const dims = f
    ? { height: `min(${f.cqh}cqh, ${(f.cqw / ratio).toFixed(2)}cqw)`, width: `min(${(f.cqh * ratio).toFixed(2)}cqh, ${f.cqw}cqw)` }
    : { height, width: Math.round(height * ratio) };
  const list = Array.isArray(spots) ? spots : [];
  const pts = poly => poly.map(p => toView(view, p).map(v => v.toFixed(1)).join(",")).join(" ");
  // Where a tap lands, in the garment's own 0–1, from the SVG's box on the screen
  // (the viewBox keeps its proportions: "meet", centred).
  // A double tap on one point must not add a spot and take it straight off again (review,
  // 24 Nov 2026): a tap on a spot within DOUBLE_TAP_MS of the tap that made it is ignored.
  const addedAt = useRef(-Infinity);
  const tap = (side, e) => {
    if (!onTap) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const k = Math.min(r.width / view.vbW, r.height / view.vbH);
    const vx = (e.clientX - r.left - (r.width - view.vbW * k) / 2) / k, vy = (e.clientY - r.top - (r.height - view.vbH * k) / 2) / k;
    const [x, y] = fromView(view, vx, vy);
    const s = spotAt(g.id, side, x, y);
    if (s) { addedAt.current = e.timeStamp; onTap(s); }
  };
  const remove = (i, e) => { if (e.timeStamp - addedAt.current < DOUBLE_TAP_MS) return; onRemove(i); };
  // The tap screen is drawn big; a read-only map (FLAGGED, History) keeps small captions
  // and lines whatever its size.
  const big = !!onTap, gap = fit ? "3cqw" : 8;
  return (
    <div ref={boxRef} title={title} style={{ display: "flex", flexDirection: stack ? "column" : "row", gap: stack ? "1.2cqh" : gap, justifyContent: "center", alignItems: stack ? "center" : "flex-start" }}>
      {SIDES.map(side => (
        <div key={side} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: big ? 6 : 2 }}>
          {captions && <div style={{ fontSize: big ? "clamp(20px, 3.2cqh, 34px)" : 11, fontWeight: 900, letterSpacing: big ? 3 : 1, color: big ? "var(--k-violet-ink)" : "var(--k-ink-3)", lineHeight: 1 }}>{sideLabel(g.id, side).toUpperCase()}</div>}
          <svg viewBox={`0 0 ${view.vbW} ${view.vbH}`} data-side={side} onClick={onTap ? e => tap(side, e) : undefined}
            style={{ ...dims, display: "block", cursor: onTap ? "crosshair" : "default", touchAction: "manipulation", background: big ? "color-mix(in srgb, var(--k-strong) 3%, transparent)" : "transparent", borderRadius: big ? 14 : 4 }}>
            <polygon points={pts(g.outlines[side])} fill={big ? "color-mix(in srgb, var(--k-strong) 8%, transparent)" : "color-mix(in srgb, var(--k-strong) 6%, transparent)"} stroke="var(--k-ink-1)" strokeWidth={big ? 1.2 : 2} strokeLinejoin="round" />
            {(g.detail[side] || []).map((d, i) => <polyline key={i} points={pts(d)} fill="none" stroke="var(--k-ink-3)" strokeWidth={big ? 0.8 : 1.4} strokeLinejoin="round" strokeLinecap="round" />)}
            {list.map((s, i) => {
              if (s?.side !== side) return null;
              const [cx, cy] = toView(view, [s.x, s.y]);
              return (
                <g key={i} data-spot={i + 1} onClick={onRemove ? e => { e.stopPropagation(); remove(i, e); } : undefined} style={{ cursor: onRemove ? "pointer" : "default" }}>
                  <circle cx={cx} cy={cy} r={SPOT_R + 1.5} fill="none" stroke="#fff" strokeWidth={1.2} />
                  <circle cx={cx} cy={cy} r={SPOT_R} fill="var(--k-red)" />
                  <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" fontSize={SPOT_R * 1.5} fontWeight={900} fill="#fff" style={{ pointerEvents: "none", fontFamily: FONT_DISPLAY }}>{i + 1}</text>
                </g>
              );
            })}
          </svg>
        </div>
      ))}
    </div>
  );
}

// Every result screen of a scan, by `state.mode`: the green confirm with its
// checklist, the yellow lists, red, ALREADY DONE, the reasons menu, Clean it
// now, FLAGGED, the by-hand form and the size picker. It draws and takes keys;
// what each choice does is in `actions` (App).
// tapOnly / holdBack (a flagged garment of an order not parked: a tap, never the pedal) are in src/lib/scanpolicy.js.

// The STOP sign tick on the green (the co-op, 27 Nov 2026): only on an order
// that has the STOP patch, never in the admin panel's list or the inspection
// counts.
const STOP_CHECK = { id: "stopsign", label: "STOP sign", quick: true, reasons: [] };

export function ScanOverlay({ state, actions, binMap, extraCols, jerseyType = "", rosterHas = null, tacking = false, stopSign = false, inspect = null, sorter = false, confirmKey, cancelKey, upKey = "ArrowUp", retryKey, byHandKey, stream, rotation, embedded, canPhoto = false, ticket = null, reprintTicket, listSort = "size", lastSize = "", paused = false, onHelp = null }) {
  // The flag menu by area (the owner, 1 Dec 2026): Sewing, Decoration, Sublimation (sublimated
  // orders only), General; the order's type decides which faults each holds. Missing name,
  // Missing number and Names and numbers mismatch only for a garment whose row has a name / a
  // number / both (the user, 1 Dec 2026); with no row, what the order's roster has (`rosterHas`).
  const flagRow = state.match || null;
  const rowName = flagRow ? !!String(flagRow.name ?? "").trim() : null;
  const rowNumber = flagRow ? !!String(flagRow.number ?? "").trim() : null;
  const reasonGroups = useMemo(() => reasonGroupsFor(jerseyType, { ...((rowName === null ? rosterHas : { name: rowName, number: rowNumber }) || { name: true, number: true }), tacking }), [jerseyType, rosterHas, rowName, rowNumber, tacking]);
  // Runs an option: a click, the Select key or the pedal.
  const fire = useCallback(o => o?.run(), []);
  const mode    = state.mode;
  const isGreen = mode === "confirm" || mode === "done";
  // The camera says the number it read is covered or cut off (it is asked to
  // say so only on evidence: a fold, a hand, a sleeve, the picture's edge
  // beside the digit) and the name settled it: still a
  // green, with a line telling the operator to look at the number. A stray
  // #12 LEACH with the 1 under a fold reads as the roster's #2 LEACH, and
  // only the operator can see that (11 Nov 2026). The matching is untouched.
  const seen = state.scan?.detected;
  const numberDoubt = mode === "confirm" && !!seen && String(state.match?.number ?? "") !== ""
    && seen.number_complete === false;   // only when the camera says the number itself is covered or cut off: not for a jersey that is merely not flat or a number off centre, or the line would show too often to be read
  // The STOP patch (the co-op, 27 Nov 2026): on an order that has one, "STOP sign"
  // is a tick check on the green, on every garment, quick look too. The camera
  // seeing it ticks it by itself; not seen, unsure, or typed by hand (no camera
  // read), the operator ticks it like the others and the green turns dark
  // yellow, so the change of colour says "no STOP sign seen". It never changes
  // the match.
  const stopOn = mode === "confirm" && stopSign;
  const stopSeen = stopOn ? (seen ? (seen.stop_sign || "") : "typed") : null;   // "yes" | "no" | "" (collar not in view) | "typed"
  const stopMissing = stopOn && stopSeen !== "yes";
  // The checks to tick before Confirm works (the owner, 20 Nov 2026): all of
  // them on Inspect fully; on a quick look only the ones a flag added, while
  // Decoration and Size tag are shown big to look at and the rest small, with
  // nothing to tick (the owner, 23 Nov 2026). Tap a check to tick it; the
  // Select key ticks the next one while any is left, then confirms.
  const { required: inspectChecks, look: lookAt, remind: alsoLook } = useMemo(() => checksFor(mode === "confirm" ? inspect : null, inspect?.checks || CHECKS), [mode, inspect]);
  const mustCheck = useMemo(() => (stopOn ? [STOP_CHECK, ...inspectChecks] : inspectChecks), [stopOn, inspectChecks]);
  const [ticked, setTicked] = useState(() => new Set());
  // Seen by the camera: ticked by itself; a tap unticks it (stopOff) and ticks it again.
  const stopAuto = stopOn && stopSeen === "yes";
  const [stopOff, setStopOff] = useState(false);
  const isTicked = id => (id === STOP_CHECK.id && stopAuto ? !stopOff : ticked.has(id));
  const toTick = mustCheck.filter(c => !isTicked(c.id));
  const allTicked = toTick.length === 0;
  // Not seen by the camera: the tick is never a plain tap (the co-op, 30 Nov 2026). Ticking it
  // asks "Is there a STOP sign below the collar?": Yes ticks it, No flags the garment
  // Missing STOP sign (actions.stopMissing), Back leaves it as it was. One line on the screen,
  // "No STOP sign seen", whether the camera said no, could not see the spot, or the garment was typed;
  // "not in the right place" or "turned" when the camera saw the patch so (the co-op, 30 Nov 2026), and
  // then the question asks about that and No flags it. Unticking needs no question.
  const stopWords = stopSeen === "misplaced"
    ? { line: "🛑 STOP sign is not in the right place", ask: "🛑 Is the STOP sign in the right place?", hint: "Its place: the back, in the middle, just under the collar.", no: "🚩 No — wrong place", flag: flagOf("stop_sign_place").label }
    : stopSeen === "turned"
      ? { line: "🛑 STOP sign looks turned", ask: "🛑 Is the STOP sign the right way up?", hint: "STOP reads the same way up as the name and number.", no: "🚩 No — it is turned", flag: flagOf("stop_sign_turned").label }
      : { line: "🛑 No STOP sign seen", ask: "🛑 Is there a STOP sign?", hint: "", no: "🚩 No — Missing STOP sign", flag: flagOf("no_stop_sign").label };
  // The highlighted option: null until a key, a hover or a shot moves it, and
  // then the first option that can be picked (below, once the options exist).
  const [picked, setSelectedIdx] = useState(null);
  // An area of the flag menu opened or shut: the highlight goes back to the first tile (set while
  // rendering, as React advises for state that follows a prop).
  const [shownGroup, setShownGroup] = useState(state.group || null);
  if (shownGroup !== (state.group || null)) { setShownGroup(state.group || null); setSelectedIdx(null); }
  const [stopAsk, setStopAsk] = useState(false);
  const toggleTick = useCallback(id => {
    if (id === STOP_CHECK.id && stopAuto) { setStopOff(v => !v); return; }
    if (id === STOP_CHECK.id && stopMissing && !ticked.has(id)) { setStopAsk(true); return; }
    setTicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }, [stopAuto, stopMissing, ticked]);
  // The question is a box over the whole screen with its three buttons (the co-op, 30 Nov 2026), each
  // a click or a tap only: while it is up no key or pedal does anything (onKey below).
  const stopYes = () => { setTicked(prev => new Set(prev).add(STOP_CHECK.id)); setStopAsk(false); };
  const stopBack = () => setStopAsk(false);
  const tickNext = useCallback(() => { if (toTick[0]) toggleTick(toTick[0].id); }, [toTick, toggleTick]);
  const isList  = mode === "pick" || mode === "close";
  const isSizePick = mode === "offSize" || mode === "listFlag";   // Flag on the list: what is wrong, then (duplicate, not on the roster) what size is it?
  const isRed   = mode === "flag" || mode === "duplicate" || mode === "supervisor";
  const isMenu  = mode === "reasons";
  // The area open on the flag menu (`state.group`, actions.reasonGroup); none: the areas themselves.
  const openGroup = mode === "reasons" && state.group ? reasonGroups.find(g => g.id === state.group) || null : null;
  const isManual = mode === "manual";
  const isClean = mode === "clean";   // "Spill or dirty", "Loose thread": fixed at the station, a flag resolved at once
  const fixIn = state.fixing?.inPlace;   // the words of that reason's screen (config.js `inPlace`); set whenever the mode is "clean"
  const isLocate = mode === "locate";  // where on the garment the damage is: drawn like the reasons menu it follows

  const bg     = isGreen ? (stopMissing ? "var(--k-bg-stop)" : "var(--k-bg-green)") : (isList || isManual || isSizePick) ? "var(--k-bg-amber)" : (isMenu || isLocate) ? "var(--k-bg-violet)" : isClean ? "var(--k-bg-sky)" : "var(--k-bg-red)";
  const accent = isGreen ? (stopMissing ? "var(--k-amber-ink)" : "var(--k-green)") : (isList || isManual || isSizePick) ? "var(--k-amber)" : (isMenu || isLocate) ? "var(--k-violet)" : isClean ? "var(--k-sky)" : "var(--k-red)";

  const match      = state.match || state.scan?.match || null;
  // By size unless the station says otherwise (Settings → Pick list); the last jersey's size first; on a
  // 6/9 list the number read before its twin (`twinOf`, the owner, 25 Nov 2026).
  const candidates = useMemo(() => sortCandidates(state.candidates || [], listSort, { lastSize, after: state.twinOf ? r => normNum(r.number) === state.twinOf : null }), [state.candidates, listSort, lastSize, state.twinOf]);
  // Why the list starts where it does: 0 when the first row is the last jersey's size ("L-S first"), 1 when
  // it is of its family ("L- sizes first"), 2 when the order is the plain one (nothing said).
  const lastRank = lastSize && candidates.length ? lastSizeRank(candidates[0].size, lastSize) : 2;
  const detected   = state.scan?.detected;
  // A one-column list (three rows or fewer) is drawn with bigger text, but only
  // while that leaves nothing to scroll (the owner, 23 Nov 2026) and every name
  // still fits on its line (a name broken in two, "MACDONA / LD", is harder to
  // read, not easier): each new list is tried big, measured once it is drawn,
  // and drawn again at the usual size when it ran past the bottom of its panel
  // or a name ran past its tile. `tooBig` remembers which list did (a new list
  // is tried big again); the second draw happens before the first is painted
  // (flushSync from a microtask), so nothing flickers.
  const listRef = useRef(null);
  const [tooBig, setTooBig] = useState(null);   // the `candidates` that did not fit big
  const oneColBig = candidates.length <= 3 && tooBig !== candidates;
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!oneColBig || !el) return;
    const scrolls = el.scrollHeight > el.clientHeight + 1;
    const cut = [...el.querySelectorAll("[data-head]")].some(h => h.scrollWidth > h.clientWidth + 1);
    if (scrolls || cut) queueMicrotask(() => flushSync(() => setTooBig(candidates)));
  }, [oneColBig, candidates]);

  // Damage photo on the supervisor screen: the scan photo only ever shows the
  // back, so the operator sets the problem under the camera, presses Enter, and
  // the live frame is kept on the flag for the supervisor at once (the owner,
  // 25 Nov 2026: the 3-2-1 hurried the operator and the photos were poor).
  const damagePhotos = state.damagePhotos || [];
  // Framing the damage photo (the co-op, 25 Nov 2026): the live camera fills the
  // screen where the photo will be, the operator sets the damage in it and presses
  // "Take photo"; the photo then shows in the same place (Retake and Take another
  // go back to the live view). A defect opens on the live view, a roster problem
  // on Continue with "Photo of the damage" to open it. `aim`: null until the
  // operator moves it, then true (live) or false (the photo).
  const [aim, setAim] = useState(null);
  const canFrame = mode === "supervisor" && canPhoto && !!stream;
  const framing = canFrame && (aim ?? (!!state.photoFirst && damagePhotos.length === 0));
  // FLAGGED with a damage photo, or framing one: the picture takes all the room
  // there is and the words share a line above it and a line below, so the
  // operator can see whether the shot shows the damage and nothing scrolls (the
  // owner, 17 Nov 2026: at a fixed height it was still small and the screen scrolled).
  const compact = mode === "supervisor" && (damagePhotos.length > 0 || framing);
  // The shot (Photo, Take another, Retake): the shutter, the live frame kept,
  // then the highlight back on the first option (Continue). `shooting` keeps a
  // second press from taking two, or a Retake from dropping one, while a photo
  // is on its way.
  const [shooting, setShooting] = useState(false);
  const takePhoto = useCallback((retake = false) => {
    if (shooting) return;
    if (retake) actions.dropDamagePhoto();
    setShooting(true);
    playTone("shutter");
    Promise.resolve(actions.damagePhoto()).finally(() => { setShooting(false); setAim(false); setSelectedIdx(0); });
  }, [shooting, actions]);
  // Back to the live view: "Photo of the damage" on a roster problem, Take another, and Retake (which drops the last photo first).
  const frameAgain = useCallback((retake = false) => {
    if (shooting) return;
    if (retake) actions.dropDamagePhoto();
    setAim(true); setSelectedIdx(0);
  }, [shooting, actions]);
  // The retry pedal on a green: the read is right, there is nothing to retry,
  // and a retry here looks exactly like a confirm from the operator's side
  // (both end on the camera screen) — a jersey went in the bin unchecked that
  // way on 5 Nov 2026. So the pedal only shows a nudge, laid over the screen
  // for 5 s with nothing moving underneath; the Retry button is a mouse click
  // only (no key reaches it: the arrows skip it, the Select key never runs it).
  const [nudge, setNudge] = useState("");
  const nudgeTimer = useRef(null);
  const showNudge = useCallback(() => {
    setNudge(`That's the retry pedal — ${formatKey(confirmKey)} confirms`);
    clearTimeout(nudgeTimer.current); nudgeTimer.current = setTimeout(() => setNudge(""), 5000);
  }, [confirmKey]);
  useEffect(() => () => clearTimeout(nudgeTimer.current), []);

  // What tells the rows apart (the team on a by-team order, the name when two
  // names share a number, an extra column): the tile draws it amber and the line
  // under the header names it. The number is the big text on every tile (the
  // owner, 24 Nov 2026; before, whatever differed became the big text).
  const fields = useMemo(() => [...CORE_COLUMNS.filter(f => f !== "size"), ...extraCols], [extraCols]);   // the size has its own place on every tile
  const diff   = useMemo(() => differingFields(candidates, fields), [candidates, fields]);

  const options = useMemo(() => {
    const retry    = { id: "retry",    label: "↻ Retry scan",    run: actions.retry };
    const notRight = { id: "notright", label: "🚩 Flag",          run: sorter ? actions.listFlag : actions.reasons };   // a sorter flags No size tag, Duplicate, Not on the roster only
    const byHand   = { id: "manual",   label: "⌨ Enter by hand", run: actions.manual };
    if (mode === "confirm")    return [{ id: allTicked ? "confirm" : "tick", label: allTicked ? "✓ Confirm" : `✓ Confirm · ${toTick.length} to check`, primary: true, locked: !allTicked, run: allTicked ? actions.confirm : tickNext }, ...(state.typed ? [{ id: "back", label: "← Back", run: actions.editTyped }] : state.fromList ? [{ id: "back", label: "← Back to the list", run: actions.backToList }] : [{ ...retry, mouseOnly: true }]), notRight];   // typed by hand: Back to the form, as typed   // Retry on a green is a mouse click only (see showNudge)
    if (isList) {
      const t = state.typed;
      const none = t
        ? { ...byHand, label: `🛑 #${t.number || "?"}${t.name ? " " + t.name : ""} — not on the roster` }
        : { ...byHand, label: "⌨ None of these" };
      const back = { id: "back", label: "← Back", run: actions.editTyped };   // mistyped: back to the form, as typed
      // No general Flag on a list: nobody has said yet which jersey this is (owner, 17 Nov
      // 2026). Two flags that need no row are here (the owner, 19 Nov 2026): a jersey with
      // NO SIZE TAG (nothing to pick a row by), and an EXTRA jersey that is not on the
      // roster, which asks the size first so the ticket carries it. Any other defect is
      // flagged from the screen that follows, or with "Flag it" on the last pass.
      // One Flag button (the owner, 19 Nov 2026): it opens No size tag, Duplicate and Not on
      // the roster. No Enter by hand here: it is beside the scan button. A list after a
      // number was typed has it too (the owner, 20 Nov 2026), and its flags take the typed
      // number, not the camera's read.
      const flag = { id: "listflag", label: "🚩 Flag", run: actions.listFlag };
      // A flagged garment offered back on an order that was not parked is a tap only (tapOnly): the pedal never passes it (H3).
      return [...candidates.map(c => ({ id: "c" + c._id, candidate: c, disabled: isDone(c), ...(tapOnly(c) ? { mouseOnly: true } : {}), run: () => actions.pick(c) })), ...(t ? [back, none, flag] : [retry, flag])];
    }
    if (mode === "listFlag")   return [{ id: "nosize", label: "🏷 No size tag", run: actions.noSizeTag }, { id: "dup", label: "🔁 Duplicate", run: () => actions.offRosterStart("dup") }, { id: "offroster", label: "🚩 Not on the roster", run: () => actions.offRosterStart("off") }, { id: "back", label: "← Back", run: actions.back }];
    if (mode === "offSize")    return [
      ...(state.sizes || []).flatMap((g, gi) => g.sizes.map(s => ({ id: "sz" + s.value, label: s.short, group: gi, run: () => actions.offRosterSize(s.value) }))),
      { id: "goalie", label: state.goalie ? "☑ Goalie garment" : "☐ Goalie garment", on: !!state.goalie, run: actions.toggleGoalie },
      { id: "notag", label: "🏷 No size tag", run: () => actions.offRosterSize("") },
      { id: "back", label: "← Back", run: actions.back }];
    if (mode === "flag")       return [{ ...retry, primary: true }, { id: "listflag", label: "🚩 Flag", run: actions.listFlag }];   // Retry and Flag only (the owner, 20 Nov 2026); Flag opens the yellow list's menu: No size tag, Duplicate, Not on the roster
    if (mode === "manual")     return [];
    if (mode === "clean")      return [{ id: "cleaned", label: fixIn?.done, primary: true, run: actions.cleaned }, { id: "stays", label: fixIn?.fail, run: actions.cleanFailed }, { id: "back", label: "← Back", run: actions.back }];
    if (mode === "duplicate")  return duplicateOptions({ match: state.match, actions, retry });   // a flagged jersey scanned again: Skip first, "Back from repair" a mouse click only (src/lib/dupoptions.js)
    if (mode === "reasons") {
      // An area open: its faults, each flagged as before (where, FLAGGED, the clean and cut screens), and Back to the areas.
      // A category's flags; each tile names its sub-category when the category has more than one (r.hint, config.js).
      if (openGroup) return [...openGroup.reasons.map(r => ({ id: r.id, label: r.label, ...(r.hint ? { hint: r.hint } : {}), run: () => actions.chooseReason(r) })), { id: "back", label: "← Back", run: actions.back }];
      return [...reasonGroups.map(g => ({ id: "area-" + g.id, label: g.label, hint: `${g.reasons.length} ${g.reasons.length === 1 ? "fault" : "faults"}${g.only === "sublimated" ? " · sublimated only" : ""}`, area: true, run: () => actions.reasonGroup(g.id) })), { id: "back", label: "← Back", run: actions.back }];
    }
    if (mode === "supervisor") {
      const cont   = { id: "cont",   label: "✓ Continue", run: actions.continueSupervisor };
      const photo  = { id: "photo",  label: damagePhotos.length ? "📷 Take another" : "📷 Photo of the damage", hint: damagePhotos.length ? "" : "set the garment, then press Enter", run: () => takePhoto() };
      const retake = { id: "retake", label: "↻ Retake", run: () => takePhoto(true) };
      // Flagged from the size screen: Back undoes the flag and asks the size again (the owner,
      // 19 Nov 2026: a wrong size tapped by mistake).
      const sizeBack = state.sizeBack ? [{ id: "sizeback", label: "← Back · wrong size", run: actions.backToSize }] : [];
      if (!canPhoto) return [{ ...cont, primary: true }, ...sizeBack];
      if (canFrame) {
        // The live view is up: Take photo first (the pedal), Continue to go on without one.
        if (framing) return [{ id: "shoot", label: shooting ? "📷 Taking…" : "📷 Take photo", primary: true, hint: "set the damage in the picture", run: () => takePhoto() }, { ...cont, label: damagePhotos.length ? "✓ Continue" : "✓ Continue without a photo" }, ...sizeBack];
        if (damagePhotos.length) return [{ ...cont, primary: true }, { ...photo, run: () => frameAgain() }, { ...retake, run: () => frameAgain(true) }, ...sizeBack];
        return [{ ...cont, primary: true }, { ...photo, hint: "", run: () => frameAgain() }, ...sizeBack];
      }
      if (damagePhotos.length) return [{ ...cont, primary: true }, photo, retake, ...sizeBack];
      // A defect wants a photo first; a roster problem is already in the scan photo.
      return state.photoFirst ? [{ ...photo, primary: true }, cont, ...sizeBack] : [{ ...cont, primary: true }, photo, ...sizeBack];
    }
    if (mode === "locate") {
      // Where is the damage (the plan, 23 Nov 2026): taps on the garment are the mouse's or the
      // finger's; the pedal can only Skip or, once something is marked, finish. The buttons never
      // move under the finger (review, 24 Nov 2026): always Done, Skip, Undo; only the highlight
      // moves. Nothing marked: Done and Undo are greyed and the highlight is on Skip (the Select
      // key runs it, so a station without a mouse never gets stuck).
      const n = (state.spots || []).length;
      const skip = { id: "skip", label: "Skip — no mark", run: actions.locateSkip };
      const done = { id: "locdone", label: n ? `✓ Done · ${n} marked` : "✓ Done · tap the damage", primary: n > 0, disabled: n === 0, run: actions.locateDone };
      const undo = { id: "undo", label: "↶ Undo last mark", disabled: n === 0, run: actions.locateUndo };
      // Back to the screen the reason was picked on (the user, 1 Dec 2026: a wrong reason tapped had
      // no way back). Nothing is recorded until Done or Skip, so Back leaves no flag behind. Last, so
      // Done, Skip and Undo stay where they were.
      const back = { id: "back", label: "← Back", run: actions.locateBack };
      return state.backTo ? [done, skip, undo, back] : [done, skip, undo];
    }
    return [];
  }, [state.spots, allTicked, toTick.length, tickNext, mode, isList, candidates, actions, state.typed, state.sizes, state.goalie, state.sizeBack, reasonGroups, openGroup, damagePhotos.length, canPhoto, state.photoFirst, takePhoto, frameAgain, canFrame, framing, shooting, sorter, state.match, state.fromList, fixIn, state.backTo]);

  const selectedIdx = picked ?? Math.max(0, options.findIndex(o => !o.disabled && !o.mouseOnly));
  const lastKeyRef = useRef(0);
  const locateQuietRef = useRef(0);   // until when the Select key is ignored on "where is the damage"

  // Auto-dismiss the green flash; the app then arms hands-free scanning.
  useEffect(() => {
    if (mode !== "done") return;
    const t = setTimeout(() => actions.dismissDone(), 700);
    return () => clearTimeout(t);
  }, [mode, actions]);

  useEffect(() => {
    const move = dir => {
      const n = options.length; if (!n) return;
      let next = selectedIdx, tries = 0;
      do { next = (next + dir + n) % n; tries++; } while ((options[next]?.disabled || options[next]?.mouseOnly) && tries < n);
      setSelectedIdx(next);
    };
    const onKey = (e) => {
      if (e.repeat) return;                       // a held key or pedal is one press, not many
      if (stopAsk) { e.preventDefault(); return; }   // "Is there a STOP sign?": Yes, No and Back are a click or a tap only
      if (paused) return;   // a dialog is open over this result: the pedal must not pick, tick or confirm behind it (code review of 23 Nov 2026, H1)
      if (mode === "done") return;
      if (mode === "manual") { if (e.code === "Escape") { e.preventDefault(); actions.back(); } return; }   // typing, not navigating
      if ((mode === "offSize" || mode === "listFlag") && e.code === "Escape") { e.preventDefault(); actions.back(); return; }
      if (mode === "locate" && e.code === "Escape") { e.preventDefault(); if (state.backTo) actions.locateBack(); else actions.locateSkip(); return; }   // Esc = Back, as on every other screen (1 Dec 2026; it was Skip while the flag was already recorded)
      if (mode === "reasons" && state.group && e.code === "Escape" && e.code !== cancelKey && e.code !== upKey) { e.preventDefault(); actions.back(); return; }   // an open area of the flag menu: Esc goes back to the areas
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target?.tagName)) return;   // the Enter that submitted the form is still bubbling: it must not also pick the first row of the list it opened
      if (e.code === retryKey) { if (mode === "confirm") { e.preventDefault(); showNudge(); return; } const i = options.findIndex(x => x.id === "retry"); if (i >= 0) { e.preventDefault(); lastKeyRef.current = Date.now(); fire(options[i]); } return; }
      if (e.code === byHandKey) { const i = options.findIndex(x => x.id === "manual"); if (i >= 0) { e.preventDefault(); lastKeyRef.current = Date.now(); fire(options[i]); } return; }   // straight to the form, like R goes straight to retry
      if (e.code === confirmKey && (mode === "locate" || mode === "reasons") && Date.now() < locateQuietRef.current) { e.preventDefault(); return; }   // a second press meant for the screen before: see locateQuietRef (and an area of the flag menu just opened or shut)
      if (e.code === confirmKey) { e.preventDefault(); lastKeyRef.current = Date.now(); const o = options[selectedIdx]; if (o && !o.disabled && !o.mouseOnly) fire(o); return; }
      // The assigned keys come first; a plain arrow only moves its own way when
      // it is not assigned to the other direction (a pedal board wired the
      // other way round sets Down = ArrowUp and Up = ArrowDown, 9 Nov 2026).
      if (e.code === cancelKey || e.code === upKey) { e.preventDefault(); lastKeyRef.current = Date.now(); move(e.code === cancelKey ? 1 : -1); return; }
      if (e.code === "ArrowDown") { e.preventDefault(); lastKeyRef.current = Date.now(); move(1); return; }
      if (e.code === "ArrowUp") { e.preventDefault(); lastKeyRef.current = Date.now(); move(-1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [options, selectedIdx, mode, confirmKey, cancelKey, upKey, retryKey, byHandKey, actions, showNudge, fire, paused, stopAsk, state.group, state.backTo]);

  // Where is the damage: the first spot puts the highlight on Done (the first
  // option), and taking the last one off puts it back on Skip (the second).
  // (Set while rendering, as React advises for state that follows a prop.)
  const hasSpots = isLocate && (state.spots || []).length > 0;
  const [hadSpots, setHadSpots] = useState(hasSpots);
  if (hadSpots !== hasSpots) { setHadSpots(hasSpots); setSelectedIdx(hasSpots ? 0 : 1); }
  // The Select key waits a moment (LOCATE_QUIET_MS) when the step opens and when the code moves
  // the highlight (first spot on, last spot off): a double press of Select on a reason, or a second
  // Undo, must not run Skip and lose the mark (review round 3, 24 Nov 2026). Touch stays immediate.
  useEffect(() => { if (mode === "locate") locateQuietRef.current = Date.now() + LOCATE_QUIET_MS; }, [mode, hasSpots]);
  // The same wait when an area of the flag menu opens or shuts: a double press of the pedal on an
  // area must not also flag its first fault.
  const groupSeenRef = useRef(state.group || null);
  useEffect(() => {
    const g = state.group || null;
    if (g !== groupSeenRef.current) { groupSeenRef.current = g; locateQuietRef.current = Date.now() + LOCATE_QUIET_MS; }
  }, [state.group]);

  // A bumped mouse never overrides a key press made in the last moment.
  const hover = useCallback(i => { if (Date.now() - lastKeyRef.current > 800) setSelectedIdx(i); }, []);

  // The highlighted option follows the key down a long list: the list scrolls
  // so the row the Select key would take is always on screen.
  useEffect(() => {
    if (Date.now() - lastKeyRef.current > 800) return;          // moved by the mouse: it is already in view
    document.querySelector('[data-sel="1"]')?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedIdx]);

  const binNum  = match ? binFor(binMap, match) : null;
  const hasSize = !!(match?.size);
  // No style on the green (UAT, 14 Dec 2026: not needed there); the other extra columns stay.
  const extras  = match ? extraCols.filter(k => match[k] && !/^style$/i.test(k)).map(k => `${cap(k)}: ${match[k]}`) : [];

  // A plain function, not a component: a component defined in here is a new type on every
  // render, so the hover that highlights a button remounted it and a quick press (a touch
  // screen, 19 Nov 2026) landed on the old one and did nothing.
  const optionButton = (o, i) => {
    const sel = i === selectedIdx;
    return (
      <button key={o.id} onClick={() => { if (!o.disabled) fire(o); }} onMouseEnter={() => { if (!o.disabled) hover(i); }} data-sel={sel ? "1" : undefined} disabled={!!o.disabled}
        style={{ padding: "13px 20px", borderRadius: 12, border: `3px solid ${sel ? accent : "color-mix(in srgb, var(--k-strong) 22%, transparent)"}`, background: o.primary ? (o.locked ? "var(--k-green-locked)" : accent) : "transparent", color: o.primary && !o.locked ? "var(--k-page)" : "var(--k-strong)", fontWeight: 700, fontSize: 20, cursor: o.disabled ? "default" : "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: 2, boxShadow: sel ? `0 0 0 3px color-mix(in srgb, ${accent} 33%, transparent)` : "none", opacity: o.disabled ? 0.4 : sel || o.primary ? 1 : 0.85 }}>
        <span>{o.label} {o.id === "retry" && mode !== "confirm" ? <Kbd light>{formatKey(retryKey)}</Kbd> : o.id === "manual" ? <Kbd light>{formatKey(byHandKey)}</Kbd> : sel && !o.mouseOnly && <Kbd light={!o.primary}>{formatKey(confirmKey)}</Kbd>}</span>
        {o.hint && <span style={{ fontSize: 15, fontWeight: 400, opacity: 0.8 }}>{o.hint}</span>}
      </button>
    );
  };

  // The 116 px at the bottom is room for the scan thumbnail. The flag menu does not draw it
  // (isMenu below), so it keeps the room: Decoration's 13 tiles then fit at 1080p with the
  // jersey-type bar showing (1 Dec 2026).
  return (
    <div style={{ position: embedded ? "absolute" : "fixed", inset: 0, zIndex: 1000, background: bg, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "safe center", userSelect: "none", padding: compact ? "12px 0" : state.scan?.thumb && !isGreen && !isList && !isSizePick && !isLocate && !isMenu ? "16px 0 116px" : "16px 0", overflowY: "auto", containerType: "size" }}>

      {/* Help on this screen's topics (the owner, 1 Dec 2026): a tap only, the pedal and the arrows never reach it. */}
      {onHelp && <HelpChip onClick={() => onHelp(helpScreenOfOverlay(mode))} style={{ position: "absolute", top: 10, left: 12, zIndex: 4 }} />}
      {actions.putAside && ["confirm", "pick", "close", "flag", "duplicate"].includes(mode) && (
        <button type="button" data-testid="put-aside" onMouseDown={e => e.preventDefault()} onClick={e => { e.currentTarget.blur(); actions.putAside(); }}
          title="Put this screen aside to look at the roster or Not confirmed; the amber strip brings it back"
          style={{ ...btnGhost, position: "absolute", top: 10, left: onHelp ? 104 : 12, zIndex: 4, padding: "6px 14px", fontSize: 16, fontWeight: 800, background: "var(--k-field)" }}>⏸ Put aside</button>
      )}   {/* top left: the green screen's SIZE box fills the top right */}

      {/* ── GREEN ── */}
      {nudge && (
        <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", zIndex: 5, padding: "18px 36px", borderRadius: 18, background: "var(--k-page)", color: "var(--k-amber-ink-2)", border: "4px solid var(--k-amber)", fontWeight: 900, fontSize: "clamp(24px, 3.4vw, 40px)", boxShadow: "0 12px 40px rgba(0,0,0,0.6)", maxWidth: "90%", textAlign: "center", boxSizing: "border-box", pointerEvents: "none" }}>
          ↻ {nudge}
        </div>
      )}
      {stopAsk && (
        <div data-testid="stop-ask" role="dialog" aria-modal="true" aria-label={stopWords.ask.replace("🛑 ", "")} style={{ position: "absolute", inset: 0, zIndex: 6, background: "var(--k-scrim)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: "var(--k-page)", border: "6px solid var(--k-red)", borderRadius: 22, padding: "28px 34px", maxWidth: 820, width: "100%", boxSizing: "border-box", textAlign: "center", boxShadow: "0 16px 50px rgba(0,0,0,0.45)" }}>
            <div style={{ fontWeight: 900, fontSize: "clamp(30px, 4.2vw, 48px)", color: "var(--k-strong)" }}>{stopWords.ask}</div>
            {stopWords.hint && <div style={{ marginTop: 4, fontWeight: 700, fontSize: "clamp(18px, 2vw, 24px)", color: "var(--k-strong)" }}>{stopWords.hint}</div>}
            <div style={{ marginTop: 6, fontWeight: 600, fontSize: "clamp(17px, 1.9vw, 22px)", color: "var(--k-ink-2)" }}>#{match?.number}{match?.name ? ` · ${match.name}` : ""} — No flags the garment: {stopWords.flag}.</div>
            <div style={{ marginTop: 22, display: "flex", gap: 14, justifyContent: "center", flexWrap: "wrap" }}>
              <button type="button" onClick={stopYes} style={{ padding: "18px 34px", borderRadius: 14, border: "3px solid var(--k-green)", background: "var(--k-green)", color: "var(--k-page)", fontWeight: 900, fontSize: "clamp(22px, 2.6vw, 30px)", cursor: "pointer", fontFamily: "inherit" }}>✓ Yes, it is there</button>
              <button type="button" onClick={() => actions.stopMissing(stopSeen)} style={{ padding: "18px 34px", borderRadius: 14, border: "3px solid var(--k-red)", background: "var(--k-red)", color: "var(--k-on-red)", fontWeight: 900, fontSize: "clamp(22px, 2.6vw, 30px)", cursor: "pointer", fontFamily: "inherit" }}>{stopWords.no}</button>
              <button type="button" onClick={stopBack} style={{ padding: "18px 30px", borderRadius: 14, border: "3px solid var(--k-rule-3)", background: "transparent", color: "var(--k-strong)", fontWeight: 800, fontSize: "clamp(20px, 2.3vw, 26px)", cursor: "pointer", fontFamily: "inherit" }}>← Back</button>
            </div>
          </div>
        </div>
      )}
      {isGreen && match && (
        <>
          {/* Two halves that take the room above the buttons: the number and
              name on the left, SIZE and BIN on the right, each half a size
              container so its text is sized by the half itself. */}
          <div style={{ flex: 1, minHeight: 0, width: "100%", display: "grid", gridTemplateColumns: hasSize || binNum !== null ? "1fr 1fr" : "1fr", gap: 16, padding: "0 20px", boxSizing: "border-box", alignItems: "stretch" }}>
            <div style={{ containerType: "size", minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: `min(${match.name ? 52 : 70}cqh, ${String(match.number ?? "").length > 2 ? 40 : 52}cqw)`, fontWeight: 900, color: accent, lineHeight: 0.9, maxWidth: "100%" }}>
                #{match.number}
              </div>
              {match.name && (
                <div style={{ fontFamily: FONT_DISPLAY, fontSize: `min(20cqh, ${Math.min(22, 170 / Math.max(6, String(match.name).length))}cqw)`, fontWeight: 800, color: "var(--k-strong)", lineHeight: 1, marginTop: "2cqh", maxWidth: "100%", overflowWrap: "anywhere", letterSpacing: 1 }}>
                  {match.name}
                </div>
              )}
              {match.team && <div style={{ fontSize: "min(9cqh, 8cqw)", color: "var(--k-green-ink-2)", marginTop: "2cqh", fontWeight: 700, lineHeight: 1.1, maxWidth: "100%", overflowWrap: "anywhere" }}>{match.team}</div>}
            </div>
            {(hasSize || binNum !== null) && (
              <div style={{ containerType: "size", minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", gap: "3cqh" }}>
                {hasSize && (
                  <div style={{ flex: 1, minHeight: 0, borderRadius: 24, border: "5px solid var(--k-green)", background: "var(--k-tint-green)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 4cqw", boxSizing: "border-box" }}>
                    <div style={{ fontSize: `min(${binNum !== null ? 7 : 12}cqh, ${binNum !== null ? 14 : 20}cqw)`, color: "var(--k-green-ink-2)", fontWeight: 900, letterSpacing: 3, lineHeight: 1 }}>SIZE</div>
                    <div style={{ fontFamily: FONT_DISPLAY, fontSize: `min(${binNum !== null ? 34 : 70}cqh, ${Math.min(80, Math.floor(130 / Math.max(1, String(shortSize(match.size)).length)))}cqw)`, fontWeight: 900, color: "var(--k-strong)", letterSpacing: 1, lineHeight: 1, whiteSpace: "nowrap" }}>{shortSize(match.size)}</div>{/* by width too: four letters (A-XL, A-XS) used to wrap onto two lines (the owner, 19 Nov 2026) */}
                  </div>
                )}
                {binNum !== null && (
                  <div style={{ flex: 1, minHeight: 0, borderRadius: 24, border: "5px solid var(--k-blue)", background: "var(--k-tint-blue)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 4cqw", boxSizing: "border-box" }}>
                    <div style={{ fontSize: `min(${hasSize ? 7 : 12}cqh, ${hasSize ? 14 : 20}cqw)`, color: "var(--k-blue-ink-2)", fontWeight: 900, letterSpacing: 3, lineHeight: 1 }}>BOX</div>
                    {/* The digit is limited by the box width: one digit may be wider than two, two than three (Barlow Condensed is about half an em a digit). */}
                    <div style={{ fontFamily: FONT_DISPLAY, fontSize: `min(${hasSize ? 36 : 72}cqh, ${String(binNum).length === 1 ? 120 : String(binNum).length === 2 ? 80 : String(binNum).length === 3 ? 58 : 44}cqw)`, fontWeight: 900, color: "var(--k-strong)", lineHeight: 0.95 }}>{binNum}</div>
                  </div>
                )}
              </div>
            )}
          </div>
          {extras.length > 0 && (
            <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap", justifyContent: "center", flexShrink: 0 }}>
              {extras.map(x => <span key={x} style={{ padding: "8px 18px", borderRadius: 12, border: "3px solid var(--k-amber)", background: "var(--k-tint-amber)", color: "var(--k-strong)", fontWeight: 900, fontSize: "clamp(20px, 3vw, 32px)" }}>{x}</span>)}
            </div>
          )}
          {state.note && <div style={{ marginTop: 12, fontSize: 20, color: "var(--k-amber-ink-2)" }}>✎ {state.note}</div>}
          {mode === "confirm" && (
            <>
              {match?.cameBack && (
                <div style={{ marginTop: 12, padding: "10px 26px", borderRadius: 14, background: "var(--k-page)", border: "4px solid var(--k-sky)", color: "var(--k-sky-ink)", fontWeight: 900, fontSize: "clamp(18px, 2.4vw, 28px)", textAlign: "center", maxWidth: "94%" }}>
                  {match.cameBack.was === "flag" ? `🔧 Back from repair${match.cameBack.reason ? " (" + match.cameBack.reason + ")" : ""} — check it is fixed` : "✓ Found — it was marked missing"}
                </div>
              )}
              {numberDoubt && (
                <div style={{ marginTop: 12, padding: "10px 26px", borderRadius: 14, background: "var(--k-page)", border: "4px solid var(--k-amber)", color: "var(--k-amber-ink-2)", fontWeight: 900, fontSize: "clamp(22px, 3vw, 32px)", textAlign: "center", maxWidth: "94%" }}>
                  ⚠ Camera could not see the whole number — check it is #{match.number}
                </div>
              )}
              {stopMissing && (
                <div data-testid="stop-sign" style={{ marginTop: 12, padding: "10px 26px", borderRadius: 14, background: "var(--k-page)", border: "4px solid var(--k-amber-ink)", color: "var(--k-amber-ink-3)", fontWeight: 900, fontSize: "clamp(22px, 3vw, 32px)", textAlign: "center", maxWidth: "94%" }}>
                  {stopWords.line}{/* never about the collar (the co-op and the manager, 30 Nov 2026) */}
                </div>
              )}
              {inspect && (
                <div style={{ marginTop: 12, padding: "8px 24px", borderRadius: 14, background: inspect.phase === "quick" ? "var(--k-rule-2)" : "var(--k-amber)", color: inspect.phase === "quick" ? "var(--k-strong)" : "var(--k-page)", fontWeight: 900, fontSize: "clamp(20px, 2.6vw, 26px)", letterSpacing: 0.5 }}>
                  🔍 {inspectLabel(inspect, inspect?.checks || CHECKS)}
                </div>
              )}
              {mustCheck.length > 0 && (
              <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center", alignItems: "center", padding: "0 20px" }}>
                <span style={{ fontSize: 18, color: "var(--k-green-ink-2)", fontWeight: 700, marginRight: 6 }}>Tick each</span>
                {mustCheck.map(c => {
                  const on = isTicked(c.id), next = !on && toTick[0]?.id === c.id;
                  return (
                    <button key={c.id} onClick={() => toggleTick(c.id)} aria-pressed={on}
                      style={{ padding: "7px 16px", borderRadius: 999, cursor: "pointer", border: `3px solid ${on ? "var(--k-green)" : next ? "var(--k-amber-ink-2)" : "var(--k-tint-green-line)"}`, background: on ? "var(--k-green)" : "var(--k-tint-green)", color: on ? "var(--k-page)" : "var(--k-strong)", fontWeight: 800, fontSize: "clamp(18px, 2.1vw, 23px)", whiteSpace: "nowrap", fontFamily: "inherit" }}>
                      {on ? "☑" : "☐"} {c.label}{inspect?.phase === "quick" && !c.quick ? " ⚠" : ""}
                    </button>
                  );
                })}
              </div>
              )}
              {lookAt.length > 0 && (
              <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center", alignItems: "center", padding: "0 20px" }}>{/* a quick look: the common faults, big, to look at, nothing to tick (the owner, 23 Nov 2026) */}
                <span style={{ fontSize: 18, color: "var(--k-green-ink-2)", fontWeight: 700, marginRight: 6 }}>Look at</span>
                {lookAt.map(c => (
                  <span key={c.id} style={{ padding: "8px 22px", borderRadius: 999, border: "3px solid var(--k-amber-ink-2)", background: "var(--k-tint-amber)", color: "var(--k-strong)", fontWeight: 900, fontSize: "clamp(22px, 2.6vw, 30px)", whiteSpace: "nowrap" }}>{c.label}</span>
                ))}
              </div>
              )}
              {alsoLook.length > 0 && (
                <div style={{ marginTop: 8, fontSize: "clamp(16px, 1.8vw, 20px)", color: "var(--k-teal-ink)", opacity: 0.85, textAlign: "center", padding: "0 20px" }}>
                  Also look for: {alsoLook.map(c => c.label).join(" · ")}
                </div>
              )}
              {/* No order notes on the green (UAT, 14 Dec 2026): they stay in the header. */}
              <div style={{ marginTop: 12, display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", padding: "0 6px" }}>
                {options.map((o, i) => optionButton(o, i))}
              </div>
            </>
          )}
          {mode === "done" && <div style={{ fontSize: 32, color: "var(--k-green-ink)", marginTop: 20, opacity: 0.85 }}>Next garment…</div>}
        </>
      )}

      {/* ── YELLOW: pick / close ── */}
      {isList && (
        <>
          {/* The number read, big, so the operator knows the read was right before the green
              screen (the owner, 19 Nov 2026); the typed number when the operator typed. */}
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: "clamp(56px, 13cqh, 128px)", fontWeight: 900, color: "var(--k-strong)", lineHeight: 0.95, textAlign: "center", padding: "0 24px", maxWidth: "100%", overflowWrap: "anywhere" }}>
            {state.typed
              ? `#${state.typed.number || "?"}${state.typed.name ? " · " + state.typed.name : ""}`
              : `#${detected?.number || "?"}${detected?.number && detected?.number_complete === false ? "?" : ""}${detected?.name ? " · " + detected.name + (detected.name_complete === false ? "…" : "") : ""}`}
          </div>

          {state.twinOf && !state.typed && <div style={{ fontSize: 17, color: "var(--k-stone-ink)", textAlign: "center", marginTop: 4 }}>{`${detected?.number || "?"} or ${state.twinOf}? both are listed · #${detected?.number || "?"} first`}</div>}
          {lastRank < 2 && <div style={{ fontSize: 17, color: "var(--k-stone-ink)", textAlign: "center", marginTop: 4 }}>{lastRank === 0 ? `${shortSize(lastSize)} first · the last garment` : `${lastSizeLetter(lastSize)} sizes first · the last garment was ${shortSize(lastSize)}`}</div>}
          <div style={{ fontSize: 20, color: "var(--k-stone-ink-2)", marginBottom: 16, textAlign: "center", fontFamily: FONT_READ }}>
            {/* Typed by hand: what was typed, not the camera's empty read ("Read: #? · no name"; code review, low finding). */}
            {state.typed ? `Typed: #${state.typed.number || "?"}${state.typed.name ? " · " + state.typed.name : ""}` : <>
            Read: #{detected?.number || "?"}{detected?.number && detected?.number_complete === false ? "?" : ""}{detected?.name ? ` · ${detected.name}${detected.name_complete === false ? "…" : ""}` : " · no name"}{detected?.jersey_colour ? ` · ${detected.jersey_colour} garment` : ""}
            </>}
            {binFieldOf(binMap) !== "size" && diff.some(f => f !== "number" && f !== "name") && <span style={{ marginLeft: 12, color: accent }}>· differs by {diff.filter(f => f !== "number" && f !== "name").map(cap).join(" and ")}</span>}{/* the team (or an extra column), whether or not the names differ too (review, 24 Nov 2026); a number or a name that differs is plain to see on the tiles */}
          </div>
          <div ref={listRef} style={{ width: candidates.length > 3 ? "100%" : "calc(50% + 20px)", maxWidth: candidates.length > 3 ? 1600 : 820, padding: "0 24px", boxSizing: "border-box", flex: "0 1 auto", minHeight: 0, overflowY: "auto" }}>{/* the list takes all the room left on the screen (a 27 in panel shows far more than half), and scrolls only past that. One column (three rows or fewer) is exactly as wide as one column of the two-column list (half the panel less the gap: 50% + 20px of padding), centred, and its tiles' text is bigger (the owner, 23 Nov 2026: the one-column tiles were nearly twice as wide; three rows still fit without scrolling) */}
            {candidates.length === 0 && (
              <div style={{ textAlign: "center", color: "var(--k-amber-ink-2)", fontSize: 22, padding: 16 }}>{/* a typed number on no row: "#88 is not on the roster — check the number" (M18) */}{state.typed && state.reason ? state.reason : "No rows to choose from."}</div>
            )}
            {candidates.length > 0 && candidates.every(isDone) && (
              <div style={{ textAlign: "center", color: "var(--k-amber-ink-2)", fontSize: 20, padding: "8px 0 12px" }}>All of these already passed.</div>
            )}
            <div style={twoColumns(candidates.length)}>
              {options.map((o, i) => o.candidate && (
                <CandidateRow key={o.id} c={o.candidate} diff={diff} extraCols={extraCols} selected={i === selectedIdx} disabled={o.disabled} accent={accent} big={oneColBig} sizeBig={binFieldOf(binMap) === "size"}
                  seenName={state.typed ? state.typed.name : detected?.name_complete === false ? "" : detected?.name} seenBy={state.typed ? "typed" : "camera"} /* a name cut off by the camera ("STEPHEN…") is not marked: its missing end is not a misspelling */
                  onClick={() => fire(o)} onHover={() => hover(i)} />
              ))}
            </div>
          </div>
          <div style={{ marginTop: 14, display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center" }}>
            {options.map((o, i) => !o.candidate && optionButton(o, i))}
          </div>
        </>
      )}

      {/* ── YELLOW: "Not on the roster" asks the size first, for the ticket ── */}
      {isSizePick && (
        <>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: "clamp(44px, 10cqh, 96px)", fontWeight: 900, color: "var(--k-strong)", lineHeight: 1, textAlign: "center", padding: "0 24px" }}>
            #{detected?.number || "?"}{detected?.name ? ` · ${detected.name}` : ""}
          </div>
          <div style={{ fontSize: "clamp(26px, 4vw, 44px)", fontWeight: 900, color: accent, margin: "8px 0 16px", textAlign: "center", padding: "0 24px", lineHeight: 1.1 }}>{mode === "listFlag" ? "What is wrong?" : state.kind === "dup" ? "Duplicate — what size is it?" : "Not on the roster — what size is it?"}</div>
          {state.threw && (
            <div style={{ fontSize: "clamp(20px, 2.4vw, 28px)", fontWeight: 800, color: "var(--k-red-ink-3)", background: "var(--k-tint-red)", border: "2px solid var(--k-red)", borderRadius: 12, padding: "8px 18px", marginBottom: 14, textAlign: "center" }}>
              🗑 Throw away the tickets that printed for {state.threw}. Pick the right size.
            </div>
          )}
          {mode === "offSize" ? (
            <div style={{ width: "100%", maxWidth: 1400, padding: "0 24px", boxSizing: "border-box", maxHeight: "72%", overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
              {(state.sizes || []).map((g, gi) => (
                <div key={g.label} style={{ display: "flex", alignItems: "stretch", gap: 10 }}>
                  <div style={{ width: 150, flexShrink: 0, display: "flex", alignItems: "center", fontSize: "clamp(22px, 2.4vw, 32px)", fontWeight: 900, color: "var(--k-amber-ink-3)" }}>{g.label}</div>
                  <div style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 10 }}>
                    {options.map((o, i) => o.group !== gi ? null : (
                      <button key={o.id} onClick={() => fire(o)} onMouseEnter={() => hover(i)} data-sel={i === selectedIdx ? "1" : undefined}
                        style={{ padding: "12px 6px", borderRadius: 14, border: `3px solid ${i === selectedIdx ? accent : "color-mix(in srgb, var(--k-strong) 14%, transparent)"}`, background: i === selectedIdx ? "var(--k-tint-amber)" : "color-mix(in srgb, var(--k-strong) 4%, transparent)", color: "var(--k-strong)", cursor: "pointer", fontFamily: FONT_DISPLAY, fontSize: "clamp(30px, 3.4vw, 50px)", fontWeight: 800, lineHeight: 1, ...liftSt(i === selectedIdx) }}>
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div style={{ display: "flex", gap: 12, marginTop: 6, flexWrap: "wrap" }}>
                {options.map((o, i) => o.group !== undefined ? null : (
                  <button key={o.id} onClick={() => fire(o)} onMouseEnter={() => hover(i)} data-sel={i === selectedIdx ? "1" : undefined}
                    style={{ flex: 1, minWidth: 220, padding: "16px 20px", borderRadius: 14, border: `3px solid ${i === selectedIdx ? accent : o.on ? "var(--k-green)" : "color-mix(in srgb, var(--k-strong) 14%, transparent)"}`, background: o.on ? "var(--k-tint-green)" : i === selectedIdx ? "var(--k-tint-amber)" : "color-mix(in srgb, var(--k-strong) 4%, transparent)", color: "var(--k-strong)", cursor: "pointer", fontSize: "clamp(22px, 2.4vw, 30px)", fontWeight: 800, ...liftSt(i === selectedIdx) }}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
          <div style={{ width: "100%", maxWidth: 1200, padding: "0 24px", boxSizing: "border-box", maxHeight: "68%", overflowY: "auto", ...twoColumns(options.length) }}>
            {options.map((o, i) => {
              const sel = i === selectedIdx;
              return (
                <button key={o.id} onClick={() => fire(o)} onMouseEnter={() => hover(i)} data-sel={sel ? "1" : undefined}
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderRadius: 14, border: `3px solid ${sel ? accent : "color-mix(in srgb, var(--k-strong) 14%, transparent)"}`, background: sel ? "var(--k-tint-amber)" : "color-mix(in srgb, var(--k-strong) 4%, transparent)", color: "var(--k-strong)", cursor: "pointer", textAlign: "left", ...liftSt(sel) }}>
                  <span style={{ fontFamily: o.id.startsWith("sz") ? FONT_DISPLAY : FONT_UI, fontSize: o.id.startsWith("sz") ? "clamp(34px, 3.6vw, 52px)" : 22, fontWeight: 800, lineHeight: 1 }}>{o.label}</span>
                  <span style={hintSt(sel, accent)} aria-hidden="true">←</span>
                </button>
              );
            })}
          </div>
          )}
        </>
      )}

      {/* ── CLEAN IT NOW / CUT IT NOW: dirt wiped off, a loose thread cut, at the station; the garment stays passed, the flag is on the record ── */}
      {isClean && (
        <>
          <div style={{ fontSize: 80, lineHeight: 1, marginBottom: 4 }}>{fixIn?.emoji}</div>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: "clamp(56px, 9vw, 120px)", fontWeight: 900, color: accent, textAlign: "center", padding: "0 24px", lineHeight: 0.95, marginTop: 4 }}>{fixIn?.title}</div>
          {match && (
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: "clamp(30px, 4.5vw, 52px)", fontWeight: 700, color: "var(--k-sky-ink-2)", marginTop: 14, textAlign: "center" }}>
              #{match.number}{match.name ? ` · ${match.name}` : ""}{match.size ? ` · ${shortSize(match.size)}` : ""}
            </div>
          )}
          <div style={{ fontSize: 26, color: "var(--k-sky-ink-3)", marginTop: 14, textAlign: "center", padding: "0 40px", maxWidth: 820, lineHeight: 1.4 }}>
            {fixIn?.text} {state.reopened && state.late !== false ? <>It <strong>stays passed</strong></> : <>Clean, it goes back to the <strong>green screen</strong></>}; the record keeps the flag.{/* fixed at the station is still a flag, resolved at once (the owner, 25 Nov 2026); "stays passed" only for a garment that had passed (1 Dec 2026: it said so on a green too) */}
          </div>
          <div style={{ marginTop: 28, display: "flex", gap: 14, flexWrap: "wrap", justifyContent: "center" }}>
            {options.map((o, i) => optionButton(o, i))}
          </div>
        </>
      )}

      {/* ── RED, flagged, with a damage photo: the photo fills the screen ── */}
      {compact && (
        <>
          <div style={{ flexShrink: 0, display: "flex", alignItems: "baseline", justifyContent: "center", flexWrap: "wrap", columnGap: "2cqw", rowGap: 4, padding: "0 20px", textAlign: "center" }}>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: "clamp(30px, 7cqh, 72px)", fontWeight: 900, color: accent, lineHeight: 1 }}>🛑 FLAGGED</span>
            {(match || detected) && (
              <span style={{ fontFamily: FONT_DISPLAY, fontSize: "clamp(24px, 5.5cqh, 56px)", fontWeight: 700, color: "var(--k-red-ink-2)", lineHeight: 1 }}>
                {match ? `#${match.number}${match.name ? ` · ${match.name}` : ""}${match.size ? ` · ${shortSize(match.size)}` : ""}` : `#${detected.number || "?"}${detected.name ? ` · ${detected.name}` : ""}`}
              </span>
            )}
            {state.reason && <span style={{ fontFamily: FONT_DISPLAY, fontSize: "clamp(24px, 5.5cqh, 56px)", fontWeight: 800, color: "var(--k-strong)", lineHeight: 1 }}>{state.reason}</span>}
          </div>
          <div style={{ flexShrink: 0, fontSize: "clamp(15px, 2.6cqh, 24px)", fontWeight: 700, color: "var(--k-red-ink-3)", marginTop: "0.8cqh", textAlign: "center", padding: "0 20px" }}>Stick a ticket on it and put it in the DAMAGED box.</div>
          <div style={{ flex: "1 1 0", minHeight: 0, width: "100%", display: "flex", justifyContent: "center", alignItems: "center", gap: 20, margin: "1cqh 0", padding: "0 20px", boxSizing: "border-box" }}>
            {state.spots?.length > 0 && <div style={{ flexShrink: 0, textAlign: "center" }}><GarmentMap kind={state.garment} spots={state.spots} fit={{ cqh: 26, cqw: 15 }} title={spotWords(state.garment, state.spots)} /><div style={{ fontSize: "clamp(14px, 2.2cqh, 20px)", color: "var(--k-amber-ink-3)", fontWeight: 700, marginTop: 4, maxWidth: "34cqw" }}>{spotWords(state.garment, state.spots)}</div></div>}
            {framing
              ? <LiveFrame stream={stream} rotation={rotation} maxWidth={state.spots?.length > 0 ? "58%" : "100%"} />
              : <img src={damagePhotos[damagePhotos.length - 1]} alt="" style={{ height: "100%", width: "auto", maxWidth: state.spots?.length > 0 ? "58%" : "100%", objectFit: "contain", borderRadius: 12, border: "3px solid var(--k-red-ink-2)", boxSizing: "border-box", background: "#000" }} />}
          </div>
          <div style={{ flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", flexWrap: "wrap", columnGap: 28, rowGap: 4, padding: "0 20px", fontSize: "clamp(15px, 2.4cqh, 21px)", color: "var(--k-red-ink-3)", fontWeight: 700 }}>
            <span>{framing
              ? `📷 Set the damage in the picture, then press Take photo${damagePhotos.length ? ` · ${damagePhotos.length} taken` : ""}`
              : `✓ ${damagePhotos.length > 1 ? `${damagePhotos.length} damage photos` : "Damage photo"} saved for the supervisor`}</span>
            {ticket && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 10, fontWeight: 400, color: ticket.status === "done" ? "var(--k-red-ink-3)" : ticket.status === "printing" ? "var(--k-red-ink-2)" : "var(--k-amber-ink)" }}>
                <span>{ticket.status === "printing" ? "🖨 Printing the flag ticket…" : ticket.status === "done" ? "🖨 2 flag tickets printed" : ticket.status === "none" ? "🖨 No label printer for this station — write the ticket by hand" : `🖨 Ticket not printed: ${ticket.message}`}</span>
                {ticket.status !== "printing" && <button data-click-only onClick={() => reprintTicket?.(state.entryId)} title="Print this garment's flag ticket again" style={{ ...btnGhost, padding: "4px 10px", fontSize: 14, borderColor: "var(--k-red-ink-2)", color: "var(--k-red-ink-3)" }}>Reprint</button>}
              </span>
            )}
          </div>
          <div style={{ flexShrink: 0, marginTop: "1.2cqh", display: "flex", gap: 14, flexWrap: "wrap", justifyContent: "center" }}>
            {options.map((o, i) => optionButton(o, i))}
          </div>
        </>
      )}

      {/* ── RED: not found / API error / duplicate / supervisor ── */}
      {isRed && !compact && (
        <>
          <div style={{ fontSize: 80, lineHeight: 1, marginBottom: 4 }}>{mode === "supervisor" ? "🛑" : mode === "duplicate" ? "⚠️" : "🚩"}</div>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: "clamp(56px, 9vw, 120px)", fontWeight: 900, color: accent, textAlign: "center", padding: "0 24px", lineHeight: 0.95, marginTop: 4 }}>
            {mode === "supervisor" ? "FLAGGED" : mode === "duplicate" ? (match?.scanned === "flag" ? "FLAGGED" : "ALREADY DONE") : state.title || "NOT FOUND"}
          </div>
          {(match || detected) && (
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: "clamp(30px, 4.5vw, 52px)", fontWeight: 700, color: "var(--k-red-ink-2)", marginTop: 14, textAlign: "center" }}>
              {match ? `#${match.number}${match.name ? ` · ${match.name}` : ""}${match.size ? ` · ${shortSize(match.size)}` : ""}` : `#${detected.number || "?"}${detected.name ? ` · ${detected.name}` : ""}`}
            </div>
          )}
          {state.reason && mode !== "supervisor" && (
            <div style={{ fontSize: 26, color: "var(--k-red-ink-2)", marginTop: 12, textAlign: "center", padding: "0 40px", maxWidth: 820, opacity: 0.95, lineHeight: 1.4 }}>
              {state.reason}
            </div>
          )}
          {mode === "supervisor" && (
            <>
              {(state.reason || state.spots?.length > 0) && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 24, flexWrap: "wrap", marginTop: 10, padding: "0 30px" }}>
                  {state.reason && <div style={{ fontFamily: FONT_DISPLAY, fontSize: "clamp(30px, 4.5vw, 52px)", fontWeight: 800, color: "var(--k-strong)", textAlign: "center" }}>{state.reason}</div>}
                  {/* Where it was marked: what the ticket prints (read only). */}
                  {state.spots?.length > 0 && <GarmentMap kind={state.garment} spots={state.spots} fit={{ cqh: 22, cqw: 20 }} title={spotWords(state.garment, state.spots)} />}
                </div>
              )}
              {state.spots?.length > 0 && <div style={{ fontSize: 20, fontWeight: 700, color: "var(--k-amber-ink-3)", marginTop: 6, textAlign: "center", padding: "0 30px" }}>{spotWords(state.garment, state.spots)}</div>}
              <div style={{ fontSize: 24, fontWeight: 700, color: "var(--k-red-ink-3)", marginTop: 10, textAlign: "center", padding: "0 40px", maxWidth: 820, lineHeight: 1.35 }}>Stick a ticket on it and put it in the DAMAGED box.</div>
            </>
          )}
          {mode === "supervisor" && damagePhotos.length > 0 && (
            <div style={{ marginTop: 10, textAlign: "center" }}>
              {/* Big enough to see whether the shot shows the damage (the owner, 17 Nov 2026: at 18vh it was too small to tell); the screen scrolls when it does not fit. */}
              <img src={damagePhotos[damagePhotos.length - 1]} alt="" style={{ height: "38cqh", maxWidth: "88cqw", aspectRatio: "4 / 3", objectFit: "cover", borderRadius: 12, border: "3px solid var(--k-red-ink-2)", display: "block", margin: "0 auto" }} />
              <div style={{ fontSize: 20, color: "var(--k-red-ink-3)", marginTop: 4, fontWeight: 700 }}>✓ {damagePhotos.length > 1 ? `${damagePhotos.length} damage photos` : "Damage photo"} saved for the supervisor</div>
            </div>
          )}
          {mode === "supervisor" && damagePhotos.length === 0 && canPhoto && (
            <div style={{ fontSize: 22, color: "var(--k-red-ink-3)", marginTop: 14, textAlign: "center", padding: "0 40px", maxWidth: 820, lineHeight: 1.35 }}>
              {state.photoFirst ? "Set the problem under the camera, then press Enter: the photo is taken at once, for the supervisor." : "The scan photo goes with it. If the problem is somewhere else — the front, a sleeve — take a photo of that."}
            </div>
          )}
          {mode === "supervisor" && ticket && (
            <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 10, fontSize: 19, color: ticket.status === "done" ? "var(--k-red-ink-3)" : ticket.status === "printing" ? "var(--k-red-ink-2)" : "var(--k-amber-ink)" }}>
              <span>{ticket.status === "printing" ? "🖨 Printing the flag ticket…" : ticket.status === "done" ? "🖨 2 flag tickets printed" : ticket.status === "none" ? "🖨 No label printer for this station — write the ticket by hand" : `🖨 Ticket not printed: ${ticket.message}`}</span>
              {ticket.status !== "printing" && <button data-click-only onClick={() => reprintTicket?.(state.entryId)} title="Print this garment's flag ticket again" style={{ ...btnGhost, padding: "4px 10px", fontSize: 14, borderColor: "var(--k-red-ink-2)", color: "var(--k-red-ink-3)" }}>Reprint</button>}
            </div>
          )}
          {mode === "flag" && state.title === "SCAN FAILED" && (
            <div style={{ fontSize: 21, color: "var(--k-orange-ink)", marginTop: 16, textAlign: "center" }}>Check the network.</div>
          )}
          <div style={{ marginTop: 28, display: "flex", gap: 14, flexWrap: "wrap", justifyContent: "center" }}>
            {options.map((o, i) => optionButton(o, i))}
          </div>
        </>
      )}

      {/* ── MANUAL entry and its confirmation ── */}
      {mode === "manual" && (
        <ManualEntryForm detected={detected} initial={state.initial} teams={state.teams || []} onSubmit={actions.manualSubmit} onBack={actions.back} />
      )}
      {/* ── WHERE IS THE DAMAGE: tap it on the garment, front and back ── */}
      {isLocate && (
        <>
          <div style={{ flexShrink: 0, fontSize: "clamp(28px, 5.5cqh, 52px)", fontWeight: 900, color: accent, textAlign: "center", lineHeight: 1.05, padding: "0 24px" }}>Where is the damage?</div>
          <div style={{ flexShrink: 0, display: "flex", alignItems: "baseline", justifyContent: "center", flexWrap: "wrap", columnGap: 18, rowGap: 2, marginTop: 4, padding: "0 24px", textAlign: "center" }}>
            {(match || detected) && (
              <span style={{ fontFamily: FONT_DISPLAY, fontSize: "clamp(26px, 4.8cqh, 48px)", fontWeight: 800, color: "var(--k-strong)", lineHeight: 1 }}>
                {match ? `#${match.number}${match.name ? ` · ${match.name}` : ""}${match.size ? ` · ${match.size}` : ""}` : `#${detected.number || "?"}${detected.name ? ` · ${detected.name}` : ""}`}
              </span>
            )}
            {state.reason && <span style={{ fontFamily: FONT_DISPLAY, fontSize: "clamp(26px, 4.8cqh, 48px)", fontWeight: 800, color: "var(--k-red-ink-2)", lineHeight: 1 }}>{state.reason}</span>}
          </div>
          <div style={{ flexShrink: 0, fontSize: "clamp(17px, 2.4cqh, 24px)", color: "var(--k-violet-ink-2)", marginTop: 6, textAlign: "center", padding: "0 24px" }}>
            Tap where it is, up to {maxSpots()} spots, front or back. Tap a spot to take it off.
          </div>
          <div style={{ flex: "1 1 auto", minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center", margin: "1.2cqh 0", width: "100%" }}>
            <GarmentMap kind={state.garment} spots={state.spots || []} fit={{ cqh: 52, cqw: 44 }} stackFit={{ cqh: 22, cqw: 88 }}
              onTap={spot => actions.locateTap(spot)} onRemove={i => actions.locateRemove(i)} />
          </div>
          <div style={{ flexShrink: 0, minHeight: "1.3em", fontSize: "clamp(18px, 2.8cqh, 28px)", fontWeight: 800, color: (state.spots || []).length ? "var(--k-amber-ink-3)" : "var(--k-ink-3b)", textAlign: "center", padding: "0 24px" }}>
            {(state.spots || []).length ? spotWords(state.garment, state.spots) : "Nothing marked yet"}
          </div>
          <div style={{ flexShrink: 0, marginTop: "1.2cqh", display: "flex", gap: 14, flexWrap: "wrap", justifyContent: "center" }}>
            {options.map((o, i) => optionButton(o, i))}
          </div>
        </>
      )}

      {/* ── REASONS menu ── */}
      {isMenu && (
        <>
          <div style={{ fontSize: 56, lineHeight: 1, marginBottom: 4 }}>✎</div>
          <div style={{ fontSize: "clamp(28px, 4.5vw, 44px)", fontWeight: 900, color: accent, marginBottom: 6, textAlign: "center" }}>{openGroup ? `${openGroup.label} — what's wrong?` : "What's wrong with it?"}</div>
          {match && <div style={{ fontSize: 22, color: "var(--k-violet-ink-2)", marginBottom: 16 }}>#{match.number}{match.name ? <> · <span style={{ fontFamily: FONT_READ }}>{match.name}</span></> : ""}{match.size ? ` · ${shortSize(match.size)}` : ""}</div>}
          {/* Over ten tiles (Decoration, 12 faults and Back) in three columns, so nothing scrolls at 1080p. */}
          <div data-testid="reason-tiles" style={{ width: "100%", maxWidth: 1200, padding: "0 24px", boxSizing: "border-box", maxHeight: "68%", overflowY: "auto", ...(options.length > 10 ? { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, alignItems: "stretch" } : twoColumns(options.length)) }}>
            {options.map((o, i) => {
              const sel = i === selectedIdx;
              return (
                // e.detail > 1: the second click of a double click or double tap. An area opens on the
                // first, and the second must not land on the fault now under the finger and flag it.
                <div key={o.id} onClick={e => { if (e.detail > 1) return; fire(o); }} onMouseEnter={() => hover(i)} data-sel={sel ? "1" : undefined}
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: o.area ? "18px 22px" : "12px 18px", borderRadius: 12, minWidth: 0, border: `3px solid ${sel ? accent : "color-mix(in srgb, var(--k-strong) 12%, transparent)"}`, background: sel ? "var(--k-tint-violet)" : "color-mix(in srgb, var(--k-strong) 4%, transparent)", cursor: "pointer", ...liftSt(sel) }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: o.area ? 30 : 24, fontWeight: o.area ? 800 : 700, color: "var(--k-strong)" }}>{o.label}</div>
                    {o.hint && <div style={{ fontSize: 16, fontWeight: 500, color: "var(--k-violet-ink-2)", marginTop: 2 }}>{o.hint}</div>}
                  </div>
                  <span style={hintSt(sel, accent)} aria-hidden="true">←</span>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Progress bar on the green flash */}
      {mode === "done" && (
        <div style={{ position: "absolute", bottom: 0, left: 0, height: 6, width: "100%", background: "var(--k-bg-green)" }}>
          <div ref={el => { if (el) { el.style.transition = "width 0.7s linear"; requestAnimationFrame(() => { el.style.width = "0%"; }); } }}
            style={{ height: "100%", background: "var(--k-green)", width: "100%" }} />
        </div>
      )}

      {state.scan?.thumb && mode !== "done" && !isMenu && !isLocate && !compact && !isList && !isSizePick && (   /* not on the pick list: the room goes to the list (owner, 19 Nov 2026) */   // not on the compact flagged screen: it sat under the buttons on a narrow window
        <div title="What the camera read" style={{ position: "absolute", ...(isGreen ? { top: 12 } : { bottom: 12 }), left: 12, opacity: isGreen ? 0.5 : 0.6 }}>
          <img src={state.scan.thumb} alt="" style={{ width: isGreen ? 80 : 120, height: isGreen ? 60 : 90, objectFit: "cover", borderRadius: 8 }} />
        </div>
      )}
      {!embedded && mode !== "manual" && !compact && <LivePreview stream={stream} rotation={rotation} />}
    </div>
  );
}

// ── Result card (flag resolution) ─────────────────────────────────────────────
// `canResolve`: Accept / Reject / Note are the supervisor's call; the operator sees the flag without them.
function ResultCard({ result, onResolve, canResolve = true }) {
  const [note, setNote] = useState("");
  const isManual  = result.status === S_MANUAL && !result.resolution && !result.outcome;    // entered by hand, awaiting sign-off (an order saved before 20 Nov 2026)
  const isFlagged = (result.status === S_FLAGGED && !result.outcome) || isManual;           // accepted or rejected: resolved, still a flag in the reports (M6)
  return (
    <div style={{ ...card, border: `1px solid ${statusColor(result.status)}`, background: isFlagged ? "var(--k-tint-red-faint)" : "color-mix(in srgb, var(--k-ink-5) 8%, transparent)", padding: "6px 10px" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        {result.thumb && <img src={result.thumb} alt="" style={{ width: 44, height: 33, objectFit: "cover", borderRadius: 4, flexShrink: 0 }} />}
        <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: statusColor(result.status), whiteSpace: "nowrap" }}>
            {isManual ? "✍ By hand" : isFlagged ? "🚩 Flagged" : "🔧 Resolved"}
          </span>
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 800, lineHeight: 1 }}>
            {result.match ? `#${result.match.number}${result.match.name ? " · " + result.match.name : ""}` : `#${result.detected?.number || "?"}${result.detected?.name ? " · " + result.detected.name : ""}`}
          </span>
          {result.reason     && <span style={{ fontSize: 13, color: "var(--k-red-ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{result.reason}</span>}
          {result.spots?.length > 0 && <span style={{ fontSize: 13, color: "var(--k-amber-ink-3)" }}>{spotWords(result.garment, result.spots)}</span>}
          {result.resolution && <span style={{ fontSize: 13, color: "var(--k-ink-2)" }}>{result.resolution}</span>}
        </div>
        {result.spots?.length > 0 && <GarmentMap kind={result.garment} spots={result.spots} height={40} captions={false} title={spotWords(result.garment, result.spots)} />}
      </div>
      {isFlagged && canResolve && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--k-rule)" }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button onClick={() => onResolve(result.id, "accept", note)} style={{ ...btnSm, background: "var(--k-tint-green)",  color: "var(--k-green)", border: "1px solid var(--k-green)" }}>✓ Accept — counts as passed</button>
            <button onClick={() => onResolve(result.id, "reject", note)} style={{ ...btnSm, background: "var(--k-tint-red)",  color: "var(--k-red)", border: "1px solid var(--k-red)" }}>✗ Reject — sent for rework</button>
            <button onClick={() => onResolve(result.id, "note",   note)} style={{ ...btnSm, background: "var(--k-tint-violet)", color: "var(--k-indigo)", border: "1px solid var(--k-indigo)" }}>📝 Note only</button>
          </div>
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="Optional note…"
            style={{ marginTop: 8, width: "100%", boxSizing: "border-box", padding: "8px 12px", borderRadius: 6, border: "1px solid var(--k-rule-3)", background: "var(--k-field)", color: "var(--k-ink-1)", fontSize: 15 }} />
        </div>
      )}
    </div>
  );
}

// ── Help ──────────────────────────────────────────────────────────────────────
// The cheat sheet inside the app (the owner, 1 Dec 2026). The topics are data in src/lib/help.js; this draws them.
// Opened from the header's ❓ Help (every station topic), the board's (every board topic), the ? Help on a result
// screen and the ? Help over every dialog (only that screen's topics: helpFor(screen)).
//
// Keys: every dialog listens on window in the capture phase, so a listener added when Help opens would run after
// theirs and the pedal would act on the dialog under Help. This one is added when the module loads, before any
// dialog's, and hands every key to the open Help (window.__jqcHelpKey), which stops it there: under Help no key
// reaches anything else. Kept on window so a hot reload does not leave a guard that reads an old variable.
// The flag catalogue the admin panel saved (src/lib/flags.js): in use from the start for the board's
// reports and the menu; an order takes the newest when it starts and keeps it to its end (flagsRef).
setFlagCatalogue(cachedFloorConfig()?.flags);

if (typeof window !== "undefined" && !window.__jqcHelpGuard) {
  window.__jqcHelpGuard = true;
  window.addEventListener("keydown", e => { const h = window.__jqcHelpKey; if (h) h(e); }, true);
}

// Print buttons answer a click or a tap only (the co-op, 2 Dec 2026: Enter held on a focused Print button
// repeated it and the Zebra printed team labels until it was switched off). A button marked data-click-only,
// or any button inside an element so marked (the Print menu), ignores a click the keyboard made: Enter or
// Space (the pedal is Enter, a held key repeats). The browser gives such a click detail 0; a mouse click or
// a tap has 1 or more. Kept on window, like the Help guard, so a hot reload adds it once.
if (typeof window !== "undefined" && !window.__jqcClickOnly) {
  window.__jqcClickOnly = true;
  // The browser clicks a focused button in the same task as the key (Enter on keydown, every repeat too;
  // Space on keyup), so a key marks only the task it is in.
  let keyNow = false;
  const mark = () => { keyNow = true; setTimeout(() => { keyNow = false; }, 0); };
  window.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") mark(); }, true);
  window.addEventListener("keyup", e => { if (e.key === " " || e.key === "Spacebar") mark(); }, true);
  window.addEventListener("click", e => {
    if (e.detail !== 0 || !keyNow) return;
    const b = e.target?.closest?.("button");
    if (!b || !b.closest("[data-click-only]")) return;
    e.preventDefault(); e.stopPropagation();
  }, true);
}

// A text with its **buttons** drawn as buttons.
function HelpText({ text }) {
  return helpParts(text).map((p, i) => p.button
    ? <span key={i} style={{ display: "inline-block", border: "1px solid var(--k-rule-3)", background: "var(--k-field)", borderRadius: 6, padding: "0 8px", margin: "1px 1px", fontWeight: 700, whiteSpace: "nowrap", color: "var(--k-ink-0)" }}>{p.t}</span>
    : <Fragment key={i}>{p.t}</Fragment>);
}

// Small drawings of the screens a topic talks about, drawn here in the station's colours (no screenshots to keep up).
function HelpPicture({ kind }) {
  const frame = (bg, children, line = "var(--k-rule-3)") => (
    <div aria-hidden="true" style={{ width: 280, flexShrink: 0, background: bg, border: `2px solid ${line}`, borderRadius: 12, padding: 12, boxSizing: "border-box", fontSize: 13, color: "var(--k-ink-1)", lineHeight: 1.3, userSelect: "none" }}>{children}</div>
  );
  const btn = (t, primary = false, colour = "var(--k-blue)") => (
    <span style={{ display: "inline-block", padding: "4px 10px", borderRadius: 7, fontWeight: 700, fontSize: 12, border: `1.5px solid ${colour}`, background: primary ? colour : "var(--k-card)", color: primary ? "var(--k-on-blue)" : colour, marginRight: 6, marginTop: 6 }}>{t}</span>
  );
  const big = (t, colour, size = 30) => <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: size, color: colour, lineHeight: 1 }}>{t}</div>;
  const row = (l, r, on = false) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 8px", borderRadius: 6, marginTop: 4, background: on ? "var(--k-card)" : "transparent", border: on ? "2px solid var(--k-amber)" : "1px solid var(--k-rule-2)" }}>
      <span><b style={{ fontFamily: FONT_DISPLAY, fontSize: 18 }}>{l[0]}</b> {l[1]}</span><b style={{ fontFamily: FONT_DISPLAY, fontSize: 18 }}>{r}</b>
    </div>
  );
  switch (kind) {
    case "green": return frame("var(--k-bg-green)", <>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <div>{big("#23", "var(--k-green-ink)", 40)}<div style={{ fontWeight: 800, fontSize: 16 }}>SMITH</div><div>Hawks</div></div>
        <div style={{ textAlign: "right" }}><div style={{ fontSize: 11 }}>SIZE</div>{big("A-L", "var(--k-ink-0)", 26)}<div style={{ fontSize: 11, marginTop: 4 }}>BOX</div>{big("3", "var(--k-ink-0)", 26)}</div>
      </div>
      {btn("✓ Confirm", true, "var(--k-green)")}{btn("🚩 Flag", false, "var(--k-red)")}
    </>, "var(--k-green)");
    case "stop": return frame("var(--k-bg-stop)", <>
      {big("#23", "var(--k-ink-0)", 34)}<div style={{ fontWeight: 800 }}>SMITH · Hawks</div>
      <div style={{ marginTop: 6, fontWeight: 800 }}>🛑 No STOP sign seen</div>
      {btn("STOP sign", false, "var(--k-ink-0)")}{btn("✓ Confirm", false, "var(--k-ink-3)")}
    </>, "var(--k-amber)");
    case "yellow": return frame("var(--k-bg-amber)", <>
      <div style={{ fontWeight: 800, fontSize: 16 }}>#23 · SMITH <span style={{ color: "var(--k-amber-ink)" }}>?</span></div>
      {row(["23", "SMITH Hawks"], "A-L", true)}{row(["23", "SMITH Wolves"], "Y-M")}{row(["23", "SMYTH Hawks"], "A-S")}
      {btn("↻ Retry scan")}{btn("🚩 Flag", false, "var(--k-red)")}
    </>, "var(--k-amber)");
    case "red": return frame("var(--k-bg-red)", <>
      {big("NOT FOUND", "var(--k-red-ink)", 30)}<div style={{ marginTop: 4 }}>Read: #88 · JONES</div>
      {btn("↻ Retry scan", true, "var(--k-red)")}{btn("🚩 Flag", false, "var(--k-red)")}{btn("⌨ By hand", false, "var(--k-ink-3)")}
    </>, "var(--k-red)");
    case "already": return frame("var(--k-bg-red)", <>
      {big("ALREADY DONE", "var(--k-red-ink)", 26)}<div style={{ marginTop: 4 }}>#23 SMITH passed at 10:42</div>
      {btn("Skip", true, "var(--k-red)")}{btn("↻ Retry", false, "var(--k-red)")}{btn("Duplicate", false, "var(--k-red)")}
    </>, "var(--k-red)");
    case "flagged": return frame("var(--k-bg-red)", <>
      {big("FLAGGED", "var(--k-red-ink)", 30)}<div style={{ fontWeight: 800 }}>#23 SMITH · Holes</div>
      <div style={{ marginTop: 4 }}>Stick a ticket on it and put it in the DAMAGED box.</div>
      {btn("Continue", true, "var(--k-red)")}{btn("Photo of the damage", false, "var(--k-red)")}
    </>, "var(--k-red)");
    case "clean": return frame("var(--k-bg-sky)", <>
      {big("CLEAN IT NOW", "var(--k-sky-ink-3)", 28)}<div style={{ marginTop: 4 }}>Wipe the dirt or mark off. The garment is not flagged.</div>
      {btn("It is clean now", true, "var(--k-sky-ink-2)")}{btn("It will not come out", false, "var(--k-sky-ink-2)")}
    </>, "var(--k-sky)");
    case "locate": return frame("var(--k-bg-violet)", <>
      <div style={{ fontWeight: 800 }}>Where is the damage?</div>
      <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
        {["FRONT", "BACK"].map((s, i) => (
          <div key={s} style={{ flex: 1, textAlign: "center" }}>
            <div style={{ position: "relative", height: 70, border: "2px solid var(--k-ink-3)", borderRadius: "18px 18px 6px 6px", background: "var(--k-card)" }}>
              {i === 1 && <span style={{ position: "absolute", top: 22, left: 34, width: 20, height: 20, borderRadius: "50%", background: "var(--k-red)", color: "#fff", fontWeight: 800, fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>1</span>}
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, marginTop: 2 }}>{s}</div>
          </div>
        ))}
      </div>
      {btn("✓ Done · 1 marked", true, "var(--k-violet)")}{btn("Skip — no mark", false, "var(--k-violet)")}
    </>, "var(--k-violet)");
    case "setout": return frame("var(--k-card)", <>
      <div style={{ fontWeight: 800, fontSize: 15 }}>Set out 3 teams</div>
      {row(["Hawks", "· Team Hawks"], "12")}{row(["Wolves", "· Team Wolves"], "9")}{row(["Tigers", "· Team Tigers"], "15")}
      {btn("← Back")}{btn("🖨 Print team labels")}{btn("Teams ready — start scanning", true)}
    </>);
    case "packing": return frame("var(--k-card)", <>
      <div style={{ background: "var(--k-tint-green)", border: "1px solid var(--k-tint-green-line)", borderRadius: 8, padding: 8, fontWeight: 700, color: "var(--k-green-ink-3)" }}>Now: put the 8 garments on the table in a box {btn("▶ Start packing", true, "var(--k-green)")}</div>
      <div style={{ marginTop: 8, fontWeight: 700 }}>Box 1 · Hawks · Medium box</div>
      <div style={{ height: 10, borderRadius: 5, background: "var(--k-field)", marginTop: 4, overflow: "hidden" }}><div style={{ width: "78%", height: "100%", background: "var(--k-amber)" }} /></div>
      {btn("🖨 Print list")}{btn("Box done")}
    </>);
    // The outside detail label (the BOX label inside a box was retired on 3 Dec 2026): the box's pieces of the order in the
    // header, the teams as tiles, in this box / of the order; a split team black in its lower half (4 Dec 2026).
    case "boxlabel": return frame("var(--k-card)", (
      <div style={{ display: "flex", justifyContent: "center", padding: "6px 0" }}>
        <div style={{ width: 240, background: "#fff", color: "#000", border: "1px solid #999", borderRadius: 4, padding: "6px 8px" }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", borderBottom: "2px solid #000", paddingBottom: 3, fontFamily: FONT_DISPLAY, fontWeight: 800, lineHeight: 1 }}>
            <span style={{ fontSize: 22 }}>BOX 1 of 2</span><span style={{ fontSize: 15 }}>14 of 20 pcs</span>
          </div>
          <div style={{ fontSize: 9, fontWeight: 700, margin: "4px 0 2px" }}>TEAMS  in this box / of the team</div>
          <div style={{ display: "flex", gap: 4 }}>
            {[["HAWKS", 8, 14], ["TIGERS", 6, 6]].map(([t, n, of]) => (
              <div key={t} style={{ flex: "0 0 52px", border: "1px solid #000", textAlign: "center" }}>
                <div style={{ fontSize: 10, fontWeight: 700, borderBottom: "1px solid #000" }}>{t}</div>
                <div style={{ fontWeight: 800, ...(n < of ? { background: "#000", color: "#fff" } : {}) }}>{n}/{of}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    ));
    case "notconfirmed": return frame("var(--k-card)", <>
      <div style={{ display: "flex", gap: 8 }}>
        <div style={{ width: 70, height: 56, background: "var(--k-field)", borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22 }}>📷</div>
        <div><div style={{ fontWeight: 800 }}>#23 SMITH · A-L</div><div>Look in → <b>Box 3</b></div><div style={{ fontSize: 11, color: "var(--k-ink-3)" }}>Retry, 10:42</div></div>
      </div>
      {btn("✓ Pass it", true, "var(--k-green)")}{btn("🚩 Flag", false, "var(--k-red)")}{btn("Not this order", false, "var(--k-ink-3)")}
    </>, "var(--k-amber)");
    case "pills": return frame("var(--k-head-bg)", (
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        <Pill color="var(--k-green)">12 Pass</Pill>
        <Pill color="var(--k-amber)">⚠ Mis 0 · Dup 0 · Flag 1</Pill>
        <Pill color="var(--k-amber)">Not confirmed · 1</Pill>
        <Pill color="var(--k-blue-ink)">Checking · 3</Pill>
        <Pill color="var(--k-ink-3)">Quick look</Pill>
      </div>
    ));
    default: return null;
  }
}

// The Help screen. `screen`: "main" (every station topic), "board" (every board topic), or one screen's id
// (only its topics, with "Show all help" at the foot of the list).
// `call` (a station's Help): { open: the station's open call or null, error, onCall({ screen, topic }), onCancel }.
function HelpModal({ screen = "main", onClose, call = null, screenKeys = true }) {   // screenKeys false: the supervisor types on a real keyboard
  const board = screen === "board";
  const scoped = screen !== "main" && screen !== "board";
  const [all, setAll] = useState(false);
  const base = useMemo(() => helpFor(all || !scoped ? (board ? "board" : "main") : screen), [all, scoped, board, screen]);
  const [query, setQuery] = useState("");
  const [keys, setKeys] = useState(false);
  const found = useMemo(() => (query.trim() ? searchHelp(query, base) : base), [query, base]);
  const news = useMemo(() => (query.trim() ? [] : whatsNew(base)), [query, base]);
  // The list as drawn: What's new first, then each group in its order (search results in one run, best first).
  const sections = useMemo(() => {
    if (query.trim()) return [{ id: "found", label: found.length ? `Found · ${found.length}` : "Nothing found", items: found.map(t => ({ t })) }];
    const out = [];
    if (news.length) out.push({ id: "new", label: HELP_GROUPS[0].label, items: news.map(n => ({ t: n.topic, tag: n.tag })) });
    for (const g of HELP_GROUPS.slice(1)) {
      const items = found.filter(t => t.group === g.id).map(t => ({ t }));
      if (items.length) out.push({ id: g.id, label: g.label, items });
    }
    return out;
  }, [query, found, news]);
  const flat = useMemo(() => sections.flatMap(s => s.items.map(i => i.t)), [sections]);
  // Opened on a screen, the topic about that screen first (on a red screen, "Red screen", not the first in its group).
  const [cur, setCur] = useState(() => ((scoped && flat.find(t => t.screens[0] === screen)) || flat[0])?.id || null);
  const [back, setBack] = useState([]);
  // A search that leaves the open topic out of the list shows its best match.
  const shown = query.trim() && flat.length && !flat.some(t => t.id === cur) ? flat[0].id : cur;
  const topic = helpTopic(shown);
  const inScope = id => base.some(t => t.id === id);
  const open = useCallback(id => { setBack(b => (shown && shown !== id ? [...b, shown] : b)); setCur(id); }, [shown]);
  const goBack = () => setBack(b => { if (!b.length) return b; setCur(b[b.length - 1]); return b.slice(0, -1); });
  const bodyRef = useRef(null), searchRef = useRef(null), listRef = useRef(null);
  useEffect(() => { bodyRef.current?.scrollTo?.(0, 0); }, [shown]);
  useEffect(() => { listRef.current?.querySelector?.(`[data-topic="${shown}"]`)?.scrollIntoView?.({ block: "nearest" }); }, [shown]);
  // Every key while Help is open (see the guard above): Esc closes (or leaves the search box), ↑ ↓ move between
  // topics, Enter or the pedal does nothing (it must not click whatever has the focus, or anything under Help).
  const keyRef = useRef(null);
  const onKey = e => {
    e.stopImmediatePropagation();
    const inBox = e.target === searchRef.current;
    if (e.key === "Escape") { e.preventDefault(); if (inBox || keys) { setKeys(false); searchRef.current?.blur(); } else onClose(); return; }
    if (inBox) { if (e.key === "Enter") { e.preventDefault(); setKeys(false); searchRef.current?.blur(); } return; }   // letters type into the box as usual
    if (e.key === "Enter" || e.key === " " || e.code === "Space" || e.code === "NumpadEnter") { e.preventDefault(); document.activeElement?.blur?.(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const i = flat.findIndex(t => t.id === shown), j = Math.max(0, Math.min(flat.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
      if (flat[j]) setCur(flat[j].id);
    }
  };
  useLayoutEffect(() => { keyRef.current = onKey; });   // the newest state for the guard's next key
  useEffect(() => {
    const h = e => keyRef.current?.(e);
    window.__jqcHelpKey = h;
    document.activeElement?.blur?.();   // a button under Help must not keep the focus
    return () => { if (window.__jqcHelpKey === h) window.__jqcHelpKey = null; };
  }, []);
  const typeKey = k => setQuery(q => (k === "⌫" ? q.slice(0, -1) : k === "⌧" ? "" : k === "␣" ? q + " " : q + k.toLowerCase()));
  const label = { fontSize: 13, fontWeight: 800, letterSpacing: 0.6, color: "var(--k-ink-3)", textTransform: "uppercase", margin: "18px 0 6px" };
  const steps = topic ? helpSteps(topic.steps) : [];
  return (
    <div role="dialog" aria-modal="true" aria-label="Help" data-testid="help"
      style={{ position: "fixed", inset: 0, zIndex: 3100, background: "var(--k-page)", color: "var(--k-ink-1)", fontFamily: FONT_UI, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 18px", borderBottom: "1px solid var(--k-rule)", background: "var(--k-card)", flexShrink: 0 }}>
        <div style={{ ...titleSt, fontSize: 30, whiteSpace: "nowrap" }}>❓ Help{scoped && !all ? <span style={{ color: "var(--k-ink-2)" }}> · {HELP_SCREENS[screen] || screen}</span> : board ? <span style={{ color: "var(--k-ink-2)" }}> · Supervisor board</span> : null}</div>
        <input ref={searchRef} value={query} onChange={e => setQuery(e.target.value)} onFocus={() => setKeys(true)} placeholder={board ? "Type a word: roster, report, unfinished…" : "Type a word: printer, yellow, missing…"} aria-label="Search help"
          style={{ ...inputSt, flex: 1, minWidth: 160, fontSize: 18 }} />
        {query && <button type="button" onClick={() => setQuery("")} style={{ ...btnGhost, fontSize: 16 }}>Clear</button>}
        <button type="button" onClick={goBack} disabled={!back.length} style={{ ...btnGhost, fontSize: 16, opacity: back.length ? 1 : 0.4 }}>← Back</button>
        <button type="button" onClick={onClose} style={{ ...btnGhost, fontSize: 16, borderColor: "var(--k-ink-3)", color: "var(--k-ink-1)" }}>✕ Close</button>
      </div>
      {keys && screenKeys && (
        <div style={{ padding: "0 18px 12px", borderBottom: "1px solid var(--k-rule)", background: "var(--k-card)", flexShrink: 0 }}>
          <ScreenKeys layout="search" onKey={typeKey} onEnter={() => { setKeys(false); searchRef.current?.blur(); }} enterLabel="Done" />
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "minmax(260px, 340px) minmax(0, 1fr)" }}>
        <div ref={listRef} style={{ overflowY: "auto", borderRight: "1px solid var(--k-rule)", padding: "4px 12px 16px" }}>
          {sections.map(s => (
            <div key={s.id}>
              <div style={{ ...label, margin: "16px 4px 6px" }}>{s.label}</div>
              {s.items.map(({ t, tag }) => {
                const on = t.id === shown;
                return (
                  <button key={s.id + t.id} type="button" data-topic={t.id} onClick={() => open(t.id)}
                    style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", padding: "11px 12px", marginBottom: 5, borderRadius: 8, cursor: "pointer", fontSize: 17, lineHeight: 1.25, fontFamily: FONT_UI,
                      border: on ? "2px solid var(--k-blue)" : "1px solid var(--k-rule-2)", background: on ? "var(--k-tint-blue)" : "var(--k-card)", color: on ? "var(--k-blue-ink-3)" : "var(--k-ink-1)", fontWeight: on ? 800 : 600 }}>
                    <span style={{ flex: 1 }}>{t.title}</span>
                    {tag && <span style={{ fontSize: 12, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: tag === "New" ? "var(--k-tint-green)" : "var(--k-tint-amber)", color: tag === "New" ? "var(--k-green-ink-3)" : "var(--k-amber-ink-3)" }}>{tag}</span>}
                  </button>
                );
              })}
            </div>
          ))}
          {scoped && !all && !query && (
            <button type="button" onClick={() => setAll(true)} style={{ ...btnGhost, width: "100%", marginTop: 14, fontSize: 15 }}>Show all help</button>
          )}
        </div>
        <div ref={bodyRef} style={{ overflowY: "auto", padding: "22px 32px 32px" }}>
          {!topic ? <div style={{ fontSize: 20, color: "var(--k-ink-3)", marginTop: 30 }}>Nothing found for "{query}". Try another word, or press Clear.</div> : (
            <div style={{ maxWidth: 1000 }}>
              <div style={{ display: "flex", gap: 24, alignItems: "flex-start", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 380px", minWidth: 0 }}>
                  <div style={{ ...titleSt, fontSize: 38, lineHeight: 1.1 }}>{topic.title}</div>
                  <div style={label}>When you see this</div>
                  <div style={{ fontSize: 20, lineHeight: 1.45 }}><HelpText text={topic.when} /></div>
                </div>
                <HelpPicture kind={topic.picture} />
              </div>
              <div style={label}>What to do</div>
              <ol style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {steps.map(s => (
                  <li key={s.n} style={{ display: "flex", gap: 14, marginBottom: 12, fontSize: 20, lineHeight: 1.45 }}>
                    <span style={{ flex: "0 0 34px", height: 34, borderRadius: "50%", background: "var(--k-blue)", color: "var(--k-on-blue)", fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>{s.n}</span>
                    <div style={{ paddingTop: 2 }}>
                      <HelpText text={s.text} />
                      {s.points.length > 0 && (
                        <ul style={{ margin: "6px 0 0", paddingLeft: 22 }}>
                          {s.points.map((p, i) => <li key={i} style={{ marginBottom: 4 }}><HelpText text={p} /></li>)}
                        </ul>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
              {topic.watch && (
                <div style={{ marginTop: 14, padding: "12px 16px", borderLeft: "6px solid var(--k-amber)", background: "var(--k-tint-amber-faint)", fontSize: 19, lineHeight: 1.45 }}>
                  <b style={{ color: "var(--k-amber-ink-3)" }}>Watch out: </b><HelpText text={topic.watch} />
                </div>
              )}
              {topic.next.filter(inScope).length > 0 && (
                <>
                  <div style={label}>Next, or see also</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {topic.next.filter(inScope).map(id => (
                      <button key={id} type="button" onClick={() => open(id)} style={{ ...btnGhost, fontSize: 16 }}>{helpTopic(id)?.title} →</button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          {/* The foot of every topic (and of "nothing found"): on the board a line, at a station the call to the
              supervisor (the owner, 1 Dec 2026: an operator who cannot sort it out tells the board, "Station 2 needs help"). */}
          <div style={{ maxWidth: 1000, marginTop: 26, padding: "14px 0", borderTop: "1px solid var(--k-rule)", fontSize: 18, color: "var(--k-ink-2)", position: "sticky", bottom: -32, background: "var(--k-page)" }}>{/* pinned to the foot of the column: a long topic never hides the call */}
            {board || !call ? (board ? "Something not covered here? Ask IT." : "Still stuck? Tell the supervisor.") : call.open ? (
              <div data-testid="help-called" style={{ padding: "12px 16px", borderRadius: 10, background: call.open.coming ? "var(--k-tint-green)" : "var(--k-tint-blue)", border: `2px solid ${call.open.coming ? "var(--k-green)" : "var(--k-blue)"}`, color: "var(--k-ink-1)", lineHeight: 1.45 }}>
                <div style={{ fontSize: 20, fontWeight: 800 }}>{call.open.coming ? `✓ ${call.open.coming.by || "The supervisor"} is on the way.` : "✓ The supervisor has been told this station needs help."}</div>
                <div>{call.open.coming ? "Stay with the garment." : "It shows on the supervisor's board, with a sound. Stay with the garment; they will come to you."}</div>
                <button type="button" onClick={call.onCancel} style={{ ...btnGhost, marginTop: 10, fontSize: 16 }}>Sorted it myself — cancel the call</button>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                <span>Still stuck?</span>
                <button type="button" data-testid="help-call-button" onClick={() => call.onCall({ screen, topic: topic?.title || "" })}
                  style={{ padding: "12px 22px", borderRadius: 10, border: "none", background: "var(--k-red)", color: "var(--k-on-red)", fontWeight: 800, fontSize: 20, cursor: "pointer", fontFamily: FONT_UI }}>🙋 Call the supervisor</button>
                <span style={{ fontSize: 15, color: "var(--k-ink-3)" }}>It shows on the supervisor's board, with a sound.</span>
              </div>
            )}
            {call?.error && <div style={{ ...errSt, marginTop: 10, marginBottom: 0 }}>{call.error}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

// The ? Help button over a dialog or a result screen: opens Help on that screen's topics. A click or a tap only:
// the pedal and the arrows never reach it (tabIndex -1, and the result screen's keys do not list it).
function HelpChip({ onClick, style }) {
  return (
    <button type="button" tabIndex={-1} onMouseDown={e => e.preventDefault()} onClick={onClick} title="Help for this screen" data-testid="help-chip"
      style={{ padding: "6px 14px", borderRadius: 999, border: "2px solid var(--k-blue)", background: "var(--k-card)", color: "var(--k-blue)", fontWeight: 800, fontSize: 16, cursor: "pointer", fontFamily: FONT_UI, boxShadow: "0 2px 8px rgba(0,0,0,0.25)", ...style }}>
      ? Help
    </button>
  );
}

// ── Settings panel ────────────────────────────────────────────────────────────
// Settings → Measuring jerseys (trial, 11 Dec 2026): the switch for the camera's measuring lines, and its two steps, each
// done once at the station with the camera on: learn the empty table, then calibrate with a letter sheet (8.5 × 11 in)
// on the table. The calibration is kept in the settings (`measureFrameIn`) when Save is pressed.
function MeasureSettings({ temp, setTemp, tools, labelSt }) {
  const [msg, setMsg] = useState(null);   // { ok, text }
  const learn = () => { const r = tools?.learn(); setMsg(r?.ok ? { ok: true, text: "Empty table learnt. Now lay a letter sheet on the table and calibrate." } : { ok: false, text: r?.why || "No camera" }); };
  const cal = () => {
    const r = tools?.calibrate();
    if (r?.ok) { setTemp(t => ({ ...t, measureFrameIn: Math.round(r.frameIn * 10) / 10 })); setMsg({ ok: true, text: `Calibrated: the picture is ${Math.round(r.frameIn * 10) / 10} in wide. Take the sheet away, then Save.` }); }
    else setMsg({ ok: false, text: r?.why || "No camera" });
  };
  const btn = { ...btnGhost, fontSize: 16, padding: "8px 14px" };
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={labelSt}>Measuring jerseys (trial)</div>
      {!tools?.allowed && <div data-testid="measure-off" style={{ fontSize: 15, color: "var(--k-ink-3)", marginBottom: 8 }}>Turned off in the admin panel (Box weights → Jersey measures). An admin turns it on for every station.</div>}
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, color: "var(--k-ink-2)", cursor: "pointer", marginBottom: 8 }}>
        <input type="checkbox" disabled={!tools?.allowed} checked={!!temp.measure && !!tools?.allowed} onChange={e => setTemp(t => ({ ...t, measure: e.target.checked }))} />
        Draw measuring lines over the camera, and send each passed jersey's size to the server
      </label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", opacity: temp.measure && tools?.allowed ? 1 : 0.45 }}>
        <button onClick={learn} disabled={!temp.measure || !tools?.allowed} style={btn}>1. Learn the empty table</button>
        <button onClick={cal} disabled={!temp.measure || !tools?.allowed} style={btn}>2. Calibrate with a letter sheet</button>
        <span style={{ fontSize: 15, color: "var(--k-ink-3)" }}>{Number(temp.measureFrameIn) > 0 ? `Calibrated: ${temp.measureFrameIn} in wide` : "Not calibrated"}</span>
      </div>
      {msg && <div role="status" style={{ fontSize: 15, marginTop: 6, color: msg.ok ? "var(--k-green)" : "var(--k-red-ink)" }}>{msg.text}</div>}
      <div style={{ fontSize: 14, color: "var(--k-ink-3b)", marginTop: 6 }}>The camera must look straight down and stay still: if it is moved, calibrate again. The lines never change what a scan does.</div>
    </div>
  );
}
function SettingsPanel({ settings, cameras, onSave, onClose, measureTools = null }) {
  const [temp,      setTemp]      = useState(settings);
  const [listening, setListening] = useState(null);

  useEffect(() => {
    if (!listening) return;
    const h = e => { e.preventDefault(); setTemp(t => ({ ...t, [listening]: e.code })); setListening(null); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [listening]);

  useEffect(() => {
    const h = e => { if (e.key === "Escape" && !listening) onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose, listening]);

  const keyRows = [
    { label: "Scan",       key: "scanKey" },
    { label: "Select",     key: "confirmKey" },
    { label: "Down",       key: "cancelKey" },
    { label: "Up",         key: "upKey" },
    { label: "Retry scan", key: "retryKey" },
    { label: "Enter by hand", key: "byHandKey" },
  ];
  const reserved = ["Escape", "Tab"];
  const problems = [];
  const onScreen = ["confirmKey", "cancelKey", "upKey", "retryKey", "byHandKey"];   // these act on the same screen, so they must differ
  const labelOf  = k => keyRows.find(r => r.key === k).label;
  onScreen.forEach((a, i) => onScreen.slice(i + 1).forEach(b => { if (temp[a] === temp[b]) problems.push(`${labelOf(a)} and ${labelOf(b)} cannot be the same key.`); }));
  keyRows.forEach(r => { if (reserved.includes(temp[r.key])) problems.push(`${r.label} cannot be ${temp[r.key]}.`); });

  const selSt = { ...inputSt, padding: "8px 12px", fontSize: 16 };

  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim-lite)", zIndex: 2200, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "var(--k-card)", borderRadius: 12, border: "1px solid var(--k-rule)", padding: 28, width: 540, maxWidth: "92vw", maxHeight: "92%", overflowY: "auto", boxSizing: "border-box" }}>
        <div style={{ fontWeight: 700, fontSize: 22, marginBottom: 16 }}>⚙ Settings</div>

        <div style={{ marginBottom: 18 }}>
          <div style={labelSt}>Keyboard shortcuts</div>
          {keyRows.map(r => (
            <div key={r.key} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <div style={{ fontSize: 16, color: "var(--k-ink-2)", width: 150, flexShrink: 0 }}>{r.label}</div>
              <div style={{ flex: 1, padding: "6px 10px", borderRadius: 8, border: `1px solid ${listening === r.key ? "var(--k-blue)" : "var(--k-rule-2)"}`, background: "var(--k-field)", color: "var(--k-ink-1)", fontSize: 17, fontWeight: 700, textAlign: "center" }}>
                {listening === r.key ? "Press any key…" : formatKey(temp[r.key])}
              </div>
              <button onClick={() => setListening(r.key)} style={{ ...btnGhost, whiteSpace: "nowrap", padding: "4px 10px" }}>Change</button>
            </div>
          ))}
          <div style={{ fontSize: 14, color: "var(--k-ink-3b)" }}>Select picks the highlighted option; Down and Up (or ↓ ↑) move it; Retry scan re-shoots from any screen with nothing recorded. Scan only works when no screen is open, so it may share a key with Select.</div>
        </div>

        <div style={{ marginBottom: 18 }}>
          <div style={labelSt}>Camera</div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <div style={{ fontSize: 16, color: "var(--k-ink-2)", width: 150, flexShrink: 0 }}>Mount rotation</div>
            <select value={temp.rotation} onChange={e => setTemp(t => ({ ...t, rotation: Number(e.target.value) }))} style={selSt}>
              {[0, 90, 180, 270].map(d => <option key={d} value={d}>{d}° {d === 180 ? "(upside-down mount)" : d === 0 ? "(upright)" : ""}</option>)}
            </select>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <div style={{ fontSize: 16, color: "var(--k-ink-2)", width: 150, flexShrink: 0 }}>Camera</div>
            <select value={temp.cameraId} onChange={e => setTemp(t => ({ ...t, cameraId: e.target.value }))} style={selSt}>
              <option value="">Browser default</option>
              {cameras.map(c => <option key={c.deviceId} value={c.deviceId}>{c.label || `Camera ${c.deviceId.slice(0, 6)}`}</option>)}
              {temp.cameraId && !cameras.some(c => c.deviceId === temp.cameraId) && <option value={temp.cameraId}>Saved camera (not on this PC)</option>}
            </select>
          </div>
          {cameras.length === 0 && <div style={{ fontSize: 14, color: "var(--k-ink-3b)" }}>Start the camera once to list the cameras on this machine.</div>}
          <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, fontSize: 16, color: "var(--k-ink-2)", cursor: "pointer" }}>
            <input type="checkbox" checked={!!temp.autoScan} onChange={e => setTemp(t => ({ ...t, autoScan: e.target.checked }))} />
            Hands-free: after a confirm, scan the next garment when it is placed and still
          </label>
          {temp.autoScan && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, fontSize: 16, color: "var(--k-ink-2)" }}>
              <div style={{ width: 150, flexShrink: 0 }}>Wait after a confirm</div>
              <input type="number" min={0} max={30} step={0.5} value={temp.autoScanDelay ?? 3} onChange={e => setTemp(t => ({ ...t, autoScanDelay: Math.max(0, Math.min(30, Number(e.target.value) || 0)) }))} style={{ ...selSt, width: 90 }} />
              <span>seconds</span>
            </div>
          )}
        </div>

        <div style={{ marginBottom: 18 }}>
          <div style={labelSt}>Pick list</div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <div style={{ fontSize: 16, color: "var(--k-ink-2)", width: 150, flexShrink: 0 }}>Sort the list by</div>
            <select value={temp.listSort || "size"} onChange={e => setTemp(t => ({ ...t, listSort: e.target.value }))} style={selSt}>
              {LIST_SORTS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
          <div style={{ fontSize: 14, color: "var(--k-ink-3b)" }}>The yellow "Which garment is this?" list. By size, the operator finds the row of the size tag at once; by team or number for an order that is sorted another way.</div>
        </div>

        <div style={{ marginBottom: 18 }}>
          <div style={labelSt}>Roster table</div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <div style={{ fontSize: 16, color: "var(--k-ink-2)", width: 150, flexShrink: 0 }}>Opens sorted by</div>
            <select value={temp.rosterSort || "size"} onChange={e => setTemp(t => ({ ...t, rosterSort: e.target.value }))} style={selSt}>
              {ROSTER_SORTS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            <select value={temp.rosterDoneFirst ? "done" : "todo"} onChange={e => setTemp(t => ({ ...t, rosterDoneFirst: e.target.value === "done" }))} style={selSt} aria-label="Status and Box: which end first">
              <option value="todo">To do first</option>
              <option value="done">Done first</option>
            </select>
          </div>
          <div style={{ fontSize: 14, color: "var(--k-ink-3b)" }}>Status, to do first: still to scan, then missing, then flagged, then passed. The menu over the table changes it for the moment.</div>
        </div>

        <div style={{ marginBottom: 18 }}>
          <div style={labelSt}>Screen</div>
          <div role="radiogroup" aria-label="Light or dark" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {THEMES.map(t => (
              <button key={t.id} role="radio" aria-checked={(temp.theme || "light") === t.id} onClick={() => setTemp(x => ({ ...x, theme: t.id }))}
                style={{ ...btnGhost, padding: "8px 14px", ...((temp.theme || "light") === t.id ? { background: "var(--k-blue)", borderColor: "var(--k-blue)", color: "var(--k-on-blue)" } : {}) }}>{t.label}</button>
            ))}
          </div>
          <div style={{ fontSize: 14, color: "var(--k-ink-3b)", marginTop: 6 }}>Light is easier to read under bright lights. Every screen follows it; the camera picture and the photo viewer stay dark.</div>
        </div>

        <div style={{ marginBottom: 18 }}>
          <div style={labelSt}>Label printer</div>
          {[
            { on: "flagTickets", roll: "flagRoll", text: "Print a flag ticket for every flagged garment (where it goes and why)" },
            { on: "binLists", roll: "boxRoll", text: "Print what is in a box when it is closed: its packing list (on 2 × 1 in, fourteen garments a label; twenty-one when no garment on the list has a name) and its outside labels (\"Box 1\"; Finish order prints them again only for a box that changed). Team labels and the lists print on this roll too" },
          ].map(o => (
            <div key={o.on} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, color: "var(--k-ink-2)", cursor: "pointer", flex: 1, minWidth: 0 }}>
                <input type="checkbox" checked={temp[o.on] !== false} onChange={e => setTemp(t => ({ ...t, [o.on]: e.target.checked }))} />
                {o.text}
              </label>
              <select aria-label="Roll" title="The label roll this prints on" value={temp[o.roll] || DEFAULT_SETTINGS[o.roll]} onChange={e => { setTemp(t => ({ ...t, [o.roll]: e.target.value })); e.target.blur(); }} style={{ ...selSt, width: "auto", flexShrink: 0 }}>
                {LABEL_ROLLS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </div>
          ))}
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, color: "var(--k-ink-2)", cursor: "pointer", marginBottom: 8 }}>
            <input type="checkbox" checked={temp.boxAutoPrint === true} onChange={e => setTemp(t => ({ ...t, boxAutoPrint: e.target.checked }))} />
            Print the team labels by themselves when an order starts (off: the set-out screen's button prints them) — on the box roll above
          </label>
          <div style={{ fontSize: 14, color: "var(--k-ink-3b)" }}>The roll in the printer: the label is laid out for it. A 1 × ½ in label goes to this station's sticker printer, the others to its ticket printer.</div>
        </div>

        <div style={{ marginBottom: 18 }}>
          <div style={labelSt}>Packing</div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, color: "var(--k-ink-2)", cursor: "pointer", marginBottom: 8 }}>
            <input type="checkbox" checked={!!temp.boxWeights} onChange={e => setTemp(t => ({ ...t, boxWeights: e.target.checked }))} />
            Estimate each box's weight and warn near the limit (a guess from the sizes, until a scale is connected)
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, color: "var(--k-ink-2)", opacity: temp.boxWeights ? 1 : 0.45 }}>
            No box heavier than
            <input type="number" min={10} max={70} value={temp.boxWeightCap ?? 45} onChange={e => setTemp(t => ({ ...t, boxWeightCap: e.target.value }))} onBlur={e => setTemp(t => ({ ...t, boxWeightCap: Math.max(10, Math.min(70, Number(e.target.value) || 45)) }))} style={{ ...selSt, width: 76 }} />
            lb
          </label>
          <div style={{ fontSize: 14, color: "var(--k-ink-3b)", marginTop: 6 }}>How many garments fill a box is learnt: Box done asks how full the box is (optional), and all stations learn from the answers.</div>
        </div>

        <MeasureSettings temp={temp} setTemp={setTemp} tools={measureTools} labelSt={labelSt} />

        {problems.length > 0 && (
          <div style={{ fontSize: 15, color: "var(--k-red-ink)", marginBottom: 12, padding: "10px 14px", background: "var(--k-tint-red-faint)", borderRadius: 6 }}>
            {problems.map(p => <div key={p}>{p}</div>)}
          </div>
        )}

        <div style={{ display: "flex", gap: 8, position: "sticky", bottom: -28, margin: "0 -28px -28px", padding: "14px 28px 28px", background: "var(--k-card)", borderTop: "1px solid var(--k-rule)" }}>{/* Save and Cancel stay in view while the panel scrolls */}
          <button disabled={problems.length > 0} onClick={() => { const t = { ...temp, boxWeightCap: Math.max(10, Math.min(70, Number(temp.boxWeightCap) || 45)) }; onSave(t); onClose(t); }} style={{ ...btnPri, flex: 1, opacity: problems.length ? 0.5 : 1 }}>Save</button>
          <button onClick={onClose} style={btnGhost}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ── Bin setup modal ───────────────────────────────────────────────────────────
// The "Set out N boxes" screen: each team or size with how many boxes it is
// expected to fill (the box model). Opens when an order starts. The team labels
// print from its button (the owner, 25 Nov 2026); with `autoPrint` (a new order
// on a station whose Settings → Label printer switch is on, `boxAutoPrint`) they
// print as the screen opens, as they all did from 12 Nov 2026, and the button
// prints them again. Opened later from the Boxes dialog it only prints on the button.
// onBack: opened from Packing, it goes back there. onBackToSetup: opened as the order starts, "← Back" (and Esc) undoes
// the start and returns to the order form, filled in as it was (the owner, 1 Dec 2026: there was no way back but to
// start scanning, sign out and sign in again).
function BinSetupModal({ entries, by = "team", labels = [], autoPrint = false, onPrinted, onConfirm, onBack = null, onBackToSetup = null }) {
  useEffect(() => {
    const back = onBack || onBackToSetup;
    if (!back) return;
    const h = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); back(); } };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onBack, onBackToSetup]);
  const [print, setPrint] = useState({ status: autoPrint && labels.length ? "printing" : "idle" });
  const fired = useRef(false);
  const send = useCallback(() => hub.printLabels(labels, { kind: "binticket", station: stationId() })   // the 2 x 1 in roll, like the label of a bin opened when another was full
    .then(r => { setPrint({ status: "done", printer: r.printer, count: r.count }); onPrinted?.(); })
    .catch(e => setPrint(e.status === 503 ? { status: "none" } : { status: "error", message: e.status ? e.message : "could not reach the server" })), [labels, onPrinted]);
  const doPrint = () => { if (labels.length) { setPrint({ status: "printing" }); send(); } };
  useEffect(() => { if (autoPrint && labels.length && !fired.current) { fired.current = true; send(); } }, [autoPrint, labels.length, send]);   // the state already says "printing"
  const printLine = {
    idle:     "",
    printing: "🖨 Printing the labels…",
    done:     `🖨 Printed ${print.count} ${print.count === 1 ? "label" : "labels"} on ${print.printer}`,
    none:     "No label printer on the server — write the team names by hand",
    error:    `Could not print the labels: ${print.message}`,
  }[print.status];
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 1500, display: "flex", alignItems: "center", justifyContent: "center" }}>
      {/* Fits any screen height: the title, words and buttons always show, only the list of boxes scrolls (it ran off a screen with the taskbar showing, 20 Nov 2026). */}
      <div style={{ position: "relative", background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-blue)", padding: "28px 44px", maxWidth: 680, width: "90vw", maxHeight: "96%", display: "flex", flexDirection: "column", textAlign: "center", boxSizing: "border-box" }}>
        <CardBrand />
        <div style={{ fontSize: 48, marginBottom: 4, flexShrink: 0 }}>🗂️</div>
        {/* Since Start packing (the owner, 30 Nov 2026) no box is set out when the order starts: one label a team or size marks
            where its jerseys wait on the table; the operator starts the boxes from the Packing screen. */}
        <div style={{ ...titleBig, fontSize: 40, marginBottom: 8 }}>{by === "all" ? "The whole order in one place" : (n => `Set out ${n} ${by === "size" ? (n === 1 ? "size" : "sizes") : (n === 1 ? "team" : "teams")}`)(entries.filter(e => !isCarriedKey(e.key)).length)}</div>
        <div style={{ fontSize: 19, color: "var(--k-ink-2)", marginBottom: 26 }}>
          {by === "all"
            ? <>This order is <strong style={{ color: "var(--k-ink-1)" }}>not sorted</strong>. </>
            : <>This order is sorted <strong style={{ color: "var(--k-ink-1)" }}>by {by}</strong>. </>}
          {autoPrint ? `The labels are printing: one a ${by === "size" ? "size" : "team"}, to mark where its garments go on the table.` : `Print one label a ${by === "size" ? "size" : "team"}, to mark where its garments go on the table.`} When you are ready to pack, open 📦 Packing and Start packing: say the box size and which {by === "size" ? "sizes" : "teams"} go in it.
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 22, flex: "1 1 auto", minHeight: 120, overflowY: "auto" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "12px 22px", borderRadius: 12, background: "var(--k-tint-red)", border: "1px solid var(--k-red)", order: 99 }}>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 34, fontWeight: 900, color: "var(--k-red-ink)", width: 190, flexShrink: 0, textAlign: "center", lineHeight: 1, whiteSpace: "nowrap" }}>DAMAGED</div>
            <div style={{ textAlign: "left", fontSize: 17, color: "var(--k-red-ink-3)" }}>One more box, off to the side, for flagged garments. It is the same box all day: print its label from the Print menu when you need one.</div>
          </div>
          {entries.map(({ key, label, bin, total = 0, boxes = 1, carried = 0, from = "" }) => {
            // No box yet: the big word is where the garments wait, the name on its label: the garment's size ("A-M") on an
            // order sorted by size (30 Nov 2026), the team's name on one sorted by team (the owner, 1 Dec 2026: no "Spot"
            // on either). A long team name gets smaller letters and may take two lines.
            const noBox = bin === null || bin === undefined, name = String(label || "");
            const bigSize = !noBox || name.length <= 6 ? 44 : name.length <= 10 ? 34 : name.length <= 16 ? 28 : 24;
            const word = by === "size" ? "Size" : by === "team" ? "Team" : "";
            return (
            <div key={key ?? bin} style={{ display: "flex", alignItems: "center", gap: 18, padding: "14px 22px", borderRadius: 12, background: "var(--k-field)", border: "1px solid var(--k-rule-3)" }}>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: bigSize, fontWeight: 900, color: "var(--k-blue-ink)", width: 190, flexShrink: 0, textAlign: "center", lineHeight: 1.05, overflowWrap: "anywhere", whiteSpace: noBox ? "normal" : "nowrap" }}>{noBox ? name : `Box ${bin}`}</div>
              <div style={{ textAlign: "left", minWidth: 0 }}>
                <div style={{ fontSize: 26, fontWeight: 700, color: "var(--k-ink-1)" }}>{noBox && word ? `${word} ${name}` : name}</div>
                <div style={{ fontSize: 16, color: "var(--k-ink-3)" }}>{total} {total === 1 ? "garment" : "garments"} to go{bin === null || bin === undefined ? " · no box yet" : boxes === 1 ? " · 1 box" : twoPartBox(bin) ? ` · ${boxes} boxes: ${bin} to ${boxParts(bin)[0]}.${boxParts(bin)[1] + boxes - 1}` : ""}</div>
                {carried > 0 && <div style={{ fontSize: 16, fontWeight: 800, color: "var(--k-sky-ink)" }}>📦 Already open: {carried} from order {from} in it. Use that box, no new label.</div>}
              </div>
            </div>
            );
          })}
        </div>
        <div style={{ display: "flex", gap: 14, justifyContent: "center", flexWrap: "wrap" }}>
          {onBackToSetup && !onBack && (
            <button onClick={onBackToSetup} title="Back to the order form to change it (order number, sorting, roster …). The order is not started."
              style={{ padding: "16px 24px", borderRadius: 10, border: "1px solid var(--k-ink-5)", background: "var(--k-field)", color: "var(--k-ink-1)", fontWeight: 700, fontSize: 19, cursor: "pointer" }}>
              ← Back <Kbd light>Esc</Kbd>
            </button>
          )}
          <button onClick={onBack || onConfirm} style={{ padding: "16px 40px", borderRadius: 10, border: "none", background: "var(--k-blue)", color: "var(--k-on-blue)", fontWeight: 700, fontSize: 21, cursor: "pointer" }}>
            {onBack ? <>← Back to Packing <Kbd>Esc</Kbd></> : by === "size" ? "Sizes ready — start scanning" : by === "team" ? "Teams ready — start scanning" : "Ready — start scanning"}
          </button>
          {labels.length > 0 && (
            <button data-click-only onClick={doPrint} disabled={print.status === "printing"} title={`Print one label a ${by === "size" ? "size" : "team"} on the server's label printer`}
              style={{ padding: "16px 28px", borderRadius: 10, border: "1px solid var(--k-ink-5)", background: "var(--k-field)", color: "var(--k-ink-1)", fontWeight: 700, fontSize: 19, cursor: print.status === "printing" ? "wait" : "pointer", opacity: print.status === "printing" ? 0.6 : 1 }}>
              🖨 {autoPrint || print.status === "done" ? "Print them again" : by === "size" ? "Print size labels" : "Print team labels"}
            </button>
          )}
        </div>
        {printLine && (
          <div style={{ marginTop: 16, fontSize: 17, fontWeight: 600, color: print.status === "done" ? "var(--k-green-ink)" : print.status === "printing" ? "var(--k-ink-3)" : "var(--k-amber-ink)" }}>{printLine}</div>
        )}
      </div>
    </div>
  );
}

// ── Replay an order (development and testing only; the owner, 20 Nov 2026) ───────
// Type a floor order's number; every run of it the floor's data file has (a
// station, a start) is listed; tapping one starts that order here with its
// roster and loads its reads into the replay bar. Nothing is printed while a
// replay is loaded.
function ReplayFinder({ onPick, onClose, stationLabel }) {
  const [q, setQ] = useState("");
  const [state, setState] = useState({ busy: false, runs: null, error: "", sources: [] });
  const ref = useRef(null);
  const [demos, setDemos] = useState([]);   // the demo orders (development and feature servers only): one button each
  useEffect(() => { if (DEMO_ON) hub.replayRuns("").then(r => setDemos(r.demos || [])).catch(() => {}); }, []);
  const findDemo = order => {
    setQ(order); setState(s => ({ ...s, busy: true, error: "" }));
    hub.replayRuns(order).then(r => { const d = (r.runs || []).find(x => x.demo); if (d) onPick(d); else setState({ busy: false, runs: r.runs || [], sources: r.sources || [], error: "" }); })
      .catch(e => setState({ busy: false, runs: null, sources: [], error: "Could not ask the server: " + e.message }));
  };
  useEffect(() => {
    const h = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onClose]);
  const find = () => {
    if (!q.trim()) return;
    setState(s => ({ ...s, busy: true, error: "" }));
    hub.replayRuns(q.trim()).then(r => setState({ busy: false, runs: r.runs || [], sources: r.sources || [], error: "" }))
      .catch(e => setState({ busy: false, runs: null, sources: [], error: e.status === 404 ? "This server has no replay (only the development and testing servers do)." : "Could not ask the server: " + e.message }));
  };
  const missing = state.sources.filter(s => s.label === "floor" && !s.found);
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 2300, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "var(--k-card)", borderRadius: 16, border: "2px dashed var(--k-purple-2)", padding: 30, maxWidth: 900, width: "94vw", maxHeight: "94%", overflowY: "auto", boxSizing: "border-box" }}>
        <div style={STICKY_HEAD}>
          <div style={{ ...titleSt, fontSize: 32, flex: 1 }}>▶ Replay an order</div>
          <button onClick={onClose} style={{ ...btnGhost, fontSize: 15 }}>Close <Kbd light>Esc</Kbd></button>
        </div>
        <div style={{ fontSize: 16, color: "var(--k-ink-2)", margin: "10px 0 12px", lineHeight: 1.45 }}>
          Runs a floor order again through these screens, from what the camera read then. No pictures, and <strong>nothing is printed</strong> while the replay is on (✕ on the replay bar ends it).
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <input ref={ref} autoFocus value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === "Enter") find(); }} placeholder="Order number" style={{ ...inputSt, flex: 1 }} />
          <button onClick={find} disabled={!q.trim() || state.busy} style={{ ...btnPri, padding: "10px 22px", fontSize: 18 }}>{state.busy ? "Looking…" : "Find"}</button>
        </div>
        <ScreenKeys layout="digits" onKey={k => setQ(v => typeKey(v, k))} onEnter={find} enterLabel="Find" />
        {demos.length > 0 && (
          <div data-testid="demo-orders" style={{ marginTop: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: 0.5, textTransform: "uppercase", color: "var(--k-ink-3)", marginBottom: 6 }}>Demo orders · for trying packing</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(380px, 1fr))", gap: 6 }}>
              {demos.map(d => (
                <button key={d.order} type="button" onClick={() => findDemo(d.order)} disabled={state.busy}
                  style={{ ...btnGhost, textAlign: "left", padding: "8px 12px", fontSize: 15, borderColor: "var(--k-purple-deep)" }}>
                  <strong style={{ fontSize: 17, color: "var(--k-strong)" }}>{d.order}</strong> <span style={{ color: "var(--k-ink-3)" }}>· {d.what}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {state.error && <div style={{ ...errSt, marginTop: 12 }}>{state.error}</div>}
        {missing.length > 0 && <div style={{ marginTop: 10, color: "var(--k-amber-ink)", fontSize: 15 }}>The floor's data file was not found ({missing.map(m => m.file).join(", ")}): only this server's own orders are searched.</div>}
        {state.runs && state.runs.length === 0 && <div style={{ marginTop: 14, color: "var(--k-ink-2)", fontSize: 18 }}>No order {q.trim()} in the data. The floor keeps 90 days.</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
          {(state.runs || []).map(r => (
            <button key={`${r.source}|${r.station}|${r.run}`} onClick={() => onPick(r)} disabled={!r.rows.length}
              style={{ ...btnGhost, textAlign: "left", padding: "10px 14px", borderColor: "var(--k-purple-deep)", opacity: r.rows.length ? 1 : 0.5 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: "var(--k-strong)" }}>Order {r.order} <span style={{ fontWeight: 400, color: "var(--k-ink-3)" }}>· {r.total} garments · {r.done} done then · {r.events.length} scans</span></div>
              {r.demo ? <div style={{ fontSize: 15, color: "var(--k-ink-3)" }}>Demo order · {r.what}</div> : <div style={{ fontSize: 15, color: "var(--k-ink-3)" }}>{stationLabel(r.station)}{r.operator ? ` · ${r.operator}` : ""} · {new Date(r.firstSeen || r.lastSeen || 0).toLocaleString()} · from {r.source}</div>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Still out, on a picked-up order (the owner, 20 Nov 2026: the loop was open) ──
// What the order is still waiting for, in plain words: jerseys back from repair,
// missing ones, extra ones with the supervisor, and how many are not scanned yet.
// A jersey that comes back is scanned (it goes green, saying so) or passed here.
// ── Not confirmed: the reads that never became a pass or a flag (the scan journal, 30 Nov 2026) ──
// One card per read (src/lib/scanjournal.js): its picture, the read big, the size, the box it would go to,
// when, what screen it got and how it left it. Pass it / Flag / Not this order are clicks only: the pedal
// (Enter) and Space are swallowed while this is open, so nothing here is ever passed, flagged or dismissed
// by a foot (the floor's rule). Pass it on a list asks which row first; on a row that has passed or been
// flagged since, it only clears the card.
const readTime = t => (t ? new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "");
const rowName = r => `#${r.number || "?"}${r.name ? " " + r.name : ""}${r.size ? " " + shortSize(r.size) : ""}`;
const timeOf = t => (t ? new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "");
const isDoneRow = r => !!r && (r.scanned === "pass" || r.scanned === "manual");
// Overlay screens that are already on the record (the pass flash, the FLAGGED screen, "where is the damage"
// of a flag recorded before 1 Dec 2026): every other screen is a result still waiting for its answer, and
// Finish order waits for it. "Where is the damage" now records its flag only at Done or Skip (`pending`).
const isRecordedScreen = o => !!o && (o.mode === "done" || o.mode === "supervisor" || (o.mode === "locate" && !o.pending));
// Missing was picked for a garment that was read and never confirmed (the owner, 1 Dec 2026): ask first, by tap only.
// `reads`: its not-confirmed reads, newest first (readsForRow). Esc and Back mark nothing; the pedal does nothing.
// `rowBox` / `rowGroup`: the row's own box and team or size, for a read that carries no box (a list read
// whose rows go to different boxes; review of 1 Dec 2026).
function MissingAskModal({ row, reads, rowBox = null, rowGroup = "", onLook, onAnyway, onClose }) {
  useEffect(() => {
    const h = swallowPedal(onClose, false);
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onClose]);
  const how = e => `${SCREEN_WORDS[e.screen] || e.screen}, then ${ENDED_WORDS[e.ended] || e.ended}`;
  const has = b => b !== null && b !== undefined && b !== "";
  const read = reads.find(e => has(e.box));
  const box = read ? read.box : has(rowBox) ? rowBox : undefined;
  const group = (read && read.group) || rowGroup;
  const exact = e => e.rowId === row._id;
  const mayBe = box !== undefined ? `in Box ${box}${group ? " · " + group : ""}` : group ? `with ${group} (its spot on the table, or its box)` : "in a box";
  return (
    <div data-testid="missing-ask" style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 1600, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-amber)", padding: "28px 36px", maxWidth: 860, width: "94vw", maxHeight: "94%", overflowY: "auto", boxSizing: "border-box" }}>
        <div style={{ ...titleBig, fontSize: 36, marginBottom: 12, color: "var(--k-amber-ink)" }}>Wait — is #{row.number || "?"} really missing?</div>
        {reads.length === 1
          ? <div style={{ fontSize: 22, color: "var(--k-ink-1)", lineHeight: 1.4 }}>{rowName(row)} {exact(reads[0]) ? "was read" : "may be the garment read"} at {readTime(reads[0].at)} ({how(reads[0])}). It may already be {mayBe}.</div>
          : <>
              <div style={{ fontSize: 22, color: "var(--k-ink-1)", lineHeight: 1.4 }}>{rowName(row)} was read {reads.length} times, newest first:</div>
              <ul style={{ fontSize: 20, color: "var(--k-ink-1)", lineHeight: 1.5, margin: "8px 0", paddingLeft: 26 }}>
                {reads.map(e => <li key={e.id}>{readTime(e.at)}{exact(e) ? "" : " (one of a list)"} · {how(e)}{e.box !== null && e.box !== undefined ? ` · Box ${e.box}` : ""}</li>)}
              </ul>
              <div style={{ fontSize: 22, color: "var(--k-ink-1)" }}>It may already be {mayBe}.</div>
            </>}
        <div style={{ display: "flex", gap: 12, marginTop: 22, flexWrap: "wrap", justifyContent: "center" }}>
          <button onClick={onLook} style={{ ...btnPri, fontSize: 20, padding: "14px 28px", background: "var(--k-amber)", color: "var(--k-page)" }}>Look at the card</button>
          <button onClick={onAnyway} style={{ ...btnGhost, fontSize: 17, padding: "14px 22px", borderColor: "var(--k-red)", color: "var(--k-red-ink-2)" }}>Mark missing anyway</button>
          <button onClick={onClose} style={{ ...btnGhost, fontSize: 17, padding: "14px 22px" }}>Back <Kbd light>Esc</Kbd></button>
        </div>
      </div>
    </div>
  );
}
function swallowPedal(onClose, photoOpen) {
  return e => {
    if (photoOpen) return;   // the photo viewer over it takes its own keys
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); return; }
    if (e.key === "Enter" || e.key === " " || e.code === "Space" || e.code === "NumpadEnter") { e.preventDefault(); e.stopPropagation(); document.activeElement?.blur?.(); }
  };
}
// `repaired(e, row)`: the row is flagged and this read came AFTER its flag, so the garment read is back from
// repair and can pass (review, 30 Nov 2026: such a card offered only "It is flagged — clear it", which wrote
// a false "flagged later"). A row flagged after the read only clears the card.
function JournalCard({ e, rowOf, binOf, groupOf, busy, compact = false, missed = null, here = null, repaired = () => false, onPass, onFlag, onDismiss, onRescanned = () => {}, onPhoto }) {
  const [step, setStep] = useState(null);   // { kind: "pass" | "flag" | "sure" | "dismiss" | "rescan", rowId }
  const row = e.rowId !== null && e.rowId !== undefined ? rowOf(e.rowId) : null;
  const cands = (e.candidateIds || []).map(id => rowOf(id)).filter(Boolean);
  const list = e.rowId === null && cands.length > 0;
  const where = r => { const b = r ? binOf(r) : null, g = r ? groupOf(r) : ""; return `${b !== null && b !== undefined ? "Box " + b : "No box yet"}${g ? " · " + g : ""}`; };
  const boxLine = row ? where(row) : list ? [...new Set(cands.map(where))].join("  /  ") : e.box !== null && e.box !== undefined ? `Box ${e.box}${e.group ? " · " + e.group : ""}` : e.group || "";
  const size = shortSize(row?.size ?? e.size ?? "");
  const pic = e.photo || e.smallThumb;
  const rowWords = r => `#${r.number || "?"}${r.name ? " " + r.name : ""}${r.size ? " " + shortSize(r.size) : ""}`;
  const state = r => (isDoneRow(r) ? "passed" : r.scanned === "flag" ? "flagged" : r.scanned === "missing" || r.scanned === "short" ? "missing" : "");
  const back = r => r?.scanned === "flag" && repaired(e, r);   // flagged before this read: back from repair, it can pass
  const stateWords = r => (isDoneRow(r) ? (e.screen === "duplicate" ? "passed before this read" : "passed since") : back(r) ? "flagged before this read" : state(r) === "flagged" ? "flagged since" : state(r) === "missing" ? "marked missing" : "");
  const clearsOnly = r => isDoneRow(r) || (r?.scanned === "flag" && !back(r));   // its Pass it only clears the card
  const btn = (colour, ink) => ({ ...btnGhost, fontSize: 17, padding: "12px 16px", fontWeight: 800, borderColor: colour, color: ink, opacity: busy ? 0.45 : 1, whiteSpace: "nowrap" });
  const passWords = row ? (isDoneRow(row) ? "✓ It passed — clear it" : back(row) ? "✓ Pass it (back from repair)" : row.scanned === "flag" ? "It is flagged — clear it" : "✓ Pass it") : "✓ Pass it";
  return (
    <div style={{ display: "flex", gap: 16, padding: 14, borderRadius: 12, background: "var(--k-page)", border: "2px solid var(--k-amber)", alignItems: "flex-start" }}>
      {pic
        ? <img src={pic} alt="" title="Click to see it large" onClick={() => onPhoto(e)} style={{ width: compact ? 150 : 190, height: compact ? 112 : 142, objectFit: "cover", borderRadius: 8, flexShrink: 0, cursor: "zoom-in", border: "1px solid var(--k-rule-2)" }} />
        : <div style={{ width: compact ? 150 : 190, height: compact ? 112 : 142, borderRadius: 8, flexShrink: 0, background: "var(--k-field)", color: "var(--k-ink-4)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15 }}>No picture</div>}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 14, flexWrap: "wrap" }}>
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: 44, fontWeight: 900, lineHeight: 1, color: "var(--k-strong)" }}>{e.read}</span>
          {size && <span style={{ fontFamily: FONT_DISPLAY, fontSize: 32, fontWeight: 800, lineHeight: 1, color: "var(--k-amber-ink)" }}>{size}</span>}
          {boxLine && <span style={{ fontFamily: FONT_DISPLAY, fontSize: 26, fontWeight: 800, lineHeight: 1, color: "var(--k-blue-ink)" }}>{boxLine}</span>}
        </div>
        {row && <div style={{ fontSize: 17, color: "var(--k-ink-1)", marginTop: 6, fontFamily: FONT_READ }}>Roster: {rowWords(row)}{row.team ? ` · ${row.team}` : ""}{state(row) ? <strong style={{ color: state(row) === "passed" ? "var(--k-green-ink)" : "var(--k-red-ink)" }}> · {stateWords(row)}</strong> : null}</div>}
        {list && <div style={{ fontSize: 17, color: "var(--k-ink-1)", marginTop: 6, fontFamily: FONT_READ }}>On the list: {cands.map(rowWords).join(", ")}</div>}
        <div style={{ fontSize: 16, color: "var(--k-ink-2)", marginTop: 6 }}>
          {timeOf(e.at)} · {SCREEN_WORDS[e.screen] || e.screen}{e.title ? ` (${e.title})` : ""} · <strong style={{ color: "var(--k-amber-ink-2)" }}>{ENDED_WORDS[e.ended] || e.ended}</strong>{e.auto ? " · hands-free" : ""}{e.operator ? ` · ${e.operator}` : ""}
        </div>
        {here && <div style={{ fontSize: 20, fontWeight: 800, color: "var(--k-green-ink)", marginTop: 8, lineHeight: 1.35 }}>{here}</div>}
        {missed && <div style={{ fontSize: 16, color: "var(--k-ink-1)", marginTop: 6, lineHeight: 1.4 }}>{missed}</div>}
        {!compact && (
          <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap", alignItems: "center" }}>
            {!step && <>
              {(row || list) && <button disabled={busy} onClick={() => (list ? setStep({ kind: "pass" }) : clearsOnly(row) ? onPass(e, row._id) : setStep({ kind: "sure", rowId: row._id }))} style={btn("var(--k-green)", "var(--k-green-ink-2)")}>{passWords}</button>}
              {isRowless(e) && <button disabled={busy} onClick={() => setStep({ kind: "rescan" })} style={btn("var(--k-green)", "var(--k-green-ink-2)")}>↻ Scanned again — clear it</button>}
              <button disabled={busy} onClick={() => (list ? setStep({ kind: "flag" }) : onFlag(e, row ? row._id : null))} style={btn("var(--k-red)", "var(--k-red-ink-2)")}>🚩 Flag</button>
              <button disabled={busy} onClick={() => setStep({ kind: "dismiss" })} style={btn("var(--k-rule-3)", "var(--k-ink-2)")}>Not this order</button>
              {!row && !list && <span style={{ fontSize: 15, color: "var(--k-ink-3)" }}>No roster row to pass: scan it again, or flag it.</span>}
            </>}
            {step?.kind === "rescan" && <>
              <span style={{ fontSize: 17, color: "var(--k-ink-1)" }}>Was this garment scanned again and passed or flagged? It is cleared with your name.</span>
              <button disabled={busy} onClick={() => { setStep(null); onRescanned(e); }} style={btn("var(--k-green)", "var(--k-green-ink-2)")}>Yes, scanned again</button>
              <button onClick={() => setStep(null)} style={btn("var(--k-rule-3)", "var(--k-ink-2)")}>No</button>
            </>}
            {step?.kind === "sure" && (() => { const r = rowOf(step.rowId); return r ? <>
              <button disabled={busy} onClick={() => { setStep(null); onPass(e, r._id); }} style={{ ...btnPri, fontSize: 18, padding: "12px 20px", background: "var(--k-green)", color: "var(--k-page)", opacity: busy ? 0.45 : 1 }}>✓ Yes, pass {rowWords(r)} → {where(r)}</button>
              <button onClick={() => setStep(null)} style={btn("var(--k-rule-3)", "var(--k-ink-2)")}>No</button>
            </> : null; })()}
            {(step?.kind === "pass" || step?.kind === "flag") && <>
              <span style={{ fontSize: 17, fontWeight: 800, color: "var(--k-ink-1)", width: "100%" }}>{step.kind === "pass" ? "Which one is it?" : "Flag which one?"}</span>
              {cands.map(r => (
                <button key={r._id} disabled={busy || (step.kind === "pass" && state(r) === "flagged" && !back(r))} onClick={() => (step.kind === "flag" ? onFlag(e, r._id) : isDoneRow(r) ? onPass(e, r._id) : setStep({ kind: "sure", rowId: r._id }))}
                  style={{ ...btn(step.kind === "pass" ? "var(--k-green)" : "var(--k-red)", "var(--k-ink-1)"), fontFamily: FONT_READ }}>{rowWords(r)} · {where(r)}{state(r) ? ` (${back(r) ? "back from repair" : state(r)})` : ""}</button>
              ))}
              {step.kind === "flag" && <button disabled={busy} onClick={() => onFlag(e, null)} style={btn("var(--k-red)", "var(--k-red-ink-2)")}>None of these — flag the read</button>}
              <button onClick={() => setStep(null)} style={btn("var(--k-rule-3)", "var(--k-ink-2)")}>Cancel</button>
            </>}
            {step?.kind === "dismiss" && <>
              <span style={{ fontSize: 17, color: "var(--k-ink-1)" }}>Not a garment of this order? It is cleared with your name.</span>
              <button disabled={busy} onClick={() => { setStep(null); onDismiss(e); }} style={btn("var(--k-amber)", "var(--k-amber-ink-2)")}>Yes, not this order</button>
              <button onClick={() => setStep(null)} style={btn("var(--k-rule-3)", "var(--k-ink-2)")}>No</button>
            </>}
          </div>
        )}
      </div>
    </div>
  );
}
function NotConfirmedModal({ entries, rowOf, binOf, groupOf, busy, photoOpen, repaired, onPass, onFlag, onDismiss, onRescanned, onPhoto, onClose, onFinish = null }) {
  useEffect(() => {
    const h = swallowPedal(onClose, photoOpen);
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onClose, photoOpen]);
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 1600, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-amber)", padding: 28, maxWidth: 1100, width: "94vw", maxHeight: "94%", overflowY: "auto", boxSizing: "border-box" }}>
        <div style={STICKY_HEAD}>
          <div style={{ ...titleSt, fontSize: 32, flex: 1, color: "var(--k-amber-ink)" }}>Not confirmed · {entries.length}</div>
          {onFinish && <button onClick={onFinish} style={{ ...btnGhost, fontSize: 16, padding: "10px 16px", borderColor: "var(--k-green)", color: "var(--k-green-ink)" }}>🏁 Back to Finish order</button>}
          <button onClick={onClose} style={{ ...btnGhost, fontSize: 15 }}>Close <Kbd light>Esc</Kbd></button>
        </div>
        <div style={{ fontSize: 17, color: "var(--k-ink-2)", marginTop: 10, lineHeight: 1.45 }}>
          These garments were read and never passed or flagged. Find each one: <strong>Pass it</strong> if it is fine (it goes in its box), <strong>Flag</strong> it if it is not, or <strong>Not this order</strong>. A garment scanned again and passed clears its card by itself.
        </div>
        {busy && <div style={{ ...errSt, marginTop: 12 }}>A scan result is on the screen: answer it first, then come back here.</div>}
        {entries.length === 0
          ? <div style={{ marginTop: 22, fontSize: 20, fontWeight: 800, color: "var(--k-green-ink)" }}>✓ Every read is passed, flagged or cleared.</div>
          : <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 16 }}>
              {entries.map(e => <JournalCard key={e.id} e={e} rowOf={rowOf} binOf={binOf} groupOf={groupOf} busy={busy} repaired={repaired} onPass={onPass} onFlag={onFlag} onDismiss={onDismiss} onRescanned={onRescanned} onPhoto={onPhoto} />)}
            </div>}
      </div>
    </div>
  );
}
// Finish order with reads not confirmed: a check step before the confirm (the owner, 30 Nov 2026). Each read with
// where to look (its box) and the roster rows of that team or size still not scanned, so a garment boxed unseen is
// found. Check them opens the cards; Finish anyway goes on to the confirm. The pedal does not finish from here.
function FinishCheckModal({ closedBins = [], orderNumber, entries, roster, binMap, rowOf, binOf, groupOf, photoOpen, repaired, onPhoto, onCheck, onAnyway, onClose }) {
  useEffect(() => {
    const h = swallowPedal(onClose, photoOpen);
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onClose, photoOpen]);
  const missedLine = e => {
    const m = missedFor(e, roster, binMap);
    if (!m.rows.length) return <span style={{ color: "var(--k-ink-3)" }}>Nothing of {m.by === "group" ? "its team or size" : m.by === "number" ? "that number" : "the order"} is left unscanned.</span>;
    const what = m.by === "group" ? `Not scanned in ${groupOf(m.rows[0]) || "its group"}` : m.by === "number" ? "Not scanned with that number" : "Not scanned in the order";
    return <><strong style={{ color: "var(--k-amber-ink-2)" }}>{what} · {m.rows.length}:</strong> <span style={{ fontFamily: FONT_READ }}>{m.rows.slice(0, 10).map(r => `#${r.number || "?"}${r.name ? " " + r.name : ""}${r.size ? " " + shortSize(r.size) : ""}`).join(", ")}{m.rows.length > 10 ? ` and ${m.rows.length - 10} more` : ""}</span></>;
  };
  // "#51 SMITH Y-M is not missing: it was read at 10:42 and is most likely in Box 3.1." (the owner, 1 Dec 2026)
  const hereLine = e => {
    const { rows, marked } = likelyHere(e, roster); if (!rows.length) return null;
    const box = e.box !== null && e.box !== undefined ? String(e.box) : "";
    const closed = box && (closedBins || []).some(c => String(c.bin) === box);
    // No box started yet (teams set out as spots on the table before packing): name the team or size, so the
    // operator still knows where to look (checked on the test server, 1 Dec 2026).
    const group = e.group || (rows.length === 1 && groupOf ? groupOf(rows[0]) : "");
    const where = box ? `in Box ${box}${closed ? " (closed since: open it)" : ""}` : group ? `with ${group} (its spot on the table, or its box)` : "";
    const tail = `${where ? ` and is most likely ${where}` : ""}. Find it and tap Pass it.`;
    const t = readTime(e.at);
    return rows.length === 1
      ? `${rowName(rows[0])} ${marked ? "is marked missing, but it" : "is not missing: it"} was read at ${t}${tail}`
      : `One of ${rows.map(rowName).join(", ")} was read at ${t}${tail}`;
  };
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 1600, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-amber)", padding: "24px 32px", maxWidth: 1100, width: "94vw", maxHeight: "94%", display: "flex", flexDirection: "column", boxSizing: "border-box" }}>
        <div style={{ flexShrink: 0 }}>
          <div style={{ ...titleBig, fontSize: 36, marginBottom: 8, color: "var(--k-amber-ink)" }}>⚠ Before order {orderNumber || "—"} is finished</div>
          <div style={{ fontSize: 20, color: "var(--k-ink-1)", fontWeight: 700, marginBottom: 6 }}>{entries.length} {entries.length === 1 ? "garment was" : "garments were"} read and never passed or flagged.</div>
          <div style={{ fontSize: 17, color: "var(--k-ink-2)", marginBottom: 14, lineHeight: 1.4 }}>One may be in a box without a pass. Look in the box each one would go to; beside it, what of its team or size is still not scanned.</div>
        </div>
        <div style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10, margin: "0 -8px", padding: "0 8px" }}>
          {entries.map(e => <JournalCard key={e.id} e={e} compact rowOf={rowOf} binOf={binOf} groupOf={groupOf} busy repaired={repaired} here={hereLine(e)} missed={missedLine(e)} onPhoto={onPhoto} />)}
        </div>
        <div style={{ flexShrink: 0, borderTop: "1px solid var(--k-rule)", paddingTop: 14, marginTop: 10, display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <button onClick={onCheck} style={{ ...btnPri, fontSize: 20, padding: "14px 32px", background: "var(--k-amber)", color: "var(--k-page)" }}>Check them</button>
          <button onClick={onAnyway} style={{ ...btnGhost, fontSize: 17, padding: "14px 22px", borderColor: "var(--k-rule-3)", color: "var(--k-ink-2)" }}>Finish anyway</button>
          <button onClick={onClose} style={{ ...btnGhost, fontSize: 17, padding: "14px 22px" }}>← Keep going <Kbd light>Esc</Kbd></button>
        </div>
      </div>
    </div>
  );
}

// openBoxes / partOf / onPutIn: a garment passed here while boxes are open asks which box it goes in, or back on the
// table (the owner, 9 Dec 2026: it went on the table and nothing asked). The box that already holds its size is first.
function StillOutModal({ orderNumber, groups, rowOf, binOf, onPass, onClose, openBoxes = [], partOf = null, onPutIn = null }) {
  const words = useWords();
  const [sure, setSure] = useState(null);   // the row whose Pass it was tapped once
  // Passed from this list while it is open: it stays open and they show under "Passed now" (the co-op, 2 Dec 2026:
  // passing one closed the list and, from the count screen, left the roster on screen).
  const [passedNow, setPassedNow] = useState([]);
  const [where, setWhere] = useState(null);   // the garment just passed, waiting for its box
  const pass = j => {
    if (onPass(j.rowId) === false) return;
    setSure(null); setPassedNow(p => [{ ...j, status: "passed", was: j.status }, ...p]);
    if (onPutIn && openBoxes.length && j.rowId !== undefined && j.rowId !== null) setWhere(j);
  };
  const put = bin => { if (where && bin !== null) onPutIn(bin, where.rowId); setWhere(null); };
  useEffect(() => {
    const h = e => {
      if (e.key !== "Escape") return;
      e.preventDefault(); e.stopPropagation();
      if (where) setWhere(null); else onClose();   // Esc on the question: it stays on the table
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onClose, where]);
  const part = where && partOf ? partOf(rowOf(where.rowId) || {}) : null;
  const holds = b => !!part?.id && (b.sizes || []).some(s => s.id === part.id);
  const boxChoices = where ? [...openBoxes].sort((a, b) => (holds(b) ? 1 : 0) - (holds(a) ? 1 : 0)) : [];
  const boxOf = j => { const r = rowOf(j.rowId); return r && binOf ? binOf(r) : null; };
  // A garment with no number (socks, a count order) is named by its size and item, not "#?" (9 Dec 2026).
  const itemOf = j => rowOf(j.rowId)?.item || "";
  const tag = j => (j.number ? `#${j.number} ${shortSize(j.size)}` : [shortSize(j.size), itemOf(j)].filter(Boolean).join(" ") || "It");
  const said = j => j.status === "passed"
    ? <span style={{ color: "var(--k-green-ink)", fontWeight: 800 }}>✓ Passed{j.was === "flag" ? ` · was flagged: ${j.reason || "—"}` : " · was missing"}</span>
    : j.status === "flag" ? `Was flagged: ${j.reason || "—"}` : j.status === "extra" ? j.reason : "Marked missing";
  const row = (j, colour, passLabel) => (
    <div key={j.rowId ?? "x" + j.xid} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", borderRadius: 10, background: "var(--k-page)", border: `1px solid color-mix(in srgb, ${colour} 33%, transparent)` }}>
      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 30, fontWeight: 900, minWidth: 64 }}>{j.number ? `#${j.number}` : shortSize(j.size) || "?"}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 18, fontWeight: 800 }}><span style={{ fontFamily: FONT_READ }}>{j.name || (j.number ? "—" : itemOf(j) || "—")}</span> <span style={{ color: "var(--k-amber-ink)" }}>{j.number ? shortSize(j.size) : ""}</span> <span style={{ color: "var(--k-ink-3)", fontWeight: 400 }}>{j.team}</span></div>
        <div style={{ fontSize: 15, color: "var(--k-ink-2)" }}>{said(j)}{boxOf(j) ? <span style={{ color: "var(--k-blue-ink)", fontWeight: 800 }}> · {j.status === "passed" ? "in" : "goes in"} Box {boxOf(j)}</span> : null}</div>
      </div>
      {passLabel && (sure === j.rowId
        ? <span style={{ display: "flex", gap: 6 }}>
            <button onClick={() => pass(j)} style={{ ...btnPri, padding: "10px 16px", fontSize: 16, background: "var(--k-green)", color: "var(--k-page)" }}>✓ Yes, pass {j.number ? `#${j.number}` : "it"}</button>
            <button onClick={() => setSure(null)} style={{ ...btnGhost, fontSize: 15 }}>No</button>
          </span>
        : <button onClick={() => setSure(j.rowId)} style={{ ...btnGhost, padding: "10px 16px", fontSize: 16, fontWeight: 800, borderColor: "var(--k-green)", color: "var(--k-green-ink-2)" }}>{passLabel}</button>)}
    </div>
  );
  const section = (title, list, colour, passLabel, note) => (list.length ? (
    <div style={{ marginTop: 16 }}>
      <div style={{ fontSize: 18, fontWeight: 900, color: colour, marginBottom: 6 }}>{title} · {list.length}</div>
      {note && <div style={{ fontSize: 15, color: "var(--k-ink-3)", marginBottom: 6 }}>{note}</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{list.map(j => row(j, colour, passLabel))}</div>
    </div>
  ) : null);
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 1600, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-sky)", padding: 28, maxWidth: 900, width: "94vw", maxHeight: "94%", overflowY: "auto", boxSizing: "border-box" }}>
        <div style={STICKY_HEAD}>
          <div style={{ ...titleSt, fontSize: 32, flex: 1 }}>🔧 Still out on order {orderNumber}</div>
          <button onClick={onClose} style={{ ...btnGhost, fontSize: 15 }}>Close <Kbd light>Esc</Kbd></button>
        </div>
        <div style={{ fontSize: 17, color: "var(--k-ink-2)", marginTop: 10, lineHeight: 1.45 }}>
          When a garment comes back, <strong>scan it</strong> and it goes green. If the camera cannot read it, tap <strong>Pass it</strong> here.
        </div>
        {where && (
          <div role="group" aria-label="Which box does it go in?" data-testid="still-out-where" style={{ marginTop: 16, padding: "16px 18px", borderRadius: 14, border: "3px solid var(--k-blue)", background: "var(--k-tint-blue)" }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: "var(--k-strong)" }}>{tag(where)} passed. Where does it go?</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginTop: 12 }}>
              {boxChoices.map(b => (
                <button key={b.bin} type="button" onClick={() => put(b.bin)} aria-label={`Put it in Box ${b.bin}`}
                  style={{ ...btnGhost, textAlign: "left", padding: "12px 16px", borderWidth: holds(b) ? 3 : 2, borderColor: holds(b) ? "var(--k-blue-ink)" : "var(--k-rule-3)", background: "var(--k-card)" }}>
                  <div style={{ fontFamily: FONT_DISPLAY, fontSize: 30, fontWeight: 900, lineHeight: 1 }}>Box {b.bin}</div>
                  <div style={{ fontSize: 15, color: "var(--k-ink-2)" }}>{b.label} · {b.count} in it{holds(b) ? ` · has ${part.label}` : ""}</div>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => put(null)} style={{ ...btnGhost, marginTop: 10, fontSize: 17, padding: "10px 16px" }}>Back on the table <Kbd light>Esc</Kbd></button>
          </div>
        )}
        {section("Back from repair", groups.flag, "var(--k-red-ink)", "✓ It's back — pass it")}
        {section("Missing", groups.missing, "var(--k-amber-ink)", "✓ Found — pass it")}
        {section("Extra, not on this order", groups.extra, "var(--k-pink-ink)", null, "Flagged: the supervisor decides on the board.")}
        {section("Passed now", passedNow, "var(--k-green-ink)", null, "Back and passed while this list was open.")}
        {!groups.flag.length && !groups.missing.length && passedNow.length > 0 && <div style={{ marginTop: 16, fontSize: 18, fontWeight: 800, color: "var(--k-green-ink)" }}>Nothing is waiting to come back.</div>}
        {groups.todo.length > 0 && <div style={{ marginTop: 16, fontSize: 17, color: "var(--k-ink-2)" }}><strong>{words.Not} · {groups.todo.length}</strong> — {words.counted ? "count them" : "scan them"} as usual.</div>}
        <div style={{ marginTop: 18, fontSize: 15, color: "var(--k-ink-3)", lineHeight: 1.45 }}>A garment that will not come back: the supervisor marks it <strong>Ship short</strong> on the board (Unfinished orders). When nothing is out, finish the order.</div>
      </div>
    </div>
  );
}

// ── Ship-with: the boxes an earlier order left open for this one ─────────────
// (the owner, 20 Nov 2026: orders that ship together share boxes; a half-full box
// waits for the ship-with order of the same team or customer.) At the start of an
// order: every box the hub keeps open for this order or one it ships with, of the
// same sort (team, size or the whole order) and a team or size this order has, is
// taken (one station each) and becomes this order's open box for that team or size.
// `anyBy` (a non-rostered order, the co-op, 1 Dec 2026): a box left open that was sorted another way
// is taken too, under a key of its own (carriedKey), so the operator can fill it with this order's
// sizes; on an order that is not sorted, one such box takes the whole order.
async function takeOpenBoxes({ order, shipWith = [], rows = [], binBy = "team", station = "", anyBy = false }) {
  const want = [order, ...shipWith].map(String).filter(Boolean);
  if (!want.length) return [];
  let boxes = [];
  try { boxes = (await hub.openBoxes(want)).boxes || []; } catch { return []; }
  const field = binBy === "size" ? "size" : binBy === "team" ? "team" : "all";
  const keys = new Set(field === "all" ? [ALL_KEY] : rows.map(r => teamKey(r[field]) || BLANK_KEY));
  const out = [], used = new Set();
  for (const b of boxes) {
    // A box packed outside Jersey QC is taken whatever its sizes or team (15 Dec 2026): under a key of its own when this
    // order has none of them (the form said so when it was saved).
    // A box the outside-order form also put in the shipment (16 Dec 2026) is the shipment's: the order sees it on Packing.
    if (b.inShipment) continue;
    const bk = openBoxKeys(b, { field, keys, used, anyBy: anyBy || !!b.manual }); if (!bk) continue;
    try { const r = await hub.takeOpenBox(b.id, { station, order }); out.push({ ...r.box, keys: bk }); bk.forEach(k => used.add(k)); } catch { /* another station took it first */ }
  }
  return out;
}

// Who a flag from a list is about (No size tag, Duplicate, Not on the roster): the
// number the operator typed when a number was typed, else the camera's read.
function flaggedAs(o) {
  const d = o?.scan?.detected || {}, t = o?.typed;
  return { number: String((t ? t.number : d.number) || "").trim(), name: String((t ? t.name : d.name) || "").trim(), team: String(t?.team || "").trim() };
}

// ── Packing: the one screen from the last jersey to Finish order ────────────
// The owner, 25 Nov 2026: seven end-of-order screens were too many. One place
// with the summary and the boxes together, a "Now" strip that says what to do
// next. Rows: every box, open then closed, then the DAMAGED box; the Summary tab has the counts, Excel and
// Print open items. Enter does nothing here (the pedal is Enter).
//   Start packing  the operator takes a box off the shelf: its size, and the teams or sizes that go in it (the owner,
//                  30 Nov 2026). It gets the next free number; nothing prints (its BOX label was retired on 3 Dec 2026).
//   Box done       closes the box: what went in, the weight off the scale. Its packing list prints here, to go in before
//                  it is taped (3 Dec 2026), and its outside labels as "Box 1" with no "of N" (the co-op, 4 Dec 2026; from
//                  2 Dec they waited for Finish order on a complete order). Finish prints them again only for a box that changed.
//                  A box whose teams still lack garments prints what it waits for (NOT IN BOX, the company's, for the
//                  order form).
// A box on the floor is one box: small, medium or large; or a bag for one or two garments (packing audit, 3 Dec 2026:
// the model said "bag" for one piece and the screen offered only boxes, so a repaired garment took a small box).
const BOX_CHOICES = [{ id: "bag", label: "Bag" }, ...BOXES];
const BAG_UNITS = 2;   // what a bag holds, in units of one adult 2XL stitched jersey (an estimate)
const sizeName = id => BOX_CHOICES.find(c => c.id === id)?.label || "";
// A weighing's name on the hub (8 Dec 2026): the same name again replaces it (a weight corrected, a count typed after it).
const weighId = bin => `${stationId()}-b${bin}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.replace(/[^\w.:-]/g, "").slice(-60);
// The fill bar (the owner, 30 Nov 2026): how much of the box the operator chose the jerseys take, by room, or by
// weight once weights are on. Green under 75%, amber to 99%, red when full. It never closes a box.
function FillBar({ fill, size }) {
  if (!fill) return null;
  const pct = Math.round(fill.frac * 100), full = fill.frac >= 1, near = fill.frac >= 0.75;
  const colour = full ? "var(--k-red)" : near ? "var(--k-amber)" : "var(--k-green)";
  const ink = full ? "var(--k-red-ink)" : near ? "var(--k-amber-ink)" : "var(--k-green-ink)";
  const what = size ? `this ${sizeName(size).toLowerCase()}` : "a large box";
  return (
    <div style={{ display: "grid", gap: 4, marginTop: 4 }} role="img" aria-label={`Box about ${pct}% full`}>
      <div style={{ position: "relative", height: 14, borderRadius: 99, background: "var(--k-rule-2)", overflow: "hidden" }}>
        <div style={{ position: "absolute", inset: "0 auto 0 0", width: `${Math.min(100, pct)}%`, borderRadius: 99, background: colour }} />
      </div>
      <div style={{ fontSize: 16, color: "var(--k-ink-2)" }}>
        <strong style={{ fontFamily: FONT_DISPLAY, fontSize: 21, color: ink }}>{full ? "Full" : `${pct}%`}</strong>
        {full ? ` — ${what} is full by ${fill.by}. Close it.` : ` of ${what}${near ? " · nearly full" : ""}`}
        {fill.by === "weight" && fill.lb ? ` · about ${Math.round(fill.lb)} lb` : ""}
      </div>
    </div>
  );
}
// Where the garments of a size are (floor note 3, 7 Dec 2026): "40 A-S · 30 in boxes · 8 on the table · 2 to count" ("to
// scan" on an order with a roster). `c`: packCounts in roster.js.
function PackCounts({ label, c }) {
  const words = useWords();
  if (!c) return null;
  return (
    <span data-testid="pack-counts" style={{ fontSize: 16, color: "var(--k-ink-2)" }}>
      <strong style={{ color: "var(--k-ink-1)" }}>{c.total} {label}</strong> · {c.inBoxes} in boxes · <strong style={{ color: c.onTable ? "var(--k-green-ink)" : "var(--k-ink-2)" }}>{c.onTable} on the table</strong> · <span style={{ color: c.toScan ? "var(--k-amber-ink)" : "var(--k-ink-2)" }}>{c.toScan} {words.to}</span>
    </span>
  );
}
// An open box's card (one way in, one way out: the floor notes of 7 Dec 2026). Its number and size, the counts, the fill bar,
// then what is in it by size (a team on an order sorted by size; the team in front when it holds several). "＋ Put in (n)"
// when something is on the table and "− Take out" when something is in it (the owner, 8 Dec 2026): each asks how many on
// a keypad, so nobody counts taps. "Jerseys" opens the garments in it, each with ✕ Remove (one by one still works). Box
// done (red when full), or Remove this empty box. `counts`: { part id: packCounts } for the note 3 line of each size.
// `tableN`: garments on the table; `stillTo`: garments of the order still to scan (nothing on the table: they land there).
const LIST_CAP = 30;
// The shipment complete (step 3, 16 Dec 2026): what printed, and where every box is, so each gets its "Box N of Y".
function ShipmentCompleteCard({ c, placeName, onReprint, onClose }) {
  useEffect(() => {
    const h = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); } };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onClose]);
  const lines = shipmentWhereLines(c.plan, { placeName });
  return (
    <div style={{ ...modalBg, zIndex: 2700 }}>
      <div data-testid="shipment-complete" style={{ ...modalCard, position: "relative", maxWidth: 720, width: "92vw", maxHeight: "92%", display: "flex", flexDirection: "column" }}>
        <CardBrand />
        <div style={{ ...titleSt, fontSize: 30, marginBottom: 6 }}>🚚 Shipment complete · {c.plan.y} {c.plan.y === 1 ? "box" : "boxes"}</div>
        <div role="status" style={{ fontSize: 17, color: c.status === "error" ? "var(--k-red-ink)" : "var(--k-ink-2)", marginBottom: 10 }}>{c.status === "printing" ? "Printing every box's outside labels…" : c.text}</div>
        <div style={{ fontSize: 15, fontWeight: 800, color: "var(--k-ink-3)", textTransform: "uppercase", letterSpacing: 0.5 }}>Where each box is: stick its labels on</div>
        <div data-testid="shipment-where" style={{ overflowY: "auto", minHeight: 0, display: "grid", gap: 4, margin: "6px 0 14px" }}>
          {lines.map(l => <div key={l.who} style={{ fontSize: 17, padding: "5px 10px", borderRadius: 8, background: "var(--k-field)" }}><strong style={{ fontFamily: FONT_DISPLAY, fontSize: 21 }}>{l.who}</strong>{l.why ? ` · ${l.why}` : ""}</div>)}
        </div>
        <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
          {c.status !== "printing" && c.labels?.length > 0 && <button data-click-only onClick={onReprint} style={{ ...btnGhost, fontSize: 17, padding: "12px 20px" }}>🖨 Print them again</button>}
          <button onClick={onClose} style={{ ...btnPri, fontSize: 17, padding: "12px 24px" }}>OK</button>
        </div>
      </div>
    </div>
  );
}

// Where a box of the shipment is (16 Dec 2026): ● Here, At Station 2, or let go (nobody has it on a screen).
function WhereTag({ holder, me }) {
  const st = holder === me ? ["● Here", "var(--k-green-ink)", "var(--k-tint-green)", "var(--k-green)"]
    : holder ? [`At ${stationLabel(holder)}`, "var(--k-blue-ink)", "var(--k-tint-blue)", "var(--k-blue)"]
    : ["Let go · nobody has it", "var(--k-amber-ink)", "var(--k-tint-amber)", "var(--k-amber)"];
  return <span data-testid="box-where" style={{ fontSize: 14, fontWeight: 800, color: st[1], background: st[2], border: `1px solid ${st[3]}`, borderRadius: 999, padding: "2px 10px", whiteSpace: "nowrap" }}>{st[0]}</span>;
}
// An open box of the shipment that is not on this screen (16 Dec 2026): held at another station, or let go. What is in it,
// order by order, and what this station may do: take it over (when let go), put garments in, or close it (Box done).
function AwayBoxCard({ b, me, onTakeOver, onPutIn, onDone }) {
  const parts = (b.parts || []).map(p => `${p.order} ${p.sizes.map(z => `${z.size ? shortSize(z.size) : "?"} ${z.n}`).join(" · ")}`).join("; ");
  return (
    <div data-testid={`away-box-${b.n}`} style={{ display: "grid", gap: 6, padding: "10px 12px", borderRadius: 12, background: "var(--k-page)", border: "1.5px dashed var(--k-rule-3)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontFamily: FONT_DISPLAY, fontSize: 32, fontWeight: 900, color: "var(--k-ink-3b)", lineHeight: 1 }}>Box {b.n}</span>
        {b.size && <span style={{ fontSize: 15, color: "var(--k-ink-2)" }}>{sizeName(b.size)}</span>}
        <WhereTag holder={b.holder || ""} me={me} />
      </div>
      <div style={{ fontSize: 16, color: "var(--k-ink-2)" }}><strong style={{ color: "var(--k-ink-1)" }}>{b.count}</strong> in it{parts ? `: ${parts}` : ""}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {!b.holder && onTakeOver && <button onClick={() => onTakeOver(b.n)} data-testid={`takeover-${b.n}`} style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: "var(--k-blue)", color: "var(--k-on-blue)", fontWeight: 800, fontSize: 16, cursor: "pointer" }}>✋ Take it over</button>}
        {onPutIn && <button onClick={() => onPutIn(b.n)} data-testid={`away-putin-${b.n}`} title="Show this box here in full to put garments in it (it stays where it is)" style={{ ...btnGhost, fontSize: 15, padding: "6px 12px" }}>＋ Put in here</button>}
        {onDone && b.count > 0 && <button onClick={() => onDone(b.n)} data-testid={`away-done-${b.n}`} title="Close this box from here: what is in it, its weight; its packing list prints here" style={{ ...btnGhost, fontSize: 16, padding: "8px 14px", marginLeft: "auto", borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)" }}>Box done</button>}
      </div>
    </div>
  );
}
function PackingRow({ b, sh, inside = false, onInside, onDone, onOut, onPutIn = null, onTakeOut = null, tableN = 0, stillTo = 0, onSize, onRemove, onWeigh, reasons = {}, counts = {}, me = "", onLetGo = null }) {
  const words = useWords();
  const [q, setQ] = useState("");            // the number search in the Jerseys panel
  const [keys, setKeys] = useState(false);   // the screen keys under the search
  const toScan = sh?.toScan || 0;
  const damagedRows = (sh?.short || []).filter(r => r.scanned === "flag"), missingRows = (sh?.short || []).filter(r => r.scanned !== "flag");
  const full = (b.fill?.frac || 0) >= 1, empty = b.count === 0 && !(b.carriedCount > 0);   // nothing in it: no Box done (an empty box closed used a number), it can be taken away
  const chip = { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 16, color: "var(--k-ink-1)", padding: "4px 6px 4px 10px", borderRadius: 8, background: "var(--k-card)", border: "1px solid var(--k-rule-3)" };
  const who = r => <><strong style={{ fontFamily: FONT_DISPLAY, fontSize: 20 }}>{r.extra ? "" : `#${r.number || "—"}`}</strong>{r.name ? <span style={{ fontFamily: FONT_READ }}>{` ${r.name}`}</span> : ""}{r.size ? <span style={{ color: "var(--k-green-ink)", fontWeight: 700 }}> {shortSize(r.size)}</span> : ""}</>;
  const plain = r => `#${r.number || "—"}${r.name ? ` ${r.name}` : ""}${r.size ? ` ${shortSize(r.size)}` : ""}`;
  const match = r => { const t = q.trim(); return !t || String(r.number ?? "").trim() === t || String(r.number ?? "").startsWith(t); };
  const here = inside ? [...(b.garments || [])].filter(match).sort((x, y) => numOf(x) - numOf(y)) : [];
  const line = (tone, title, rows, extra) => rows.length > 0 && (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "baseline", fontSize: 15 }}>
      <span style={{ fontSize: 13, fontWeight: 800, color: tone, textTransform: "uppercase", letterSpacing: 0.5 }}>{title}</span>
      <span style={{ color: "var(--k-ink-1)" }}>{rows.slice(0, 8).map(r => `${plain(r)}${extra ? extra(r) : ""}`).join(" · ")}{rows.length > 8 ? ` and ${rows.length - 8} more` : ""}</span>
    </div>
  );
  const listHead = (text, k) => <div style={{ fontSize: 14, fontWeight: 800, color: "var(--k-ink-3)", textTransform: "uppercase", letterSpacing: 0.5 }}>{text} · {k}</div>;
  const listBtn = { ...btnGhost, fontSize: 14, padding: "1px 10px", lineHeight: 1.3 };
  const sizes = b.sizes || [];
  const moveBtn = tone => ({ ...btnGhost, fontSize: 18, padding: "8px 16px", borderColor: `var(--k-${tone})`, color: `var(--k-${tone}-ink-2)` });
  return (
    <div data-testid={`open-box-${b.bin}`} style={{ display: "grid", gap: 8, padding: "12px 14px", borderRadius: 12, background: "var(--k-field)", border: full ? "2px solid var(--k-red)" : "1px solid var(--k-rule-3)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 40, fontWeight: 900, color: "var(--k-blue-ink)", lineHeight: 1 }}>Box {b.bin}</div>
        {/* Where the box is, on an order whose boxes the shipment shares (16 Dec 2026): here, at another station, or let go. */}
        {b.where !== undefined && me && <WhereTag holder={b.where} me={me} />}
        {/* The box size, changeable while the box is open (the owner, 2 Dec 2026): the fill bar follows it. */}
        {onSize ? (
          <select value={b.size || ""} onChange={e => e.target.value && onSize(b.bin, e.target.value)} aria-label={`Box ${b.bin} size`} title="The box you took. Took a bigger one instead? Change it here."
            style={{ marginLeft: "auto", fontWeight: 800, font: "inherit", fontSize: 15, border: "1px solid var(--k-blue)", color: "var(--k-blue-ink)", background: "var(--k-card)", borderRadius: 999, padding: "2px 10px", cursor: "pointer" }}>
            {!b.size && <option value="">Size not set</option>}
            {BOX_CHOICES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        ) : <span style={{ marginLeft: "auto", fontWeight: 800, border: "1px solid var(--k-rule-3)", borderRadius: 999, padding: "1px 12px", fontSize: 15, whiteSpace: "nowrap" }}>{b.size ? sizeName(b.size) : "Size not set"}</span>}
      </div>
      <div style={{ fontSize: 20, fontWeight: 700, color: "var(--k-ink-1)", overflowWrap: "anywhere" }}>{b.label}</div>
      <div style={{ fontSize: 17, color: "var(--k-ink-2)" }}>
        <strong style={{ color: "var(--k-green-ink)" }}>{b.count}</strong> in it
        {damagedRows.length > 0 && <> · <strong style={{ color: "var(--k-red-ink)" }}>{damagedRows.length}</strong> damaged</>}
        {missingRows.length > 0 && <> · <strong style={{ color: "var(--k-amber-ink)" }}>{missingRows.length}</strong> missing</>}
      </div>
      {/* Garments carried in from a ship-with order (note 25): in the box, and named so. */}
      {/* An order packed outside Jersey QC (10 Dec 2026): its garments have no names, only sizes and the order form's style,
          so its line counts them by style and size ("7190-H A-M ×4 · A-L ×8"). */}
      {b.carriedCount > 0 && (() => {
        const parts = carriedParts(b.carriedRows || []);
        if (!parts.some(p => p.outside)) return <div data-testid="box-carried" style={{ fontSize: 16, color: "var(--k-ink-2)" }}>Also in it from order {(b.from || []).join(", ") || "it ships with"}: <strong>{b.carriedCount}</strong>{b.carriedRows?.length ? ` · ${jerseyList(b.carriedRows, 6)}` : ""}</div>;
        return <div data-testid="box-carried" style={{ fontSize: 16, color: "var(--k-ink-2)", display: "grid", gap: 2 }}>
          {parts.map(p => <div key={p.order + (p.outside ? "|hand" : "")} data-testid={p.outside ? "box-carried-hand" : undefined}>Also in it from order {p.order || "it ships with"}{p.outside ? " (packed by hand)" : ""}: <strong>{p.n}</strong>{p.text ? ` · ${p.text}` : ""}</div>)}
        </div>;
      })()}
      {b.count > 0 && <FillBar fill={b.fill} size={b.size} />}
      {full && <div role="alert" style={{ fontSize: 16, fontWeight: 800, color: "var(--k-red-ink)" }}>⚠ Full by {b.fill?.by === "weight" ? "weight" : "room"}: close it</div>}
      {/* The last ⚖ Weigh (8 Dec 2026): the weight, what it said against what was put in then, and the packer's count. */}
      {b.weighed && (() => {
        const w = b.weighed, off = Number.isInteger(w.est) && countOff(w.est, w.putIn);
        return (
          <div data-testid="box-weighed" style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", fontSize: 17, color: off ? "var(--k-amber-ink-2)" : "var(--k-ink-2)", fontWeight: off ? 800 : 400 }}>
            <span>⚖ <strong style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: "var(--k-ink-1)" }}>{w.lb} lb</strong></span>
            <span>{Number.isInteger(w.est) ? `≈ ${w.est} garments by weight · ${w.putIn} put in` : "Not enough weighed boxes yet to estimate"}{w.putIn !== b.count ? ` (now ${b.count})` : ""}</span>
            {off && <span>⚠ count it</span>}
            {Number.isInteger(w.count) && <strong style={{ color: "var(--k-ink-1)" }}>· Packer counted {w.count}</strong>}
          </div>
        );
      })()}
      {sizes.length > 0 && (
        <div style={{ display: "grid", gap: 6 }}>
          {sizes.map(s => (
            <div key={s.id} data-testid="box-size" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <strong style={{ fontFamily: FONT_DISPLAY, fontSize: 24, minWidth: 64 }}>{s.label}</strong>
              <span style={{ fontSize: 16, color: "var(--k-ink-2)" }}><strong style={{ color: "var(--k-green-ink)" }}>{s.n}</strong> in Box {b.bin}{s.flagged ? <strong style={{ color: "var(--k-red-ink)" }}> · {s.flagged} flagged</strong> : null}</span>
              {counts[s.id] && <div style={{ flexBasis: "100%" }}><PackCounts label={s.label} c={counts[s.id]} /></div>}
            </div>
          ))}
        </div>
      )}
      {onPutIn && tableN === 0 && stillTo > 0 && <div data-testid="box-still-to" style={{ fontSize: 16, color: "var(--k-ink-2)" }}>Nothing on the table · {stillTo} {words.stillTo}: they land on the table as they pass, then Put in</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {/* Put in only with something on the table to put in; Take out only with something in the box (8 Dec 2026). */}
        {onPutIn && tableN > 0 && <button onClick={() => onPutIn(b.bin)} aria-label={`Put in Box ${b.bin}`} title="Garments from the table into this box: type how many" style={moveBtn("green")}>＋ Put in ({tableN})</button>}
        {onTakeOut && sizes.length > 0 && <button onClick={() => onTakeOut(b.bin)} aria-label={`Take out of Box ${b.bin}`} title="Garments out of this box, back on the table: type how many" style={moveBtn("amber")}>− Take out</button>}
        {onWeigh && !empty && <button onClick={() => onWeigh(b, "weight")} aria-label={`Weigh Box ${b.bin}`} title="Put the box on the scale now and type its weight: it says how many garments are in it" style={{ ...btnGhost, fontSize: 16, padding: "8px 14px" }}>⚖ Weigh</button>}
        {onWeigh && b.weighed && <button onClick={() => onWeigh(b, "count")} aria-label={`Type the count of Box ${b.bin}`} title="Counted the box? Type what you counted: it is kept with the weight" style={{ ...btnGhost, fontSize: 16, padding: "8px 14px" }}>✎ Type the count</button>}
        {onLetGo && b.where === me && <button onClick={() => onLetGo(b.bin)} data-testid={`letgo-${b.bin}`} title="The box stays open for the shipment and leaves this screen: another station, or the Packer, takes it over" style={{ ...btnGhost, fontSize: 15, padding: "6px 12px", borderStyle: "dashed" }}>⤴ Let it go</button>}
        {onInside && <button onClick={() => onInside(b.bin)} aria-expanded={inside} title="The garments in this box, one by one" style={{ ...btnGhost, fontSize: 15, padding: "6px 12px" }}>{inside ? "▲ Hide jerseys" : "▼ Jerseys"} ({b.count})</button>}
        {empty && onRemove
          ? <button onClick={() => onRemove(b.bin)} title="Nothing is in this box: take it away and free its number" style={{ ...btnGhost, fontSize: 16, padding: "8px 14px", marginLeft: "auto" }}>✕ Remove this empty box</button>
          : <button onClick={() => onDone(b)} title="Close the box: say what went in it and weigh it. Its packing list prints then, for inside the box"
              style={{ ...btnGhost, fontSize: 18, padding: "10px 18px", whiteSpace: "nowrap", marginLeft: "auto", ...(full ? { background: "var(--k-red)", borderColor: "var(--k-red)", color: "var(--k-page)" } : { borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)" }) }}>Box done</button>}
      </div>
      {inside && (
        <div style={{ display: "grid", gap: 10, padding: "10px 12px", borderRadius: 10, background: "var(--k-page)", border: "1px solid var(--k-rule-3)" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button onClick={() => setKeys(k => !k)} aria-label={`Find a jersey by number for Box ${b.bin}`} style={{ ...btnGhost, fontSize: 18, padding: "4px 12px", minWidth: 120, textAlign: "left", fontFamily: FONT_DISPLAY }}>#{q || <span style={{ color: "var(--k-ink-3)" }}> number</span>}</button>
            {q && <button onClick={() => setQ("")} style={{ ...btnGhost, fontSize: 14, padding: "3px 10px" }}>Show all</button>}
          </div>
          {keys && <ScreenKeys layout="digits" onKey={k => setQ(v => (k === "⌫" ? v.slice(0, -1) : (v + k).slice(0, 4)))} onEnter={() => setKeys(false)} enterLabel="Done" />}
          {!q && (toScan > 0 || damagedRows.length > 0 || missingRows.length > 0) && (
            <div style={{ display: "grid", gap: 4, paddingBottom: 6, borderBottom: "1px dashed var(--k-rule-3)" }}>
              {line("var(--k-red-ink)", "Damaged", damagedRows, r => (reasons[r._id] ? `: ${String(reasons[r._id]).replace(/ — found after it passed$/, "")}` : ""))}
              {line("var(--k-amber-ink)", "Missing", missingRows, r => (r.scanned === "short" ? " (ships later)" : ""))}
            </div>
          )}
          {listHead(`In Box ${b.bin}`, here.length)}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {here.slice(0, LIST_CAP).map(r => (
              <span key={r._id} style={{ ...chip, background: r.scanned === "flag" ? "var(--k-tint-red-faint)" : "var(--k-tint-green)" }}>
                {who(r)}{r.scanned === "flag" ? <strong style={{ color: "var(--k-red-ink)" }}> FLAGGED</strong> : null}
                {onOut && <button onClick={() => (r.extra ? onOut(b.bin, { extras: [r.logId] }, `${r.name} ${shortSize(r.size)} is out of Box ${b.bin}: it waits on the table.`) : onOut(b.bin, { rows: [r._id] }, `#${r.number || "—"}${r.name ? " " + r.name : ""} is out of Box ${b.bin}: it waits on the table.`))}
                  aria-label={r.extra ? `Take ${r.name} ${shortSize(r.size)} out of Box ${b.bin}` : `Take #${r.number || "—"} out of Box ${b.bin}`} title="Out of this box: it waits on the table" style={{ ...listBtn, borderColor: "var(--k-red)", color: "var(--k-red-ink)" }}>✕ Remove</button>}
              </span>
            ))}
            {here.length > LIST_CAP && <div style={{ fontSize: 15, color: "var(--k-ink-3)" }}>and {here.length - LIST_CAP} more: type the number to find one</div>}
            {!here.length && <div style={{ fontSize: 15, color: "var(--k-ink-3)" }}>{q ? "No jersey with that number in this box." : "Nothing in this box yet."}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

// A team (size, or the whole order) on the table (one way in: the floor notes of 7 Dec 2026). Each of its sizes on the table
// (teams, on an order sorted by size) with where its garments are (note 3); no steppers here (the owner, 8 Dec 2026): "＋ Put
// in Box N… (n)" asks how many on a keypad, "▶ Start a box" opens Start a box with this card's sizes marked. Its
// flagged garments are never in a box by themselves (note 10): "1 flagged, not in a box: #7 Twill peeling", with "Put it in
// Box N anyway". A garment back from repair whose box is sealed: "Put it in Box N" (that box's list prints again).
function TableCard({ g, by = "team", open = [], onStart, onPutIn, onAnyway, onPutInClosed, allTo = null, onAll = null }) {
  const tp = g.tableParts || [];
  const onTable = tp.reduce((t, p) => t + p.onTable, 0);
  const btn = { ...btnGhost, fontSize: 17, padding: "8px 14px", borderColor: "var(--k-green)", color: "var(--k-green-ink-2)" };
  return (
    <div data-testid="table-card" style={{ display: "grid", gap: 6, padding: "10px 12px", borderRadius: 12, border: "1px dashed var(--k-rule-3)" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <strong style={{ fontFamily: FONT_DISPLAY, fontSize: 26, color: "var(--k-ink-1)", lineHeight: 1 }}>{g.label}</strong>
        <TallyLine t={g.tally} />
      </div>
      <PackCounts label={by === "all" ? "garments" : g.label} c={g.counts} />
      {tp.map(p => (
        <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {/* One part with nothing to name it (an unrostered order has no teams): no "No team" line repeating the counts above. */}
          {!(tp.length === 1 && /^No (team|size)$/.test(p.label)) && <>
            <strong style={{ fontFamily: FONT_DISPLAY, fontSize: 24, minWidth: 64 }}>{p.label}</strong>
            <PackCounts label={p.label} c={p.counts} />
          </>}
          {/* The Packer (16 Dec 2026): the whole size into a box, one tap. */}
          {allTo && onAll && p.onTable > 0 && allTo.map(t => <button key={t.bin} data-testid={`all-into-${t.bin}`} onClick={() => onAll(t.bin, (p.rows || []).filter(r => !r.into), partName(g, p, by))}
            style={{ padding: "6px 12px", borderRadius: 8, border: "none", background: "var(--k-blue)", color: "var(--k-on-blue)", fontWeight: 800, fontSize: 15, cursor: "pointer" }}>All {p.onTable} into Box {t.bin}</button>)}
          {/* A box of its own (note 7 of 7 Dec 2026; with the weight estimate on): a suggestion, one tap to start it. */}
          {p.own && (
            <div data-testid="own-box" style={{ flexBasis: "100%", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "6px 10px", borderRadius: 10, background: "var(--k-tint-blue)", border: "1px solid var(--k-blue)" }}>
              <span style={{ fontSize: 17, color: "var(--k-blue-ink)", fontWeight: 700 }}>{p.label}: {p.own.pieces} to go — enough for a box of its own ({p.own.label.replace(/ box$/, "").toLowerCase()})</span>
              {onStart && p.onTable > 0 && <button onClick={() => onStart(g, { [p.id]: p.onTable }, p.own.id)} style={{ ...btnGhost, fontSize: 16, padding: "6px 14px", borderColor: "var(--k-blue)", color: "var(--k-blue-ink)" }}>▶ Start a box with these</button>}
            </div>
          )}
        </div>
      ))}
      {g.inBoxes > 0 && <div style={{ fontSize: 15, color: "var(--k-ink-2)" }}>{g.inBoxes} already in Box {g.sealed.join(", ")}</div>}
      {/* Note 10: a flagged garment is never in a box by itself. */}
      {(g.flaggedOut || []).length > 0 && (
        <div role="note" style={{ display: "grid", gap: 4, padding: "6px 10px", borderRadius: 10, background: "var(--k-tint-red-faint)", border: "1px solid var(--k-red)" }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: "var(--k-red-ink)" }}>{g.flaggedOut.length} flagged, not in a box</div>
          {g.flaggedOut.map(({ row: r, reason }) => (
            <div key={r._id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 15 }}>
              <span style={{ color: "var(--k-ink-1)" }}>#{r.number || "—"}{r.name ? ` ${r.name}` : ""}{r.size ? ` ${shortSize(r.size)}` : ""}{reason ? `: ${reason}` : ""}</span>
              {onAnyway && open.map(b => <button key={b.bin} onClick={() => onAnyway(b.bin, r._id)} title="It goes in flagged: its box list says so, and its ticket stays on it until it comes back" style={{ ...btnGhost, fontSize: 14, padding: "3px 10px", borderColor: "var(--k-red)", color: "var(--k-red-ink)" }}>Put it in {open.length > 1 ? `Box ${b.bin} ` : ""}anyway</button>)}
            </div>
          ))}
        </div>
      )}
      {/* Back from repair or found, its box closed: into that box, an open box, or a new box. */}
      {(g.repaired || []).map(r => (
        <div key={r._id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 15, fontWeight: 700, color: "var(--k-amber-ink)" }}>
          <span>🔧 #{r.number || "—"}{r.name ? ` ${r.name}` : ""} back:</span>
          {onPutInClosed && g.sealed.map(bin => <button key={bin} onClick={() => onPutInClosed(bin, r._id)} title={`Open Box ${bin}, put it in; its packing list prints again`} style={{ ...btnGhost, fontSize: 14, padding: "3px 10px" }}>Put it in Box {bin}</button>)}
        </div>
      ))}
      {onTable > 0 && (onPutIn || onStart) && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {onPutIn && open.map(b => <button key={b.bin} onClick={() => onPutIn(b.bin, g)} aria-label={`Put ${by === "all" ? "garments" : g.label} in Box ${b.bin}`} style={btn}>＋ Put in Box {b.bin} ({onTable})</button>)}
          {onStart && <button onClick={() => onStart(g, Object.fromEntries(tp.map(p => [p.id, p.onTable])))} style={{ ...btnGhost, fontSize: 17, padding: "8px 14px" }}>▶ Start a box{by === "all" ? "" : ` for ${g.label}`}</button>}
        </div>
      )}
    </div>
  );
}
// The extras and duplicates on the table (floor note 11, 7 Dec 2026), by size, with "＋ Put in Box N…" (how many, on a keypad;
// 8 Dec 2026) on every order. On an order with no roster a duplicate can stand in for a damaged garment of its size; the
// damaged one stays on the DAMAGED list.
function ExtrasCard({ extras = [], open = [], onPutIn, onStart, onStandIn }) {
  const total = extras.reduce((t, e) => t + e.ids.length, 0);
  const btn = { ...btnGhost, fontSize: 17, padding: "8px 14px", borderColor: "var(--k-green)", color: "var(--k-green-ink-2)" };
  return (
    <div data-testid="extras-card" style={{ display: "grid", gap: 6, padding: "10px 12px", borderRadius: 12, border: "1px dashed var(--k-pink-ink)" }}>
      <strong style={{ fontFamily: FONT_DISPLAY, fontSize: 26, color: "var(--k-pink-ink)", lineHeight: 1 }}>Extras & duplicates</strong>
      {extras.map(e => (
        <div key={e.size} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <strong style={{ fontFamily: FONT_DISPLAY, fontSize: 24, minWidth: 64 }}>{e.size}</strong>
          <span style={{ fontSize: 16, color: "var(--k-ink-2)" }}>{e.ids.length} on the table{e.standIns ? ` · ${e.standIns} in place of a damaged one` : ""}</span>
          {onStandIn && e.dups.length > 0 && e.damaged.length > 0 && <button onClick={() => onStandIn(e.dups[0], e.damaged[0])} title="A good duplicate goes in the box in place of a damaged one of its size. The damaged one stays on the DAMAGED list" style={{ ...btnGhost, fontSize: 14, padding: "3px 10px" }}>Use in place of a damaged one</button>}
        </div>
      ))}
      {total > 0 && (onPutIn || onStart) && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {onPutIn && open.map(b => <button key={b.bin} onClick={() => onPutIn(b.bin, null)} aria-label={`Put extras in Box ${b.bin}`} style={btn}>＋ Put in Box {b.bin} ({total})</button>)}
          {onStart && <button onClick={() => onStart(Object.fromEntries(extras.map(e => [`x|${e.size}`, e.ids.length])))} style={{ ...btnGhost, fontSize: 17, padding: "8px 14px" }}>▶ Start a box</button>}
        </div>
      )}
    </div>
  );
}

// A dialog over the Packing screen: Esc goes back, Enter (the pedal) does nothing.
// fit: as wide as what is in it (Put in / Take out with no names to tap: the owner, 9 Dec 2026, saw only white space).
function PackDialog({ title, onBack, children, wide = false, fit = false }) {
  useEffect(() => {
    const h = e => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onBack(); }
      else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onBack]);
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 2450, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div role="dialog" aria-label={title} style={{ background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-sky)", padding: 26, width: fit ? "fit-content" : "92vw", maxWidth: wide ? 900 : 720, maxHeight: "94%", overflowY: "auto", boxSizing: "border-box", display: "grid", gap: 16 }}>
        <div style={{ ...titleSt, fontSize: 32 }}>{title}</div>
        {children}
      </div>
    </div>
  );
}
// A team's or size's garments of the order: how many passed, and the flagged and missing ones when there are any
// (the co-op, 4 Dec 2026). Nothing for a group with no tally (a ship-with team).
function TallyLine({ t }) {
  if (!t || !t.of) return null;
  return (
    <span data-testid="tally" style={{ fontSize: 15, color: "var(--k-ink-2)" }}>
      <strong style={{ color: "var(--k-green-ink)" }}>{t.passed} of {t.of} passed</strong>
      {t.flagged > 0 && <> · <strong style={{ color: "var(--k-red-ink)" }}>{t.flagged} flagged</strong></>}
      {t.missing > 0 && <> · <strong style={{ color: "var(--k-amber-ink)" }}>{t.missing} missing</strong></>}
    </span>
  );
}
// A garment by its number, for the packing lanes (Put in takes the lowest numbers first).
const numOf = r => { const n = parseInt(String(r?.number ?? "").replace(/\D/g, ""), 10); return Number.isFinite(n) ? n : 1e9; };
// A garment with a name or number (a blank one, socks, has neither: its pick list shows only how many).
const namedRow = r => !!(String(r?.number ?? "").trim() || String(r?.name ?? "").trim());
// A garment as the packer reads it on a pick list: "#23 SMITH A-L", "SMITH (EXTRA) A-L", or "A-L Socks".
const pickText = r => {
  if (!r) return "Garment";
  const sz = shortSize(String(r.size ?? "").trim());
  if (!namedRow(r)) return `${sz} ${String(r.item ?? "").trim()}`.trim() || "Garment";
  return `${String(r.number ?? "").trim() ? `#${r.number} ` : ""}${r.name || ""}${sz ? ` ${sz}` : ""}`.trim();
};
// A size of a team on the table as Start a box and Put in name it ("Navy A-L"; the team alone when it has one size).
const partName = (g, p, by) => (by === "all" ? p.label : ((g.tableParts.length > 1 || by === "size") && !/^No (team|size)$/.test(p.label) ? `${g.label} ${p.label}` : g.label));
function SizePicks({ size, onPick }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
      {BOX_CHOICES.map(c => (
        <button key={c.id} onClick={() => onPick(c.id)} aria-pressed={size === c.id}
          style={{ ...(size === c.id ? btnPri : btnGhost), fontSize: 20, padding: "14px 18px", ...(size === c.id ? { background: "var(--k-blue)", color: "var(--k-page)" } : {}) }}>
          {c.label}{size === c.id ? " ✓" : ""}
        </button>
      ))}
    </div>
  );
}
// Start a box (the owner, 8 Dec 2026: "it selects all the teams and all the jerseys … too much clicking"): the box the
// operator took, then what goes in it, by a tap on each size (team, on an order sorted by size) or the extras of a size.
// Nothing is marked to start with; started from a card (`preset`: { part id: n > 0 }) that card's sizes are. A tap puts all
// of it that is on the table in; what does not fit comes out with Take out on the box. What passes later lands on the
// table (nothing joins a box by itself): Put in on the box. `hint` [{ key, sub }]: what an empty box is for. `size`: the
// box the own-box suggestion named (8 Dec 2026), marked to start with; any other size is one tap.
function StartBoxModal({ groups, extras = [], by = "team", onStart, onBack, preset = null, hint = [], size: presetSize = "", planFor = null }) {
  const items = useMemo(() => [
    ...groups.flatMap(g => (g.tableParts || []).map(p => ({ id: p.id, label: partName(g, p, by), ids: p.ids, max: p.onTable, flagged: p.flagged || 0, missing: p.missing || 0 }))),
    ...extras.map(e => ({ id: `x|${e.size}`, label: `Extras ${e.size}`, xids: e.ids, max: e.ids.length, size: e.size })),
  ].filter(i => i.max > 0), [groups, extras, by]);
  const [size, setSize] = useState(presetSize || "");
  const [picked, setPicked] = useState(() => new Set(items.filter(i => preset && (preset[i.id] ?? 0) > 0).map(i => i.id)));
  const chosen = items.filter(i => picked.has(i.id));
  const total = chosen.reduce((t, i) => t + i.max, 0);
  const can = !!size && (total > 0 || hint.length > 0);
  const names = chosen.map(i => i.label).join(" + ");
  // What the chosen garments need (11 Dec 2026): only past one large box ("1 large + 1 small"), and only with a trusted
  // model (`planFor` is null until then). Advice: the packer still picks the box.
  const plan = planFor && total > 0 ? planFor(chosen.filter(i => i.ids).flatMap(i => i.ids), chosen.filter(i => i.xids).flatMap(i => Array(i.max).fill(i.size))) : null;
  // The hint (what the box is for) keeps a size only if it was tapped, or has nothing on the table to tap (still to come):
  // a size tapped off stays out of the box's name and its "to come" lines (review, 8 Dec 2026).
  const start = () => onStart(size, { rows: chosen.filter(i => i.ids).flatMap(i => i.ids), extras: chosen.filter(i => i.xids).flatMap(i => i.xids) },
    hint.filter(h => { const id = `${h.key}|${h.sub}`; return picked.has(id) || !items.some(i => i.id === id); }));
  const toggle = id => setPicked(s => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  return (
    <PackDialog title="Start a box" onBack={onBack} wide>
      <div style={{ fontSize: 21, fontWeight: 800, color: "var(--k-amber-ink-2)" }}>What size box did you take?</div>
      <SizePicks size={size} onPick={setSize} />
      {items.length > 0 && <>
        <div style={{ fontSize: 21, fontWeight: 800, color: "var(--k-amber-ink-2)" }}>What goes in it? Tap to choose.</div>
        <div role="group" aria-label="What goes in the box" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
          {items.map(i => {
            const on = picked.has(i.id);
            return (
              <button key={i.id} onClick={() => toggle(i.id)} aria-pressed={on} aria-label={`${i.label} into the box`}
                style={{ textAlign: "left", display: "grid", gap: 2, padding: "10px 14px", borderRadius: 12, cursor: "pointer", font: "inherit", color: "var(--k-ink-1)", border: `2px solid ${on ? "var(--k-blue)" : "var(--k-rule-3)"}`, background: on ? "var(--k-tint-blue)" : "var(--k-field)" }}>
                <span style={{ fontFamily: FONT_DISPLAY, fontSize: 26, fontWeight: 800, display: "flex", justifyContent: "space-between", gap: 8 }}>{i.label}{on ? <span style={{ color: "var(--k-blue-ink)" }}>✓</span> : null}</span>
                <span style={{ fontSize: 16, color: "var(--k-ink-2)" }}>{i.max} on the table</span>
                {(i.flagged > 0 || i.missing > 0) && <span data-testid={`start-short-${i.id}`} style={{ fontSize: 16, fontWeight: 800, color: "var(--k-red-ink)" }}>{[i.flagged ? `🚩 ${i.flagged} flagged` : "", i.missing ? `❓ ${i.missing} missing` : ""].filter(Boolean).join(" · ")}</span>}
              </button>
            );
          })}
        </div>
      </>}
      {plan?.parts && <div data-testid="box-plan" style={{ fontSize: 18, fontWeight: 700, padding: "8px 12px", borderRadius: 10, border: "2px solid var(--k-blue)", background: "var(--k-tint-blue)", color: "var(--k-blue-ink)", justifySelf: "start" }}>Too many for one box: fits in {plan.label}</div>}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <button onClick={start} disabled={!can}
          style={{ ...btnPri, fontSize: 20, padding: "14px 24px", background: "var(--k-green)", color: "var(--k-page)", opacity: !can ? 0.45 : 1, cursor: !can ? "not-allowed" : "pointer" }}>
          ▶ Start the box{names ? ` · ${names} ${total}` : " · empty"}
        </button>
        <button onClick={onBack} style={{ ...btnGhost, fontSize: 17, padding: "12px 18px" }}>Cancel <Kbd light>Esc</Kbd></button>
      </div>
      <div style={{ fontSize: 15, color: "var(--k-ink-3)" }}>Nothing prints now: its packing list prints at Box done. Too many for the box? Take out on the box puts some back on the table. What passes later lands on the table: Put in on the box.</div>
    </PackDialog>
  );
}
// Put in / Take out (the owner, 8 Dec 2026: "too much clicking can cause the operator to lose count"): how many, typed
// once on a keypad, never a tap a garment. `items` [{ id, label, picks: [{ key, kind: "row" | "extra", id, text, named }] }],
// each in the order they go (Put in: the lowest number first; Take out: the last put in first). The names show, so the
// packer takes those; a tap on a name swaps it in or out and the count follows. Blank garments (socks) show the count only.
// `first`: the item to open on; `start`: a number filled in (the weigh hint). onDone({ rows, extras }, chosen, item).
function CountDialog({ mode = "in", bin, items, first = null, start = "", onDone, onBack }) {
  const into = mode === "in";
  // Opens on `first`; with a number filled in (the weigh hint) and no `first`, on the size with the most garments (review,
  // 8 Dec 2026: on the first size of a mixed box the hint could be more than there were).
  const [itemId, setItemId] = useState(() => (items.find(i => i.id === first) || (start ? [...items].sort((a, b) => b.picks.length - a.picks.length)[0] : items[0]))?.id);
  const [n, setNRaw] = useState(String(start || ""));
  const [sel, setSel] = useState(null);   // null: the first n; a Set of keys once a name was tapped
  const item = items.find(i => i.id === itemId) || items[0];
  if (!item) return null;
  const setN = f => { setSel(null); setNRaw(f); };
  const max = item.picks.length;
  const typed = Number(n) || 0, over = !sel && typed > max;
  const chosen = sel ? item.picks.filter(p => sel.has(p.key)) : over ? [] : item.picks.slice(0, typed);   // more than there are: none, and it says so
  const count = chosen.length;
  const named = item.picks.some(p => p.named);
  const anyNamed = items.some(i => i.picks.some(p => p.named));   // no names anywhere: the dialog is only the keypad and its buttons
  const pick = id => { setItemId(id); setSel(null); };   // another size keeps the number typed (n follows the taps, so it is the count)
  const toggle = k => { const x = new Set(chosen.map(p => p.key)); if (x.has(k)) x.delete(k); else x.add(k); setSel(x); setNRaw(String(x.size)); };
  const ok = count > 0 && !over;
  const go = () => ok && onDone({ rows: chosen.filter(p => p.kind === "row").map(p => p.id), extras: chosen.filter(p => p.kind === "extra").map(p => p.id) }, chosen, item);
  return (
    <PackDialog title={into ? `Put in Box ${bin}` : `Take out of Box ${bin}`} onBack={onBack} wide={anyNamed} fit={!anyNamed}>
      {items.length > 1 && (
        <div role="group" aria-label={into ? "What goes in" : "What comes out"} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {items.map(i => (
            <button key={i.id} onClick={() => pick(i.id)} aria-pressed={i.id === item.id}
              style={{ font: "inherit", cursor: "pointer", fontSize: 18, padding: "6px 14px", borderRadius: 10, color: "var(--k-ink-1)", border: `2px solid ${i.id === item.id ? "var(--k-blue)" : "var(--k-rule-3)"}`, background: i.id === item.id ? "var(--k-tint-blue)" : "var(--k-card)" }}>
              <strong>{i.label}</strong> · {i.picks.length}
            </button>
          ))}
        </div>
      )}
      <div style={{ fontSize: 22, fontWeight: 800, color: "var(--k-amber-ink-2)" }}>{into ? `${max} ${item.label} on the table. How many go in?` : `${max} ${item.label} in it. How many come out?`}</div>
      <div style={{ display: "flex", gap: 22, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div style={{ display: "grid", gap: 8 }}>
          <WeightPad value={sel ? String(count) : n} onChange={setN} unit="pcs" />
        </div>
        <div style={{ display: "grid", gap: 10, flex: anyNamed ? 1 : "none", minWidth: anyNamed ? 260 : 0, alignContent: "start" }}>
          {over && <div role="alert" style={{ fontSize: 18, fontWeight: 800, color: "var(--k-red-ink)" }}>Only {max} {into ? "on the table" : "in the box"}.</div>}
          {named && <>
            <div style={{ fontSize: 17, color: "var(--k-ink-2)" }}>{count ? (into ? `Going in (${count}): take these. Tap a name to swap it.` : `Coming out, back on the table (${count}). Tap a name to swap it.`) : "Type how many, or tap the names."}</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", maxHeight: 260, overflowY: "auto" }}>
              {item.picks.map(p => {
                const on = chosen.some(c => c.key === p.key);
                return <button key={p.key} data-testid="pick-name" onClick={() => toggle(p.key)} aria-pressed={on}
                  style={{ font: "inherit", cursor: "pointer", fontSize: 16, padding: "4px 10px", borderRadius: 8, color: "var(--k-ink-1)", border: `2px solid ${on ? (into ? "var(--k-green)" : "var(--k-amber)") : "var(--k-rule-3)"}`, background: on ? (into ? "var(--k-tint-green)" : "var(--k-tint-amber)") : "var(--k-card)" }}>{p.text}{on ? " ✓" : ""}</button>;
              })}
            </div>
          </>}
          {/* All N right beside the button it fills (the owner, 9 Dec 2026), not under the keypad. */}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "stretch" }}>
            <button onClick={go} disabled={!ok} style={{ ...btnPri, fontSize: 20, padding: "14px 24px", background: into ? "var(--k-green)" : "var(--k-amber)", color: "var(--k-page)", opacity: ok ? 1 : 0.45, cursor: ok ? "pointer" : "not-allowed" }}>{into ? `Put ${count} in` : `Take ${count} out`}</button>
            <button onClick={() => setN(() => String(max))} style={{ ...btnGhost, fontSize: 20, padding: "14px 20px" }}>All {max}</button>
          </div>
          <button onClick={onBack} style={{ ...btnGhost, fontSize: 16, padding: "10px 14px", justifySelf: "start" }}>Cancel <Kbd light>Esc</Kbd></button>
        </div>
      </div>
    </PackDialog>
  );
}
// The weight off the scale: a keypad (the stations have no keyboard), one decimal, 0 to 200 lb.
const weightOk = v => /^\d{1,3}(\.\d)?$/.test(v) && Number(v) > 0 && Number(v) < 200;
// `unit` "pcs" (Box done's count, 2 Dec 2026): whole numbers, no decimal key.
const countOk = v => /^\d{1,3}$/.test(v);
function WeightPad({ value, onChange, unit = "lb" }) {
  const whole = unit !== "lb", ok = whole ? countOk : weightOk;
  useEffect(() => {
    const h = e => {
      if (whole ? /^[0-9]$/.test(e.key) : /^[0-9.]$/.test(e.key)) { e.preventDefault(); onChange(v => (v + e.key).slice(0, whole ? 3 : 5)); }
      else if (e.key === "Backspace") { e.preventDefault(); onChange(v => v.slice(0, -1)); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onChange, whole]);
  const key = k => (
    <button key={k} disabled={!k} onClick={() => onChange(v => (k === "⌫" ? v.slice(0, -1) : (v + k).slice(0, whole ? 3 : 5)))}
      style={{ fontFamily: FONT_DISPLAY, fontSize: 32, fontWeight: 800, padding: "10px 0", borderRadius: 10, border: "1px solid var(--k-rule-3)", background: "var(--k-field)", color: "var(--k-ink-1)", cursor: "pointer" }}>{k}</button>
  );
  return (
    <div style={{ display: "grid", gap: 10, width: "100%", maxWidth: 360 }}>
      <div aria-live="polite" style={{ fontFamily: FONT_DISPLAY, fontSize: 64, fontWeight: 900, lineHeight: 1, padding: "10px 18px", borderRadius: 12, border: `2px solid ${value && !ok(value) ? "var(--k-red)" : "var(--k-blue)"}`, background: "var(--k-field)", fontVariantNumeric: "tabular-nums", minHeight: 64 }}>
        {value || <span style={{ color: "var(--k-ink-3)" }}>0</span>} <span style={{ fontSize: 28, color: "var(--k-ink-3)" }}>{unit}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>{["1", "2", "3", "4", "5", "6", "7", "8", "9", whole ? "" : ".", "0", "⌫"].map((k, i) => (k ? key(k) : <span key={`gap${i}`} />))}</div>
    </div>
  );
}
// What the weight says is in the box (weight-led boxes, 8 Dec 2026): "≈ 27 garments by weight · 25 put in", amber when
// the two differ by more than 2 garments and 5% (countOff). `on`: the estimate is switched on and ready (estimateOn); off,
// it says so and the weight is still kept to learn from. `est`: piecesFromWeight's answer, null when it cannot say.
function WeightEstimate({ on, est, putIn, count = null }) {
  const big = { fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 34, lineHeight: 1.05 };
  const mine = Number.isInteger(count) && <span style={{ fontSize: 17, color: "var(--k-ink-1)" }}>Packer counted <strong>{count}</strong></span>;
  const plain = text => <div data-testid="weight-estimate" style={{ display: "grid", gap: 4, fontSize: 17, color: "var(--k-ink-2)" }}><span>{text}</span>{mine}</div>;
  if (!on) return plain("Not enough weighed boxes yet to estimate the count. The weight is kept: it teaches the app.");
  if (!est) return plain("Type the weight to see how many garments it says. (No estimate for a box with no size, or with a garment not weighed enough yet.)");
  const off = est.off, more = est.diff > 0;
  return (
    <div data-testid="weight-estimate" role={off ? "alert" : undefined} style={{ display: "grid", gap: 4, padding: "10px 14px", borderRadius: 12, border: `2px solid ${off ? "var(--k-amber)" : "var(--k-rule-3)"}`, background: off ? "var(--k-tint-amber)" : "var(--k-field)" }}>
      <span style={{ ...big, color: off ? "var(--k-amber-ink-2)" : "var(--k-ink-1)" }}>≈ {est.pieces} by weight · {putIn} put in</span>
      {off && <strong style={{ fontSize: 17, color: "var(--k-amber-ink-2)" }}>⚠ {Math.abs(est.diff)} {more ? "more" : "fewer"} than the screen says: count the box, or check the weight.</strong>}
      {mine}
    </div>
  );
}
// ⚖ Weigh an open box at any time (8 Dec 2026): the weight on the keypad, what it says, and "✎ Type the count" to type the
// packer's own count over it. Both are kept on the box and sent to the hub to learn from (onSave). `start` "count" opens
// on the count, with the last weight (the box card's ✎ Type the count).
// Over the weight limit (`cap` lb; the owner, 8 Dec 2026): "51 lb is over the 45 lb limit … take out about N" with
// "− Take out N…", which saves the weight and opens Take out with N filled in. `perPiece`: lb a garment of this box weighs
// (the box model's estimate until boxes are weighed); null says only that it is over. `takeMax`: the garments Take out can
// move (not those carried in from a ship-with order); none, no button.
function WeighModal({ box, on, estimate, onSave, onBack, start = "weight", cap = 0, perPiece = null, onTakeOut = null, takeMax = 0 }) {
  const last = box.weighed || null, same = !!last && last.putIn === box.count;   // nothing in or out since the last weighing
  const [step, setStep] = useState(start === "count" && same ? "count" : "weight");
  const [weight, setWeight] = useState(start === "count" && same ? String(last.lb) : "");
  const [count, setCount] = useState("");
  const lb = weightOk(weight) ? Number(weight) : null;
  const est = lb !== null ? estimate(box.bin, lb) : null;
  const n = box.count;
  const pri = ok => ({ ...btnPri, fontSize: 20, padding: "14px 24px", background: "var(--k-green)", color: "var(--k-page)", opacity: ok ? 1 : 0.45, cursor: ok ? "pointer" : "not-allowed" });
  if (step === "count") return (
    <PackDialog title={`How many are in Box ${box.bin}?`} onBack={() => (start === "count" && same ? onBack() : setStep("weight"))} wide>
      <div style={{ display: "flex", gap: 22, flexWrap: "wrap", alignItems: "flex-start" }}>
        <WeightPad value={count} onChange={setCount} unit="pcs" />
        <div style={{ display: "grid", gap: 10, flex: 1, minWidth: 240, alignContent: "start" }}>
          <div style={{ fontSize: 18, color: "var(--k-ink-2)" }}>Count the garments in the box and type how many. Your count is kept with the weight ({lb} lb) and teaches the app; the box still holds what the screen says ({n}).</div>
          <WeightEstimate on={on} est={est} putIn={n} />
          <button onClick={() => onSave({ lb, count: Number(count) })} disabled={!(countOk(count) && Number(count) > 0)} style={pri(countOk(count) && Number(count) > 0)}>Save: it is {count || "…"}</button>
          <button onClick={() => (start === "count" && same ? onBack() : setStep("weight"))} style={{ ...btnGhost, fontSize: 16, padding: "10px 14px", justifySelf: "start" }}>Back <Kbd light>Esc</Kbd></button>
        </div>
      </div>
    </PackDialog>
  );
  return (
    <PackDialog title={`Weigh Box ${box.bin}`} onBack={onBack} wide>
      <div style={{ display: "flex", gap: 22, flexWrap: "wrap", alignItems: "flex-start" }}>
        <WeightPad value={weight} onChange={setWeight} />
        <div style={{ display: "grid", gap: 10, flex: 1, minWidth: 240, alignContent: "start" }}>
          <div style={{ fontSize: 18, color: "var(--k-ink-2)" }}>Put the box on the scale as it is now and type its weight. {box.size ? sizeName(box.size) : "Size not set"} · {n} {n === 1 ? "garment" : "garments"} in it.{last ? ` Last weighed: ${last.lb} lb.` : ""}</div>
          <WeightEstimate on={on} est={est} putIn={n} />
          {lb !== null && cap > 0 && lb > cap && n > 0 && (() => {
            const k = perPiece > 0 ? Math.min(takeMax, Math.max(1, Math.ceil((lb - cap) / perPiece))) : null;
            return (
              <div role="alert" data-testid="over-cap" style={{ display: "grid", gap: 8, padding: "10px 14px", borderRadius: 12, border: "2px solid var(--k-amber)", background: "var(--k-tint-amber)" }}>
                <strong style={{ fontSize: 19, color: "var(--k-amber-ink-2)" }}>⚠ {lb} lb is over the {cap} lb limit.{k ? ` A garment here weighs about ${perPiece.toFixed(1)} lb: take out about ${k}.` : ""}</strong>
                {onTakeOut && takeMax > 0 && <button onClick={() => onTakeOut({ lb }, k || "")} style={{ ...btnGhost, fontSize: 18, padding: "10px 16px", justifySelf: "start", borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)" }}>− Take out{k ? ` ${k}` : ""}</button>}
              </div>
            );
          })()}
          <button onClick={() => onSave({ lb })} disabled={lb === null} style={pri(lb !== null)}>Save the weight</button>
          <button onClick={() => setStep("count")} disabled={lb === null} title="The count is not what the screen or the weight says: type what you counted" style={{ ...btnGhost, fontSize: 17, padding: "10px 16px", justifySelf: "start", opacity: lb === null ? 0.45 : 1 }}>✎ Type the count</button>
          <button onClick={onBack} style={{ ...btnGhost, fontSize: 16, padding: "10px 14px", justifySelf: "start" }}>Back <Kbd light>Esc</Kbd></button>
        </div>
      </div>
    </PackDialog>
  );
}
// The garments of a box in groups for "What went in?": one a size (on an order sorted by size, one a team), the team
// in front when the box holds several teams (the size in front when it holds several sizes). [{ key, label, rows }].
function boxGroups(rows, by) {
  // A non-rostered garment (socks, 1 Dec 2026) has no team: it is named by what it is.
  const team = r => String(r.team ?? "").trim() || (!String(r.number ?? "").trim() && !String(r.name ?? "").trim() && String(r.item ?? "").trim()) || "No team", size = r => shortSize(String(r.size ?? "").trim()) || "No size";
  const many = f => new Set(rows.map(r => f(r).toLowerCase())).size > 1;
  const parts = by === "size" ? [many(size) ? size : null, team] : [many(team) ? team : null, size];
  const num = r => { const v = parseInt(String(r.number ?? "").replace(/\D/g, ""), 10); return Number.isFinite(v) ? v : 1e9; };
  const m = new Map();
  for (const r of rows) {
    const label = parts.filter(Boolean).map(f => f(r)).join(" "), key = label.toLowerCase();
    const g = m.get(key) || { key, label, team: team(r), size: size(r), rows: [] };
    g.rows.push(r); m.set(key, g);
  }
  const bySz = (a, b) => bySize(a.size, b.size), byTeam = (a, b) => a.team.localeCompare(b.team, undefined, { sensitivity: "base" });
  return [...m.values()].map(g => ({ ...g, rows: [...g.rows].sort((a, b) => num(a) - num(b)) }))
    .sort((a, b) => (by === "size" ? bySz(a, b) || byTeam(a, b) : byTeam(a, b) || bySz(a, b)));
}
// Box done closes the box (the owner, 1 Dec 2026: another team or size goes in an open box by one tap on its row, so
// Box done no longer asks "keep it open or close it"): what went in (30 Nov 2026: a team that needs more than one box;
// every garment ticked to start with, what is left out stays on the table for the team's next box), the size if it has
// none, then the weight. A box with no garments of its own (one carried in) starts at the size or the weight.
// No count step (the co-op, 3 Dec 2026: "counting can take time if a large is being packed, what if they lose count;
// just weighing is fine": the app knows what is in the box from the scans). It was added on 2 Dec 2026 to catch a
// garment taken out on the screen (✕) but left in the cardboard; the weight and the packing list are the check now.
// Weight-led boxes (8 Dec 2026): the weight step shows what the weight says (`estimate`, `on`), and "✎ Type the count" takes the
// packer's own count, kept on the closed box and sent with its weight (what the regression learns from).
// "How full is it?" at Box done (11 Dec 2026, Amazon's learning from what really happened): optional, one tap; a second
// tap on the same answer clears it. The answer goes to the hub with the box's counts and size (hub.boxAnswer, `fill`).
const FILL_CHOICES = [{ id: "room", label: "Room left" }, { id: "ok", label: "About right" }, { id: "tight", label: "Too full" }];
const FILL_IDS = FILL_CHOICES.map(c => c.id);
function FillPicks({ fill, onPick }) {
  return (
    <div data-testid="fill-picks" style={{ display: "grid", gap: 6 }}>
      <div style={{ fontSize: 17, color: "var(--k-ink-2)" }}>How full is it? <span style={{ color: "var(--k-ink-3)", fontSize: 15 }}>(optional: it teaches the app what each box holds)</span></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {FILL_CHOICES.map(c => (
          <button key={c.id} onClick={() => onPick(fill === c.id ? "" : c.id)} aria-pressed={fill === c.id}
            style={{ ...btnGhost, fontSize: 17, padding: "10px 16px", fontWeight: fill === c.id ? 800 : 500, ...(fill === c.id ? { background: "var(--k-blue)", color: "var(--k-on-blue)", borderColor: "var(--k-blue)" } : {}) }}>{c.label}</button>
        ))}
      </div>
    </div>
  );
}
function BoxDoneModal({ box, onClose, onBack, noun = "team", by = "team", on = false, estimate = null }) {
  const garments = useMemo(() => box.garments || [], [box.garments]);
  const carriedN = box.carriedCount || 0;
  const first = garments.length ? "what" : !box.size ? "size" : "weight";
  const [step, setStep] = useState(first);   // what | pick | size | weight
  const [size, setSize] = useState(box.size || "");
  const [sizeBack, setSizeBack] = useState(false);   // the size step opened from the weight step's size chip
  const [weight, setWeight] = useState("");
  // The packer's count ("" none): the one typed at the box's last ⚖ Weigh while nothing has gone in or out since.
  const [counted, setCounted] = useState(() => (Number.isInteger(box.weighed?.count) && box.weighed.putIn === box.count ? String(box.weighed.count) : ""));
  const [countPad, setCountPad] = useState("");
  // How full the box is (11 Dec 2026): "room" room left, "ok" about right, "tight" too full, "" not said (optional). It
  // teaches the box model what each size really holds (fitBoxModel's `fill`).
  const [fill, setFill] = useState("");
  const [inIds, setInIds] = useState(() => garments.map(r => r._id));
  const [pickKey, setPickKey] = useState(null);
  const ticked = new Set(inIds.map(String)), isIn = r => ticked.has(String(r._id));
  const chosen = garments.filter(isIn).length + carriedN;
  const toWeight = () => setStep("weight");
  const afterWhat = () => (box.size ? toWeight() : setStep("size"));
  const back = () => {
    if (step === first) return onBack();
    if (step === "pick") return setStep("what");
    if (step === "size") { if (sizeBack) { setSizeBack(false); return setStep("weight"); } return setStep("what"); }
    if (step === "weight") return setStep(box.size ? "what" : "size");
    if (step === "count") return setStep("weight");
    setStep("what");
  };
  const finish = w => onClose(size, w, garments.length ? garments.filter(isIn).map(r => r._id) : null, counted !== "" && w !== null ? Number(counted) : null, fill);
  const setGroup = (g, all) => setInIds(ids => { const gi = new Set(g.rows.map(r => String(r._id))), rest = ids.filter(id => !gi.has(String(id))); return all ? [...rest, ...g.rows.map(r => r._id)] : rest; });
  const tickSt = state => ({ width: 34, height: 34, borderRadius: 8, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 22, boxSizing: "border-box",
    ...(state === "all" ? { background: "var(--k-blue)", color: "var(--k-on-blue)" } : state === "some" ? { background: "var(--k-amber)", color: "var(--k-page)" } : { border: "2px solid var(--k-ink-4)" }) });
  const leftBar = (onTable, extra) => (
    <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap", padding: "14px 18px", borderRadius: 12, background: "var(--k-field)", border: "1px solid var(--k-rule-3)" }}>
      <div style={{ display: "grid" }}>
        <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 40, lineHeight: 1, color: "var(--k-blue-ink)" }}>{chosen} in Box {box.bin}</span>
        <span style={{ fontSize: 15, color: "var(--k-ink-2)" }}>The packing list names {chosen === 1 ? "this one" : `these ${chosen}`}{box.carriedCount ? ` (${box.carriedCount} from another order)` : ""}</span>
      </div>
      <div style={{ display: "grid", flex: 1, minWidth: 200 }}>
        <strong style={{ fontSize: 18, color: "var(--k-ink-1)" }}>{onTable ? `${onTable} stay on the table` : "Nothing left on the table"}</strong>
        {extra && <span style={{ fontSize: 15, color: "var(--k-ink-2)" }}>{extra}</span>}
      </div>
    </div>
  );
  if (step === "what") {
    const gs = boxGroups(garments, by);
    const out = gs.map(g => [g.label, g.rows.filter(r => !isIn(r)).length]).filter(([, n]) => n);
    const onTable = out.reduce((t, [, n]) => t + n, 0);
    return (
      <PackDialog title={`What went in Box ${box.bin}?`} onBack={back} wide>
        <div style={{ fontSize: 17, color: "var(--k-ink-2)" }}>{box.label}{box.size ? ` · ${sizeName(box.size)}` : ""} · Tap a size to take it in or out of the box. What you leave out stays on the table for the {noun}'s next box.</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 10 }}>
          {gs.map(g => {
            const n = g.rows.filter(isIn).length, state = n === g.rows.length ? "all" : n === 0 ? "none" : "some";
            return (
              <div key={g.key} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 12, border: `2px solid ${state === "all" ? "var(--k-blue)" : state === "some" ? "var(--k-amber)" : "var(--k-rule-3)"}`, background: state === "all" ? "var(--k-tint-blue)" : state === "some" ? "var(--k-tint-amber)" : "var(--k-card)" }}>
                <button onClick={() => setGroup(g, state !== "all")} aria-pressed={state === "all"} aria-label={`${g.label}: ${state === "all" ? "in the box, tap to leave it out" : "tap to put all of it in"}`}
                  style={{ flex: 1, display: "flex", alignItems: "center", gap: 14, background: "transparent", border: "none", padding: 0, font: "inherit", color: "var(--k-ink-1)", textAlign: "left", cursor: "pointer" }}>
                  <span style={tickSt(state)}>{state === "all" ? "✓" : state === "some" ? "–" : ""}</span>
                  <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 30, lineHeight: 1, color: state === "none" ? "var(--k-ink-3)" : "var(--k-ink-1)" }}>{g.label}</span>
                  <span style={{ display: "grid" }}>
                    <strong style={{ fontSize: 18, color: state === "none" ? "var(--k-ink-3)" : "var(--k-ink-1)" }}>{state === "all" ? `All ${g.rows.length}` : state === "none" ? "Not in this box" : `Some · ${n} of ${g.rows.length}`}</strong>
                    <span style={{ fontSize: 14, color: "var(--k-ink-2)" }}>{state === "all" ? `${g.rows.length} passed` : `${g.rows.length - n} stay on the table`}</span>
                  </span>
                </button>
                {g.rows.length > 1 && <button onClick={() => { setPickKey(g.key); setStep("pick"); }} style={{ ...btnGhost, fontSize: 15, padding: "8px 12px", whiteSpace: "nowrap" }}>{g.rows.some(r => String(r.number ?? "").trim() || String(r.name ?? "").trim()) ? "Pick jerseys" : "Pick garments"}</button>}
              </div>
            );
          })}
        </div>
        {leftBar(onTable, out.length ? out.map(([l, n]) => `${l} ${n}`).join(" · ") + `, for the ${noun}'s next box` : "")}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button onClick={afterWhat} style={{ ...btnPri, fontSize: 20, padding: "14px 24px", background: "var(--k-green)", color: "var(--k-page)" }}>{!box.size ? "Next: the box size →" : "Next: the weight →"}</button>
          <button onClick={back} style={{ ...btnGhost, fontSize: 17, padding: "12px 18px" }}>Back <Kbd light>Esc</Kbd></button>
        </div>
      </PackDialog>
    );
  }
  if (step === "pick") {
    const g = boxGroups(garments, by).find(x => x.key === pickKey);
    if (!g) return null;   // the box's garments do not change while the dialog is up, so its groups do not either
    const n = g.rows.filter(isIn).length, outRows = g.rows.filter(r => !isIn(r));
    const nums = rs => rs.map(r => String(r.number ?? "").trim() ? `#${String(r.number).trim()}` : String(r.name ?? "").trim() || "blank").join(", ");
    return (
      <PackDialog title={`Which ${g.label} went in Box ${box.bin}?`} onBack={back} wide>
        <div style={{ fontSize: 17, color: "var(--k-ink-2)" }}>{g.rows.length} on the table. Tap each one you put in the box; the others stay on the table.</div>
        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={() => setGroup(g, true)} style={{ ...btnGhost, fontSize: 16, padding: "8px 16px" }}>All {g.rows.length}</button>
          <button onClick={() => setGroup(g, false)} style={{ ...btnGhost, fontSize: 16, padding: "8px 16px" }}>None</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: 8 }}>
          {g.rows.map(r => {
            const on = isIn(r);
            return (
              <button key={r._id} onClick={() => setInIds(ids => (on ? ids.filter(id => String(id) !== String(r._id)) : [...ids, r._id]))} aria-pressed={on}
                style={{ display: "grid", justifyItems: "center", gap: 2, padding: "10px 6px", borderRadius: 10, cursor: "pointer", font: "inherit", border: `2px solid ${on ? "var(--k-blue)" : "var(--k-rule-3)"}`, background: on ? "var(--k-blue)" : "var(--k-card)", color: on ? "var(--k-on-blue)" : "var(--k-ink-1)" }}>
                <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 32, lineHeight: 1 }}>{String(r.number ?? "").trim() || "—"}</span>
                <span style={{ fontSize: 13, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{String(r.name ?? "").trim() || shortSize(String(r.size ?? "")) || " "}</span>
              </button>
            );
          })}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap", padding: "14px 18px", borderRadius: 12, background: "var(--k-field)", border: "1px solid var(--k-rule-3)" }}>
          <div style={{ display: "grid" }}>
            <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 36, lineHeight: 1, color: "var(--k-blue-ink)" }}>{n} of {g.rows.length} in the box</span>
            {n > 0 && n < g.rows.length && <span style={{ fontSize: 15, color: "var(--k-ink-2)" }}>{nums(g.rows.filter(isIn))}</span>}
          </div>
          <div style={{ display: "grid", flex: 1, minWidth: 200 }}>
            <strong style={{ fontSize: 18, color: "var(--k-ink-1)" }}>{outRows.length ? `${outRows.length} stay on the table` : "None left on the table"}</strong>
            {outRows.length > 0 && <span style={{ fontSize: 15, color: "var(--k-ink-2)" }}>{nums(outRows)}</span>}
          </div>
          <button onClick={() => setStep("what")} style={{ ...btnPri, fontSize: 20, padding: "14px 24px", background: "var(--k-blue)", color: "var(--k-on-blue)" }}>Done</button>
        </div>
      </PackDialog>
    );
  }
  if (step === "size") return (
    <PackDialog title={`What size is Box ${box.bin}?`} onBack={back}>
      <div style={{ fontSize: 17, color: "var(--k-ink-2)" }}>{sizeBack || box.size ? "Tap the box it is really in: the weight teaches the app what each size of box weighs empty." : "This box's size is not known on this station (it was started before 30 Nov, on another station, or came open from another order)."}</div>
      <SizePicks size={size} onPick={id => { setSize(id); if (sizeBack) { setSizeBack(false); setStep("weight"); } else toWeight(); }} />
      <button onClick={back} style={{ ...btnGhost, fontSize: 17, padding: "12px 18px", justifySelf: "start" }}>Back <Kbd light>Esc</Kbd></button>
    </PackDialog>
  );
  if (step === "weight") return (
    <PackDialog title={`Weight of Box ${box.bin}`} onBack={back} wide>
      <div style={{ display: "flex", gap: 22, flexWrap: "wrap", alignItems: "flex-start" }}>
        <WeightPad value={weight} onChange={setWeight} />
        <div style={{ display: "grid", gap: 10, flex: 1, minWidth: 240, alignContent: "start" }}>
          <div style={{ fontSize: 18, color: "var(--k-ink-2)" }}>Put the box on the scale and type its weight. It goes on the outside label (printed as the box closes) and teaches the app what boxes weigh.</div>
          {/* The size, once more, as a tap (2 Dec 2026): a box swapped for another size and never changed on the screen
              would teach the weights the wrong empty box. */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 17, color: "var(--k-ink-2)" }}>
            <button onClick={() => { setSizeBack(true); setStep("size"); }}
              style={{ ...btnGhost, fontSize: 17, fontWeight: 800, padding: "6px 12px", color: "var(--k-ink-1)", borderColor: "var(--k-rule-3)" }}>{sizeName(size) || "Size not set"} ▾ <span style={{ fontWeight: 400, fontSize: 14, color: "var(--k-ink-3)" }}>not this size?</span></button>
            <span>{box.label} · {chosen} {chosen === 1 ? "garment" : "garments"}{chosen < box.count ? ` (${box.count - chosen} stay on the table)` : ""}</span>
          </div>
          {/* What the weight says (8 Dec 2026), and the packer's own count over it. */}
          <WeightEstimate on={on} est={weightOk(weight) && estimate ? estimate(box.bin, Number(weight), [...garments.filter(isIn), ...(box.carriedRows || [])]) : null} putIn={chosen} count={counted !== "" ? Number(counted) : null} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button onClick={() => { setCountPad(counted); setStep("count"); }} title="The count is not what the screen or the weight says: type what you counted" style={{ ...btnGhost, fontSize: 17, padding: "8px 16px" }}>✎ Type the count</button>
            {counted !== "" && <button onClick={() => setCounted("")} style={{ ...btnGhost, fontSize: 15, padding: "6px 12px" }}>✕ Clear my count</button>}
          </div>
          <FillPicks fill={fill} onPick={setFill} />
          <button onClick={() => finish(Number(weight))} disabled={!weightOk(weight)}
            style={{ ...btnPri, fontSize: 20, padding: "14px 24px", background: "var(--k-green)", color: "var(--k-page)", opacity: weightOk(weight) ? 1 : 0.45, cursor: weightOk(weight) ? "pointer" : "not-allowed" }}>Close the box</button>
          <button onClick={() => finish(null)} style={{ ...btnGhost, fontSize: 16, padding: "10px 14px", justifySelf: "start" }}>No scale right now (the weight is left blank on the outside label, to write in)</button>
          <button onClick={back} style={{ ...btnGhost, fontSize: 16, padding: "10px 14px", justifySelf: "start" }}>Back <Kbd light>Esc</Kbd></button>
        </div>
      </div>
    </PackDialog>
  );
  if (step === "count") return (
    <PackDialog title={`How many are in Box ${box.bin}?`} onBack={back} wide>
      <div style={{ display: "flex", gap: 22, flexWrap: "wrap", alignItems: "flex-start" }}>
        <WeightPad value={countPad} onChange={setCountPad} unit="pcs" />
        <div style={{ display: "grid", gap: 10, flex: 1, minWidth: 240, alignContent: "start" }}>
          <div style={{ fontSize: 18, color: "var(--k-ink-2)" }}>Count the garments in the box and type how many. Your count is kept with the box and its weight and teaches the app; the packing list still names the {chosen} the screen has.</div>
          <button onClick={() => { setCounted(countPad); setStep("weight"); }} disabled={!(countOk(countPad) && Number(countPad) > 0)}
            style={{ ...btnPri, fontSize: 20, padding: "14px 24px", background: "var(--k-green)", color: "var(--k-page)", opacity: countOk(countPad) && Number(countPad) > 0 ? 1 : 0.45 }}>Use my count: {countPad || "…"}</button>
          <button onClick={back} style={{ ...btnGhost, fontSize: 16, padding: "10px 14px", justifySelf: "start" }}>Back <Kbd light>Esc</Kbd></button>
        </div>
      </div>
    </PackDialog>
  );
  return null;
}

// The Packing screen, in three lanes that follow the garment (the co-op, 3 Dec 2026, after the packing audit; the
// drawing approved in the session): ON THE TABLE (passed, no box yet) → OPEN (boxes being filled) → CLOSED (and the
// DAMAGED box). On top ONE sentence that says what to do now and ONE button that does it; the print and undo messages
// show inside that strip. The header: the order, Packing | Summary, a Print menu (team labels, open items) and Close.
// At the bottom only Finish later and Finish order. How it all works is in Help (packing), not on the screen.
// `groups`: every team or size with its box or none (teamPlan); `fitOf(size, keys)`: whether those teams' garments fit
// a box of that size (Start packing marks the ones that fit).
function PackingScreen({ orderNumber, by = "team", waitingBoxes = [], onTakeWaiting, onSkipWaiting, open, closed, short = {}, damaged = [], toScan = 0, summary, stats, status, openLabels = 0, paperDone = [], finished = false, startTab = "packing",
  groups = [], extras = [], onStart, onMove, onAnyway, onStandIn, onUndo, onSize, onFull, onReprint, onLabels, onExport, onPrintOpen, onFinish, onFinishLater, onClose, onPutInClosed, onTookOut, onRemove, reasons = {}, ship = null,
  onWeigh = null, estimateFor = null, weighOn = false, weighCap = 0, pieceFor = null, planFor = null, shipList = [], onEditShip = null,
  shipCard = null, away = [], me = "", onLetGo = null, onTakeOver = null, onPeek = null, shipNote = "", doneFirst = "", packer = false }) {
  const words = useWords();
  const [shipEdit, setShipEdit] = useState(null);   // ✎ Change Ships with on a running order (UAT, 14 Dec 2026): the text being typed, or null
  const [inside, setInside]     = useState(null);   // the open box whose Contents panel is open
  const [starting, setStarting] = useState(null);   // the Start a box dialog: null, or { preset ({ part id: n }, null: nothing marked), hint, size }
  const [counting, setCounting] = useState(null);   // Put in / Take out (8 Dec 2026): { mode: "in" | "out", bin, items, first, start }
  const [doneFor, setDoneFor]   = useState(null);   // the open box whose Box done dialog is up
  const [weighFor, setWeighFor] = useState(null);   // ⚖ Weigh: { bin, start: "weight" | "count" } (8 Dec 2026)
  const [printMenu, setPrintMenu] = useState(false);
  // Box done on a box of the shipment held elsewhere (16 Dec 2026): it is brought onto this screen first (onPeek), then its
  // Box done opens as soon as it is in the open boxes. `doneFirst`: the same from Finish order's "close the rest".
  const [doneWhen, setDoneWhen] = useState(doneFirst ? String(doneFirst) : "");
  // A dialog follows its box by `ref` (a box of a shipment): a merge can renumber it while the dialog is up (Fable's
  // review, 16 Dec 2026: Box done opened on Box 1, answered after it became Box 2, closed another station's Box 1).
  // Gone from the open boxes (closed at another station): the dialog goes too.
  const liveOf = x => (!x ? null : (x.ref ? open.find(o => o.ref === x.ref) : open.find(o => String(o.bin) === String(x.bin))) || null);
  const doneBox = (doneFor ? liveOf(doneFor) : null) || (doneWhen ? open.find(x => String(x.bin) === doneWhen) || null : null);
  const sub = useRef(false);   // a dialog over this screen has Esc
  useEffect(() => { sub.current = !!starting || !!doneBox || !!weighFor || !!counting || shipEdit !== null; }, [starting, doneBox, weighFor, counting, shipEdit]);
  // Two tabs on one screen, "Packing / Summary" (the co-op, 27 Nov 2026): one place to find both, one Close.
  const [tab, setTab] = useState(startTab === "summary" ? "summary" : "packing");
  useEffect(() => {
    // Esc closes; Enter does nothing (the pedal is Enter: a reflex press must not print or finish anything).
    const h = e => {
      if (sub.current) return;   // the dialog on top handles its own keys
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (printMenu) setPrintMenu(false); else if (!packer) onClose(); }
      else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onClose, printMenu, packer]);
  const onInside = bin => setInside(u => (u === bin ? null : bin));
  // "size" on an order sorted by size, "team" by team (the run of order 266145: every dialog said teams).
  const noun = by === "size" ? "size" : by === "all" ? "part" : "team";
  // The teams or sizes with something on the table (passed, in no box), a flagged garment in no box (note 10) or one back
  // from repair, or garments still to scan: their cards are on the table lane, the ones with garments on the table first.
  const waiting = groups.filter(g => (g.tableParts || []).length > 0);
  const onTableGroups = groups.filter(g => g.onTable > 0 || (g.flaggedOut || []).length > 0 || (g.repaired || []).length > 0 || g.counts?.toScan > 0).sort((x, y) => (y.onTable > 0) - (x.onTable > 0));
  // From a card: its sizes marked in Start a box (the others not); `hint` names what an empty box is for.
  // `size`: the own-box suggestion's box (8 Dec 2026).
  const startFor = (g, preset, size = "") => setStarting({ preset, size, hint: (g.parts || []).filter(p => p.bin === null).map(p => ({ key: g.key, sub: p.sub })) });
  const unboxed = waiting.reduce((t, g) => t + g.onTable, 0);
  const fullBox = finished ? null : open.find(b => (b.fill?.frac || 0) >= 1) || null;
  const now = finished ? { step: "done", text: "The order is finished" }
    : fullBox && toScan === 0 && !unboxed ? { step: "close", text: `Now: close Box ${fullBox.bin}, it is full` }
    : nowStep({ toScan, unboxed, waiting: (summary?.counts?.failed || 0) + (summary?.counts?.marked || 0) - (summary?.counts?.short || 0) });   // shipped short: it does not hold the order (3 Dec 2026)
  // The size counts of note 3 on an open box's sizes: { part id: packCounts }.
  const partCounts = Object.fromEntries(groups.flatMap(g => (g.parts || []).map(p => [p.id, p.counts])));
  // Put in and Take out (the owner, 8 Dec 2026): what can move, size by size, in the order it moves. Put in: the garments
  // on the table, the lowest number first (one team's card: that team's; an open box: every one, its own sizes first).
  // Take out: what is in the box, the last put in first (then the highest number).
  const rowPick = r => ({ key: String(r._id), kind: "row", id: r._id, text: pickText(r), named: namedRow(r) });
  const tableItems = g => (g ? [g] : waiting).flatMap(x => (x.tableParts || []).map(p => ({ id: p.id, label: partName(x, p, by), picks: p.rows.map(rowPick) })));
  const extraItems = () => extras.map(e => ({ id: `x|${e.size}`, label: `Extras ${e.size}`, picks: e.ids.map((id, i) => ({ key: `x${id}`, kind: "extra", id, text: pickText(e.rows?.[i]) || `Extra ${e.size}`, named: namedRow(e.rows?.[i]) })) }));
  const outItems = b => (b.sizes || []).map(s => {
    const rowOf = id => (b.garments || []).find(r => r._id === id);
    const ids = [...s.ids].sort((x, y) => (rowOf(y)?.intoAt || 0) - (rowOf(x)?.intoAt || 0) || numOf(rowOf(y)) - numOf(rowOf(x)));
    const xs = [...(s.extras || [])].reverse().map(id => { const r = (b.garments || []).find(x => x.logId === id); return { key: `x${id}`, kind: "extra", id, text: pickText(r), named: namedRow(r) }; });
    return { id: s.id, label: s.label, picks: [...ids.map(id => rowPick(rowOf(id) || { _id: id })), ...xs] };
  }).filter(i => i.picks.length);
  const tableN = waiting.reduce((t, g) => t + g.onTable, 0) + extras.reduce((t, e) => t + e.ids.length, 0);
  const putIn = (bin, g, onlyExtras = false) => {
    const items = onlyExtras ? extraItems() : g ? tableItems(g) : [...tableItems(null), ...extraItems()];
    const own = new Set((open.find(b => b.bin === bin)?.sizes || []).map(s => s.id));
    if (items.length) setCounting({ mode: "in", bin, ref: open.find(b => b.bin === bin)?.ref || "", items, first: items.find(i => own.has(i.id))?.id || null, start: "" });
  };
  // The Packer (16 Dec 2026): a whole size into a box with one tap, also a box of the shipment held at another station
  // (brought onto this screen first). A split size goes by "＋ Put in Box N…", which asks how many.
  const moveRef = useRef(onMove);
  useEffect(() => { moveRef.current = onMove; }, [onMove]);
  const allInto = async (bin, rows, label) => {
    if (!open.some(b => String(b.bin) === String(bin))) { const got = onPeek ? await onPeek(bin) : null; if (!got) return; await new Promise(r => setTimeout(r, 40)); }
    moveRef.current(String(bin), { rows: rows.map(r => r._id) }, `All ${rows.length} ${label} go in Box ${bin}.`);
  };
  // An away box with the number of a box on this screen (for a moment after a merge, or a box that could not follow it) is
  // left out: two "All into Box 1" buttons would both go to the box on this screen.
  const allTargets = [...open.map(b => ({ bin: String(b.bin), where: b.where })), ...away.filter(b => !open.some(o => String(o.bin) === String(b.n))).map(b => ({ bin: String(b.n), where: b.holder || "" }))].slice(0, 3);
  const takeOut = (bin, start = "") => { const b = open.find(x => x.bin === bin), items = b ? outItems(b) : []; if (items.length) setCounting({ mode: "out", bin, ref: b.ref || "", items, first: null, start }); };
  const names = list => `${list.slice(0, 6).map(p => p.text).join(", ")}${list.length > 6 ? ` and ${list.length - 6} more` : ""}`;
  const counted = (picks, chosen, item) => {
    const { mode } = counting, bin = liveOf(counting)?.bin, k = chosen.length;
    if (bin === undefined) { setCounting(null); return; }
    setCounting(null);
    onMove(mode === "in" ? bin : null, picks, mode === "in"
      ? `${k} ${item.label} ${k === 1 ? "goes" : "go"} in Box ${bin}: ${names(chosen)}.`
      : `${k} ${item.label} out of Box ${bin}, back on the table: ${names(chosen)}.`);
  };
  const c = summary.counts, printing = status?.status === "printing";
  const tone = { scan: "var(--k-amber)", pack: "var(--k-sky)", close: "var(--k-red)", wait: "var(--k-red)", finish: "var(--k-green)", done: "var(--k-green)" }[now.step];
  const bigBtn = { ...btnPri, fontSize: 20, padding: "14px 28px", whiteSpace: "nowrap", background: tone, color: "var(--k-page)" };
  const pcs = n => `${n} ${n === 1 ? "garment" : "garments"}`;
  const laneSt = { display: "grid", gap: 8, alignContent: "start", minWidth: 0 };
  const laneHead = (text, n) => <div style={{ fontSize: 15, color: "var(--k-ink-3)", fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.5 }}>{text}{n !== undefined ? ` · ${n}` : ""}</div>;
  const quiet = text => <div style={{ fontSize: 16, color: "var(--k-ink-3)", padding: "10px 4px" }}>{text}</div>;
  const statusLine = status && (
    <div style={{ fontSize: 17, fontWeight: 600, color: status.status === "done" ? "var(--k-green-ink)" : status.status === "printing" ? "var(--k-ink-3)" : "var(--k-amber-ink)", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 6 }}>
      <span>{status.undo ? "✓ " : status.status === "printing" ? "🖨 Printing… " : "🖨 "}{status.text}</span>
      {status.undo && onUndo && <button onClick={onUndo} title="Put it back on the table: it is not in this box" style={{ ...btnGhost, fontSize: 15, padding: "4px 14px" }}>↶ Undo</button>}
    </div>
  );
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 2400, display: "flex", alignItems: "center", justifyContent: "center" }}>{/* above the done screen (2300) and the Finish confirm (1600), which open it; below the Print menu (2500) */}
      <div style={{ background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-green)", padding: 26, maxWidth: 1180, width: "96vw", maxHeight: "94%", overflowY: "auto", boxSizing: "border-box" }}>
        <div style={{ ...STICKY_HEAD, paddingTop: 40, alignItems: "center", gap: 12 }}>
          <CardBrand top={10} left={26} />
          <div style={{ fontSize: 24, fontWeight: 900, color: "var(--k-ink-1)", whiteSpace: "nowrap" }}>Order {orderNumber || "—"}</div>
          <div role="tablist" aria-label="Packing or summary" style={{ display: "flex", borderRadius: 12, border: "2px solid var(--k-blue)", overflow: "hidden" }}>
            {[["packing", "📦 Packing"], ["summary", "📋 Summary"]].map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                style={{ border: "none", padding: "6px 20px", fontFamily: FONT_DISPLAY, fontSize: 26, fontWeight: 800, fontStyle: "italic", whiteSpace: "nowrap", cursor: "pointer", background: tab === id ? "var(--k-blue)" : "transparent", color: tab === id ? "var(--k-on-blue)" : "var(--k-blue-ink)" }}>{label}</button>
            ))}
          </div>
          <div style={{ flex: 1 }} />
          {tab === "summary" && onExport && <button onClick={onExport} style={{ ...btnGhost, fontSize: 16, padding: "8px 16px", whiteSpace: "nowrap" }}>⬇ Excel</button>}
          {(onLabels || onPrintOpen) && (
            <div style={{ position: "relative" }}>
              <button onClick={() => setPrintMenu(m => !m)} aria-expanded={printMenu} aria-haspopup="menu" style={{ ...btnGhost, fontSize: 16, padding: "8px 16px", whiteSpace: "nowrap" }}>🖨 Print ▾</button>
              {printMenu && (
                <div role="menu" style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 5, background: "var(--k-card)", border: "1px solid var(--k-rule-3)", borderRadius: 12, padding: 8, display: "grid", gap: 6, minWidth: 300, boxShadow: "0 8px 24px rgba(0,0,0,.35)" }}>
                  {onLabels && <button role="menuitem" onClick={() => { setPrintMenu(false); onLabels(); }} title={`The ${by === "size" ? "size" : "team"} labels of this order, to print again`} style={{ ...btnGhost, fontSize: 16, padding: "8px 14px", textAlign: "left" }}>🖨 {by === "size" ? "Size labels" : "Team labels"}</button>}
                  {onPrintOpen && <button role="menuitem" data-click-only onClick={() => { setPrintMenu(false); onPrintOpen(); }} disabled={printing || !openLabels} title="The company's lists of what the order still waits for: MISSING, DAMAGED, EXTRAS & DUPLICATES. For the order form, never for a box" style={{ ...btnGhost, fontSize: 16, padding: "8px 14px", textAlign: "left", opacity: printing || !openLabels ? 0.5 : 1 }}>🖨 Print open items · {openLabels} {openLabels === 1 ? "label" : "labels"}</button>}
                </div>
              )}
            </div>
          )}
          {packer
            ? <span data-testid="packer-tag" style={{ fontSize: 15, fontWeight: 800, color: "var(--k-amber-ink)", border: "1px solid var(--k-amber)", borderRadius: 999, padding: "4px 12px", whiteSpace: "nowrap" }}>Packed, not inspected</span>
            : <button onClick={onClose} style={{ ...btnGhost, fontSize: 16, padding: "8px 16px", whiteSpace: "nowrap" }}>Close <Kbd light>Esc</Kbd></button>}
        </div>
        {tab === "summary" && (
          <div style={{ marginTop: 14 }}>
            {statusLine}
            <SummaryCounts summary={summary} stats={stats} />
            <OrderSummaryBody summary={summary} bins={[]} />{/* the boxes are the Packing tab's lanes */}
          </div>
        )}
        {tab === "packing" && <>
        {/* The Now strip: one sentence, one button that does it, and what just happened. */}
        <div style={{ marginTop: 14, padding: "12px 18px", borderRadius: 14, border: `2px solid ${tone}`, background: "var(--k-tint-green-faint)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 260 }}>
              <div style={{ fontSize: 26, fontWeight: 900, color: "var(--k-ink-1)" }}>{now.text}</div>
              <div style={{ fontSize: 17, color: "var(--k-ink-2)", marginTop: 2 }}>
                <strong style={{ color: "var(--k-green-ink)" }}>{c.passed}</strong> of {c.total} passed · <strong style={{ color: c.failed ? "var(--k-red-ink)" : "var(--k-ink-2)" }}>{c.failed}</strong> flagged · <strong style={{ color: c.notScanned ? "var(--k-amber-ink)" : "var(--k-ink-2)" }}>{c.notScanned}</strong> {words.not}{c.marked > 0 && <> · <strong style={{ color: "var(--k-amber-ink)" }}>{c.marked}</strong> marked missing</>}{c.extra > 0 && <> · <strong style={{ color: "var(--k-pink-ink)" }}>{c.extra}</strong> extra</>}
              </div>
            </div>
            {!finished && now.step === "pack" && onStart && <button onClick={() => setStarting({ preset: null, hint: [] })} style={bigBtn}>{shipCard ? `▶ Start Box ${shipCard.next}` : "▶ Start packing"}</button>}
            {!finished && now.step === "close" && fullBox && <button onClick={() => setDoneFor(fullBox)} style={bigBtn}>Box {fullBox.bin} done</button>}
            {now.step === "finish" && onFinish && <button onClick={onFinish} style={bigBtn}>🏁 Finish order</button>}
          </div>
          {statusLine}
          {shipNote && <div role="status" data-testid="ship-note" style={{ marginTop: 8, padding: "6px 12px", borderRadius: 8, background: "var(--k-ink-1)", color: "var(--k-page)", fontWeight: 700, fontSize: 16 }}>{shipNote}</div>}
        </div>
        {/* The shipment (16 Dec 2026): every order of it and where it is, in one line; its boxes are in the lanes below. */}
        {shipCard && shipCard.orders.length > 1 && (
          <div data-testid="shipment-strip" style={{ marginTop: 14, padding: "8px 16px", borderRadius: 14, border: "2px solid var(--k-sky)", display: "flex", gap: 18, flexWrap: "wrap", alignItems: "baseline", fontSize: 18 }}>
            <strong style={{ fontSize: 22, fontWeight: 900, color: "var(--k-ink-1)" }}>🚚 Shipment · {shipCard.orders.length} orders · {shipCard.boxes.length} {shipCard.boxes.length === 1 ? "box" : "boxes"} so far</strong>
            {shipCard.orders.map(o => (
              <span key={o.order} data-testid="shipment-order">
                {o.state === "finished" ? "✓" : o.state === "running" ? "●" : "○"} <strong>{o.order}</strong>{" "}
                {o.order === String(orderNumber) ? "here" : o.state === "finished" ? "finished" : o.state === "running" ? (o.station ? `on ${stationLabel(o.station)}` : "running") : "not started"}
              </span>
            ))}
            {onEditShip && <button type="button" data-testid="ship-edit" onClick={() => setShipEdit(shipNorm(shipList.join(", ")))} style={{ ...btnGhost, fontSize: 16, padding: "4px 12px" }}>✎ Change</button>}
          </div>
        )}
        {/* Ships with (note 25, 8 Dec 2026): the orders boxed with this one, done in Jersey QC or not, and the boxes of the
            whole shipment (shipBoxTotal). */}
        {onEditShip && !(ship && (ship.infos.length > 0 || waitingBoxes.length > 0)) && (
          <div data-testid="ship-edit-row" style={{ marginTop: 14, display: "flex", gap: 12, alignItems: "center", fontSize: 18, color: "var(--k-ink-2)" }}>
            🚚 Ships with: none
            <button type="button" data-testid="ship-edit" onClick={() => setShipEdit(shipNorm(shipList.join(", ")))} style={{ ...btnGhost, fontSize: 16, padding: "6px 14px" }}>✎ Add a ships-with order</button>
          </div>
        )}
        {ship && (ship.infos.length > 0 || waitingBoxes.length > 0) && !(shipCard && shipCard.orders.length > 1 && !waitingBoxes.length) && (
          <div data-testid="ship-with-panel" style={{ marginTop: 14, padding: "10px 16px", borderRadius: 14, border: "2px solid var(--k-sky)", display: "grid", gap: 6 }}>
            {ship.infos.length > 0 && !(shipCard && shipCard.orders.length > 1) && <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
              <span style={{ fontSize: 22, fontWeight: 900, color: "var(--k-ink-1)" }}>🚚 Ships with {ship.infos.map(i => i.order).join(", ")}</span>
              {onEditShip && <button type="button" data-testid="ship-edit" onClick={() => setShipEdit(shipNorm(shipList.join(", ")))} style={{ ...btnGhost, fontSize: 16, padding: "4px 12px" }}>✎ Change</button>}
              <span style={{ fontSize: 18, color: "var(--k-ink-2)" }}>Boxes in the shipment so far: <strong style={{ fontFamily: FONT_DISPLAY, fontSize: 24, color: "var(--k-ink-1)" }}>{ship.total}</strong> ({ship.own} this order)</span>
            </div>}
            {!(shipCard && shipCard.orders.length > 1) && ship.infos.map(i => (
              <div key={i.order} data-testid="ship-with-order" style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", fontSize: 18 }}>
                <strong style={{ fontFamily: FONT_DISPLAY, fontSize: 24 }}>Order {i.order}</strong>
                {i.customer && <span style={{ color: "var(--k-ink-2)" }}>{i.customer}</span>}
                <span style={{ color: i.inJqc ? "var(--k-ink-1)" : "var(--k-amber-ink)", fontWeight: i.inJqc ? 400 : 800 }}>{i.outside ? `packed outside Jersey QC · ${i.boxes} box${i.boxes === 1 ? "" : "es"}` : shipWithWords(i, { counted: words.counted })}</span>
              </div>
            ))}
            {/* Boxes another order of the shipment left open for this one (the user, 11 Dec 2026: they showed only on the
                camera screen, under Packing, and not at all once the order was finished). Take it: a box of this order. */}
            {waitingBoxes.map(w => (
              <div key={w.id} data-testid="packing-waiting-box" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "8px 12px", borderRadius: 10, background: "var(--k-tint-blue)", border: "1px solid var(--k-blue)", fontSize: 18 }}>
                <span style={{ flex: 1, minWidth: 260 }}>📦 <strong>Order {w.from} left {w.label ? `${w.label} (Box ${w.bin})` : `Box ${w.bin}`} open for this order</strong>: {w.count} {w.count === 1 ? "piece" : "pcs"}{w.manual ? ", packed by hand" : ""}. Do this order's garments go in that same box?{finished ? " Taking it opens this order again." : ""}</span>
                <button data-click-only onClick={() => onTakeWaiting?.(w)} data-testid="packing-waiting-take" style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: "var(--k-blue)", color: "var(--k-on-blue)", fontWeight: 700, fontSize: 17, cursor: "pointer" }}>Take it as a box of this order</button>
                <button data-click-only onClick={() => onSkipWaiting?.(w)} data-testid="packing-waiting-skip" style={{ ...btnGhost, fontSize: 16, padding: "8px 14px" }}>Not this order</button>
              </div>
            ))}
            {/* The station's "Type its Qnty / Roster" went on 16 Dec 2026 (step 6): the Packer packs such an order. */}
          </div>
        )}
        {/* The Open lane takes half the width, its boxes two across when they fit (4 Dec 2026: four open boxes of a big order
            made one long column). On a narrow screen the lanes stack. */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 16, marginTop: 16, alignItems: "start" }}>
          {/* ON THE TABLE: passed, no box yet. */}
          <div style={laneSt}>
            {laneHead("On the table", unboxed)}
            {!finished && onStart && now.step !== "pack" && (waiting.length > 0 || extras.length > 0) && <button onClick={() => setStarting({ preset: null, hint: [] })} title={`Take a box: say its size and how many of each ${noun} go in it`} style={{ ...btnGhost, fontSize: 17, padding: "8px 16px", justifySelf: "start", borderColor: "var(--k-green)", color: "var(--k-green-ink-2)" }}>▶ Start packing</button>}
            {onTableGroups.length === 0 && !extras.length && quiet("Nothing waiting on the table.")}
            {onTableGroups.map(g => (
              <TableCard key={g.key} g={g} by={by} open={finished ? [] : open} onStart={!finished && onStart ? startFor : null} onPutIn={!finished ? putIn : null} onAnyway={!finished ? onAnyway : null} onPutInClosed={onPutInClosed}
                allTo={packer && !finished ? allTargets : null} onAll={(bin, rows, label) => allInto(bin, rows, label)} />
            ))}
            {extras.length > 0 && <ExtrasCard extras={extras} open={finished ? [] : open} onPutIn={!finished ? bin => putIn(bin, null, true) : null} onStart={!finished && onStart ? preset => setStarting({ preset, hint: [] }) : null} onStandIn={!finished ? onStandIn : null} />}
          </div>
          {/* OPEN: the boxes being filled. */}
          <div style={{ ...laneSt, gridColumn: open.length > 1 ? "span 2" : undefined }}>
            {laneHead(shipCard && shipCard.orders.length > 1 ? "Open in the shipment" : "Open", open.length + away.length)}
            {open.length + away.length === 0 && quiet(finished ? "No open box." : "No box open. Start one from the table.")}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 10, alignItems: "start" }}>
            {open.map(b => (
              <PackingRow key={b.bin} me={me} onLetGo={!finished && onLetGo ? onLetGo : null} b={b} sh={short[b.bin]} inside={inside === b.bin} onInside={onInside} onDone={setDoneFor} onWeigh={!finished && onWeigh ? (box, start) => setWeighFor({ bin: box.bin, ref: box.ref || "", start }) : null}
                onOut={finished ? null : (bin, picks, said) => onMove(null, picks, said)} onPutIn={finished ? null : bin => putIn(bin, null)} onTakeOut={finished ? null : bin => takeOut(bin)} tableN={tableN} stillTo={toScan} onSize={finished ? null : onSize} onRemove={finished ? null : onRemove} reasons={reasons} counts={partCounts} />
            ))}
            {away.map(b => <AwayBoxCard key={`away-${b.n}`} b={b} me={me} onTakeOver={finished ? null : onTakeOver} onPutIn={finished || !onPeek ? null : n => onPeek(n)}
              onDone={!onPeek ? null : n => { Promise.resolve(onPeek(n)).then(bin => { if (bin) setDoneWhen(String(bin)); }); }} />)}
            </div>
          </div>
          {/* CLOSED, then the DAMAGED box. */}
          <div style={laneSt}>
            {laneHead("Closed", closed.length)}
            {closed.length === 0 && quiet("None yet.")}
            {closed.map(x => {
              const printed = paperDone.includes(String(x.bin));
              return (
                <div key={x.bin} data-testid={`closed-box-${x.bin}`} style={{ display: "grid", gap: 4, padding: "8px 12px", borderRadius: 12, border: `1px solid ${x.left?.length ? "var(--k-red)" : "var(--k-rule-3)"}` }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                    <span style={{ fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: 900, color: "var(--k-ink-3b)", lineHeight: 1 }}>Box {x.bin}</span>
                    <span style={{ fontSize: 16, color: "var(--k-ink-2)" }}>{x.label} · {pcs(x.count)}{x.box ? ` · ${x.box}` : ""}{x.weighed !== null && x.weighed !== undefined ? ` · ${x.weighed} lb` : ""}</span>
                  </div>
                  {/* The packer's own count (typed over the weight's estimate at Box done, 8 Dec 2026; a count from 2-3 Dec too). */}
                  {x.counted !== null && x.counted !== undefined && <div data-testid="closed-count" style={{ fontSize: 15, color: x.countOff ? "var(--k-amber-ink-2)" : "var(--k-ink-2)", fontWeight: x.countOff ? 700 : 400 }}>Packer counted {x.counted}{x.countOff ? ` (${x.count} on its list): look into it` : ""}</div>}
                  {x.byWeight !== null && x.byWeight !== undefined && <div style={{ fontSize: 15, color: countOff(x.byWeight, x.count) ? "var(--k-amber-ink-2)" : "var(--k-ink-2)" }}>≈ {x.byWeight} by weight</div>}
                  {/* Un-checked or flagged after the box was sealed (2 Dec 2026): the box and its list still have it. */}
                  {x.left?.length > 0 && (
                    <div role="alert" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 15, fontWeight: 700, color: "var(--k-red-ink)" }}>
                      <span>⚠ Sealed with {jerseyList(x.left, 4)}: open it and take {x.left.length === 1 ? "it" : "them"} out.</span>
                      {onTookOut && <button onClick={() => onTookOut(x.bin)} style={{ ...btnGhost, fontSize: 14, padding: "3px 10px", borderColor: "var(--k-red)", color: "var(--k-red-ink)" }}>I took it out</button>}
                    </div>
                  )}
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 14, color: printed ? "var(--k-green-ink)" : "var(--k-ink-3)" }}>{printed ? "✓ Packing list printed" : "Packing list not printed"}</span>
                    {onReprint && <button data-click-only onClick={() => onReprint(x.bin)} disabled={x.count === 0} title="Print this box's labels again: the packing list (and, after Finish, the outside labels)" style={{ ...btnGhost, fontSize: 14, padding: "4px 12px", marginLeft: "auto", opacity: x.count === 0 ? 0.4 : 1 }}>🖨 {printed ? "Print again" : "Print"}</button>}
                  </div>
                </div>
              );
            })}
            {damaged.length > 0 && (
              <div style={{ display: "grid", gap: 4, padding: "10px 12px", borderRadius: 12, border: "1px solid var(--k-red)", background: "var(--k-tint-red-faint)", marginTop: 6 }}>
                <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: 900, color: "var(--k-red-ink)", lineHeight: 1 }}>DAMAGED</div>
                <div style={{ fontSize: 16, color: "var(--k-red-ink-3)" }}>{pcs(damaged.length)} flagged: {jerseyList(damaged, 8)}</div>{/* its list is the supervisor's to print (30 Nov 2026) */}
              </div>
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: 12, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 22 }}>
          {/* Finish later beside Finish order (the owner, 1 Dec 2026: it was only in the station's header, behind this screen) */}
          {onFinishLater && !finished && <button onClick={onFinishLater} title="Put this order aside: it is saved on the server until the garments come back. Any station opens it again from Unfinished orders"
            style={{ ...btnGhost, fontSize: 17, padding: "12px 24px", borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)" }}>⏸ Finish later</button>}
          {onFinish && now.step !== "finish" && <button onClick={onFinish} style={{ ...btnGhost, fontSize: 17, padding: "12px 24px", borderColor: "var(--k-green)", color: "var(--k-green-ink-2)" }}>🏁 Finish order</button>}
        </div>
        </>}
      </div>
      {starting && <StartBoxModal by={by} groups={waiting} extras={extras} planFor={planFor} preset={starting.preset} hint={starting.hint || []} size={starting.size || ""} onBack={() => setStarting(null)} onStart={(size, picks, hint) => { setStarting(null); onStart(size, picks, hint); }} />}
      {liveOf(weighFor) && <WeighModal box={liveOf(weighFor)} start={weighFor.start} on={weighOn} estimate={(bin, lb) => (estimateFor ? estimateFor(bin, lb) : null)}
        cap={weighCap} perPiece={pieceFor ? pieceFor(liveOf(weighFor).bin) : null} takeMax={outItems(liveOf(weighFor)).reduce((t, i) => t + i.picks.length, 0)}
        onTakeOut={(w, k) => { const bin = liveOf(weighFor).bin; setWeighFor(null); onWeigh(bin, w); takeOut(bin, String(k)); }}
        onBack={() => setWeighFor(null)} onSave={w => { const bin = liveOf(weighFor).bin; setWeighFor(null); onWeigh(bin, w); }} />}
      {liveOf(counting) && <CountDialog key={`${counting.mode}|${counting.ref || counting.bin}`} mode={counting.mode} bin={liveOf(counting).bin} items={counting.items} first={counting.first} start={counting.start}
        onBack={() => setCounting(null)} onDone={counted} />}
      {shipEdit !== null && (
        <div style={{ position: "fixed", inset: 0, zIndex: 2600, background: "var(--k-scrim)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div data-testid="ship-edit-dialog" style={{ background: "var(--k-card)", borderRadius: 14, padding: "20px 24px", width: "min(720px, 94vw)", boxShadow: "0 10px 40px rgba(0,0,0,0.3)" }}>
            <div style={{ fontSize: 24, fontWeight: 900, marginBottom: 6 }}>Ships with: order {orderNumber}</div>
            <div style={{ fontSize: 16, color: "var(--k-ink-3)", marginBottom: 10 }}>The orders boxed and shipped with this one. ✕ takes one off.</div>
            <ShipWithField value={shipEdit} onChange={setShipEdit} placeholder="e.g. 264248" />
            <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
              <button type="button" data-testid="ship-edit-save" onClick={() => { onEditShip(orderList(shipEdit).filter(n => n !== String(orderNumber))); setShipEdit(null); }} style={{ ...bigBtn, flex: 1 }}>✓ Save</button>
              <button type="button" onClick={() => setShipEdit(null)} style={{ ...btnGhost, fontSize: 17, padding: "12px 20px" }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      {doneBox && <BoxDoneModal noun={noun} by={by} box={doneBox} on={weighOn} estimate={estimateFor} onBack={() => { setDoneFor(null); setDoneWhen(""); }}
        onClose={(size, weight, ids, counted, fill) => { const b = doneBox.bin; setDoneFor(null); setDoneWhen(""); onFull(b, { size, weight, ids, counted, fill }); }} />}
    </div>
  );
}

// ── Missing · Duplicate · Flagged ────────────────────────────────────────────
// Three lists behind one small button, so the station screen stays plain (the
// owner, 19 Nov 2026): what is missing, what came twice, what is flagged. Each
// line is the jersey (number, name, size, team), its box, and for a flag why.
function IssuesModal({ missing, dups, flagged, binOf, onClose }) {
  useEffect(() => { const h = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } }; window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true); }, [onClose]);
  const line = (key, j, extra, colour) => {
    const box = j._id !== undefined ? binOf(j) : null;
    return (
      <div key={key} style={{ display: "flex", alignItems: "baseline", gap: 10, padding: "6px 10px", borderRadius: 8, background: "var(--k-page)", flexWrap: "wrap" }}>
        <strong style={{ fontFamily: FONT_DISPLAY, fontSize: 24, lineHeight: 1 }}>{isBlankRow(j) ? j.item || "Garment" : `#${j.number || "?"}`}</strong>
        {j.name && <span style={{ fontWeight: 700, fontFamily: FONT_READ }}>{j.name}</span>}
        {j.size && <span style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: "var(--k-green-ink)", fontWeight: 800 }}>{shortSize(j.size)}</span>}
        {j.team && <span style={{ color: "var(--k-ink-3)" }}>{j.team}</span>}
        {box !== null && <span style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: "var(--k-blue-ink)", fontWeight: 800 }}>Box {box}</span>}
        {extra && <span style={{ color: colour, fontSize: 15, marginLeft: "auto" }}>{extra}</span>}
      </div>
    );
  };
  const col = (title, colour, items, empty) => (
    <div style={{ flex: "1 1 260px", minWidth: 0 }}>
      <div style={{ fontSize: 22, fontWeight: 900, color: colour, marginBottom: 8 }}>{title} · {items.length}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {items.length ? items : <div style={{ color: "var(--k-ink-3b)", fontSize: 16, padding: "6px 2px" }}>{empty}</div>}
      </div>
    </div>
  );
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 1600, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-amber)", padding: 30, maxWidth: 1300, width: "96vw", maxHeight: "94%", overflowY: "auto", boxSizing: "border-box" }}>
        <div style={STICKY_HEAD}>
          <div style={{ ...titleSt, fontSize: 34, flex: 1 }}>Missing · Duplicate · Flagged</div>
          <button onClick={onClose} style={{ ...btnGhost, fontSize: 15 }}>Close <Kbd light>Esc</Kbd></button>
        </div>
        <div style={{ display: "flex", gap: 20, flexWrap: "wrap", alignItems: "flex-start", marginTop: 16 }}>
          {col("Missing", "var(--k-amber-ink)", missing.map(r => line("m" + r._id, r, r.scanned === "short" ? "short-shipped" : "", "var(--k-amber-ink)")), "Nothing is marked missing.")}
          {col("Duplicate", "var(--k-purple)", dups.map(l => line("d" + l.id, l.match || l.detected || {}, String(l.timestamp || "").slice(11, 16), "var(--k-ink-3)")), "No duplicates.")}
          {col("Flagged", "var(--k-red-ink)", flagged.map(f => line("f" + f.key, f.jersey, f.reason, "var(--k-red-ink-3)")), "Nothing is flagged.")}
        </div>
      </div>
    </div>
  );
}

// ── Order summary: passed, failed, missing (the owner, 24 Nov 2026) ─────────
// "Which jerseys are there and passed, which are there and failed, which are
// missing", the three side by side, the missing split into marked missing and
// not scanned yet next to each other ("easier to point out that way").
// The summary's body, shared by the station's summary screen and the board's
// order view (the owner, 25 Nov 2026: "the summary like the operator sees it"),
// so the two can never drift: the boxes of the order (`bins`: Box · label ·
// count · box size · open or closed), then Passed with its box, Failed with its
// reason and Missing.
// Since 30 Nov 2026 ("instead of failed, say missing"): Passed, then MISSING (every
// garment in no box, as the printed MISSING list) in three parts, Flagged with its
// reason, Marked missing and Not scanned, then Extras & duplicates (the flags with no
// roster row) when there are any. orderSummary keeps its `failed` field.
export function OrderSummaryBody({ summary, bins = [] }) {
  const words = useWords();
  const c = summary.counts;
  const line = (key, j, extra, colour, box = null) => (
    <div key={key} style={{ display: "flex", alignItems: "baseline", gap: 10, padding: "5px 10px", borderRadius: 8, background: "var(--k-page)", flexWrap: "wrap" }}>
      <strong style={{ fontFamily: FONT_DISPLAY, fontSize: 24, lineHeight: 1 }}>{isBlankRow(j) ? j.item || "Garment" : `#${j.number || "?"}`}</strong>
      {j.name && <span style={{ fontWeight: 700, fontFamily: FONT_READ }}>{j.name}</span>}
      {j.team && <span style={{ color: "var(--k-ink-3)" }}>{j.team}</span>}
      {j.size && <span style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: "var(--k-green-ink)", fontWeight: 800 }}>{shortSize(j.size)}</span>}
      {box && <span style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: "var(--k-blue-ink)", fontWeight: 800, marginLeft: "auto" }}>Box {box}</span>}
      {extra && <span style={{ color: colour, fontSize: 15, marginLeft: box ? 0 : "auto" }}>{extra}</span>}
    </div>
  );
  const col = (title, colour, items, empty, children) => (
    <div style={{ flex: "1 1 300px", minWidth: 0, background: "var(--k-field)", borderRadius: 12, border: "1px solid var(--k-rule-3)", padding: "10px 12px" }}>
      <div style={{ fontSize: 22, fontWeight: 900, color: colour, marginBottom: 8 }}>{title}</div>
      {children || <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>{items.length ? items : <div style={{ color: "var(--k-ink-3b)", fontSize: 16, padding: "6px 2px" }}>{empty}</div>}</div>}
    </div>
  );
  const sub = (title, items, empty) => (
    <div style={{ flex: "1 1 140px", minWidth: 0 }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: "var(--k-ink-3)", margin: "2px 0 6px" }}>{title}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>{items.length ? items : <div style={{ color: "var(--k-ink-3b)", fontSize: 15, padding: "4px 2px" }}>{empty}</div>}</div>
    </div>
  );
  return (
    <div>
      {bins.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          {bins.map(b => (
            <div key={b.bin} style={{ background: "var(--k-field)", border: `1px solid ${b.open ? "var(--k-rule-3)" : "var(--k-green-deep)"}`, borderRadius: 10, padding: "6px 12px", fontSize: 15, color: "var(--k-ink-2)" }}>
              <strong style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: "var(--k-blue-ink)" }}>Box {b.bin}</strong> {b.label} · <strong style={{ color: "var(--k-green-ink)" }}>{b.count}</strong>{b.box ? <span style={{ color: "var(--k-amber-ink-2)" }}> · {b.box}</span> : null} · <span style={{ color: b.open ? "var(--k-amber-ink)" : "var(--k-green-ink)" }}>{b.open ? boxStateWords(b) : `closed${b.closedAt ? " " + String(b.closedAt).slice(11, 16) : ""}`}</span>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-start", marginTop: 14 }}>
        {col(`Passed · ${c.passed}`, "var(--k-green-ink)", summary.passed.map(p => line("p" + p.row._id, p.row, "", "", p.bin)), "Nothing has passed yet.")}
        {/* Not scanned and marked missing (the operator's mark) stay apart (the owner, 25 Nov 2026), under MISSING with the flagged ones. */}
        {col(`Missing · ${c.failed + c.missing} in no box`, "var(--k-red-ink)", [], "", (
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {sub(`Flagged · ${c.failed}`, summary.failed.map(f => line("f" + f._id, f, f.reason || "flagged", "var(--k-red-ink-3)")), "None.")}
            {sub(`Marked missing · ${c.marked}`, summary.missing.marked.map(r => line("m" + r._id, r, "", "")), "None.")}
            {sub(`${words.NotYet} · ${c.notScanned}`, summary.missing.notScanned.map(r => line("n" + r._id, r, "", "")), "None.")}
          </div>
        ))}
        {/* Not on the roster, a duplicate, no size tag: in the DAMAGED box, not among the order's garments. */}
        {c.extra > 0 && col(`Extras & duplicates · ${c.extra}`, "var(--k-red-ink-2)", summary.extra.map((f, i) => line("x" + i, f, f.reason || "flagged", "var(--k-red-ink-3)")), "")}
      </div>
    </div>
  );
}

// The counts and the rates on one line: jerseys, passed, missing (flagged, marked missing, not scanned), the
// extras, then pass rate, flag rate and pace (`stats`: summarise() of the order's
// events, src/lib/export.js). The Packing screen's summary and the board's
// order view both draw it.
export function SummaryCounts({ summary, stats = null }) {
  const words = useWords();
  const c = summary.counts, num = v => v !== "" && v !== null && v !== undefined;
  return (
    <div style={{ fontSize: 17, color: "var(--k-ink-2)", flex: 1 }}>
      {c.total} {c.total === 1 ? "garment" : "garments"} · <span style={{ color: "var(--k-green-ink)", fontWeight: 800 }}>{c.passed} passed</span> · <span style={{ color: "var(--k-red-ink)", fontWeight: 800 }}>{c.failed + c.missing} missing</span> <span style={{ color: "var(--k-ink-3)" }}>({[`${c.failed} flagged`, ...(c.marked > 0 ? [`${c.marked} marked missing`] : []), `${c.notScanned} ${words.notYet}`].join(", ")})</span>{c.extra > 0 && <span style={{ color: "var(--k-red-ink-2)" }}> · +{c.extra} extras &amp; duplicates</span>}
      {stats && (num(stats.passRate) || num(stats.flagRate) || num(stats.perHour)) && (
        <div style={{ fontSize: 14, color: "var(--k-ink-3)", marginTop: 2 }}>
          {num(stats.passRate) ? <>pass rate <strong style={{ color: "var(--k-ink-1)" }}>{stats.passRate}%</strong></> : null}
          {num(stats.flagRate) ? <> · flag rate <strong style={{ color: "var(--k-ink-1)" }}>{stats.flagRate}%</strong></> : null}
          {num(stats.perHour) ? <> · <strong style={{ color: "var(--k-ink-1)" }}>{stats.perHour}</strong> garments / hour</> : null}
          {num(stats.avgSec) ? <> · {stats.avgSec} s a garment</> : null}{/* the average, from the same time as the hourly rate (UAT, 15 Dec 2026) */}
        </div>
      )}
    </div>
  );
}

// ── History: every jersey scanned this order, latest first ──────────────────
// One line per jersey (its latest log entry). A passed jersey can be flagged
// from here when a problem is found later; a flagged one is with the
// supervisor. Esc or Close goes back to the camera.
function HistoryModal({ log, roster, binOf, onFlag, onClose }) {
  useEffect(() => { const h = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } }; window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true); }, [onClose]);
  const seen = new Set();
  const rows = log.filter(l => l.match && l.match._id !== undefined && [S_PASS, S_FLAGGED, S_MANUAL].includes(l.status) && !seen.has(l.match._id) && seen.add(l.match._id));
  const stateOf = l => roster.find(r => r._id === l.match._id)?.scanned;
  return (
    <div style={modalBg} onClick={onClose}>
      <div style={{ ...modalCard, position: "relative", maxWidth: 780, width: "100%", maxHeight: "90%", display: "flex", flexDirection: "column", boxSizing: "border-box" }} onClick={e => e.stopPropagation()}>
        <CardBrand />{/* a full-screen page over the header: the logo and the app's name too (30 Nov 2026) */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
          <div style={{ ...titleSt, fontSize: 28 }}>Scanned this order</div>
          <span style={{ color: "var(--k-ink-3)", fontSize: 15 }}>{rows.length} · latest first</span>
          <button onClick={onClose} style={{ ...btnGhost, marginLeft: "auto", padding: "6px 14px", fontSize: 14 }}>Close <Kbd light>Esc</Kbd></button>
        </div>
        <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
          {rows.length === 0 && <div style={{ color: "var(--k-ink-3)", padding: 24, textAlign: "center", fontSize: 17 }}>Nothing scanned yet.</div>}
          {rows.map(l => { const st = stateOf(l); return (
            <div key={l.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 14px", borderRadius: 10, background: st === "flag" ? "var(--k-tint-red-faint)" : "var(--k-tint-green-faint)", border: "1px solid var(--k-rule)" }}>
              {l.thumb && <img src={l.thumb} alt="" style={{ width: 56, height: 42, objectFit: "cover", borderRadius: 4, flexShrink: 0 }} />}
              <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 28, lineHeight: 1 }}>#{l.match.number}{l.match.name ? <span style={{ fontFamily: FONT_READ, fontWeight: 700 }}>{` · ${l.match.name}`}</span> : ""}</span>
              {l.match.size && <span style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: "var(--k-green-ink)", fontWeight: 800 }}>{shortSize(l.match.size)}</span>}
              {binOf(l.match) !== null && <span style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: "var(--k-blue-ink)", fontWeight: 800 }}>Box {binOf(l.match)}</span>}
              {/* A flag's reason and, when it was marked, where the damage is. */}
              {l.status === S_FLAGGED && (l.reason || l.spots?.length > 0) && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  {l.spots?.length > 0 && <GarmentMap kind={l.garment} spots={l.spots} height={44} captions={false} title={spotWords(l.garment, l.spots)} />}
                  <span style={{ fontSize: 14, color: "var(--k-red-ink-2)", lineHeight: 1.2 }}>{l.reason}{l.spots?.length > 0 ? <><br /><span style={{ color: "var(--k-amber-ink-3)" }}>{spotWords(l.garment, l.spots)}</span></> : null}</span>
                </span>
              )}
              <span style={{ marginLeft: "auto", fontSize: 14, color: "var(--k-ink-3b)", whiteSpace: "nowrap" }}>{l.timestamp}</span>
              {st === "flag"
                ? <Pill color="var(--k-red)">Flagged</Pill>
                : st === "pass" || st === "manual"
                  ? <button onClick={() => onFlag(l)} style={{ ...btnGhost, padding: "5px 12px", fontSize: 14, borderColor: "var(--k-red)", color: "var(--k-red-ink-2)", whiteSpace: "nowrap" }}>🚩 Flag it</button>
                  : <span style={{ fontSize: 14, color: "var(--k-ink-3b)" }}>Open</span>}
            </div>
          ); })}
        </div>
      </div>
    </div>
  );
}

// ── Blank jerseys: counted, not scanned ──────────────────────────────────────
// A jersey with no name and no number gives the camera nothing to read. The
// operator looks it over and presses the button of its team and size: that
// passes the next row of that kind and puts it in its box, like a green
// confirmed. The scan key (the pedal) or Enter counts one
// more of the kind last pressed, so a stack of one size is one press each.
// `onCountMany(g, n)` counts a bundle at once (Count several, the co-op, 1 Dec 2026: socks come
// in dozens); `batch` is the bundle counted last, which Undo takes back whole. `title` and `intro`
// name a non-rostered order's garments ("Hockey socks").
// ── The count screen (blank garments, a non-rostered order's socks) ─────────
// Reworked with the co-op, 1 Dec 2026 ("no real indication of which size I'm working on"; a
// check ticked by one size's button and the next by another's was "messy"): the operator picks
// the SIZE they are working on (a tile a size, the one in hand marked "Working on"), and one
// panel holds that size: its count, the checks to tick (the green screen's rule: every one on
// Inspect fully and a spot check, the ones a flag added on a quick look; no Size tag: these are
// counted by their size), one Pass button (the pedal ticks the next check, then passes) and one
// Flag button: Damaged (the reasons menu, as before), Duplicate (one more of this size: flagged
// as this size, no row) or Extra (a size this order does not have: its size is asked). Switching
// size or passing a garment clears the ticks. No bundles: every garment is passed on its own.
// The head and foot (the co-op, 1 Dec 2026): the logo, the order's Pass and Mis · Dup · Flag counts as in the station
// header (`counts`), and History, Still out, Packing / Summary and Finish later at the foot, so the operator never has to
// close this screen to see or reach them. One screen, no scrolling: the sizes are in units of the card's height (cqh).
// A pass you cannot miss (the co-op, 4 Dec 2026: a pass showed only as "N passed" in the corner, and a pedal pressed twice by
// mistake went unnoticed): every pass lights the lower part of the panel solid green for PASS_FLASH_MS, "✓ PASSED" and
// "A-L · 7 of 24" (`flash`, set by the pass itself, so an Undo or a size switch never flashes), and the size's count is big beside
// Working on, with Undo when the last pass was of this size.
// The lock (the co-op, 4 Dec 2026, after the flash: a pedal pressed twice must pass ONE garment): for `passLock` seconds after
// a pass (settings.passLock, 5 by default, 0 = off; the admin panel's Station defaults → Unrostered orders), the pedal, Enter
// and Pass pass nothing: a press that would pass plays the retry blips and says "Already passed", and Pass counts down. The
// checks still tick (the co-op, 4 Dec 2026: after a flag the next garments must tick that flag's check, and that must not
// wait): a press with a check left ticks it, lock or not. Undo, or a tap on a size, ends the lock (both are deliberate).
// The foot's line shows the last thing done (the co-op, 4 Dec 2026): "Last passed", or "Last flagged" with its reason when
// a flag came after the last pass (`lastFlag`); then the count's Undo is not offered (it would take back an older pass).
const PASS_FLASH_MS = 1200;
const clockMs = () => Date.now();
export function BlanksModal({ groups, boxOf, last, lastFlag = null, scanKey, onCount, onUndo, onFlag, onDuplicate, onExtra, onMissing = () => {}, onFound = () => {}, onClose, onPacking, onLater, onHistory, onStillOut, onPrint, counts = null, title = "Count garments", inspect = null, passLock = 0, paused = false }) {
  const items = new Set(groups.map(g => g.item).filter(Boolean));
  const name = g => [items.size > 1 ? g.item : "", g.team, shortSize(g.size), g.style].filter(Boolean).join(" · ") || "Blank garment";
  // The size tabs and Working on show the size alone (the co-op, 14 Dec 2026: "White Butte Broncos · A-L · ZBA11-DESIGN-
  // BA1333-107" there, where only "A-L" was wanted). Two tabs of the same size (two teams, two styles) get a small line
  // under it with what tells them apart; name() stays for the other lines (Every … is done, the PASSED flash).
  const sizeOf = g => shortSize(g.size) || name(g);
  const twinSize = g => groups.filter(x => sizeOf(x) === sizeOf(g)).length > 1;
  const apart = g => twinSize(g) ? [items.size > 1 ? g.item : "", g.team, g.style].filter(Boolean).join(" · ") : "";
  // The size in hand: the first one with garments left when the screen opens, then only a tap on another size moves it
  // (the co-op, 1 Dec 2026: finishing a size must not jump to the next one by itself).
  const [pick, setPick] = useState(() => (groups.find(g => g.next) || groups[0])?.key ?? null);
  const cur = groups.find(g => g.key === pick) || groups.find(g => g.next) || groups[0] || null;
  const [flagStep, setFlagStep] = useState(null);   // null | "menu" | "extra" | "missing"
  const [goalie, setGoalie] = useState(false);       // an extra goalie garment: "A-XL Goalie"
  const checkList = (inspect?.checks || CHECKS).filter(c => c.id !== "size" && !/size tag/i.test(c.label));
  const { required: mustTick, look: lookAt, remind: alsoLook } = checksFor(inspect, checkList);
  const stamp = `${last?.id ?? 0}|${cur?.key ?? ""}`;   // the ticks belong to the garment in hand, of the size in hand
  const [ticks, setTicks] = useState({ at: stamp, ids: [] });
  const ticked = ticks.at === stamp ? ticks.ids : [];
  const toTick = mustTick.filter(c => !ticked.includes(c.id));
  const tick = id => setTicks(t => { const ids = t.at === stamp ? t.ids : []; return { at: stamp, ids: ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id] }; });
  const [flash, setFlash] = useState(null);         // { k, n, of, what } for PASS_FLASH_MS after a pass
  const flashT = useRef(null), flashN = useRef(0);   // the timer; a number a pass, so a quick second pass pops again
  useEffect(() => () => clearTimeout(flashT.current), []);
  const lockUntil = useRef(0);
  const [lockLeft, setLockLeft] = useState(0);       // whole seconds of the lock left (0: open)
  const [blocked, setBlocked] = useState(0);         // presses refused during this lock
  useEffect(() => {
    if (!lockLeft) return;
    const t = setInterval(() => {
      const left = Math.max(0, Math.ceil((lockUntil.current - clockMs()) / 1000));
      setLockLeft(left);
      if (!left) setBlocked(0);
    }, 200);
    return () => clearInterval(t);
  }, [lockLeft]);
  const lockSec = Number(passLock) > 0 ? Math.min(30, Number(passLock)) : 0;
  const pass = () => {
    if (!cur?.next) return;
    if (toTick.length) { tick(toTick[0].id); return; }
    if (lockUntil.current > clockMs()) { setBlocked(b => b + 1); playTone("retry"); return; }
    const n = cur.done + 1;
    onCount(cur);
    clearTimeout(flashT.current);
    flashN.current += 1;
    setFlash({ k: flashN.current, n, of: cur.total, what: name(cur) });
    flashT.current = setTimeout(() => setFlash(null), PASS_FLASH_MS);
    if (lockSec) { lockUntil.current = clockMs() + lockSec * 1000; setLockLeft(Math.ceil(lockSec)); setBlocked(0); }
  };
  const blockMsg = blocked && lockLeft ? `Already passed: take the next garment. Pass again in ${lockLeft} s.` : "";
  // The last pass is of the size in hand: Undo sits beside its count.
  const lastHere = !lastFlag && !!(last?.match && cur && [last.match.item, last.match.team, last.match.size, last.match.style].map(x => String(x ?? "").trim().toLowerCase()).join("|") === cur.key);
  const undo = () => { clearTimeout(flashT.current); setFlash(null); lockUntil.current = 0; setLockLeft(0); setBlocked(0); onUndo(last.match._id); };
  useEffect(() => {
    const h = e => {
      // A list, Packing, Print or a flag screen is open over the count screen (the co-op, 14 Dec 2026): it stays drawn
      // underneath, but its keys belong to the one on top, so the button never passes a garment behind it.
      if (paused) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (flagStep) setFlagStep(null); else onClose(); return; }
      if (flagStep) return;   // the flag menu is a tap
      if (e.code === scanKey || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (!e.repeat) pass(); }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  });
  const miss = g => g.missing || 0;   // rows marked missing: not to go any more (the co-op, 4 Dec 2026)
  const onOrder = new Set(groups.map(g => teamKey(g.size)));
  const H = (cq, px) => `min(${px}px, ${cq}cqh)`;   // a size that follows the card's height, never above its px
  const bigBtn = (bg, fg) => ({ ...btnPri, fontSize: H(6.1, 48), padding: `${H(1.6, 16)} ${H(5.5, 44)}`, background: bg, color: fg, borderRadius: 16, lineHeight: 1.1 });
  const rest = cur ? cur.total - cur.done - cur.flagged - miss(cur) : 0;
  const footBtn = { ...btnGhost, fontSize: H(2.2, 18), padding: `${H(1, 10)} ${H(1.6, 16)}`, whiteSpace: "nowrap" };
  const compactTabs = groups.length > 4 || items.size > 1;
  // The mouse wheel steps through the sizes (the co-op, 14 Dec 2026), as a tap on the next or previous tab does: down is the
  // next size, up the one before, stopping at the ends. A trackpad sends many small steps, so the wheel moves one size per
  // 120 of delta and at most one every 250 ms. Not while a flag or missing step is open, nor while something is on top (paused).
  const wheel = useRef({ acc: 0, at: 0 });
  const choose = key => { setPick(key); setFlagStep(null); lockUntil.current = 0; setLockLeft(0); setBlocked(0); };
  const onWheel = e => {
    if (paused || flagStep || groups.length < 2 || !e.deltaY) return;
    const w = wheel.current, now = clockMs();
    if (Math.sign(e.deltaY) !== Math.sign(w.acc)) w.acc = 0;
    w.acc += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;   // a line of a mouse wheel is about 40 px
    if (Math.abs(w.acc) < 100 || now - w.at < 250) return;
    const step = Math.sign(w.acc); w.acc = 0; w.at = now;
    const i = groups.findIndex(g => g.key === cur?.key), j = Math.min(groups.length - 1, Math.max(0, (i < 0 ? 0 : i) + step));
    if (groups[j] && groups[j].key !== cur?.key) choose(groups[j].key);
  };
  return (
    <div data-testid="count-screen" onWheel={onWheel} style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 1500, display: "flex", alignItems: "center", justifyContent: "center" }}>
      {/* The whole screen (the co-op, 1 Dec 2026: on a 27" monitor it sat small in the middle), and never a scroll bar. */}
      <div style={{ background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-blue)", padding: `${H(1.6, 18)} ${H(2.6, 30)}`, width: "97vw", height: "95%", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: H(1.4, 14), overflow: "hidden", containerType: "size" }}>
        {/* One line, always (the bigger type wrapped Close onto a row of its own): a long title is cut, never the rest. */}
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "nowrap", flexShrink: 0, minWidth: 0 }}>
          {/* The logo never shrinks (the co-op, 14 Dec 2026: on a 27" screen in full screen a long title squeezed it, and
              its "Jersey QC", which cannot shrink, ran over the title). No title, no line (an order with no names or numbers). */}
          <BrandMark height={26} style={{ flexShrink: 0 }} />
          {title && <div data-testid="count-title" style={{ ...titleBig, fontSize: compactTabs ? H(4, 32) : H(5.8, 46), margin: 0, lineHeight: 1.1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</div>}
          {/* No "N still to pass" (the owner, 9 Dec 2026): the Pass pill says it as X/Y, bigger. */}
          {counts && (
            <div data-testid="count-totals" style={{ display: "flex", gap: 8, marginLeft: "auto", alignItems: "center", flexShrink: 0, whiteSpace: "nowrap" }}>
              <Pill color="var(--k-green)" onClick={counts.onPass} title="Every garment passed or flagged, latest first (History); closing it comes back here" big={H(3.8, 30)}>{counts.pass}{Number.isFinite(counts.total) ? `/${counts.total}` : ""} Pass</Pill>
              <Pill color={counts.mis + counts.dup + counts.flag ? "var(--k-amber)" : "var(--k-ink-4)"} onClick={counts.onIssues} title="The lists of what is missing, what came twice and what is flagged" big={H(3.8, 30)}>
                ⚠ Mis <span style={{ color: "var(--k-amber-ink)" }}>{counts.mis}</span> · Dup <span style={{ color: "var(--k-purple)" }}>{counts.dup}</span> · Flag <span style={{ color: "var(--k-red-ink)" }}>{counts.flag}</span>
              </Pill>
            </div>
          )}
          <button onClick={onClose} style={{ ...btnGhost, fontSize: H(3.3, 26), padding: `${H(1, 8)} ${H(2.5, 20)}`, flexShrink: 0, whiteSpace: "nowrap", marginLeft: counts ? 0 : "auto" }} title="Back to the camera screen (the order's roster)">📷 Camera <Kbd light>Esc</Kbd></button>
        </div>
        {/* The sizes are a row of small tabs (the owner, 9 Dec 2026: with 5 sizes the big tabs of 8 Dec took the whole
            screen and pushed the checks and the count out of sight). The size in hand is big in the panel below. */}
        {/* Big tabs while they fit in a row (up to 4 sizes of one garment, as the owner likes them); the small row only
            with more sizes or a second garment (laces with socks), whose longer names wrapped the big tabs onto 3 rows. */}
        <div role="tablist" aria-label="Sizes" data-tabs={compactTabs ? "small" : "big"} style={{ display: "flex", gap: 8, flexWrap: "wrap", flexShrink: 0 }}>
          {groups.map(g => {
            const on = cur?.key === g.key, done = !g.next;
            const sub = on ? "var(--k-on-blue)" : "var(--k-ink-3)";
            if (!compactTabs) return (
              <button key={g.key} type="button" role="tab" aria-selected={on} onClick={() => choose(g.key)}
                style={{ ...btnGhost, minWidth: 220, padding: `${H(0.8, 6)} 26px`, borderWidth: on ? 5 : 2, borderColor: on ? "var(--k-blue-ink)" : done ? "var(--k-green)" : "var(--k-rule-3)", background: on ? "var(--k-blue)" : done ? "var(--k-tint-green)" : "transparent", color: on ? "var(--k-on-blue)" : "var(--k-strong)", textAlign: "center" }}>
                <div style={{ fontFamily: FONT_DISPLAY, fontSize: H(8.1, 64), fontWeight: 900, lineHeight: 1 }}>{done ? "✓ " : ""}{sizeOf(g)}</div>
                {apart(g) && <div data-testid="tab-apart" style={{ fontSize: H(2.3, 18), fontWeight: 700, color: sub, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 360 }}>{apart(g)}</div>}
                <div style={{ fontSize: H(3, 24), color: sub }}>{g.done + g.flagged + miss(g)} of {g.total}{g.flagged ? ` · ${g.flagged} flagged` : ""}{miss(g) ? ` · ${miss(g)} missing` : ""}</div>
                <div data-testid="tab-pack" style={{ fontSize: H(2.3, 18), color: sub }}>{g.inBoxes || 0} in boxes · {g.onTable || 0} on the table</div>
              </button>
            );
            return (
              <button key={g.key} type="button" role="tab" aria-selected={on} onClick={() => choose(g.key)}
                style={{ ...btnGhost, padding: `${H(0.6, 6)} ${H(1.8, 16)}`, borderWidth: on ? 3 : 2, borderColor: on ? "var(--k-blue-ink)" : done ? "var(--k-green)" : "var(--k-rule-3)", background: on ? "var(--k-blue)" : done ? "var(--k-tint-green)" : "transparent", color: on ? "var(--k-on-blue)" : "var(--k-strong)", textAlign: "left", lineHeight: 1.15 }}>
                <div style={{ whiteSpace: "nowrap" }}>
                  <span style={{ fontFamily: FONT_DISPLAY, fontSize: H(3.4, 28), fontWeight: 900 }}>{done ? "✓ " : ""}{sizeOf(g)}</span>
                  {apart(g) && <span data-testid="tab-apart" style={{ fontSize: H(1.8, 15), fontWeight: 700, color: sub }}> {apart(g)}</span>}
                  <span style={{ fontSize: H(2.2, 18), fontWeight: 700, color: sub }}> · {g.done + g.flagged + miss(g)} of {g.total}{g.flagged ? ` · ${g.flagged} flagged` : ""}{miss(g) ? ` · ${miss(g)} missing` : ""}</span>
                </div>
                <div data-testid="tab-pack" style={{ fontSize: H(1.8, 15), color: sub, whiteSpace: "nowrap" }}>{g.inBoxes || 0} in boxes · {g.onTable || 0} on the table</div>
              </button>
            );
          })}
        </div>
        {cur && (
          <div data-testid="count-panel" style={{ flex: 1, minHeight: 0, borderRadius: 16, border: "5px solid var(--k-blue-ink)", padding: `${H(1.6, 16)} ${H(2.8, 22)}`, background: "var(--k-field)", display: "flex", flexDirection: "column", gap: H(1.4, 14), overflow: "hidden" }}>
            {/* Three boxes (the co-op, 8 Dec 2026): the size on the left, the count top right, the checks bottom right.
                The flash of a pass covers the right side; a flag step takes the right side too. Nothing spills on the buttons. */}
            <div data-testid="count-boxes" style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 2.2fr)", gridTemplateRows: "auto minmax(0, 1fr)", gap: H(1.4, 14), overflow: "hidden" }}>
              <div data-testid="count-size" style={{ gridColumn: 1, gridRow: "1 / span 2", minHeight: 0, containerType: "size", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", borderRadius: 14, background: "var(--k-blue)", color: "var(--k-on-blue)", overflow: "hidden", textAlign: "center" }}>
                <span style={{ fontSize: "min(28px, 8cqh)", fontWeight: 800, textTransform: "uppercase", letterSpacing: 3 }}>Working on</span>
                {/* The size big and the garment under it, also with two garments (socks and laces): their full name in
                    one line came out small (9 Dec 2026). */}
                {(() => { const big = sizeOf(cur), under = [items.size > 1 ? cur.item : [...items][0], twinSize(cur) ? [cur.team, cur.style].filter(Boolean).join(" · ") : ""].filter(Boolean).join(" · "); return <>
                  <span style={{ fontFamily: FONT_DISPLAY, fontSize: `min(200px, 58cqh, ${Math.round(140 / Math.max(3, String(big).length))}cqw)`, fontWeight: 900, lineHeight: 0.9, whiteSpace: "nowrap" }}>{big}</span>
                  {under && <span style={{ fontSize: "min(44px, 12cqh, 9cqw)", fontWeight: 700, marginTop: "2cqh", padding: "0 4cqw", lineHeight: 1.1 }}>{under}</span>}
                </>; })()}
              </div>
              {flagStep === null ? <>
                <div data-testid="count-big" style={{ gridColumn: 2, gridRow: 1, display: "flex", alignItems: "center", gap: H(5, 40), padding: `${H(0.6, 6)} ${H(3.5, 28)}`, borderRadius: 14, background: flash ? "var(--k-tint-green)" : "var(--k-card)", border: `3px solid ${flash ? "var(--k-green)" : "var(--k-rule-3)"}`, transition: "background 200ms, border-color 200ms" }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 10, lineHeight: 0.9, flexShrink: 0 }}>
                    <span style={{ fontFamily: FONT_DISPLAY, fontSize: H(19, 150), fontWeight: 900, color: "var(--k-green-ink)" }}>{cur.done}</span>
                    <span style={{ fontFamily: FONT_DISPLAY, fontSize: H(8.9, 70), fontWeight: 800, color: "var(--k-ink-3)" }}>/ {cur.total}</span>
                  </div>
                  {/* Where the garments of the size are (floor note 3, 7 Dec 2026): a column of four, a second when there are more. */}
                  <div data-testid="count-stats" style={{ display: "grid", gridTemplateRows: "repeat(4, auto)", gridAutoFlow: "column", columnGap: H(5, 40), fontSize: H(3.8, 30), lineHeight: 1.25, color: "var(--k-ink-2)", minWidth: 0 }}>
                    {[["Passed", cur.done],
                      cur.flagged ? ["Flagged", cur.flagged, "var(--k-red-ink)"] : null,
                      miss(cur) ? ["Missing", miss(cur), "var(--k-amber-ink)"] : null,
                      ["On the table", cur.onTable || 0],
                      ["In boxes", cur.inBoxes || 0],
                      ["To count", rest, "var(--k-amber-ink)"],
                      cur.next && boxOf(cur.next) !== null ? ["Next in", `Box ${boxOf(cur.next)}`, "var(--k-blue-ink)"] : null,
                    ].filter(Boolean).map(([k, v, c]) => (
                      <div key={k} style={{ display: "flex", gap: H(2.5, 20), justifyContent: "space-between", whiteSpace: "nowrap" }}><span>{k}</span><strong style={{ color: c || "var(--k-strong)" }}>{v}</strong></div>
                    ))}
                  </div>
                  {lastHere && <button type="button" onClick={undo} title="Pressed twice, or passed by mistake? Take the last pass back" style={{ ...btnGhost, marginLeft: "auto", fontSize: H(3.8, 30), padding: `${H(1, 10)} ${H(2.2, 18)}`, whiteSpace: "nowrap" }}>↶ Undo</button>}
                </div>

              {flagStep === null && cur.next && inspect && (
                <div data-testid="count-checks" style={{ gridColumn: 2, gridRow: 2, minHeight: 0, overflow: "hidden", padding: `${H(1.6, 16)} ${H(3, 24)}`, borderRadius: 14, border: `3px solid ${mustTick.length ? "var(--k-amber)" : "var(--k-amber-ink-2)"}`, background: "var(--k-tint-amber)" }}>
                  <div style={{ fontWeight: 900, fontSize: H(4.6, 36), color: "var(--k-strong)" }}>🔍 {inspectLabel(inspect, checkList)}</div>
                  {mustTick.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: H(1.2, 12) }}>
                      {mustTick.map(c => {
                        const on = ticked.includes(c.id), next = !on && toTick[0]?.id === c.id;
                        return (
                          <button key={c.id} type="button" onClick={() => tick(c.id)} aria-pressed={on}
                            style={{ padding: `${H(1.3, 10)} ${H(2.8, 22)}`, borderRadius: 999, cursor: "pointer", border: `4px solid ${on ? "var(--k-green)" : next ? "var(--k-amber-ink-2)" : "var(--k-tint-green-line)"}`, background: on ? "var(--k-green)" : "var(--k-tint-green)", color: on ? "var(--k-page)" : "var(--k-strong)", fontWeight: 800, fontSize: H(3.8, 30), whiteSpace: "nowrap", fontFamily: "inherit" }}>
                            {on ? "☑" : "☐"} {c.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {lookAt.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, marginTop: H(1.2, 12) }}>
                      <span style={{ fontSize: H(3.8, 30), fontWeight: 800, color: "var(--k-strong)" }}>Look at</span>
                      {lookAt.map(c => <span key={c.id} style={{ padding: `${H(1, 10)} ${H(2.6, 28)}`, borderRadius: 999, border: "4px solid var(--k-amber-ink-2)", background: "var(--k-card)", color: "var(--k-strong)", fontWeight: 900, fontSize: H(4.6, 36) }}>{c.label}</span>)}
                    </div>
                  )}
                  {alsoLook.length > 0 && <div style={{ marginTop: H(1, 10), fontSize: H(3.3, 26), color: "var(--k-ink-2)" }}>Also look for: <strong>{alsoLook.map(c => c.label).join(" · ")}</strong></div>}
                </div>
              )}
              {flash && flagStep === null && (
                <div key={flash.k} data-testid="pass-flash" aria-live="polite" style={{ gridColumn: 2, gridRow: "1 / span 2", zIndex: 2, pointerEvents: "none", borderRadius: 14, background: "var(--k-green)", color: "var(--k-page)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: H(1, 10), animation: "jqc-pass-pop 160ms ease-out" }}>
                  <div style={{ fontFamily: FONT_DISPLAY, fontSize: H(19, 150), fontWeight: 900, lineHeight: 1 }}>✓ PASSED</div>
                  <div style={{ fontFamily: FONT_DISPLAY, fontSize: H(8.1, 64), fontWeight: 800, lineHeight: 1 }}>{flash.what} · {flash.n} of {flash.of}</div>
                  {blockMsg && <div style={{ marginTop: H(1, 10), padding: `${H(0.6, 6)} ${H(2, 20)}`, borderRadius: 10, background: "var(--k-page)", color: "var(--k-red-ink)", fontSize: H(2.8, 26), fontWeight: 800 }}>Pressed again: nothing passed</div>}
                </div>
              )}
              </> : (
                <div style={{ gridColumn: 2, gridRow: "1 / span 2", minHeight: 0, overflowY: "auto" }}>
                {flagStep === "menu" && (
                  <div style={{ minHeight: 0, overflowY: "auto" }}>
                    <div style={{ fontSize: H(2.6, 24), fontWeight: 800, color: "var(--k-strong)", marginBottom: 10 }}>What is wrong with this garment?</div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
                      <button type="button" disabled={!cur.next} onClick={() => { setFlagStep(null); onFlag(cur); }} style={{ ...btnGhost, padding: "16px 18px", fontSize: H(2.8, 26), textAlign: "left", borderColor: "var(--k-red)", borderWidth: 2, opacity: cur.next ? 1 : 0.4 }}>
                        🩹 Damaged<div style={{ fontSize: H(1.8, 16), color: "var(--k-ink-3)" }}>pick the reason; it is one of the {shortSize(cur.size)} on this order</div></button>
                      <button type="button" onClick={() => { setFlagStep(null); onDuplicate(cur); }} style={{ ...btnGhost, padding: "16px 18px", fontSize: H(2.8, 26), textAlign: "left", borderColor: "var(--k-amber)", borderWidth: 2 }}>
                        🔁 Duplicate<div style={{ fontSize: H(1.8, 16), color: "var(--k-ink-3)" }}>one more {shortSize(cur.size)} than the order has</div></button>
                      <button type="button" onClick={() => { setGoalie(false); setFlagStep("extra"); }} style={{ ...btnGhost, padding: "16px 18px", fontSize: H(2.8, 26), textAlign: "left", borderColor: "var(--k-amber)", borderWidth: 2 }}>
                        ➕ Extra<div style={{ fontSize: H(1.8, 16), color: "var(--k-ink-3)" }}>a size this order does not have: pick its size</div></button>
                    </div>
                    <button type="button" onClick={() => setFlagStep(null)} style={{ ...btnGhost, marginTop: 12, fontSize: 18 }}>← Back <Kbd light>Esc</Kbd></button>
                  </div>
                )}
                {flagStep === "missing" && (
                  <div data-testid="count-missing-ask" style={{ minHeight: 0, display: "flex", flexDirection: "column", gap: 14 }}>
                    <div style={{ fontSize: H(3.4, 30), fontWeight: 800, color: "var(--k-strong)" }}>Mark one {name(cur)} as missing?</div>
                    <div style={{ fontSize: H(2.4, 22), color: "var(--k-ink-2)" }}>It is not here: it goes on the MISSING list, and the {name(cur)} count needs one fewer. {rest} to go now; {Math.max(0, rest - 1)} after.</div>
                    <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                      <button type="button" onClick={() => { setFlagStep(null); onMissing(cur); }} style={bigBtn("var(--k-amber)", "var(--k-strong)")}>❓ Mark one missing</button>
                      <button type="button" onClick={() => setFlagStep(null)} style={{ ...btnGhost, fontSize: 18 }}>← Back <Kbd light>Esc</Kbd></button>
                    </div>
                  </div>
                )}
                {flagStep === "extra" && (
                  <div style={{ minHeight: 0, overflowY: "auto" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
                      <span style={{ fontSize: H(2.6, 24), fontWeight: 800, color: "var(--k-strong)" }}>Extra: what size is it?</span>
                      <button type="button" aria-pressed={goalie} onClick={() => setGoalie(v => !v)} style={{ ...btnGhost, fontSize: 18, padding: "8px 14px", borderColor: goalie ? "var(--k-blue-ink)" : "var(--k-rule-3)", background: goalie ? "var(--k-tint-blue)" : "transparent" }}>{goalie ? "☑" : "☐"} Goalie</button>
                    </div>
                    {[...SIZE_GROUPS.map(g => ({ label: g.label, sizes: g.sizes.map(x => ({ value: `${g.key}-${x}`, short: x })) })), { label: "", sizes: [{ value: "OSFA", short: "OSFA" }] }].map(g => {
                      const sizes = g.sizes.filter(x => !onOrder.has(teamKey(goalie ? asGoalie(x.value) : x.value)));
                      if (!sizes.length) return null;
                      return (
                        <div key={g.label || "other"} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                          <span style={{ width: 70, fontSize: 16, fontWeight: 700, color: "var(--k-ink-3)" }}>{g.label}</span>
                          {sizes.map(x => (
                            <button key={x.value} type="button" onClick={() => { setFlagStep(null); onExtra(cur, goalie ? asGoalie(x.value) : x.value); }} style={{ ...btnGhost, minWidth: 70, padding: "10px 12px", fontSize: 22, fontWeight: 800 }}>{x.short}</button>
                          ))}
                        </div>
                      );
                    })}
                    <button type="button" onClick={() => setFlagStep("menu")} style={{ ...btnGhost, marginTop: 8, fontSize: 18 }}>← Back <Kbd light>Esc</Kbd></button>
                  </div>
                )}
                </div>
              )}
            </div>
            {flagStep === null && (
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center", flexShrink: 0 }}>
                {cur.next ? (lockLeft && !toTick.length ? (
                  <button type="button" onClick={pass} data-testid="pass-locked" title="A pass was just made: the pedal passes nothing until the count ends (Station defaults in the admin panel)" style={bigBtn("var(--k-green-locked)", "var(--k-page)")}>
                    ⏳ Next pass in {lockLeft} s
                  </button>
                ) : (
                  <button type="button" onClick={pass} style={bigBtn(toTick.length ? "var(--k-green-locked)" : "var(--k-green)", "var(--k-page)")}>
                    ✓ Pass {shortSize(cur.size)}{toTick.length ? ` · ${toTick.length} to check` : ""} <Kbd>{formatKey(scanKey)}</Kbd>
                  </button>
                )) : (
                  <div style={{ fontSize: H(3.2, 30), fontWeight: 800, color: "var(--k-green-ink)" }}>✓ Every {name(cur)} is done: tap the next size above.</div>
                )}
                <button type="button" onClick={() => setFlagStep("menu")} style={{ ...btnGhost, fontSize: H(5.1, 40), padding: `${H(1.6, 16)} ${H(4.3, 34)}`, borderColor: "var(--k-red)", color: "var(--k-red-ink)", borderWidth: 3 }}>🚩 Flag</button>
                {/* A garment of the order that is not there (the co-op, 4 Dec 2026: on a non-rostered order the operator had to
                    go to the order list to mark one missing). It goes on the MISSING list; "Found one" takes the mark back. */}
                <button type="button" data-testid="count-missing" disabled={!cur.next} onClick={() => setFlagStep("missing")} style={{ ...btnGhost, fontSize: H(5.1, 40), padding: `${H(1.6, 16)} ${H(4.3, 34)}`, borderColor: "var(--k-amber)", color: "var(--k-amber-ink)", borderWidth: 3, opacity: cur.next ? 1 : 0.4 }}>❓ Missing</button>
                {miss(cur) > 0 && <button type="button" data-testid="count-found" onClick={() => onFound(cur)} title="A garment marked missing turned up: it goes back to the count, to be passed" style={{ ...btnGhost, fontSize: H(2.6, 24), padding: `${H(1.2, 12)} ${H(2, 20)}` }}>↶ Found one ({miss(cur)} missing)</button>}
                {blockMsg && <div role="alert" data-testid="pass-blocked" style={{ flexBasis: "100%", fontSize: H(2.8, 26), fontWeight: 800, color: "var(--k-red-ink)" }}>{blockMsg}</div>}
              </div>
            )}
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", flexShrink: 0, paddingTop: H(1, 10), borderTop: "1px solid var(--k-rule-3)" }}>
          <div style={{ flex: "1 1 320px", minWidth: 0, fontSize: H(2, 18), color: "var(--k-ink-1)", display: "flex", alignItems: "center", gap: 10 }}>
            {groups.every(g => !g.next)
              ? <strong style={{ color: "var(--k-green-ink)" }}>Every garment is done: pack them from 📦 Packing / Summary.</strong>
              : lastFlag ? (
                  <span data-testid="last-flagged" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><strong style={{ color: "var(--k-red-ink)" }}>🚩 Last flagged:</strong> {[lastFlag.match?.item, lastFlag.match?.team, shortSize(lastFlag.match?.size), lastFlag.match?.style].filter(Boolean).join(" · ")}{lastFlag.reason ? <> · <strong style={{ color: "var(--k-red-ink)" }}>{lastFlag.reason}</strong></> : null}{lastFlag.resolution ? ` → ${lastFlag.resolution}` : ""}</span>
                )
              : last ? <>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><strong style={{ color: "var(--k-green-ink)" }}>Last passed:</strong> {[last.match?.item, last.match?.team, shortSize(last.match?.size), last.match?.style].filter(Boolean).join(" · ")}{boxOf(last.match) !== null ? <> → <strong style={{ color: "var(--k-blue-ink)" }}>Box {boxOf(last.match)}</strong></> : null}</span>
                  <button onClick={() => onUndo(last.match._id)} style={{ ...btnGhost, fontSize: 15, padding: "6px 12px", flexShrink: 0 }}>Undo</button>
                </> : null}
          </div>
          {onHistory && <button type="button" onClick={onHistory.open} title="Every garment passed or flagged this order, latest first" style={footBtn}>🕘 History · {onHistory.count}</button>}
          {onStillOut && <button type="button" onClick={onStillOut.open} title="The garments this order is waiting for: back from repair, missing, extra" style={{ ...footBtn, borderColor: "var(--k-sky)", color: "var(--k-sky-ink)", fontWeight: 800 }}>🔧 Still out · {onStillOut.count}</button>}
          {onPrint && <button type="button" onClick={onPrint} title="Print any label of this order again: team or size labels, packing lists and outside labels, flag tickets, the lists" style={footBtn}>🖨 Print</button>}
          {onPacking && <button type="button" onClick={onPacking} title="The boxes: start one, put sizes in, Box done" style={footBtn}>📦 Packing / Summary</button>}
          {onLater && <button type="button" onClick={onLater} title="Put this order aside: it is saved on the server and any station picks it up again" style={{ ...footBtn, borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)" }}>⏸ Finish later</button>}
        </div>
      </div>
    </div>
  );
}

// ── Order done: the lists are out, the order is still here ───────────────────
// Finish order no longer drops straight back to the order screen (owner,
// 12 Nov 2026): the box lists print and this screen stays, with the lists to
// print again, the Print menu, and "New order" — which is what clears the
// order. Until then the order is still open on the station (a reload offers
// it again), so nothing is lost if the printer was out of labels. No key does
// anything here: the pedal must not start a new order.
// `unsent`: New order could not reach the server (M16): the order is kept, and starting a new
// one anyway (losing this one from the station) is a separate button, clicked, never a key.
function FinishedModal({ orderNumber, status, onReprint, onRetry, onPrint, onPacking, onFinishLater, onNew,onBack, onNewAnyway, unsent = "", sendingLast = false }) {
  const colour = { printing: "var(--k-ink-3)", done: "var(--k-green-ink)", error: "var(--k-red-ink)", none: "var(--k-amber-ink)" }[status?.status] || "var(--k-ink-3)";
  const busy = status?.status === "printing" || sendingLast;
  const [sureNew, setSureNew] = useState(false);
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 2300, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "relative", background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-green)", padding: 44, maxWidth: 680, width: "90vw", textAlign: "center", boxSizing: "border-box" }}>
        <CardBrand />
        <div style={{ fontSize: 56, marginBottom: 10 }}>🏁</div>
        <div style={{ ...titleBig, fontSize: 40, marginBottom: 12 }}>{status?.waiting ? `Order ${orderNumber || "—"} is waiting` : status?.shortShip ? `Order ${orderNumber || "—"} ships short` : `Order ${orderNumber || "—"} is done`}</div>
        <div style={{ fontSize: 19, fontWeight: 700, color: colour, marginBottom: 26, minHeight: 26 }}>{status?.status === "printing" ? "🖨 " : ""}{status?.text || ""}</div>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap", marginBottom: 14 }}>
          {/* After a printer error: the rest only (what came out is recorded). Otherwise: everything again, the operator's own reprint. */}
          {status?.status === "error" && onRetry
            ? <button data-click-only onClick={onRetry} disabled={busy} style={{ ...btnPri, fontSize: 18, padding: "14px 22px", opacity: busy ? 0.5 : 1 }} title="Print what did not come out">🖨 Print the rest</button>
            : <button data-click-only onClick={onReprint} disabled={busy} style={{ ...btnGhost, fontSize: 18, padding: "14px 22px", opacity: busy ? 0.5 : 1 }} title={status?.waiting ? "The open-items lists and the sign-off ticket, all again" : "Every box's labels and the sign-off ticket, all again"}>🖨 Print the lists again</button>}
          {status?.waiting && onFinishLater && <button onClick={onFinishLater} disabled={busy} title="Put the order aside until the damaged and missing garments are sorted out: its boxes' outside labels print when it is finished complete" style={{ ...btnPri, fontSize: 18, padding: "14px 22px", background: "var(--k-amber)", color: "var(--k-page)", opacity: busy ? 0.5 : 1 }}>⏸ Finish later</button>}
          {onPacking && <button onClick={onPacking} style={{ ...btnGhost, fontSize: 18, padding: "14px 22px", borderColor: "var(--k-green)", color: "var(--k-green-ink-2)" }}>📦 Packing</button>}
          <button onClick={onPrint} style={{ ...btnGhost, fontSize: 18, padding: "14px 22px" }}>🖨 Print something else</button>
        </div>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          {/* An order that is waiting: New order is not the big button, and takes a second tap (the review of 2 Dec 2026:
              one habitual tap cleared an order whose boxes' labels had not printed). Finish later is the way on. */}
          {status?.waiting
            ? <button onClick={() => (sureNew ? onNew() : setSureNew(true))} disabled={busy} style={{ ...btnGhost, fontSize: 17, padding: "14px 22px", borderColor: "var(--k-red)", color: "var(--k-red-ink)", opacity: busy ? 0.5 : 1 }}>{sendingLast ? "Saving on the server…" : sureNew ? "Tap again: new order, this one's outside labels never print" : "New order →"}</button>
            : <button onClick={onNew} disabled={busy} style={{ ...btnPri, fontSize: 21, padding: "16px 40px", background: "var(--k-green)", color: "var(--k-page)", opacity: busy ? 0.5 : 1 }}>{sendingLast ? "Saving on the server…" : "New order →"}</button>}
          <button onClick={onBack} disabled={busy} title="The order is not closed yet: go back to it" style={{ ...btnGhost, fontSize: 16, padding: "14px 20px", opacity: busy ? 0.5 : 1 }}>← Back to this order</button>
        </div>
        {unsent && (
          <div style={{ marginTop: 18, padding: "12px 16px", borderRadius: 10, border: "2px solid var(--k-red)", background: "var(--k-tint-red)", textAlign: "left" }}>
            <div style={{ fontSize: 17, color: "var(--k-red-ink-2)", fontWeight: 700, marginBottom: 10 }}>⚠ {unsent}</div>
            <button onClick={onNewAnyway} onKeyDown={e => e.preventDefault()} title="Only when the server cannot be reached and the order is safe elsewhere" style={{ ...btnGhost, fontSize: 15, padding: "8px 14px", borderColor: "var(--k-red)", color: "var(--k-red-ink-2)" }}>Start a new order anyway — this order is deleted from this station</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Print: anything an order prints, again ───────────────────────────────────
// Everything that goes to the label printer, on request (printjobs.js): the
// team spot labels, a box's packing list and outside labels, a
// flag's ticket, the lists — for all of the order or for one box or jersey. It opens on
// the order on the station (`current`); "Another order" finds one done in the
// past by its number in the hub's records (90 days) and prints from that.
// Whatever the order, it prints on THIS station's printer.
// `onPrinted(labels)`: the box lists that printed for the order on the station (not a past order), so Finish order
// does not print them a second time (packing audit, 3 Dec 2026: the Print menu's prints were not remembered).
// `board` (the supervisor board's 🖨 Print, the owner, 4 Dec 2026: "search up orders by order number and then print anything
// related to that order"): no order of its own, so it opens on the search; the supervisor picks which station's printer the
// labels go to (`at`, kept in localStorage, the queue shown from GET /print), and the found order also prints on Letter paper (the
// order view's four parts: summary with the sign-off lines, Missing, DAMAGED, Extras & duplicates). No on-screen keys there.
const BOARD_PRINT_AT = "jerseyqc.board.printAt";
// initialRec (the board, fix 6 of 10 Dec 2026): open already on this order record, e.g. a finished order whose Box X of Y
// is out of date, with the shipment's new count in its `ship`; onPastPrinted runs after a print from it went out.
// initialPack: open on a pack made already, e.g. an order packed outside Jersey QC (shipwith.js outsidePack, 10 Dec 2026).
export function PrintModal({ current = null, tagOf, onClose, onPrinted, board = false, initialRec = null, initialPack = null, onPastPrinted }) {
  const [past,   setPast]   = useState(() => initialPack || (initialRec ? packFromRecord(initialRec) : null));
  const [pastRec, setPastRec] = useState(initialRec);   // the hub's record of the past order, for A4
  const [a4, setA4] = useState(false);
  // Which station's printer: at a station its own; on the board the one picked (the first station to start with).
  const [boardAt, setBoardAt] = useState(() => { try { return localStorage.getItem(BOARD_PRINT_AT) || `st-${STATIONS[0]?.id || "station1"}`; } catch { return `st-${STATIONS[0]?.id || "station1"}`; } });
  const at = board ? boardAt : stationId();
  const pickAt = v => { setBoardAt(v); try { localStorage.setItem(BOARD_PRINT_AT, v); } catch { /* a private window */ } };
  const [queue, setQueue] = useState(null);         // the board: { ticket, sticker } queues of the printer picked
  useEffect(() => {
    if (!board) return undefined;
    let on = true;
    hub.printStatus(at).then(r => { if (on) setQueue({ ticket: r?.flagPrinter || r?.printer || "", ok: true }); }).catch(() => { if (on) setQueue({ ticket: "", ok: false }); });
    return () => { on = false; };
  }, [board, at]);
  const [q,      setQ]      = useState("");
  const [found,  setFound]  = useState(null);   // { status: "searching" | "done" | "error", orders, message }
  const [status, setStatus] = useState(null);   // { kind: "printing" | "done" | "error", text }
  const [keys,   setKeys]   = useState(null);   // whether the on-screen keys are under the order box: "order" | null (no keyboard at a station)
  const leave = () => document.activeElement?.blur?.();
  const pack = past || current;
  // "Another order" is laid out with the labels it was printed with (its ledger record's labelsVersion; an order from before
  // labels were configurable has none: the app's own). Its counts need the same set: fetched once.
  const pastVersion = past ? (past.labelsVersion || LABELS_NONE) : "";
  const [pastSet, setPastSet] = useState({ version: "", set: null });
  useEffect(() => {
    let on = true;
    if (pastVersion) labelSetOf(pastVersion).then(set => { if (on) setPastSet({ version: pastVersion, set }); });
    return () => { on = false; };
  }, [pastVersion]);
  const labelCfg = pastVersion ? (pastSet.version === pastVersion ? pastSet.set : null) : stationLabelSet();
  const cfgKnown = !pastVersion || pastVersion === LABELS_NONE || pastSet.version === pastVersion;   // a past order's set is still on its way: its counts are not known yet, rather than counted with the wrong labels
  const versionOpt = pastVersion ? { labelsVersion: pastVersion } : {};
  // The roll the box lists print on: a tall roll prints a list on fewer labels,
  // so the counts on the list buttons come from it. The roll chosen in Settings
  // (boxRoll), else the hub's ticket roll (GET /print; none until it answers).
  const chosenRoll = rollFor("binlist");
  const [roll, setRoll] = useState(() => (chosenRoll ? labelDots(chosenRoll) : null));
  useEffect(() => {
    let on = true;
    if (chosenRoll) return () => { on = false; };
    hub.printStatus(at).then(r => { if (on) setRoll(labelDots(r?.flagLabelSize || DEFAULT_FLAG_LABEL_SIZE)); }).catch(() => {});
    return () => { on = false; };
  }, [chosenRoll, at]);
  useEffect(() => {
    const h = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (a4) setA4(false); else onClose(); } };   // the Letter dialog first
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onClose, a4]);
  // jobs: [[labels, kind], …] sent one after the other, 50 labels a request.
  const send = (jobs, what) => {
    const parts = jobs.filter(([labels]) => labels.length), n = parts.reduce((t, [labels]) => t + labels.length, 0);
    if (!n) { setStatus({ kind: "error", text: `${what}: nothing to print` }); return; }
    setStatus({ kind: "printing", text: `Printing ${what}…` });
    const chunks = parts.flatMap(([labels, kind]) => kind === "binlist"   // a list is never cut in two: the hub re-pages it whole for a tall roll
      ? listChunks(labels, 50).map(c => [c, kind])
      : Array.from({ length: Math.ceil(labels.length / 50) }, (_, i) => [labels.slice(i * 50, i * 50 + 50), kind]));
    // The count is the hub's: the labels that came out (a tall roll's lists are re-paged).
    chunks.reduce((pr, [labels, kind]) => pr.then(t => hub.printLabels(labels, { kind, station: at, ...versionOpt }).then(r => ({ printer: r?.printer, count: t.count + (Number.isFinite(r?.count) ? r.count : labels.length) }))), Promise.resolve({ count: 0 }))
      .then(r => {
        if (r.count === 0) { setStatus({ kind: "error", text: `${what} NOT printed: this label is switched off under Admin → Labels` }); return; }   // the hub sent nothing (every label of the job is off): never "Printed … 0 labels"
        if (!past) onPrinted?.(parts.flatMap(([labels, kind]) => (kind === "binlist" ? labels : [])));
        else onPastPrinted?.(what);
        setStatus({ kind: "done", text: `Printed ${what}: ${r.count} ${r.count === 1 ? "label" : "labels"} on ${r.printer}` });
      })
      .catch(e => setStatus({ kind: "error", text: `${what} NOT printed: ${e.status === 503 ? (board ? `no label printer for ${stationLabel(at)}` : "no label printer for this station") : e.status ? e.message : "could not reach the server"}` }));
  };
  const search = () => {
    const n = q.trim(); if (!n) return;
    setFound({ status: "searching" });
    hub.orders(n).then(r => setFound({ status: "done", orders: r.orders || [] }))
      .catch(e => setFound({ status: "error", message: e.status ? e.message : "could not reach the server" }));
  };
  const boxes    = useMemo(() => packBoxes(pack), [pack]);
  // The team (or size) spot labels, every team of the order, one with a box too (teamLabelJobs).
  const spots    = useMemo(() => (pack ? teamLabelJobs(pack) : []), [pack]);
  const spotWord = binFieldOf(pack?.binMap) === "size" ? "size" : binFieldOf(pack?.binMap) === "all" ? "order" : "team";
  // A flag fixed at the station never had a ticket and its garment is in its box: no ticket to reprint (25 Nov 2026).
  const flags    = (pack?.flags || []).filter(f => f.resolution !== FIXED_AT_STATION);
  const inDamaged = useMemo(() => damagedItems(pack), [pack]);
  const tall = roll ? isTallTicket(roll) : false;   // a tall roll prints a box's list as a table (printjobs.js boxListLabels)
  const allLists = useMemo(() => (pack ? forTheBox(boxListJobs(pack, undefined, { tall })) : []), [pack, tall]);
  const sum = pack ? orderSummary(pack) : null;
  // The list labels that come out on this station's roll, counted as the hub counts them (printJob): a tall roll
  // re-pages the lists, a packing list is all its pages and an outside label is two (the ID and the detail label).
  const listCount = useMemo(() => (roll && cfgKnown ? printJobSafe(allLists, roll, "binlist", labelCfg).count : null), [allLists, roll, labelCfg, cfgKnown]);
  const listN = listCount ?? allLists.length, countOf = n => (listCount === null ? "" : ` · ${n}`);
  // The MISSING list (30 Nov 2026): every garment in no box, counted on this roll as the box lists are.
  const missJobs = useMemo(() => (pack ? missingJobs(pack) : []), [pack]);
  const missN = sum ? sum.counts.failed + sum.counts.missing : 0;
  const missCount = useMemo(() => (roll && cfgKnown ? printJobSafe(missJobs, roll, "binlist", labelCfg).count : null), [missJobs, roll, labelCfg, cfgKnown]);
  const many = async (n, what) => n <= 30 || await askConfirm(`Print ${n} ${what}?`, { ok: "Print" });   // asked in the page, so full screen stays (15 Dec 2026)
  // The board prints every label the Labels tab lists (the owner, 4 Dec 2026): besides the station's, the NOT IN BOX
  // lists (every team or box lacking garments: teamsNotInBoxJobs for the teams with no open box, an open box's own),
  // the EXTRAS & DUPLICATES list, the DAMAGED list, and the outside ID and detail labels one at a time (`face`).
  const lacking   = useMemo(() => new Map(board && pack ? boxes.map(b => [b.bin, notInBox(pack, b.bin).length]) : []), [board, pack, boxes]);
  const notInAll  = useMemo(() => (board && pack ? [...teamsNotInBoxJobs(pack, { finish: true }), ...boxes.filter(b => b.open && lacking.get(b.bin)).flatMap(b => notInBoxJobs(pack, b.bin, b.label))] : []), [board, pack, boxes, lacking]);
  const extrasN   = board && pack ? extraItems(pack).length : 0;
  const damagedN  = inDamaged.filter(x => x.kind === "row").length;
  const faceOf    = (b, face) => boxFaceJobs(pack, b.bin).map(l => ({ ...l, face }));
  const a4Data = useMemo(() => (a4 && pastRec && pastRec.rows?.length ? a4Sections(packFromRecord(pastRec), {
    stationLabel, date: pastRec.date || "", finishedAt: orderDone(pastRec) ? doneAt(pastRec) : null, firstSeen: pastRec.firstSeen,
  }) : null), [a4, pastRec]);
  const secSt  = { fontSize: 14, fontWeight: 800, color: "var(--k-ink-3)", letterSpacing: 1, textTransform: "uppercase", margin: "20px 0 8px" };
  const rowSt  = { display: "flex", alignItems: "center", gap: 12, padding: "8px 14px", borderRadius: 10, background: "var(--k-field)", border: "1px solid var(--k-rule-3)" };
  const bigBtn = { ...btnGhost, fontSize: 17, padding: "12px 18px", borderColor: "var(--k-blue)", color: "var(--k-blue-ink-2)" };
  const smBtn  = { ...btnGhost, fontSize: 15, padding: "6px 12px", whiteSpace: "nowrap" };
  const of = b => `Box ${b.bin}`;
  // An order packed outside Jersey QC (pack.gone, outsidePack): each box's place in the shipment, as its labels say it.
  const shipNo = useMemo(() => (pack?.gone ? new Map(boxFaceJobs(pack).map(l => [String(l.bin), l])) : null), [pack]);
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 2500, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div data-click-only style={{ background: "var(--k-card)", borderRadius: 16, border: "2px solid var(--k-blue)", padding: 30, maxWidth: 860, width: "94vw", maxHeight: "94%", overflowY: "auto", boxSizing: "border-box" }}>
        <div style={{ ...STICKY_HEAD, paddingTop: 40 }}>
          <CardBrand top={10} left={30} />
          <div style={{ ...titleBig, fontSize: 36 }}>🖨 Print</div>
          <div style={{ fontSize: 19, color: "var(--k-ink-1)", fontWeight: 700, flex: 1 }}>
            {pack ? <>Order {pack.orderNumber || "—"}{past ? <span style={{ color: "var(--k-amber-ink-2)", fontWeight: 400 }}> · {board ? "" : "a past order"}{pack.past?.date ? `${board ? "" : ", "}${pack.past.date}` : ""}{pack.past?.station ? `, ${String(pack.past.station).replace(/^st-/, "")}` : ""}</span> : <span style={{ color: "var(--k-ink-3)", fontWeight: 400 }}> · the order on this station</span>}</> : <span style={{ color: "var(--k-ink-3)", fontWeight: 400 }}>{board ? "Find an order by its number" : "No order is open: find one by its number"}</span>}
          </div>
          <button onClick={onClose} style={{ ...btnGhost, fontSize: 15 }}>Close <Kbd light>Esc</Kbd></button>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 14, flexWrap: "wrap" }}>
          <span style={{ fontSize: 15, color: "var(--k-ink-3)", fontWeight: 700 }}>{board ? "Order number:" : "Another order:"}</span>
          <input autoFocus={board} aria-label="Order number" value={q} onChange={e => setQ(e.target.value)} onFocus={() => { if (!board) setKeys("order"); }} onBlur={() => setKeys(k => (k === "order" ? null : k))} onKeyDown={e => { e.stopPropagation(); if (e.key === "Enter") search(); }} placeholder="order number" style={{ ...inputSt, width: 220, padding: "8px 12px" }} />
          <button onClick={search} disabled={!q.trim()} style={{ ...smBtn, opacity: q.trim() ? 1 : 0.5 }}>🔎 Find</button>
          {past && current && <button onClick={() => { setPast(null); setStatus(null); }} style={smBtn}>← Back to order {current.orderNumber || "on this station"}</button>}
        </div>
        {board && (
          <div data-testid="print-at" style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 15, color: "var(--k-ink-3)", fontWeight: 700 }}>Labels print on:</span>
            <select aria-label="Labels print on" value={at} onChange={e => pickAt(e.target.value)} style={{ ...inputSt, width: "auto", padding: "8px 12px" }}>
              {STATIONS.map(st => <option key={st.id} value={`st-${st.id}`}>{st.label}'s printer</option>)}
            </select>
            <span style={{ fontSize: 14, color: queue && !queue.ticket ? "var(--k-red-ink)" : "var(--k-ink-3)" }}>{!queue ? "" : !queue.ok ? "could not ask the server which printer" : queue.ticket ? `→ ${queue.ticket}` : "no label printer set for it"}</span>
          </div>
        )}
        {keys === "order" && !board && <div style={{ maxWidth: 560 }}><ScreenKeys layout="search" onKey={k => setQ(v => typeKey(v, k))} onEnter={() => { search(); leave(); }} enterLabel="Find" /></div>}
        {found?.status === "searching" && <div style={{ marginTop: 8, color: "var(--k-ink-3)" }}>Looking…</div>}
        {found?.status === "error" && <div style={{ marginTop: 8, color: "var(--k-red-ink)", fontWeight: 700 }}>Could not look it up: {found.message}</div>}
        {found?.status === "done" && found.orders.length === 0 && <div style={{ marginTop: 8, color: "var(--k-amber-ink)", fontWeight: 700 }}>No order with that number in the last 90 days.</div>}
        {found?.status === "done" && found.orders.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
            {found.orders.map(o => (
              <button key={`${o.station}|${o.order}|${o.run}`} onClick={() => { setPast(packFromRecord(o)); setPastRec(o); setStatus(null); setFound(null); setA4(false); }} style={{ ...rowSt, cursor: "pointer", color: "var(--k-ink-1)", fontSize: 16, textAlign: "left" }}>
                <strong>Order {o.order}</strong>
                <span style={{ color: "var(--k-ink-3)" }}>{o.date} · {String(o.station || "").replace(/^st-/, "")}{o.operator ? ` · ${o.operator}` : ""} · {o.rows.length} garments{o.counts ? `, ${(o.counts.pass || 0) + (o.counts.manual || 0)} passed` : ""}</span>
              </button>
            ))}
          </div>
        )}

        {status && <div style={{ marginTop: 14, padding: "10px 14px", borderRadius: 8, background: "var(--k-page)", fontSize: 17, fontWeight: 700, color: status.kind === "done" ? "var(--k-green-ink)" : status.kind === "error" ? "var(--k-red-ink)" : "var(--k-ink-3)" }}>{status.kind === "printing" ? "🖨 " : ""}{status.text}</div>}

        {pack && !pack.binMap && <div style={{ marginTop: 16, color: "var(--k-amber-ink)" }}>This order has no boxes on record.</div>}
        {spots.length > 0 && (
          <>
            <div style={secSt}>{spotWord === "size" ? "Size labels" : spotWord === "order" ? "Order label" : "Team labels"} · {spotWord === "size" ? "where each size waits on the table" : "for the spot on the table"}, no box number</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {spots.length > 1 && <button style={bigBtn} onClick={async () => { if (await many(spots.length, `${spotWord} labels`)) send([[spots, "binticket"]], `every ${spotWord} label`); }}>All · {spots.length}</button>}
              {spots.map(l => <button key={l.title} style={smBtn} onClick={() => send([[[l], "binticket"]], `the ${l.title} label`)}>{l.title}</button>)}
            </div>
          </>
        )}
        {pack && boxes.length > 0 && (
          <>
            <div style={secSt}>The whole order</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button style={bigBtn} title={tall ? "Every box's packing list, and its two outside labels" : "Every box's packing list"} onClick={async () => { if (await many(listN, "list labels")) send([[allLists, "binlist"]], "every packing list"); }}>Packing lists{countOf(listN)}</button>
            </div>
            <div style={secSt}>One box</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {boxes.map(b => pack?.gone?.[String(b.bin)] ? (
                // A box this order left open for another order (outsidePack): the order that closes it labels it.
                <div key={b.bin} style={{ ...rowSt, opacity: 0.6 }} data-testid={`print-gone-${b.bin}`}>
                  <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: 900, color: "var(--k-ink-3b)", minWidth: 110, lineHeight: 1, whiteSpace: "nowrap" }}>Box {b.bin}</div>
                  <div style={{ flex: 1, fontSize: 16, color: "var(--k-ink-2)" }}>{b.label} · {b.count} {b.count === 1 ? "garment" : "garments"} · {pack.gone[String(b.bin)]}</div>
                </div>
              ) : (
                <div key={b.bin} style={rowSt}>
                  <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: 900, color: b.open ? "var(--k-blue-ink)" : "var(--k-ink-3b)", minWidth: 110, lineHeight: 1, whiteSpace: "nowrap" }}>{of(b)}</div>
                  <div style={{ flex: 1, fontSize: 16, color: "var(--k-ink-1)" }}>{b.label} <span style={{ color: "var(--k-ink-3)" }}>· {b.count} {b.count === 1 ? "garment" : "garments"} · {shipNo?.get(String(b.bin)) ? <strong data-testid={`print-shipno-${b.bin}`} style={{ color: "var(--k-blue-ink)" }}>Box {shipNo.get(String(b.bin)).boxNo} of {shipNo.get(String(b.bin)).boxes} of the shipment</strong> : boxStateWords(b)}</span></div>
                  <button style={{ ...smBtn, opacity: b.count ? 1 : 0.4 }} disabled={!b.count} onClick={() => send([[forTheBox(boxListJobs(pack, b.bin, { tall })), "binlist"]], `the ${of(b)} packing list`)}>Packing list</button>
                  <button style={{ ...smBtn, opacity: b.count ? 1 : 0.4 }} disabled={!b.count} title={tall ? "The shipping face of the box, two labels: the ID label (order, a blank for the weight, customer, Box 1 of N) and the detail label (the teams and sizes in it)" : "The shipping face of the box: order, customer, Box 1 of N"} onClick={() => send([[boxFaceJobs(pack, b.bin), "binlist"]], `the ${of(b)} outside ${tall ? "labels (ID and detail)" : "label"}`)}>{board && tall ? "Outside, both" : "Outside label"}</button>
                  {board && tall && <button style={{ ...smBtn, opacity: b.count ? 1 : 0.4 }} disabled={!b.count} title="The outside ID label alone: order, a blank for the weight, customer, Box 1 of N" onClick={() => send([[faceOf(b, "id"), "binlist"]], `the ${of(b)} outside ID label`)}>ID</button>}
                  {board && tall && <button style={{ ...smBtn, opacity: b.count ? 1 : 0.4 }} disabled={!b.count} title="The outside detail label alone: the teams and sizes in the box" onClick={() => send([[faceOf(b, "detail"), "binlist"]], `the ${of(b)} outside detail label`)}>Detail</button>}
                  {board && <button style={{ ...smBtn, opacity: lacking.get(b.bin) ? 1 : 0.4 }} disabled={!lacking.get(b.bin)} title="What this box's team or size lacks, and why (for the order form)" onClick={() => send([[notInBoxJobs(pack, b.bin, b.label), "binlist"]], `the ${of(b)} NOT IN BOX list`)}>NOT IN BOX{lacking.get(b.bin) ? ` · ${lacking.get(b.bin)}` : ""}</button>}
                </div>
              ))}
            </div>
          </>
        )}

        {pack && (
          <>
            {/* The DAMAGED box's label here; its list, the order summary and the extras are on the board (the owner, 30 Nov
                2026). The sign-off ticket is back on the station (2 Dec 2026), under Order form below. */}
            <div style={secSt}>Damaged box · {inDamaged.length} in it</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button style={smBtn} onClick={() => send([[[damagedBoxLabel(pack)], "binticket"]], "the DAMAGED box label")}>Its label</button>
            </div>
            <div style={secSt}>Missing · {missN} in no box{missN ? ` · ${sum.counts.failed} flagged · ${sum.counts.marked} marked missing · ${sum.counts.notScanned} not scanned` : ""}</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button style={{ ...smBtn, opacity: missN ? 1 : 0.4 }} disabled={!missN} title="Every garment of the order that is in no box, and why" onClick={async () => { if (await many(missCount ?? missJobs.length, "labels")) send([[missJobs, "binlist"]], "the missing list"); }}>Missing list{missCount === null ? "" : ` · ${missCount}`}</button>
            </div>
            {board && (
              <>
                <div style={secSt}>The other lists</div>
                <div data-testid="board-lists" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button style={{ ...smBtn, opacity: notInAll.length ? 1 : 0.4 }} disabled={!notInAll.length} title="Every team (or box) that lacks garments, each on its own list: what is missing and why" onClick={async () => { if (await many(notInAll.length, "labels")) send([[notInAll, "binlist"]], "every NOT IN BOX list"); }}>NOT IN BOX lists</button>
                  <button style={{ ...smBtn, opacity: extrasN ? 1 : 0.4 }} disabled={!extrasN} title="Every garment with no roster line of its own: not on the roster, duplicates, no size tag" onClick={() => send([[extrasJobs(pack), "binlist"]], "the extras & duplicates list")}>EXTRAS & DUPLICATES · {extrasN}</button>
                  <button style={{ ...smBtn, opacity: damagedN ? 1 : 0.4 }} disabled={!damagedN} title="Every roster garment flagged now, with its reason" onClick={() => send([[damagedListJobs(pack), "binlist"]], "the DAMAGED list")}>DAMAGED list · {damagedN}</button>
                </div>
              </>
            )}
            {/* The sign-off ticket for the order form (the owner, 25 Nov 2026; back on the station 2 Dec 2026): the order,
                passed per size, the totals and two lines to sign, Operator and Supervisor. A past order prints the way it was finished. */}
            <div style={secSt}>Order form</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button style={smBtn} title="The order, the passed garments per size, the totals, and two lines to sign: Operator and Supervisor" onClick={() => send([[signoffJobs({ ...pack, final: true }, { date: localDateStamp(), time: localTimeStamp().slice(11, 16), station: stationLabel(pack.station), operator: pack.operator || "" }), "binlist"]], "the sign-off ticket")}>Sign-off ticket</button>
            </div>
            <div style={secSt}>Flag tickets · {flags.length}</div>
            {flags.length === 0 ? <div style={{ color: "var(--k-ink-4)" }}>No flags on this order.</div> : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {flags.length > 1 && <div><button style={smBtn} onClick={async () => { if (await many(flags.length, "flag tickets")) send([[flagJobs(pack, flags.map(f => f.id), tagOf), "flag"]], "every flag ticket"); }}>All {flags.length} tickets</button></div>}
                {flags.slice(0, 60).map(f => (
                  <div key={f.id} style={rowSt}>
                    <div style={{ flex: 1, fontSize: 16, color: "var(--k-ink-1)" }}><strong>#{f.match?.number ?? f.detected?.number ?? "?"}</strong> {f.match?.name ?? f.detected?.name ?? ""} <span style={{ color: "var(--k-red-ink-2)" }}>{f.reason}</span></div>
                    <button style={smBtn} onClick={() => send([[flagJobs(pack, [f.id], tagOf), "flag"]], `the ticket of #${f.match?.number ?? "?"}`)}>Print ticket</button>
                  </div>
                ))}
              </div>
            )}
            {board && pastRec && (
              <>
                <div style={secSt}>On Letter paper · the office printer</div>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                  <button style={bigBtn} disabled={!pastRec.rows?.length} onClick={() => setA4(true)} title="Order summary with the sign-off lines, Missing list, DAMAGED list, Extras & duplicates, on Letter paper (8.5 x 11 in)">🖨 Print on Letter</button>
                  <span style={{ fontSize: 14, color: "var(--k-ink-3)" }}>Order summary with the lines to sign, Missing, DAMAGED, Extras & duplicates</span>
                </div>
              </>
            )}
          </>
        )}
        {a4Data && <A4PrintDialog data={a4Data} zIndex={2600} onClose={() => setA4(false)} />}
      </div>
    </div>
  );
}

// ── Finish order: one look at where it stands, then confirm ─────────────────
// Confirm clears the order and the station goes back to "waiting for an
// order"; the hub keeps the order's record and sheets. Keep going closes it.
export function FinishOrderModal({ orderNumber, roster, offRosterFlags = 0, counts = null, scans = 0, complete = false, binLists = 0, onRequest = [], bins = [], short = [], shipWith = [], unboxed = [], sortBy = "team", waiting = [], onTakeWaiting, onSkipWaiting, onConfirm, onCancel, onSummary, onPack, shipCard = null, me = "", onCloseBox = null, packed = false }) {
  const words = countWords(roster);   // an order of garments with no name and no number is counted, not scanned
  const lacking = short.reduce((t, x) => t + x.toScan + x.short.length, 0);
  // Ships with another order (the owner, 20 Nov 2026): a box that is not full stays open for it
  // (its list prints when it is full); a full one is closed now. Suggested by the box model:
  // nearly a large box by room, or near the weight cap, is full. Only once the model is trusted
  // (`suggestId` is blank until then, the owner, 30 Nov 2026): before that every box starts as "leave open".
  const openOnes = bins.filter(b => b.open && b.count > 0);
  // The order's shipment (16 Dec 2026): nothing to choose. Boxes with room stay open while another order of the shipment is
  // to come; when none is, every box must be closed first (`mustClose`), from here (Box done) or on Packing.
  const shipOpen = shipCard ? shipCard.boxes.filter(b => b.state === "open") : [];
  const toCome = shipCard ? shipCard.orders.filter(o => o.order !== String(orderNumber) && o.state !== "finished") : [];
  const mustClose = !!shipCard && !toCome.length && shipOpen.length > 0;
  const [keep, setKeep] = useState(() => new Set(shipWith.length ? openOnes.filter(b => !(b.room >= 0.85 && b.suggestId === "large") && !(b.heavy >= 0.9) && b.suggestId !== "more").map(b => b.bin) : []));
  // Finish order asks nothing more (the owner, 9 Dec 2026: "finish order assumes the order is done and everything is
  // good"): the question of floor note 26, "Print the not-in-box list?", moved to Finish later (`parkPrintGroups` / `parkWithLists`, the choice drawn under `showPark`).
  const confirm = useCallback(() => onConfirm([...keep]), [onConfirm, keep]);
  const count = s => roster.filter(r => r.scanned === s).length;
  const remaining = roster.filter(r => !r.scanned).length;
  const open = count("flag") + offRosterFlags + count("manual") + count("missing") + count("short");
  // What "Open" holds, by kind, as on the order-complete screen (2 Dec 2026).
  const openLine = counts ? openWords(openParts(counts, count("manual"))) : "";
  useEffect(() => {
    // Enter does NOT finish the order: the pedal sends Enter (since 17 Nov 2026), so one reflex press
    // finished the order (code review, low finding). Finish is a click; Enter is swallowed so it
    // reaches nothing behind the dialog. Esc keeps going.
    const h = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onCancel(); } if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); } };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [confirm, onCancel]);
  const stats = [
    { label: "Passed",    value: count("pass"), color: "var(--k-green)" },
    { label: "Open",      value: open,          color: open ? "var(--k-red)" : "var(--k-ink-4)" },
    { label: "Unscanned", value: remaining,  color: remaining ? "var(--k-amber)" : "var(--k-ink-4)" },
  ];
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 1600, display: "flex", alignItems: "center", justifyContent: "center" }}>
      {/* Fits the screen whatever the order (the owner, 19 Nov 2026: on a 30-box order it ran off the
          bottom and Finish could not be reached): the title, the counts and the buttons always show,
          and only the lists in the middle scroll, as one. */}
      <div style={{ background: "var(--k-card)", borderRadius: 16, border: `2px solid ${remaining ? "var(--k-amber)" : "var(--k-green)"}`, padding: "24px 32px", maxWidth: 760, width: "92vw", maxHeight: "94%", display: "flex", flexDirection: "column", textAlign: "center", boxSizing: "border-box" }}>
        <div style={{ flexShrink: 0 }}>
        <div style={{ ...titleBig, fontSize: 38, marginBottom: 8 }}>🏁 Finish order {orderNumber || "—"}?</div>
        {/* A box another order of the shipment left open for this one (the user's test, 10 Dec 2026: the order finished
            with it untouched, and nobody would ever close or label it). Finish waits until it is taken or turned down. */}
        {waiting.length > 0 && (
          <div data-testid="finish-waiting" role="alert" style={{ background: "var(--k-tint-blue)", border: "2px solid var(--k-blue)", borderRadius: 12, padding: "10px 14px", marginBottom: 12, textAlign: "left", fontSize: 18 }}>
            <div style={{ fontWeight: 800, marginBottom: 6 }}>First: {waiting.length === 1 ? "a box is" : `${waiting.length} boxes are`} still waiting for this order</div>
            {waiting.map(w => (
              <div key={w.id} style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", padding: "4px 0" }}>
                <span>📦 From order {w.from}: {w.label || `Box ${w.bin}`}, {w.count} {w.count === 1 ? "piece" : "pcs"}{w.manual ? ", packed by hand" : ""}</span>
                <span style={{ display: "flex", gap: 8 }}>
                  <button data-click-only onClick={() => onTakeWaiting?.(w)} data-testid="finish-waiting-take" style={{ padding: "6px 14px", borderRadius: 8, border: "none", background: "var(--k-blue)", color: "var(--k-on-blue)", fontWeight: 700, fontSize: 16, cursor: "pointer" }}>Take it</button>
                  <button data-click-only onClick={() => onSkipWaiting?.(w)} data-testid="finish-waiting-skip" style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid var(--k-ink-5)", background: "var(--k-field)", color: "var(--k-ink-1)", fontWeight: 700, fontSize: 16, cursor: "pointer" }}>Not for this order</button>
                </span>
              </div>
            ))}
          </div>
        )}
        <div style={{ fontSize: 18, color: "var(--k-ink-2)", marginBottom: 14, lineHeight: 1.4 }}>
          {remaining
            ? `${remaining} ${remaining === 1 ? "garment is" : "garments are"} ${words.not}. You can finish anyway; the supervisor keeps this order's record and sheets.`
            : packed ? "Every garment is packed. The supervisor keeps this order's record and sheets." : "Every garment is scanned. The supervisor keeps this order's record and sheets."}
          {scans === 0 && !packed ? " Nothing was scanned on it." : ""}
          {packed ? " Packed by the Packer: recorded as packed, not inspected in Jersey QC." : ""}
          {shipWith.length && !shipCard ? ` Ships with order ${shipWith.join(", ")}: a box that is not full stays open for it.` : ""}
          {/* The boxes' labels wait for a complete order (the owner, 2 Dec 2026). */}
          {/* Shipping short (the owner, 3 Dec 2026): the supervisor let the order go without some garments. */}
          {complete && counts?.short > 0 ? ` Shipping short: ${counts.short} ${counts.short === 1 ? "garment follows" : "garments follow"} later (${counts.total - counts.short} ship now), and the MISSING list names what follows.` : ""}
          {binLists > 0 ? (complete
            ? (shipCard
              ? ` The boxes' outside labels (Box N of Y) print once the whole shipment is complete: every order finished and every box closed. Now a box that changed since its Box done prints its list again: ${binLists} ${binLists === 1 ? "label" : "labels"}.`
              : ` Every box's outside labels print now (the packing lists printed at Box done; a box that changed since, or was never closed, prints its list again), with the sign-off ticket for the order form: ${binLists} ${binLists === 1 ? "label" : "labels"}.`)
            : shipCard
              ? ` The order is not complete: what it waits for (missing, damaged, extras) prints for the order form: ${binLists} ${binLists === 1 ? "label" : "labels"}. The boxes' outside labels (Box N of Y) print once the whole shipment is complete: every order finished and every box closed. Finish later keeps the order until they are sorted out.`
              : ` The order is not complete: every box's outside labels print as Box N of Y, with what it waits for (missing, damaged, extras) for the order form: ${binLists} ${binLists === 1 ? "label" : "labels"}. Finish later keeps the order until they are sorted out.`) + (onRequest.length ? ` By the floor's print rules ${onRequest.join(", ")} ${onRequest.length === 1 ? "prints" : "print"} only on request: use the Print menu.` : "") : ""}
        </div>
        </div>
        <div style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", margin: "0 -8px", padding: "0 8px" }}>
        {/* Passed, but never put in a box (Start packing, 30 Nov 2026): their lists cannot print. */}
        {unboxed.length > 0 && (
          <div style={{ marginBottom: 12, padding: "12px 16px", borderRadius: 10, border: "2px solid var(--k-red)", background: "var(--k-tint-red)", textAlign: "left" }}>
            <div style={{ fontSize: 19, fontWeight: 900, color: "var(--k-red-ink)", marginBottom: 6 }}>⚠ Still on the table, in no box: {unboxed.reduce((t, g) => t + g.onTable, 0)} passed</div>
            <div style={{ fontSize: 16, color: "var(--k-ink-1)", lineHeight: 1.45 }}>{unboxed.map(g => `${g.label} ${g.onTable}`).join(" · ")}. Put them in a box first. Finished anyway, they go on the MISSING list as "passed, in no box".</div>
            {onPack && <button onClick={onPack} style={{ ...btnPri, marginTop: 10, fontSize: 18, padding: "10px 18px", background: "var(--k-green)", color: "var(--k-page)" }}>📦 Pack them first</button>}
          </div>
        )}
        {lacking > 0 && (
          <div style={{ marginBottom: 12, padding: "12px 16px", borderRadius: 10, border: "2px solid var(--k-amber)", background: "var(--k-tint-amber)", textAlign: "left" }}>
            <div style={{ fontSize: 19, fontWeight: 900, color: "var(--k-amber-ink)", marginBottom: 6 }}>⚠ Before the boxes are sealed: {lacking} {lacking === 1 ? "garment is" : "garments are"} in no box</div>
            {short.map(x => (
              <div key={x.bin ?? `k:${x.key}`} style={{ fontSize: 16, color: "var(--k-ink-1)", lineHeight: 1.45 }}>
                <strong style={{ color: "var(--k-blue-ink)" }}>{x.bin === null ? "No box" : `Box ${x.bin}`}</strong> · {x.label}:{" "}
                {x.toScan > 0 && <><span style={{ color: "var(--k-amber-ink-2)" }}>{x.toScan} {words.not}</span> ({jerseyList(x.waiting, 5)}){x.short.length > 0 ? " · " : ""}</>}
                {x.short.length > 0 && <><span style={{ color: "var(--k-red-ink-2)" }}>{[x.flagged ? `${x.flagged} flagged` : "", x.missing ? `${x.missing} missing` : ""].filter(Boolean).join(", ")}</span> ({jerseyList(x.short, 5)})</>}
              </div>
            ))}
          </div>
        )}
        {shipCard && shipOpen.length > 0 && (mustClose ? (
          <div data-testid="finish-must-close" style={{ marginBottom: 12, padding: "12px 14px", borderRadius: 10, border: "2px solid var(--k-red)", background: "var(--k-tint-red-faint)", textAlign: "left" }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: "var(--k-red-ink)", marginBottom: 8 }}>No order of the shipment is left to come, so every box must be closed first: {shipOpen.map(b => `Box ${b.n}`).join(", ")}.</div>
            <div style={{ display: "grid", gap: 6 }}>
              {shipOpen.map(b => (
                <div key={b.n} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 10px", borderRadius: 8, background: "var(--k-page)" }}>
                  <strong style={{ color: "var(--k-blue-ink)", minWidth: 62 }}>Box {b.n}</strong>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 16 }}>{(b.parts || []).map(p => `${p.order} · ${p.n}`).join("; ") || "empty"}</span>
                  <WhereTag holder={b.holder || ""} me={me} />
                  {onCloseBox && <button onClick={() => onCloseBox(b.n, b.count)} data-testid={`finish-close-${b.n}`} style={{ ...btnGhost, fontSize: 15, padding: "6px 12px", borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)" }}>{b.count ? "Box done" : "Take it away"}</button>}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div data-testid="finish-stay-open" style={{ marginBottom: 12, padding: "10px 14px", borderRadius: 10, border: "2px solid var(--k-sky)", background: "var(--k-tint-sky-faint)", textAlign: "left", fontSize: 17, color: "var(--k-ink-1)" }}>
            <strong>{shipOpen.map(b => `Box ${b.n}`).join(", ")} {shipOpen.length === 1 ? "stays" : "stay"} open</strong> for the shipment: {toCome.map(o => `${o.order}${o.station ? ` on ${stationLabel(o.station)}` : o.state === "named" ? " (not started)" : ""}`).join(", ")} still to come. They stay on the table; any station can fill and close them. The ones on this screen are let go when the order finishes.
          </div>
        ))}
        {!shipCard && shipWith.length > 0 && openOnes.length > 0 && (
          <div style={{ marginBottom: 12, padding: "12px 14px", borderRadius: 10, border: "2px solid var(--k-sky)", background: "var(--k-tint-sky-faint)", textAlign: "left" }}>
            <div style={{ fontSize: 19, fontWeight: 900, color: "var(--k-sky-ink)", marginBottom: 4 }}>📦 Ships with order {shipWith.join(", ")}</div>
            <div style={{ fontSize: 15, color: "var(--k-ink-2)", marginBottom: 8 }}>Leave a box open if it is not full: it waits for order {shipWith.join(", ")}{sortBy === "size" ? " of the same size" : sortBy === "all" ? "" : " of the same team"}, and its list prints when it is full. Close it if it is full (45–50 lb).</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {openOnes.map(b => {
                const open = keep.has(b.bin);
                return (
                  <div key={b.bin} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 10px", borderRadius: 8, background: "var(--k-page)" }}>
                    <span style={{ fontWeight: 800, color: "var(--k-blue-ink)", minWidth: 70 }}>Box {b.bin}</span>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 16 }}>{b.label} · {b.count} {b.count === 1 ? "garment" : "garments"}{b.box ? <span style={{ color: "var(--k-ink-3)" }}> · {b.box}</span> : null}</span>
                    <button onClick={() => setKeep(k => { const n = new Set(k); n.add(b.bin); return n; })} style={{ ...btnGhost, fontSize: 14, padding: "6px 10px", borderColor: open ? "var(--k-sky)" : "var(--k-rule-2)", color: open ? "var(--k-strong)" : "var(--k-ink-3)", background: open ? "var(--k-tint-sky)" : "transparent" }}>{open ? "✓ " : ""}Leave open</button>
                    <button onClick={() => setKeep(k => { const n = new Set(k); n.delete(b.bin); return n; })} style={{ ...btnGhost, fontSize: 14, padding: "6px 10px", borderColor: !open ? "var(--k-green)" : "var(--k-rule-2)", color: !open ? "var(--k-strong)" : "var(--k-ink-3)", background: !open ? "var(--k-tint-green)" : "transparent" }}>{!open ? "✓ " : ""}Full — close it</button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {bins.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 4, textAlign: "left", fontSize: 17, color: "var(--k-ink-2)" }}>
            {bins.map(b => (
              <div key={b.bin} style={{ display: "flex", gap: 12, padding: "5px 14px", borderRadius: 8, background: "var(--k-field)" }}>
                <span style={{ fontWeight: 800, color: "var(--k-blue-ink)", minWidth: 62 }}>Box {b.bin}</span>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.label} · {b.count} {b.count === 1 ? "garment" : "garments"}</span>
                <span style={{ fontWeight: 800, color: "var(--k-amber-ink-2)", whiteSpace: "nowrap" }}>{b.open ? "" : "closed · "}{b.box}</span>
              </div>
            ))}
          </div>
        )}
        </div>
        <div style={{ flexShrink: 0, borderTop: "1px solid var(--k-rule)", paddingTop: 14, marginTop: 10 }}>
        <div style={{ display: "flex", justifyContent: "center", gap: 28, marginBottom: open > 0 && openLine ? 8 : 16 }}>
          {stats.map(s => (
            <div key={s.label}>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: 52, fontWeight: 900, color: s.color, lineHeight: 1 }}>{s.value}</div>
              <div style={{ fontSize: 15, color: "var(--k-ink-3)", marginTop: 4 }}>{s.label}</div>
            </div>
          ))}
        </div>
        {open > 0 && openLine && <div data-open-line="1" style={{ fontSize: 16, color: "var(--k-ink-2)", marginBottom: 16 }}>Open: {openLine}</div>}
        <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
          <button onClick={confirm} disabled={waiting.length > 0 || mustClose} title={mustClose ? "Close every open box of the shipment first" : waiting.length ? "First take the box waiting for this order, or say it is not for this order" : undefined} data-testid="finish-confirm" style={{ ...btnPri, fontSize: 19, padding: "14px 32px", background: remaining ? "var(--k-amber)" : "var(--k-green)", color: "var(--k-page)", ...(waiting.length || mustClose ? { opacity: 0.45, cursor: "not-allowed" } : {}) }}>✓ Finish order</button>
          {onSummary && <button onClick={onSummary} title="The Packing screen: the boxes, their lists and the summary, on screen before anything prints (the owner, 24 and 25 Nov 2026)" style={{ ...btnGhost, fontSize: 17, padding: "14px 22px", borderColor: "var(--k-blue)", color: "var(--k-blue-ink-2)" }}>📋 See the summary first</button>}
          <button onClick={onCancel} style={{ ...btnGhost, fontSize: 17, padding: "14px 22px" }}>← Keep going <Kbd light>Esc</Kbd></button>
        </div>
        </div>
      </div>
    </div>
  );
}

// ── Roster complete modal ─────────────────────────────────────────────────────
// Every roster row has a status: the order is complete, or every jersey is at
// least accounted for (some with the supervisor or missing). Offers the Excel
// export and Finish order.
// What is open is told by kind (the co-op, 2 Dec 2026: "With supervisor" was one
// number for damaged, duplicate and extra garments alike): Damaged, Duplicate,
// Not on roster, No size tag, Missing, By hand, from `openParts` in printjobs.js
// over orderSummary's `counts`. Exported for its test.
const OPEN_LOOK = {
  damaged:   { label: "Damaged",       color: "var(--k-red)" },
  dup:       { label: "Duplicate",     color: "var(--k-pink-ink)" },
  offRoster: { label: "Not on roster", color: "var(--k-pink-ink)", line: "not on the roster" },
  notag:     { label: "No size tag",   color: "var(--k-pink-ink)" },
  missing:   { label: "Missing",       color: "var(--k-amber)" },
  manual:    { label: "By hand",       color: "var(--k-amber)" },
};
// The line under the counts: which of them are flagged (in the DAMAGED box; the owner, 3 Dec 2026: flagged means it
// goes through the supervisor, not that it is with them).
const withSupervisorLine = parts => {
  const at = parts.filter(p => p.withSupervisor).map(p => OPEN_LOOK[p.key].line || OPEN_LOOK[p.key].label.toLowerCase());
  if (!at.length) return "";
  const list = at.length === 1 ? at[0] : `${at.slice(0, -1).join(", ")} and ${at[at.length - 1]}`;
  return `${list[0].toUpperCase()}${list.slice(1)} ${at.length === 1 && parts.find(p => p.withSupervisor).n === 1 ? "is" : "are"} flagged, in the DAMAGED box.`;
};
export function RosterCompleteModal({ roster, counts = null, canExport = true, onExport, onPacking, onDismiss, onFinish }) {
  const count = s => roster.filter(r => r.scanned === s).length;
  // Without the summary's counts (none given) the flagged rows still count as damaged and missing as missing.
  const parts = openParts(counts || { failed: count("flag"), marked: count("missing") + count("short") }, count("manual"));
  const stats = [{ key: "passed", label: "Passed", value: count("pass"), color: "var(--k-green)" },
    ...parts.map(p => ({ key: p.key, label: OPEN_LOOK[p.key].label, value: p.n, color: OPEN_LOOK[p.key].color }))];
  const open = parts.reduce((t, p) => t + p.n, 0);
  const atSupervisor = withSupervisorLine(parts);
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--k-scrim)", zIndex: 1600, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "var(--k-card)", borderRadius: 16, border: `2px solid ${open ? "var(--k-amber)" : "var(--k-green)"}`, padding: 44, maxWidth: 640, width: "90vw", textAlign: "center", boxSizing: "border-box" }}>
        <div style={{ fontSize: 64, marginBottom: 12 }}>{open ? "📋" : "🎉"}</div>
        <div style={{ fontSize: 36, fontWeight: 900, color: open ? "var(--k-amber)" : "var(--k-green)", marginBottom: 10 }}>{open ? "Every garment accounted for" : "Order complete"}</div>
        <div style={{ fontSize: 18, color: "var(--k-ink-2)", marginBottom: 8, lineHeight: 1.4 }}>
          {open ? `${open} still open: ${openWords(parts)}. The box stays open until they are signed off or come back.` : `All ${roster.length} garments passed.`}
        </div>
        {canExport && <div style={{ fontSize: 16, color: "var(--k-ink-3)", marginBottom: 26 }}>Review the roster before exporting.</div>}
        <div style={{ display: "flex", justifyContent: "center", gap: 22, marginBottom: atSupervisor ? 10 : 28, flexWrap: "wrap" }}>
          {stats.map(s => (
            <div key={s.key} data-stat={s.key}>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: 52, fontWeight: 900, color: s.color, lineHeight: 1 }}>{s.value}</div>
              <div style={{ fontSize: 15, color: "var(--k-ink-3)", marginTop: 4 }}>{s.label}</div>
            </div>
          ))}
        </div>
        {atSupervisor && <div data-at-supervisor="1" style={{ fontSize: 16, color: "var(--k-ink-3)", marginBottom: 24 }}>{atSupervisor}</div>}
        <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
          {/* Packing is what comes next, so it is the main button; Export stays (the owner, 25 Nov 2026). */}
          {onPacking && <button onClick={onPacking} style={{ ...btnPri, fontSize: 19, padding: "14px 32px", background: "var(--k-green)", color: "var(--k-page)" }}>📦 Packing</button>}
          {canExport && <button onClick={onExport}  style={{ ...btnGhost, fontSize: 17, padding: "14px 22px" }}>⬇ Export to Excel</button>}
          <button onClick={onDismiss} style={{ ...btnGhost, fontSize: 17, padding: "14px 22px" }}>{canExport ? "Review first" : "✓ Done"}</button>
          {onFinish && <button onClick={onFinish} title="Close this order and go back to waiting for the next" style={{ ...btnGhost, fontSize: 17, padding: "14px 22px", borderColor: "var(--k-green)", color: "var(--k-green-ink)" }}>🏁 Finish order</button>}
        </div>
      </div>
    </div>
  );
}

// ── Main App ──────────────────────────────────────────────────────────────────
// A printer failure in words an operator can act on. PowerShell's own exception text (seen at the
// stations: "Exception calling ... CategoryInfo ...") is not shown; the server log keeps it
// (code review, low finding). The hub's own messages (no answer in 30 s, printing off) pass through.
const printWords = msg => (/exception|categoryinfo|fullyqualifiederrorid|at line:|\+ ~/i.test(String(msg)) || String(msg).length > 160
  ? "the printer did not take the labels: check it is on, has labels and is connected (the details are in the server log)"
  : msg);
// A failed print in the station's words; a PowerShell dump becomes one plain sentence.
const printProblem = e => e.status === 503 ? "No label printer for this station" : `Not printed: ${e.status ? printWords(e.message) : "could not reach the server"}`;

// The whole app: sign-in, then the supervisor board, or a station with its
// order, camera, scan flow, roster table and dialogs. Every piece of state
// lives here.
// The supervisor board, rebuilt (the owner, 2 Dec 2026): src/board/, loaded only for a supervisor, so a
// station never downloads it. ?board=old shows the old one while the owner reviews the new.
// ── The Packer (Arshil, 16 Dec 2026, step 4 of shipments and a Packer role; mock-up approved the same day) ──
// The Packer packs an order that needs no inspection (stock, blanks, garments already inspected): an order number, its
// shipment (the orders and their state, the boxes and where they are), its garments from the first source that has
// them, then the Packing screen. Nothing is scanned: every garment starts passed and packed (`packed: true`) with no scan
// event, so the day's inspection counts do not change; the order's record says packed, not inspected (`packedOnly`).
export const PACKER_ID = "st-packing";
const SizeGrid = lazy(() => import("./board/SizeGrid.jsx"));
// Sizes counted: { "A-L": 6 }.
const sizeTotals = rows => rows.reduce((m, r) => { const k = shortSize(String(r.size ?? "").trim()) || "?"; m[k] = (m[k] || 0) + 1; return m; }, {});
const sizesWords = rows => Object.entries(sizeTotals(rows)).sort((a, b) => bySize(a[0], b[0])).map(([s, n]) => `${s} ${n}`).join(" · ");
export function PackerStartModal({ operatorName = "", onStart, onSignOut }) {
  const [order, setOrder] = useState("");
  const [state, setState] = useState(null);   // null; { order, loading }; { order, card, roster, look, err }
  const [typed, setTyped] = useState(null);   // the sizes typed in the grid: lines, or null
  const [grid, setGrid] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const num = order.trim(), ready = /^\d{6,7}$/.test(num);
  useEffect(() => {
    const my = ++seq.current;
    if (!ready) return;
    const t = setTimeout(async () => {
      setState({ order: num, loading: true }); setTyped(null); setErr("");
      const [card, rosters, look] = await Promise.all([
        hub.shipment(num).then(r => r.card).catch(() => null),
        hub.rosters(true).then(r => r.rosters || []).catch(() => []),
        hub.orderLookup(num).catch(() => null),
      ]);
      const sum = rosters.find(r => String(r.orderNumber) === num) || null;
      const roster = sum ? await hub.roster(sum.id).catch(() => null) : null;
      if (my === seq.current) setState({ order: num, card, roster, look: look?.found ? look : null });
    }, 400);
    return () => clearTimeout(t);
  }, [num, ready]);
  const s = state && state.order === num && !state.loading ? state : null;
  // Running on a station (its shipment says so, or a station took the roster): packed there, not here.
  const there = s && (s.card?.orders.find(o => o.order === num && o.state === "running" && o.station && o.station !== PACKER_ID)?.station
    || (s.roster?.takenBy?.station && s.roster.takenBy.station !== PACKER_ID ? s.roster.takenBy.station : ""));
  const finished = !!s?.card?.orders.find(o => o.order === num && o.state === "finished");
  // The garments: the roster the board sent, the website's roster, Paragon's sizes, else the sizes typed here.
  const wanted = s?.look?.garments?.length ? s.look.garments.reduce((m, g) => { const k = shortSize(String(g.size ?? "").trim()); m[k] = (m[k] || 0) + (Number(g.qty) || 0); return m; }, {}) : null;
  const source = !s ? null
    : typed ? { words: "the sizes typed here", rows: typedRoster(typed, { item: "" }) }
    : s.roster?.rows?.length ? { words: `the roster the board sent${s.roster.fileName ? ` (${s.roster.fileName})` : ""}`, rows: normaliseRosterRows(s.roster.rows) }
    : s.look?.roster?.length ? { words: "the website's roster", rows: normaliseRosterRows(s.look.roster) }
    : s.look?.garments?.length ? { words: "Paragon's sizes", rows: typedRoster(s.look.garments.map(g => ({ size: g.size, qty: g.qty })), { item: "" }) }
    : null;
  // Typed sizes are capped at the order's quantities when Paragon has them.
  const over = typed && wanted ? Object.entries(sizeTotals(source.rows)).filter(([k, n]) => n > (wanted[k] || 0)).map(([k, n]) => `${k} ${n} (the order has ${wanted[k] || 0})`) : [];
  const customer = s?.roster?.customer || s?.look?.order?.customer || "";
  const start = async () => {
    if (!source?.rows.length || there || finished || over.length || busy) return;
    setBusy(true); setErr("");
    try {
      await onStart({ roster: source.rows, orderNumber: num, customer, binBy: "size", rosterFile: `${source.words} (${source.rows.length} garments, packed)`, hubRosterId: s.roster?.id || null, shipWith: (s.roster?.shipWith || []).map(String), garment: s.roster?.garment || "" });
    } catch (e) { setErr(`Could not start: ${e.message}`); }
    setBusy(false);
  };
  const others = s?.card ? s.card.orders.filter(o => o.order !== num) : [];
  return (
    <div style={modalBg}>
      <div data-testid="packer-start" style={{ ...modalCard, position: "relative", width: 1180, maxWidth: "96vw", padding: "22px 28px", margin: "auto" }}>
        <CardBrand />
        <div style={{ display: "flex", alignItems: "baseline", gap: 14, marginTop: 18 }}>
          <div style={{ ...titleSt, fontSize: 34 }}>📦 Pack an order</div>
          <span style={{ fontSize: 17, color: "var(--k-ink-2)" }}>Packer · {operatorName}</span>
          <button onClick={onSignOut} style={{ ...btnGhost, marginLeft: "auto", fontSize: 16, padding: "8px 16px" }}>Sign out</button>
        </div>
        <div style={{ display: "flex", gap: 24, marginTop: 14, alignItems: "flex-start", flexWrap: "wrap" }}>
          <div style={{ width: 300 }}>
            <label style={labelSt}>Order number</label>
            <div data-testid="packer-order" style={{ ...inputSt, fontFamily: FONT_DISPLAY, fontSize: 34, fontWeight: 900, minHeight: 56, display: "flex", alignItems: "center" }}>{order || <span style={{ color: "var(--k-ink-3)", fontSize: 20, fontWeight: 400 }}>Type it on the keys</span>}</div>
            <div style={{ marginTop: 10 }}><ScreenKeys layout="digits" onKey={k => setOrder(v => (k === "⌫" ? v.slice(0, -1) : k === "Clear" ? "" : /^\d$/.test(k) ? (v + k).slice(0, 7) : v))} onEnter={start} enterLabel="Pack" /></div>
          </div>
          <div style={{ flex: "1 1 520px", minWidth: 0, display: "grid", gap: 10 }}>
            {!ready && <div style={{ fontSize: 18, color: "var(--k-ink-2)" }}>Type the order number: its shipment and its garments show here.</div>}
            {ready && !s && <div style={{ fontSize: 18, color: "var(--k-ink-2)" }}>Looking up order {num}…</div>}
            {s?.card && (
              <div data-testid="packer-shipment" style={{ padding: "10px 14px", borderRadius: 12, border: "2px solid var(--k-sky)", display: "grid", gap: 4 }}>
                <strong style={{ fontSize: 20 }}>🚚 Shipment · {s.card.orders.length} {s.card.orders.length === 1 ? "order" : "orders"} · {s.card.boxes.length} {s.card.boxes.length === 1 ? "box" : "boxes"} so far</strong>
                {s.card.orders.map(o => (
                  <div key={o.order} style={{ fontSize: 17 }}>{o.state === "finished" ? "✓" : o.state === "running" ? "●" : "○"} <strong>{o.order}</strong>{" "}
                    {o.order === num && o.state === "named" ? "not started · this one" : o.state === "finished" ? "finished" : o.state === "running" ? (o.station ? `on ${stationLabel(o.station)}` : "running") : "not started"}
                    {" · "}{s.card.boxes.filter(b => b.orders.includes(o.order)).length} {s.card.boxes.filter(b => b.orders.includes(o.order)).length === 1 ? "box" : "boxes"}</div>
                ))}
                {s.card.boxes.length > 0 && <div style={{ fontSize: 15, color: "var(--k-ink-2)" }}>{s.card.boxes.map(b => `Box ${b.n} · ${b.state === "closed" ? `closed${b.weight !== null ? ` · ${b.weight} lb` : ""}` : `open${b.holder ? ` at ${stationLabel(b.holder)}` : " · let go"} · ${b.count} in it`}`).join("  ·  ")}</div>}
              </div>
            )}
            {s && !s.card && others.length === 0 && <div style={{ fontSize: 16, color: "var(--k-ink-2)" }}>Order {num} ships on its own (no other order names it yet).</div>}
            {there && <div role="alert" data-testid="packer-there" style={{ ...errSt, fontSize: 18 }}>Order {num} is on {stationLabel(there)}: pack it there.</div>}
            {finished && !there && <div role="alert" style={{ ...errSt, fontSize: 18 }}>Order {num} is finished already.</div>}
            {s && !there && !finished && (
              <div data-testid="packer-source" style={{ padding: "10px 14px", borderRadius: 12, border: `2px solid ${source ? "var(--k-green)" : "var(--k-amber)"}`, background: source ? "var(--k-tint-green-faint)" : "var(--k-tint-amber)" }}>
                {source ? <>
                  <strong style={{ fontSize: 18 }}>{num}'s garments: from {source.words}</strong>
                  <div style={{ fontSize: 16, color: "var(--k-ink-2)", marginTop: 4 }}>{source.rows.length} garments · {sizesWords(source.rows)}</div>
                </> : <strong style={{ fontSize: 18 }}>Order {num} is not in Jersey QC, on the website or in Paragon: type its sizes.</strong>}
                <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <button data-testid="packer-type-sizes" onClick={() => setGrid(true)} style={{ ...btnGhost, fontSize: 16, padding: "8px 14px" }}>✎ {typed ? "Change the typed sizes" : source ? "Type the sizes instead" : "Type the sizes"}</button>
                  {typed && (s.roster?.rows?.length || s.look?.roster?.length || s.look?.garments?.length) && <button onClick={() => setTyped(null)} style={{ ...btnGhost, fontSize: 15, padding: "6px 12px" }}>Back to {s.roster?.rows?.length ? "the board's roster" : "the order's sizes"}</button>}
                </div>
                {over.length > 0 && <div role="alert" style={{ ...errSt, marginTop: 8 }}>More than the order has: {over.join(", ")}.</div>}
              </div>
            )}
            {s && !there && !finished && <div><button data-testid="packer-pack" onClick={start} disabled={!source?.rows.length || over.length > 0 || busy} style={{ ...bigBtn, opacity: !source?.rows.length || over.length ? 0.45 : 1 }}>▶ Pack {num}</button></div>}
            {err && <div role="alert" style={errSt}>{err}</div>}
          </div>
        </div>
      </div>
      {grid && <Suspense fallback={null}><SizeGrid lines={typed || []} onClose={() => setGrid(false)} onDone={lines => { setTyped(lines); setGrid(false); }} /></Suspense>}
    </div>
  );
}

const Board = lazy(() => import("./board/Board.jsx"));
const OLD_BOARD = (() => { try { return new URLSearchParams(window.location.search).get("board") === "old"; } catch { return false; } })();

// What a garment sent to a shipment box is, beside its size: its item word and its style. The box model knows a pant
// shell by either (garmentType), and the other stations read these garments back as carried rows for the fill bar, the
// box suggestion and the weighings; without them a shell known only by its style (H901) came back a jersey.
const shipKind = r => ({ ...(r?.item ? { item: r.item } : {}), ...(r?.style ? { style: String(r.style) } : {}) });

export default function App() {
  const videoRef        = useRef(null);
  const canvasRef       = useRef(null);
  const motionCanvasRef = useRef(null);
  const streamRef       = useRef(null);
  const rosterRef       = useRef(null);
  const addRef          = useRef(null);
  const photoRef        = useRef(null);
  const rosterVersion   = useRef(0);     // scans that started before a roster change are ignored
  const lastScanFrameRef = useRef(null); // what the camera saw at the last scan, for the hands-free gate
  const gateRef         = useRef(createMotionGate({ log: m => console.log("[hands-free] " + m) }));

  // Three layers (src/lib/floorsettings.js; the admin panel, phase 4): the app's defaults, the
  // floor's defaults from the admin panel (kept from the last fetch), what this station's
  // operator changed. Only the last is saved here, so an untouched setting follows the floor.
  // It starts from the floor's defaults this station was USING (kept), not the newest fetched,
  // so an order open across a reload keeps its settings; the newest are taken once no order is
  // open (floorPending below). Fable's review, H2.
  const baseRef = useRef(null), ownRef = useRef(null);
  const [settings, setSettings] = useState(() => {
    const inUse = loadFloorInUse();
    baseRef.current = baseSettings(DEFAULT_SETTINGS, inUse ?? (loadSession() ? {} : cachedFloorConfig()?.defaults));
    ownRef.current = applyOnce(loadOwn(DEFAULT_SETTINGS, loadSettings()));   // hands-free off and the table by size, once (7 Dec 2026)
    return effectiveSettings(baseRef.current, ownRef.current, DEFAULT_SETTINGS);
  });
  // A change the operator makes (Settings, the hands-free switch): each setting changed is theirs
  // from now on, until they set it back to what the floor gives (recordOwn).
  const changeSettings = useCallback(update => setSettings(prev => {
    const next = typeof update === "function" ? update(prev) : update;
    ownRef.current = recordOwn(ownRef.current, prev, next, baseRef.current);
    return next;
  }), []);
  setPrintRolls(settings);   // every print sends the roll chosen for its kind (Settings → Label printer); set during render so the first print already has it
  useEffect(() => { gateRef.current.setGrace(Math.round((Number(settings.autoScanDelay) || 0) * 5)); }, [settings.autoScanDelay]);   // 200 ms ticks
  const { scanKey, confirmKey, cancelKey, upKey, retryKey, byHandKey } = settings;

  const [savedSession]  = useState(() => { const s = loadSession(); return s && s.sessionStarted && Array.isArray(s.roster) && s.roster.length ? s : null; });
  const [resumeDecided, setResumeDecided] = useState(false);

  const [savedSignIn]   = useState(() => loadSignIn());      // who is at this station outlives any one order
  const [signedIn,           setSignedIn]           = useState(() => !!savedSignIn);
  const [sessionStarted,     setSessionStarted]     = useState(false);
  const [orderRole,          setOrderRole]          = useState("");     // "sorter" | "inspector": who this order is for, set when it starts
  const [pickedUp,           setPickedUp]           = useState(null);   // { key, hubId } when this order was parked and picked up again: a flagged jersey that comes back passes
  // Orders put aside on this PC before the server kept them go to the server, whole, as soon as it answers.
  useEffect(() => { moveLocalToServer(hub.parkOrder).then(n => { if (n) console.log(`[unfinished] moved ${n} order(s) from this PC to the server`); }).catch(() => {}); }, []);
  const replayReadRef = useRef(null);   // a replayed read standing in for the camera (development only)
  const [role,               setRole]               = useState(() => savedSignIn?.role || "");
  const [roster,             setRoster]             = useState([]);
  const [rosterFile,         setRosterFile]         = useState(null);
  const [orderNumber,        setOrderNumber]        = useState("");
  const [orderRun,           setOrderRun]           = useState(0);      // when this order was started here; the hub keeps one record per run
  // When Finish order was pressed, or null while the order is open. Saved with the order and sent
  // to the hub, so the board shows an order finished with jerseys not scanned as finished, not
  // "in progress" for ever (code review M7). "Back to this order" opens it again.
  const [finishedAt,         setFinishedAt]         = useState(null);
  const [hubRosterId,        setHubRosterId]        = useState(null);   // the hub roster this order came from, taken by this station; Finish order removes it
  const [operatorName,       setOperatorName]       = useState(() => savedSignIn?.name || "");
  const [notes,              setNotes]              = useState("");
  const [jerseyType,         setJerseyType]         = useState("");   // echl | echl_replica | sublimated | ""
  const [construction,       setConstruction]       = useState(null); // how the order is made and decorated (src/lib/construction.js), or null
  const [handTag,            setHandTag]            = useState(false);   // the order's garments get a hand tag: a tick on each (UAT, 15 Dec 2026)
  const [tacking,            setTacking]            = useState(false);   // the order has tacking round the neck: the flag menu offers it (UAT, 14 Dec 2026)
  const [stopSign,           setStopSign]           = useState(false);   // the order's garments carry the STOP patch: the green says what the camera saw
  const [orderCustomer,      setOrderCustomer]      = useState("");   // the customer, for the box's outside label and the supervisor's Letter order summary (empty: the box's team name)
  const [orderGarment,       setOrderGarment]       = useState(DEFAULT_ORDER_GARMENT);   // the order's garment kind (garments.js): the outline of "where is the damage"
  const [cameraOn,           setCameraOn]           = useState(false);
  const [cameras,            setCameras]            = useState([]);
  const [scanning,           setScanning]           = useState(false);
  const [armed,              setArmed]              = useState(false);
  const [inputMode,          setInputMode]          = useState("camera");
  const [thumb,              setThumb]              = useState(null);
  const [overlay,            setOverlay]            = useState(null);
  const [lastResult,         setLastResult]         = useState(null);
  const [lastConfirmed,      setLastConfirmed]      = useState(null);
  const [log,                setLog]                = useState([]);
  const [view,               setView]               = useState("roster");
  const [rosterFilter,       setRosterFilter]       = useState(null);
  // The roster table's order: what Settings says (Status, to do first, by default; the co-op, 3 Dec 2026: a floor
  // default in the admin panel), changed for the moment from the table's own menu.
  const [rosterSort,         setRosterSort]         = useState(() => settings.rosterSort || "size");
  const [doneFirst,          setDoneFirst]          = useState(() => settings.rosterDoneFirst === true);   // the status and box sorts: done on top, or still-to-do on top
  useEffect(() => { setRosterSort(settings.rosterSort || "size"); setDoneFirst(settings.rosterDoneFirst === true); }, [settings.rosterSort, settings.rosterDoneFirst]);
  const [sizeFilter,         setSizeFilter]         = useState("");       // the table shows one size only ("" = all)
  const [teamFilter,         setTeamFilter]         = useState("");       // … or one team only
  const [boxFilter,          setBoxFilter]          = useState("");       // … or one box only: what is in it, and what is still to go in it
  const [doneFilter,         setDoneFilter]         = useState("");       // "" all · "done" in a box (passed or by hand) · "todo" still to scan
  const [showFilters,        setShowFilters]        = useState(false);    // the funnel button's panel is open
  const [rosterSearch,       setRosterSearch]       = useState("");       // the table's search box: a jersey number, a name, or both
  const [searchKeys,         setSearchKeys]         = useState(false);    // the on-screen keys under the bar, while the cursor is in the search box
  const searchRef = useRef(null);
  const [showIssues,         setShowIssues]         = useState(false);   // the Missing · Duplicate · Flagged lists
  const [showStillOut,       setShowStillOut]       = useState(false);   // a picked-up order: what is still out and how it comes back
  const [showPacking,        setShowPacking]        = useState(false);   // the Packing screen: boxes, their lists, the summary (one screen since 25 Nov 2026)
  const [showHistory,        setShowHistory]        = useState(false);   // every jersey scanned this order, latest first   // "pass" | "flag" | "manual" | null — set by clicking a header pill
  const filterRoster = useCallback(kind => { setRosterFilter(f => (f === kind ? null : kind)); setView("roster"); }, []);
  const [error,              setError]              = useState(null);
  const [xlsxReady,          setXlsxReady]          = useState(!!window.XLSX);
  const [showSettings,       setShowSettings]       = useState(false);
  const [showHelp,           setShowHelp]           = useState(null);    // Help open on this screen ("main", "packing", a result screen…), or null
  const [helpCall,           setHelpCall]           = useState(null);    // this station's open call to the supervisor (from Help): { at, coming }, or null
  const [helpCallErr,        setHelpCallErr]        = useState("");
  const [bigPhoto,           setBigPhoto]           = useState(null);    // a flag photo from the log, shown large
  const [showRosterComplete, setShowRosterComplete] = useState(false);
  const [idleSpells,         setIdleSpells]         = useState([]);      // { start, end, minutes } — the station sat untouched
  const [awaySpells,         setAwaySpells]         = useState([]);      // { start, end, seconds, how } — the Jersey QC screen was hidden or another window was in front (src/lib/attention.js)
  const [saveOk, setSaveOk] = useState(true);     // did the last save of the order reach this PC's storage?
  const [hubOk, setHubOk] = useState(null);       // did the last progress report reach the hub? null = never tried
  const [newRosters, setNewRosters] = useState([]);   // rosters the supervisor sent while this order was running
  const [orderSetBy, setOrderSetBy] = useState(null); // { orderNumber, by } — the supervisor named this order from the board
  // Note 23 (8 Dec 2026): the supervisor sent this order as "No inspection (sort only)": the sorter's rules, whoever signs in.
  const [noInspection, setNoInspection] = useState(false);
  const [packedOnly, setPackedOnly] = useState(false);   // an order the Packer packs: nothing inspected, every garment passed as it comes (16 Dec 2026)
  // Note 22: the supervisor changed this order on the board. `rosterEditAt`: the newest edit taken (kept in the session, so a
  // reload does not take it again); `rosterNotice`: { words, by } for the strip "The supervisor changed this order: …".
  const [rosterEditAt, setRosterEditAt] = useState(0);
  const [rosterNotice, setRosterNotice] = useState(null);
  // Fix 1 (10 Dec 2026): a box another order of the shipment left open after this order started (most often a box packed
  // outside Jersey QC, typed in on the board late). The hub names it on every report (`waitingBoxes`); the operator takes
  // it here, or says it is not for this order. `boxNote`: what came of the last take.
  const [waitingBoxes, setWaitingBoxes] = useState([]);
  const [boxNote, setBoxNote] = useState("");
  const notThisOrder = useRef(new Set());              // ids the operator said are not for this order
  const knownRosterIds = useRef(null);                 // what was already waiting when this order started
  const [handsFreePaused, setHandsFreePaused] = useState(false);   // operator paused hands-free; camera stays on, the scan key still scans
  // After a flag the jersey is usually still on the table, and hands-free read
  // it again as soon as the flagged screen closed (the owner, 17 Nov 2026). So a
  // flag turns hands-free off until the operator scans the next jersey with the
  // pedal; that scan's confirm arms it again as usual.
  const [waitPedal, setWaitPedal] = useState(false);
  const waitPedalRef = useRef(false);
  const pedalNext = useCallback((why = true) => { waitPedalRef.current = true; setWaitPedal(why); gateRef.current.disarm(); setArmed(false); }, []);   // why: true after a flag, "aside" / "idle" for a screen put aside
  const pedalDone = useCallback(() => { if (waitPedalRef.current) { waitPedalRef.current = false; setWaitPedal(false); } }, []);
  // Self-check: after the app is corrected, the next 5 jerseys are read twice
  // and must agree before a green (src/lib/vigilance.js). checksLeft mirrors
  // the counter for the badge and the saved session.
  const vigilRef = useRef(createVigilance({ log: m => console.log(m) }));
  const [checksLeft, setChecksLeft] = useState(0);
  const [noJersey, setNoJersey] = useState("");      // a scan-key press that read nothing: a quiet notice for a moment, no screen
  const [retried, setRetried] = useState(null);      // the last read dropped by Retry: { number, name }, shown until the next scan so a retry never passes for a pass
  // The scan journal (src/lib/scanjournal.js, the owner, 30 Nov 2026): one entry per read that reached a
  // screen, newest first. `ended: null` while its result is up; every way off a result ends it (endJ). One
  // that ended any way but a pass or a flag is "Not confirmed" (`notConfirmed`) until its row passes or is
  // flagged later, or the operator passes, flags or dismisses it from the Not confirmed cards. Saved in the
  // session and in a parked order, and sent to the hub with every report (`journal` in snapshotOf's input).
  const [journal, setJournal] = useState([]);
  const notConfirmed = useMemo(() => unsettled(journal), [journal]);
  const [showNotConfirmed, setShowNotConfirmed] = useState(false);   // the Not confirmed cards (true, or "finish" when opened from the Finish check)
  const [missingAsk, setMissingAsk] = useState(null);   // Missing picked for a garment that was read: { row, reads } waits for a tap (the owner, 1 Dec 2026)
  const [showFinishCheck, setShowFinishCheck] = useState(false);     // Finish order with reads not confirmed: the check step before the confirm
  const savedRef = useRef(null);                                      // the session as last saved (Sign out saves it once more)
  // Where a new journal entry would go, and who reads it: kept current for doRunScan (set below, once binOf exists).
  const journalCtx = useRef({ boxOf: () => null, groupOf: () => "", operator: "" });
  const noJerseyTimer = useRef(null);
  const sortingRef = useRef(false);   // a sorter: no double-check after a mistake (kept in a ref for the scan's callbacks)
  const noteMistake = useCallback(kind => { if (sortingRef.current) return; vigilRef.current.noteMistake(kind); setChecksLeft(vigilRef.current.remaining); }, []);
  // The operator's own regime: full inspection of the next 5 after a defect,
  // a spot check after 10 clean (createInspection). `inspect` mirrors it for
  // the header pill and the green screen.
  const inspectRef = useRef(createInspection({ log: m => console.log(m) }));
  // The flag catalogue this order started with (the admin panel's, or null for the app's own); saved
  // with the session, so a resume keeps its menu and its words though the panel changed them since.
  const flagsRef = useRef(null);
  const [inspect, setInspect] = useState(() => inspectRef.current.current());
  const syncInspect = useCallback(() => setInspect(inspectRef.current.current()), []);
  // Browser full screen (hides tabs and address bar). Browsers allow it only
  // from a click, so it is a header button; F11 does the same in Chrome.
  const [isFullscreen, setIsFullscreen] = useState(() => typeof document !== "undefined" && !!document.fullscreenElement);
  useEffect(() => {
    const on = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const [fsHint, setFsHint] = useState(null);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) { leaveFull(); return; }
    if (!goFull()) { setFsHint("Press F11 for full screen"); return; }
    setTimeout(() => setFsHint(null), 6000);
  };
  const [showBinSetup,       setShowBinSetup]       = useState(false);
  // A supervisor's sign-in is the board and nothing else: no station, no scanning, no saved order to resume.
  const [showSupervisor,     setShowSupervisor]     = useState(() => savedSignIn?.role === "supervisor");
  const [binMap,             setBinMap]             = useState(null);
  const [firstScanTime,      setFirstScanTime]      = useState(null);

  // Bins closed as full: [{ bin, key, label, ids, closedAt }] (roster.js). The
  // bin map only says which bin is open for a team or size; a done row in a
  // closed bin stays in it.
  const [closedBins,         setClosedBins]         = useState([]);
  // The boxes the operator started (Start packing, the owner, 30 Nov 2026): { [box]: { size, openedAt } }. Saved in the session.
  const [boxInfo,            setBoxInfo]            = useState({});
  const [shipWith,           setShipWith]           = useState([]);   // the orders this one ships with (from the order form)
  const [carried,            setCarried]            = useState([]);   // boxes an earlier ship-with order left open, taken by this one: [{ bin, key, label, by, items, orders, from }]
  // Open boxes whose list was printed from the Packing screen: { [bin]: ids of the jerseys in it then }
  // (saved in the session, not sent to the hub). Finish order prints no list for an open box that has
  // not changed since, so the floor never gets a list twice.
  // What the end-of-order printing has printed (the owner, 2 Dec 2026: nothing prints twice because of the order of the
  // buttons): `paper` the boxes whose paperwork printed, `open` each open-items list as it printed, `signoff` the
  // sign-off ticket as it printed. Saved with the order (session, Finish later, pick-up).
  const [printed,            setPrinted]            = useState(NO_PRINTED);
  const [binPrint,           setBinPrint]           = useState(null);    // { status: "printing" | "done" | "error" | "off", text } — the last bin closed or list printed
  // The bin of a roster row, or of a log entry's match (a copy of the row from
  // when it was scanned): the live row decides, so a jersey in a closed bin
  // shows that bin everywhere.
  const rowById        = useMemo(() => new Map(roster.map(r => [r._id, r])), [roster]);
  const binOf          = useCallback(row => binOfRow(binMap, closedBins, row && typeof row === "object" ? rowById.get(row._id) || row : row), [binMap, closedBins, rowById]);
  // The team or size a row is boxed by ("" on an order that is not sorted), for the Not confirmed cards.
  const groupOf        = useCallback(row => {
    if (!binMap || !row) return "";
    const f = binFieldOf(binMap); if (f === "all") return "";
    const v = String(row[f] ?? "").trim();
    return f === "size" ? (v ? shortSize(v) : "No size") : v || "No team";
  }, [binMap]);
  useEffect(() => { journalCtx.current = { boxOf: binOf, groupOf, operator: operatorName }; }, [binOf, groupOf, operatorName]);
  // Every bin with what is in it and the box that many jerseys go in (boxes.js).
  // The box by room and weight (boxmodel.js). The model is the hub's, fitted
  // to every "which box did it go in" answer from every station; the last one
  // seen is kept on this PC for when the hub is away.
  const [boxModel, setBoxModel] = useState(() => { try { const m = JSON.parse(localStorage.getItem("jerseyqc.boxmodel") || "null"); return m?.units && m?.caps ? { ...BOX_PRIOR, ...m } : BOX_PRIOR; } catch { return BOX_PRIOR; } });
  // No box size is suggested anywhere until the hub says the model has been right on 95% of the
  // answers given with nothing suggested (`accuracy.ready`, boxAccuracy in boxmodel.js; the owner,
  // 30 Nov 2026: the operator took the suggested medium and the floor used a large). Not kept on
  // this PC: with the hub away, nothing is suggested.
  const [boxReady, setBoxReady] = useState(false);
  // Fetched from the hub at sign-in and at every order start.
  useEffect(() => {
    if (!signedIn) return;
    hub.boxModel().then(r => {
      setBoxReady(r?.accuracy?.ready === true);
      if (r?.model?.units && r.model.caps) { setBoxModel({ ...BOX_PRIOR, ...r.model }); try { localStorage.setItem("jerseyqc.boxmodel", JSON.stringify(r.model)); } catch { /* private window */ } }
    }).catch(() => {});
  }, [signedIn, sessionStarted]);
  // The weight is the operator's call until a scale is connected to the station
  // (owner, 11 Nov 2026): with `boxWeights` off there is no cap, no lb and no warning.
  // With the learnt weights switched on in the admin panel (the weight regression, 30 Nov 2026) the cap applies as if switched on here.
  const boxCap     = settings.boxWeights || boxModel.weightsLearnt ? Number(settings.boxWeightCap) || BOX_PRIOR.weightCap : 0;
  // How the order is made, for the box model: the jersey type, else the order's construction (a Sublimation build, from
  // the order form or a Z / ZH style; packing audit, 3 Dec 2026: a blank type counted a sublimated order as stitched),
  // else unknown (counted as stitched, the heavier guess, and its weights not taught to the hub).
  const packConstruction = jerseyTypeOf(jerseyType)?.construction || (typesOf(construction).includes("sublimation") ? "sublimated" : typesOf(construction).length ? "stitched" : "");
  const stitched   = packConstruction !== "sublimated";
  // Measuring jerseys with the camera (trial, 11 Dec 2026; Settings → Measuring jerseys, off by default): MeasureOverlay
  // draws the lines and hands every good measure to `onMeasure`. It pauses while a scan reads and a result is up, so the
  // last measure is the jersey on the table; when that jersey passes, its measure goes to the hub with the roster's size,
  // once (the measure is used up, so the next jersey never gets it). The empty table is kept on this PC (loadTable).
  const measureBgRef = useRef(null), lastMeasureRef = useRef(null), measureOnRef = useRef(false), measureSentRef = useRef(null);
  // The admin panel's switch (11 Dec 2026, the owner: off for now, on in testing when they can): the trial works only while
  // the floor config has `trials.measure` on; the station's own tick (Settings) comes second.
  const [measureAllowed, setMeasureAllowed] = useState(() => cachedFloorConfig()?.trials?.measure === true);
  useEffect(() => { const on = e => setMeasureAllowed(e.detail?.trials?.measure === true); window.addEventListener("jqc-floorconfig", on); return () => window.removeEventListener("jqc-floorconfig", on); }, []);
  const measureOn = measureAllowed && !!settings.measure;
  useEffect(() => { measureOnRef.current = measureOn; }, [measureOn]);
  useEffect(() => { loadTable().then(f => { if (f && !measureBgRef.current) measureBgRef.current = f; }); }, []);
  const onMeasure = useCallback(m => { lastMeasureRef.current = m; }, []);
  // Settings → Measuring jerseys' two buttons: they read the camera behind the Settings panel.
  const measureTools = useMemo(() => ({
    allowed: measureAllowed,
    learn: () => { const f = learnTable(videoRef.current); if (!f) return { ok: false, why: "The camera has no picture: turn the camera on first" }; measureBgRef.current = f; return { ok: true }; },
    calibrate: () => calibrateCamera(videoRef.current),
  }), [measureAllowed]);
  useEffect(() => {
    const e = lastConfirmed;
    if (!e || !measureOn || measureSentRef.current === e.id) return;
    measureSentRef.current = e.id;
    const m = lastMeasureRef.current; lastMeasureRef.current = null;
    if (!m || Date.now() - m.at > 120000 || !String(e.match?.size ?? "").trim()) return;
    hub.measure({ size: e.match.size, stitched, widthIn: m.widthIn, lengthIn: m.lengthIn, areaIn2: m.areaIn2, station: stationId(), order: String(orderNumber || "") }).catch(() => {});
  }, [lastConfirmed, measureOn, stitched, orderNumber]);
  const boxOf      = useCallback(rows => predictBox(binCounts(rows, stitched), { ...boxModel, weightCap: boxCap || Infinity }), [boxModel, boxCap, stitched]);
  // A carried box (left open by an earlier ship-with order) holds that order's jerseys too.
  const carriedState = carried;
  const carriedIn  = useCallback(bin => carried.filter(c => c.bin === bin).flatMap(c => (c.items || []).map(x => ({ ...x, scanned: "pass", carried: true }))), [carried]);
  // The order's flags (a pack's `flags`), and the extras and duplicates put in a box by hand (floor note 11, 7 Dec 2026).
  const packFlags  = useMemo(() => log.filter(l => l.status === S_FLAGGED), [log]);
  const extrasInBox = useCallback(bin => extrasIn(packFlags, binMap, closedBins, bin), [packFlags, binMap, closedBins]);
  const inBox      = useCallback(bin => [...binContents(roster, binMap, closedBins, bin), ...carriedIn(bin), ...extrasInBox(bin)], [roster, binMap, closedBins, carriedIn, extrasInBox]);
  // (The orders in a box, for its packing list, "264247 (12) + 264248 (8)", come from printjobs.js ordersInBox.)
  // A box size is suggested for this box: the model is trusted, and this is not one of the boxes still
  // asked blind (one in five, blindBox in boxmodel.js) so the score keeps being checked.
  const suggestFor = useCallback(bin => boxReady && !blindBox(orderNumber, bin), [boxReady, orderNumber]);
  // How full an open box is (the fill bar, the owner, 30 Nov 2026): by room, the jerseys' room against what the box size
  // the operator chose holds (a carried box with no size: a large one); by weight, once weights are on (Settings or the
  // learnt weights), the empty box and the jerseys against the cap. `frac` is the fuller of the two, `by` which one.
  const fillOf     = useCallback((rows, sizeId) => {
    const counts = binCounts(rows, stitched), k = BOXES.findIndex(x => x.id === sizeId), caps = boxModel.caps || BOX_PRIOR.caps;
    const room = loadOf(counts, boxModel) / (sizeId === "bag" ? BAG_UNITS : caps[k >= 0 ? k : caps.length - 1] || 1);   // a bag holds BAG_UNITS
    const lb = boxCap ? (Number(boxModel.tares?.[sizeId]) || 0) + weightOf(counts, boxModel) : 0;
    const wt = boxCap ? lb / boxCap : 0;
    return { frac: Math.max(room, wt), by: wt > room ? "weight" : "room", room, lb };
  }, [stitched, boxModel, boxCap]);
  // Weight-led boxes (floor notes of 7 Dec 2026, the owner's answers of 8 Dec 2026): a box's weight says how many garments
  // are in it (piecesFromWeight in boxmodel.js), once the learnt weights are switched on in the admin panel and the fit is
  // ready (`weighOn`, estimateOn). Until then a weighing is kept and sent, to learn from, and no estimate is shown.
  const weighOn    = estimateOn(boxModel);
  const weighEst   = useCallback((rows, sizeId, lb) => (weighOn && rows.length ? piecesFromWeight(lb, binCounts(rows, stitched), sizeId, boxModel) : null), [weighOn, stitched, boxModel]);
  // A garment's size in a box or on the table (its team on an order sorted by size): { id, label }, the team in front when
  // `withKey` (a box holding several teams). Extras and duplicates go by size under their own id (note 11).
  const partOf = useCallback((r, withKey = false) => {
    if (!binMap) return { id: "", label: "" };
    const pf = partFieldOf(binMap), k = keyOfRow(binMap, r), sub = subKeyOfRow(binMap, r);
    const own = pf === "size" ? shortSize(String(r.size ?? "").trim()) || "No size" : String(r.team ?? "").trim() || "No team";
    const key = groupEntries(roster, binMap).find(g => g.key === k)?.label || k;
    const blankOwn = /^No (team|size)$/.test(own);   // nothing to name the part by (an unrostered order has no teams): the key alone
    return { id: `${k}|${sub}`, label: blankOwn && binFieldOf(binMap) !== "all" ? key : withKey && binFieldOf(binMap) !== "all" ? `${key} ${own}` : own };
  }, [binMap, roster]);
  // Every open box (floor notes 6-13, 7 Dec 2026): what is in it by size (`sizes`: [{ id, label, ids, extras, n }], each with
  // Put in and Take out), its garments (roster rows, a flagged one put in anyway too, and the extras as rows).
  const openBins   = useMemo(() => binEntries(roster, binMap).map(e => { const rows = inBox(e.bin), b = boxOf(rows), show = suggestFor(e.bin), size = boxInfo[e.bin]?.size || "", from = [...new Set(carried.filter(c => c.bin === e.bin).map(c => c.from))];
    const keys = e.keys || [];
    const own = binContents(roster, binMap, closedBins, e.bin), keyOf = Object.fromEntries(own.map(r => [r._id, keyOfRow(binMap, r)]));
    const extras = packFlags.filter(l => isExtraEntry(l) && String(extraBox(l, binMap, closedBins)) === String(e.bin));
    const keyLabels = Object.fromEntries(groupEntries(roster, binMap).filter(g => keys.includes(g.key)).map(g => [g.key, g.label]));
    const many = new Set(own.map(r => keyOfRow(binMap, r))).size > 1;
    const sizes = new Map();
    for (const r of [...own].sort((x, y) => numOf(x) - numOf(y))) {
      const p = partOf(r, many), s = sizes.get(p.id) || { id: p.id, label: p.label, ids: [], extras: [], flagged: 0, n: 0 };
      s.ids.push(r._id); s.n++; if (r.scanned === "flag") s.flagged++; sizes.set(p.id, s);
    }
    for (const l of extras) {
      const sz = shortSize(String(l.match?.size ?? "").trim()) || "No size", id = `x|${sz.toLowerCase()}`;
      const s = sizes.get(id) || { id, label: `${extraKind(l) === "dup" ? "Duplicate" : "Extra"} ${sz}`, ids: [], extras: [], flagged: 0, n: 0, sz };
      s.extras.push(l.id); s.n++; sizes.set(id, s);
    }
    const bySz = [...sizes.values()].sort((x, y) => (x.id.startsWith("x|") ? 1 : 0) - (y.id.startsWith("x|") ? 1 : 0) || bySize(x.sz || x.label.split(" ").pop(), y.sz || y.label.split(" ").pop()) || x.label.localeCompare(y.label));
    const garments = [...own, ...extras.map(extraRow)];
    // `box`: the box the operator took (Start packing), else the model's pick once it is trusted; `modelBox`: what the model
    // would pick (packing audit, 3 Dec 2026: the record mixed the two under "box" and "boxId", and the Excel showed nothing).
    return { ...e, label: boxNameWithCarried(e.label === "Empty box" && extras.length ? "Extras & duplicates" : e.label, carried.filter(c => c.bin === e.bin)), garments, keys, keyOf, keyLabels, sizes: bySz, count: rows.length, box: BOX_CHOICES.find(c => c.id === size)?.label || (show ? b?.label || "" : ""), modelBox: b?.label || "", openedAt: boxInfo[e.bin]?.openedAt || null, weighed: boxInfo[e.bin]?.weighed || null, boxId: b?.id || "", suggestId: show ? b?.id || "" : "", size, fill: fillOf(rows, size), weight: b?.weight || 0, heavy: b?.heavy || 0, room: b?.room ?? 0, by: b?.by || "", open: true, from, carriedCount: carriedIn(e.bin).length, carriedRows: carriedIn(e.bin), ref: boxInfo[e.bin]?.ref || "" }; }), [roster, binMap, closedBins, inBox, boxOf, carried, carriedIn, suggestFor, boxInfo, fillOf, packFlags, partOf]);
  // `box` is what is shown: the size the operator said at Box full, else the model's only when it is trusted (boxReady).
  // A box carried in from a ship-with order counts and is named with that order's garments in it (9 Dec 2026: "40 garments"
  // for a box of 50, named "A-L" with goalie jerseys in it).
  const closedList = useMemo(() => closedBins.map(c => { const rows = [...binContents(roster, binMap, closedBins, c.bin), ...carriedIn(c.bin)], b = boxOf(rows); return { bin: c.bin, label: boxNameWithCarried(c.label, carried.filter(x => x.bin === c.bin)), count: rows.length, box: c.box || "", modelBox: b?.label || "", openedAt: c.openedAt || null, size: c.size || "", weighed: Number.isFinite(c.weight) ? c.weight : null, weight: b?.weight || 0, open: false, closedAt: c.closedAt,
    counted: Number.isInteger(c.counted) ? c.counted : null, countOff: !!c.countOff, byWeight: Number.isInteger(c.byWeight) ? c.byWeight : null, left: (c.left || []).map(id => roster.find(r => r._id === id)).filter(Boolean) }; }), [roster, binMap, closedBins, boxOf, carried, carriedIn]);
  const heavyBin   = openBins.find(b => b.heavy >= 0.95) || null;   // an open bin at the weight limit
  // What each open box lacks before it is sealed (roster.js): for the Packing and Finish screens.
  const shortList  = useMemo(() => shortages(roster, binMap, closedBins), [roster, binMap, closedBins]);
  const shortByBox = useMemo(() => Object.fromEntries(shortList.map(x => [x.bin, x])), [shortList]);
  const flaggedRows = useMemo(() => roster.filter(r => r.scanned === "flag"), [roster]);   // what is in the DAMAGED box
  // The orders this one ships with (note 25, 8 Dec 2026): their packing from the hub while the Packing screen is up, every
  // 20 s. An order the hub has no record or roster of is "not in Jersey QC"; no answer at all says so.
  // The order's shipment on the hub (src/lib/shipments.js; Arshil, 16 Dec 2026, step 2). `shipMode`: this order numbers and
  // shares its boxes through the shipment (every order started since; one saved before keeps its own numbering to its end).
  // `shipCard`: the shipment as the hub last said (orders, boxes, where each box is); null while the hub has not answered,
  // and then the order works as before. `peek`: boxes held at another station (or let go) shown here in full, to put in
  // or close. `shipNote`: what another station did to a box of this order ("Box 4 was closed at Station 1").
  const [shipMode, setShipMode] = useState(false);
  const [shipCard, setShipCard] = useState(null);
  const [peek, setPeek] = useState([]);
  const [shipNote, setShipNote] = useState("");
  const [packDoneFirst, setPackDoneFirst] = useState("");
  const [shipComplete, setShipComplete] = useState(null);   // the shipment completed here: { plan, status, text, labels }   // Packing opened from Finish order to close this box first
  const shipOn = shipMode && !!shipCard;
  const me = stationId();   // this station, as the shipment's boxes name where they are
  const completeShipmentRef = useRef(() => {});
  const claiming = useRef(new Set());   // shipments whose labels this station is claiming right now   // completeShipment, for what is defined before it (removeEmptyBox)
  // An order of a shipment: its boxes' "Box N of Y" print when the whole shipment is complete (completeShipment, step 3),
  // once, at the station that completed it; Finish order's own groups print no outside labels (16 Dec 2026).
  const faceHeld = shipOn;
  const [shipInfo, setShipInfo] = useState([]);
  const [shipTick, setShipTick] = useState(0);   // a ship-with order saved as packed outside Jersey QC from Packing: ask again now
  // Asked as soon as an order with ship-with orders is open too (15 Dec 2026), so its new boxes are numbered after theirs.
  useEffect(() => {
    if (!shipWith.length || (!showPacking && !orderNumber)) { setShipInfo([]); return; }
    let on = true;
    const load = async () => {
      const rosters = await hub.rosters().then(r => r.rosters || []).catch(() => []);
      const infos = await Promise.all(shipWith.map(n => hub.orders(n)
        .then(r => shipWithInfo(n, { records: r.orders || [], rosters }))
        .catch(() => ({ ...shipWithInfo(n, { rosters }), state: "unknown" }))));
      if (on) setShipInfo(infos);
    };
    load(); const t = setInterval(load, showPacking ? 20000 : 60000);
    return () => { on = false; clearInterval(t); };
  }, [showPacking, shipWith, shipTick, orderNumber]);
  // One numbering for the shipment (the user, 15 Dec 2026): this order's new boxes go on after the boxes the orders it
  // ships with have (a box taken from one keeps its number). No ship-with order: from 1, as before.
  // An order in shipment mode takes every number from the shipment (16 Dec 2026, step 6): no base of its own.
  useEffect(() => { setBinBase(!shipMode && shipWith.length ? shipInfo.reduce((t, i) => t + (Number(i?.boxes) || 0), 0) : 0); }, [shipWith, shipInfo, shipMode]);
  const shipPanel = useMemo(() => {
    const infos = shipWith.map(n => shipInfo.find(i => i.order === String(n)) || { order: String(n), inJqc: false, state: "loading", boxes: 0 });
    const own = packBoxes({ roster, binMap, closedBins, carried, flags: [] }).filter(b => b.count > 0).length;
    return { infos, own, total: shipBoxTotal(own, infos, carried, orderNumber) };
  }, [shipWith, shipInfo, roster, binMap, closedBins, carried, orderNumber]);
  // Box X of Y across the shipment (floor note 30, 8 Dec 2026): when the outside labels print (every box of the order closed),
  // the ship-with orders' boxes are asked of the hub then (shipwith.js shipPlace: { before, others }); no answer in 5 s, what
  // the Packing screen last had. No ship-with order: { before: 0, others: 0 }. `shipNums` keeps the answer for Finish's
  // printing (finishGroupsOf), which is not async.
  const shipNums = useRef(null);
  const shipInfos = useRef(null);   // the ship-with orders as Finish last asked the hub (shipWithInfo each): what STILL TO COME lists
  const shipNumbers = useCallback(async () => {
    if (!shipWith.length) return { before: 0, others: 0 };
    const cached = n => shipInfo.find(i => i.order === String(n)) || null;
    const ask = (async () => {
      const rosters = await hub.rosters().then(r => r.rosters || []).catch(() => []);
      return Promise.all(shipWith.map(n => hub.orders(n).then(r => shipWithInfo(n, { records: r.orders || [], rosters })).catch(() => cached(n) || shipWithInfo(n, { rosters }))));
    })();
    const infos = await Promise.race([ask, new Promise(ok => setTimeout(() => ok(null), 5000))]).catch(() => null)
      || shipWith.map(n => cached(n) || shipWithInfo(n));
    shipInfos.current = infos;
    return shipPlace(infos, carried, orderNumber);
  }, [shipWith, shipInfo, carried, orderNumber]);
  // The reason of each row's newest flag, for the open box's Damaged line.
  const flagReasons = useMemo(() => { const m = {}; for (const l of log) if (l.status === S_FLAGGED && l.match?._id !== undefined && m[l.match._id] === undefined) m[l.match._id] = l.reason || ""; return m; }, [log]);
  // What the matcher sees. A flagged garment is still out from its first flag (the co-op, 26 Nov
  // 2026; before, only on an order picked up again), so a garment back from repair is open again.
  // On an order picked up again it can go green (the owner, 19 Nov 2026); on an order that was
  // not parked it is `live`: offered on the list only, last and a tap only (tapOnly, holdBack),
  // because the garment just flagged is usually still under the camera and the pedal must
  // never pass it (code review H3). A missing garment that turns up is always open to the
  // matcher. Both carry `cameBack`, so the green and the list say so.
  const scanRoster = useMemo(() => {
    const why = id => String(log.find(l => l.status === S_FLAGGED && l.match?._id === id && !l.resolution)?.reason || "").replace(/ — found after it passed$/, "");
    return roster.map(r => (r.scanned === "flag" ? { ...r, scanned: false, cameBack: { was: "flag", reason: why(r._id), ...(pickedUp ? {} : { live: true }) } }
      : r.scanned === "missing" || r.scanned === "short" ? { ...r, cameBack: { was: "missing" } } : r));
  }, [roster, pickedUp, log]);
  // The three lists behind the "Missing · Duplicate · Flagged" button. A duplicate is a flag
  // whose reason says so; flagged is every roster row out for a flag (its newest reason) and
  // every open flag with no row (not on the roster, no size tag), duplicates apart.
  const issues = useMemo(() => {
    const open = log.filter(l => l.status === S_FLAGGED && !l.resolution);
    const isDup = l => /^duplicate/i.test(String(l.reason || ""));
    const dups = open.filter(isDup);
    const reasonOf = id => log.find(l => l.status === S_FLAGGED && l.match?._id === id)?.reason || "";
    const flagged = [
      ...flaggedRows.map(r => ({ key: "r" + r._id, jersey: r, reason: String(reasonOf(r._id)).replace(/ — found after it passed$/, "") })),
      ...open.filter(l => !isDup(l) && l.match && l.match._id === undefined).map(l => ({ key: "e" + l.id, jersey: l.match, reason: String(l.reason || "").replace(/ — operator typed.*$/, "") })),
    ];
    return { missing: roster.filter(r => r.scanned === "missing" || r.scanned === "short"), dups, flagged };
  }, [log, roster, flaggedRows]);
  const binSummary = useMemo(() => [...closedList, ...openBins].sort((a, b) => binOrder(a.bin, b.bin)), [closedList, openBins]);
  // Every team or size of the order, for the Team labels screen and Start packing (the owner, 30 Nov 2026): its
  // box (null: none yet), what of it has passed with no box ("on the table") and what is still to scan. The
  // model's guess of how many boxes is gone with the boxes started by the operator.
  const everFlagged = useMemo(() => new Set(log.filter(l => l.status === S_FLAGGED && l.match?._id !== undefined).map(l => l.match._id)), [log]);
  // Every team or size of the order with what of it is where (floor notes 3, 6-10, 13, 7 Dec 2026): `parts` its sizes (teams,
  // on an order sorted by size) with the garments on the table (`ids`, by number: Put in takes the lowest first), `counts`
  // (total · in boxes · on the table · to scan), `flaggedOut` its flagged garments in no box (note 10: never in a box by
  // themselves; "Put it in anyway"), `sealed` / `repaired` (back from repair after its box was sealed).
  const teamPlan   = useMemo(() => groupEntries(roster, binMap).map(g => {
    const mine = roster.filter(r => keyOfRow(binMap, r) === g.key);
    const prev = g.bin === null ? [] : carried.filter(c => c.bin === g.bin);
    const onTableRow = r => inBin(r) && binOfRow(binMap, closedBins, r) === null;
    const parts = subsOf(roster, binMap, g.key).map(s => {
      const table = s.rows.filter(onTableRow).sort((x, y) => numOf(x) - numOf(y));
      // A box of its own (note 7 of 7 Dec 2026): what of this size is on the table and still to come fills a medium or a
      // large box by itself, by the room and weight of its garment type (ownBox). Only with the weight estimate on.
      const ahead = [...table, ...s.rows.filter(r => !r.scanned)];
      const own = weighOn ? ownBox(binCounts(ahead, stitched), { ...boxModel, weightCap: boxCap || Infinity }) : null;
      return { sub: s.sub, id: `${g.key}|${s.sub}`, label: s.label, bin: boxOfPart(binMap, g.key, s.sub), ids: table.map(r => r._id), rows: table, onTable: table.length, toScan: s.rows.filter(r => !r.scanned).length, counts: packCounts(s.rows, binMap, closedBins), own,
        // Flagged and missing of this team and size (UAT, 14 Dec 2026): shown on Start a box, so the box is packed knowing what is short.
        flagged: s.rows.filter(r => r.scanned === "flag").length, missing: s.rows.filter(r => r.scanned === "missing" || r.scanned === "short").length };
    });
    const tableParts = parts.filter(p => p.onTable > 0);
    const table = mine.filter(onTableRow);
    const flaggedOut = mine.filter(r => r.scanned === "flag" && binOfRow(binMap, closedBins, r) === null).map(r => ({ row: r, reason: String(flagReasons[r._id] || "").replace(/ — found after it passed$/, "") }));
    // Back from repair after the team's box was sealed (2 Dec 2026): it waits on the table for a new box or a bag.
    const sealed = table.length ? closedBins.filter(c => (Array.isArray(c.keys) && c.keys.length ? c.keys : [c.key]).includes(g.key)).map(c => c.bin) : [];
    const repaired = sealed.length ? table.filter(r => everFlagged.has(r._id)) : [];
    // How the team or size stands (the co-op, 4 Dec 2026: "all scanned" said nothing of how many passed or were flagged).
    const tally = { of: mine.length, passed: mine.filter(r => r.scanned === "pass" || r.scanned === "manual").length, flagged: mine.filter(r => r.scanned === "flag").length, missing: mine.filter(r => r.scanned === "missing" || r.scanned === "short").length };
    return { ...g, parts, tableParts, tally, counts: packCounts(mine, binMap, closedBins), total: parts.reduce((t, p) => t + p.toScan, 0), onTable: table.length, flaggedOut, sealed, repaired, inBoxes: sealed.length ? mine.filter(r => closedBins.some(c => c.ids.includes(r._id))).length : 0,
      boxes: 1, carried: prev.reduce((t, c) => t + (c.items || []).length, 0), from: prev.map(c => c.from).join(", ") };
  }), [roster, binMap, closedBins, carried, everFlagged, flagReasons, weighOn, stitched, boxModel, boxCap]);
  // The extras and duplicates on the table (floor note 11, 7 Dec 2026), by size: [{ size, label, ids (log entry ids),
  // dups (duplicates not standing in for anything), standIns }]. On an order with no roster a duplicate can stand in for
  // a damaged garment of its size (`damaged`: flagged rows of the size no extra stands in for yet).
  const extrasPlan = useMemo(() => {
    const loose = packFlags.filter(l => isExtraEntry(l) && !l.resolution && extraBox(l, binMap, closedBins) === null);
    const taken = new Set(packFlags.filter(l => l.standsFor !== undefined && l.standsFor !== null).map(l => String(l.standsFor)));
    const m = new Map();
    for (const l of loose) {
      const size = shortSize(String(l.match?.size ?? "").trim()) || "No size", k = size.toLowerCase();
      const e = m.get(k) || { size, ids: [], rows: [], dups: [], standIns: 0, damaged: roster.filter(r => r.scanned === "flag" && !taken.has(String(r._id)) && (shortSize(String(r.size ?? "").trim()) || "No size").toLowerCase() === k).map(r => r._id) };
      e.ids.push(l.id); e.rows.push(extraRow(l));   // `rows`: the extra as a garment, for its name on Put in (8 Dec 2026)
      if (l.standsFor !== undefined && l.standsFor !== null) e.standIns++; else if (extraKind(l) === "dup") e.dups.push(l.id);
      m.set(k, e);
    }
    return [...m.values()].sort((a, b) => bySize(a.size, b.size));
  }, [packFlags, binMap, closedBins, roster]);
  // The labels printed when the order starts: one a team or size, where its jerseys wait until a box takes them
  // (a team carried in a ship-with box has its label inside that box already).
  const teamLabels = useMemo(() => teamLabelJobs({ roster, binMap, orderNumber }, { noBoxOnly: true }), [roster, binMap, orderNumber]);
  // The box lists print as a table on a tall roll (boxRoll 2 x 3 in, 2 x 4 in) and as pages of rows on the others
  // (printjobs.js boxListLabels).
  const tallBoxRoll = useMemo(() => isTallTicket(labelDots(settings.boxRoll)), [settings.boxRoll]);
  // `final`: every box is closed (Finish order, or the last Box done of a complete order), so the outside label says "Box X of Y"
  // (before that it says "Box 3" alone: nobody knows Y).
  // `rows`: only these garments of the box (a late garment put in a box that went with a ship-short shipment).
  const listOf     = useCallback((bin, label, final = false, rows = null) => {
    // final: "Box X of Y", Y with the ship-with orders' boxes (note 30): as asked at this print, else as they last printed.
    const ship = final ? shipNums.current || printed.ship || null : null;
    const p = { orderNumber, roster, binMap, closedBins, carried, flags: packFlags, customer: orderCustomer, plan: null, final, ...(ship ? { ship } : {}), ...(printed.shipped ? { shipped: printed.shipped } : {}), ...(packedOnly ? { packedOnly: true } : {}) };   // plan null: "Box 3" alone until Finish
    const b = packBoxes(p).find(x => x.bin === bin) || { bin, label, rows: inBox(bin) };
    return boxListLabels(p, { ...b, label: label ?? b.label, ...(rows ? { rows, count: rows.length } : {}) }, { tall: tallBoxRoll });
  }, [orderNumber, roster, binMap, closedBins, carried, packFlags, orderCustomer, inBox, tallBoxRoll, printed.shipped, printed.ship, packedOnly]);
  const [boxAuto,     setBoxAuto]     = useState(false);   // the box screen is open for a new order on a station with boxAutoPrint on: its labels print by themselves
  const [showPrint,   setShowPrint]   = useState(false);   // the Print menu
  const [showBlanks,  setShowBlanks]  = useState(false);   // the blank-jersey counting screen
  // A list opened from the count screen (its pills, History, Still out, Print) goes back to it when closed
  // (the co-op, 1 Dec 2026: closing it left the roster on screen and the count screen had to be opened again).
  const [boxLabelled, setBoxLabelled] = useState([]);   // the boxes whose label has been printed (saved in the session)
  // The team (or size) labels print by themselves once an order (the owner, 2 Dec 2026: "why is it printing twice? It
  // should only print at the start"): "← Back" on the set-out screen and starting the same order again opened the screen
  // afresh and printed them again. Remembered by the order and its teams until New order; "Print them again" still prints.
  const teamSig = `${orderNumber}|${teamLabels.map(l => l.title).join(",")}`;
  const [teamLabelsDone, setTeamLabelsDone] = useState("");
  const boxesLabelled = useCallback(() => setTeamLabelsDone(teamSig), [teamSig]);

  // No sticker prints on a pass (the owner, 2 Dec 2026: "We don't need jersey tickets").

  // (The next box's label used to print with its first garment; since Start packing (30 Nov 2026) a box's label prints when the operator starts it.)

  // ── The ticket on every flag ──────────────────────────────────────────────
  // The newest log entry, when it is a flag, prints a ticket — black down
  // the left so the packer never boxes it — once
  // (`ticketPrinted`); a resumed order starts with its last entry already
  // counted, so nothing reprints. `ticket` is how the last one went, shown on
  // the GO TO SUPERVISOR screen with a Reprint button. Its own switch in
  // Settings (`flagTickets`).
  const [ticket, setTicket] = useState(null);      // { id, status: "done" | "none" | "error", printer, message }
  const ticketPrinted = useRef(new Set());       // the log ids of the flags sent to the printer
  const heldTickets = useRef(new Set());         // flags whose ticket waits on "where is the damage"
  const printTicket = useCallback(entry => {
    if (!entry) return Promise.resolve();
    // A flag that did not ask where (Others, No size tag, a sorter's…) still draws the order's
    // garment on a tall ticket, not a hockey jersey on a pants order (review, 24 Nov 2026).
    const label = flagLabel({ ...entry, garment: entry.garment || garmentOf(entry.match, orderGarment) }, binMap, { orderNumber, station: stationId(), tag: severityOf(entry.reason).tag });
    return hub.printLabels([label], { kind: "flag", station: stationId() })
      .then(r => setTicket({ id: entry.id, status: "done", printer: r.printer }))
      .catch(e => setTicket({ id: entry.id, status: e.status === 503 ? "none" : "error", message: e.status ? e.message : "could not reach the server" }));
  }, [binMap, orderNumber, orderGarment]);
  // A flag prints what the print rules say for the event "a garment is flagged" (printrules.js): the ticket (locked on) and, when
  // the floor chose it, the DAMAGED box's label with the order's first flag, once. Reprints always go to printTicket.
  const damagedLabelled = useRef(false);
  const printOnFlag = useCallback(entry => {
    const rules = stationPrintRules();
    if (printsOn(rules, "flagTicket", "flag")) printTicket(entry);
    if (!damagedLabelled.current && settings.binLists && printsOn(rules, "damagedBox", "flag")) {   // a box label: the station's box labels switch turns it off like the others
      damagedLabelled.current = true;
      hub.printLabels([damagedBoxLabel({ orderNumber })], { kind: "binticket", station: stationId() }).catch(() => { damagedLabelled.current = false; });
    }
  }, [printTicket, orderNumber, settings.binLists]);
  const newestEntry = log[0];
  const locatingUp = overlay?.mode === "locate";   // "where is the damage" is up: the left panel's ways out are greyed
  // Each new flag in the log prints its tickets once, when flag tickets are on.
  // A flag born resolved (fixed at the station, the owner, 25 Nov 2026) prints none:
  // the garment stays in its box with no ticket.
  useEffect(() => {
    // A flag still being located (where is the damage) waits: it prints when its spots are on it.
    if (!settings.flagTickets || !newestEntry || newestEntry.status !== S_FLAGGED || newestEntry.resolution || newestEntry.locating || ticketPrinted.current.has(newestEntry.id)) return;
    ticketPrinted.current.add(newestEntry.id);
    printOnFlag(newestEntry);
    // No DAMAGED box label on the first flag any more (the owner, 19 Nov 2026): the
    // DAMAGED box is the same box all day. It still prints from the Boxes dialog.
  }, [newestEntry, settings.flagTickets, printOnFlag]);
  // A flag held back while "where is the damage" is up prints when it is let go, wherever it
  // is in the log by then (review round 3, 24 Nov 2026: a Missing or Un-check from the roster
  // put a new log line on top of it and its ticket never printed). The ticket follows the
  // entry, not its place: every `locating` entry is remembered, and printed once when cleared.
  useEffect(() => {
    const held = heldTickets.current;
    for (const l of log) {
      if (!l) continue;
      if (l.locating) { held.add(l.id); continue; }
      if (!held.size || !held.has(l.id)) continue;
      held.delete(l.id);
      if (!settings.flagTickets || l.status !== S_FLAGGED || ticketPrinted.current.has(l.id)) continue;
      ticketPrinted.current.add(l.id);
      printOnFlag(l);
    }
  }, [log, settings.flagTickets, printOnFlag]);
  // A flag whose "where is the damage" screen was left any way but Done or Skip (another
  // button replaced it, a new scan came over it) is let go unmarked, so its ticket prints
  // through the effect above (review, 24 Nov 2026: "exactly one ticket per flag").
  useEffect(() => {
    const keep = overlay?.mode === "locate" ? overlay.entryId : null;
    const stale = log.filter(l => l?.locating && l.id !== keep);
    if (!stale.length) return;
    const ids = new Set(stale.map(l => l.id));
    const put = l => { if (!l || !ids.has(l.id)) return l; const { locating: _locating, ...rest } = l; return { ...rest, spots: [] }; };
    setLog(prev => prev.map(put)); setLastResult(put);
  }, [overlay, log]);
  // The scan journal's safety net: a read still open whose result is no longer on the screen, taken off it by
  // a way the actions do not name (they end it themselves, endJ), ends "replaced". No read leaves unrecorded.
  useEffect(() => {
    const keep = overlay?.scan?.jid;
    if (!journal.some(e => e.ended === null && e.id !== keep)) return;
    setJournal(j => j.reduce((acc, e) => (e.ended === null && e.id !== keep ? endJournal(acc, e.id, "replaced") : acc), j));
  }, [overlay, journal]);
  // What the supervisor screen shows for its entry: how the ticket went, or that it is printing.
  const ticketFor = entryId => !settings.flagTickets || !entryId ? null : ticket?.id === entryId ? ticket : { id: entryId, status: "printing" };
  const reprintTicket = entryId => { const e = log.find(l => l.id === entryId); if (e) { setTicket(null); printTicket(e); } };
  const scannedRows    = roster.filter(r => r.scanned && r.scanned !== false);
  const remaining      = roster.filter(r => !r.scanned).length;
  // Hands-free runs only while it is on in Settings, not paused by the operator,
  // and the order still has jerseys to scan — a finished order must not keep
  // reading the empty table.
  const handsFree      = !!settings.autoScan && !handsFreePaused && remaining > 0;

  const triggerRef = useRef(null);
  const scanBusyRef = useRef(false);   // true from the first moment of a scan until its result is on screen (code review M1; see doRunScan)
  const armRef     = useRef(() => {});   // re-arm hands-free from inside a scan (set once armAutoScan exists)
  const passCount      = roster.filter(r => r.scanned === "pass").length;
  const offRosterList  = log.filter(l => l.status === S_FLAGGED && (l.match?.offRoster || l.match?.noRow) && !l.resolution);
  const offRosterFlags = offRosterList.length;
  // What a picked-up order is still waiting for, grouped (the Still out button and list).
  const stillOut = useMemo(() => { const g = outGroups(outList(roster, log)); return { ...g, total: g.flag.length + g.missing.length + g.extra.length }; }, [roster, log]);   // jerseys that are not on the roster, or flagged with no row (no size tag), have no row to count
  const manualCount    = roster.filter(r => r.scanned === "manual").length;
  const teamNames      = useMemo(() => [...new Set(roster.map(r => r.team).filter(Boolean))], [roster]);
  const canSupervise   = role === "supervisor";
  const sorting        = role === "sorter" || noInspection;   // sorts only: no quick look, no full inspection, no double-check (the owner, 19 Nov 2026); a sort-only order too, whoever signs in (note 23, 8 Dec 2026)
  useEffect(() => { sortingRef.current = sorting; }, [sorting]);
  const stopSignRef = useRef(false);   // the order has the STOP patch (for the scan's callbacks)
  useEffect(() => { stopSignRef.current = stopSign; }, [stopSign]);
  const openCount      = roster.filter(r => r.scanned === "flag" || r.scanned === "missing" || r.scanned === "short").length;
  const rosterComplete = roster.length > 0 && remaining === 0;
  // The roster table: the header pill's status, then the size, team, box and
  // done / to do filters, in the chosen order. A box is the one the jersey is
  // IN (a closed box too), or the open one it will go in.
  const shownRows = useMemo(() => sortRoster(roster.filter(r =>
    (!rosterFilter || r.scanned === rosterFilter)
    && rosterMatches(r, rosterSearch)
    && (!sizeFilter || String(r.size ?? "").trim() === sizeFilter)
    && (!teamFilter || String(r.team ?? "").trim() === teamFilter)
    && (!boxFilter || String(binOf(r) ?? "") === boxFilter)
    && (!doneFilter || (doneFilter === "done" ? (r.scanned === "pass" || r.scanned === "manual") : !r.scanned))),
  rosterSort, binMap, { doneFirst, binOf }), [roster, rosterFilter, rosterSearch, sizeFilter, teamFilter, boxFilter, doneFilter, rosterSort, binMap, doneFirst, binOf]);
  // Rate and time left from working time (src/lib/pace.js): a night with the
  // order left open on screen is not working time, so a resumed order does not
  // come back with an ETA in the thousands.
  const rosterCols     = useMemo(() => displayColumns(roster), [roster]);
  // The same columns as one array for the whole order, so a pass (a new
  // roster array) does not rebuild every row of the table.
  const rosterColsKey  = rosterCols.join("\u0001");
  const rosterColsStable = useMemo(() => (rosterColsKey ? rosterColsKey.split("\u0001") : []), [rosterColsKey]);
  const extraCols      = useMemo(() => extraColumns(roster), [roster]);
  const keyLabel       = formatKey(scanKey);
  const showResume     = !!savedSession && !resumeDecided && !sessionStarted && !canSupervise;

  useEffect(() => { saveSettings(settings); saveOwn(ownRef.current); }, [settings]);
  // The floor's defaults changed (the admin panel; hub.js fetches them when a report's answer
  // carries a new version): taken at once when no order is open, else when it closes, never in
  // the middle of one. What the operator changed here stays.
  const [floorPending, setFloorPending] = useState(() => cachedFloorConfig()?.defaults ?? null);   // the newest fetched, taken once no order is open
  useEffect(() => {
    const on = e => setFloorPending(e.detail?.defaults || {});
    window.addEventListener("jqc-floorconfig", on);
    return () => window.removeEventListener("jqc-floorconfig", on);
  }, []);
  // An order is open while it runs AND while a saved one waits for Resume (Fable's review, H2:
  // the station reports, and so fetches, while the Resume question is up).
  const orderOpen = sessionStarted || (!!savedSession && !resumeDecided);
  useEffect(() => {
    if (!floorPending || orderOpen) return;
    const next = baseSettings(DEFAULT_SETTINGS, floorPending);
    saveFloorInUse(floorPending);
    if (JSON.stringify(next) !== JSON.stringify(baseRef.current)) {
      baseRef.current = next;
      setSettings(effectiveSettings(next, ownRef.current, DEFAULT_SETTINGS));
    }
    setFloorPending(null);
  }, [floorPending, orderOpen]);
  // Light or dark (settings.theme): every screen is built on the colour tokens since phase 8
  // (26 Nov 2026), so the theme is applied everywhere. What stays dark on purpose draws its own
  // colours: the camera picture and what is written on it, and the photo viewer.
  useEffect(() => { applyTheme(settings.theme || "light"); }, [settings.theme]);

  // SheetJS from the CDN, once, for reading Excel rosters and writing the exports.
  useEffect(() => {
    if (window.XLSX) return;
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
    s.onload  = () => setXlsxReady(true);
    s.onerror = () => setError("Excel support could not be downloaded — CSV rosters still work.");
    document.head.appendChild(s);
  }, []);

  useEffect(() => { return () => { streamRef.current?.getTracks().forEach(t => t.stop()); }; }, []);

  // Persist the session after every change; warn before leaving mid-order.
  useEffect(() => {
    if (!sessionStarted) return;
    const s = { sessionStarted, role, roster, rosterFile, orderNumber, orderRun, hubRosterId, operatorName, notes, jerseyType, stopSign, tacking, handTag, garment: orderGarment, customer: orderCustomer, log, journal, binMap, closedBins, shipWith, carried, boxLabelled, boxInfo, printed, firstScanTime, idleSpells, awaySpells, pickedUp, finishedAt, orderRole: orderRole || kindOfRole(role), vigil: vigilRef.current.state(), inspect: inspectRef.current.state(), flags: flagsRef.current, construction, labels: orderLabelState(), ...(noInspection ? { noInspection: true } : {}), ...(rosterEditAt ? { rosterEditAt } : {}), ...(shipMode ? { shipMode: true } : {}), ...(packedOnly ? { packedOnly: true } : {}) };
    savedRef.current = s;   // Sign out saves it once more, with the read on screen ended "signout"
    const saved = saveSession(s);
    const t = setTimeout(() => setSaveOk(prev => (prev === saved ? prev : saved)), 0);   // said in the header when it fails
    return () => clearTimeout(t);
  }, [shipMode, packedOnly, sessionStarted, role, roster, rosterFile, orderNumber, orderRun, hubRosterId, operatorName, notes, jerseyType, stopSign, tacking, handTag, orderGarment, orderCustomer, log, journal, binMap, closedBins, shipWith, carried, boxLabelled, boxInfo, printed, firstScanTime, idleSpells, awaySpells, pickedUp, finishedAt, orderRole, checksLeft, inspect, construction, noInspection, rosterEditAt]);

  // An order with scans in it asks "Leave site?" before the tab closes or reloads; so does one with a
  // result on screen or reads not confirmed (the scan journal, 30 Nov 2026), though nothing is lost:
  // the result comes back under Not confirmed.
  const resultUp = !!overlay && overlay.mode !== "done";   // a result screen is up (the green flash after a pass is not one: it is recorded)
  // A screen still waiting for its answer: not the pass flash, the FLAGGED screen or "where is the damage" (those are recorded).
  const unanswered = !!overlay && !isRecordedScreen(overlay);
  // Whether the order's roster has names and numbers at all: the flag menu's name and number faults
  // for a flag with no row (ScanOverlay `rosterHas`; a row decides by itself).
  const rosterHas = useMemo(() => ({ name: roster.some(r => String(r.name ?? "").trim()), number: roster.some(r => String(r.number ?? "").trim()) }), [roster]);
  // The flag menu's stitched and sublimated faults: the jersey type when set, else what the order's construction says.
  const flagMenuType = useMemo(() => jerseyType || (typesOf(construction).length ? menuKinds(qcInUse(), typesOf(construction)) : ""), [jerseyType, construction]);
  const mustWarn = sessionStarted && (log.length > 0 || resultUp || notConfirmed.length > 0);
  useEffect(() => {
    if (!mustWarn) return;
    const h = e => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [mustWarn]);

  // Report to the hub (if one is running) so a supervisor can see this station —
  // from sign-in on, so a station waiting for its first order is already on the
  // board and can be sent one. Supervisors on their own screen do not report.
  // What this station tells the hub, sent now. The 5-second report below uses it, and so does
  // New order, which waits for it to arrive before it clears the order (code review M16).
  // `over`: fields to send as they are about to be (New order sends the journal with the read on screen ended "neworder").
  // The inspection counts this order runs on (the supervisor's for this order over the floor's, set at its start):
  // reported for the database (run.inspection), 2 Dec 2026.
  const inspectionInUse = () => { const c = inspectRef.current.current(); return { full: c.full, every: c.every, selfCheck: vigilRef.current.checks }; };
  // The supervisor changed this order on the board (note 22, 8 Dec 2026): only what a running order may change comes
  // (rosteredit.js EDIT_WHEN_TAKEN); the garments never change. New inspection counts carry on from where the order is.
  const rosterEditAtRef = useRef(0);
  useEffect(() => { rosterEditAtRef.current = rosterEditAt; }, [rosterEditAt]);
  const applyRosterEdit = useCallback(ed => {
    const f = ed?.fields || {};
    if (f.orderNumber) setOrderNumber(String(f.orderNumber));
    if ("customer" in f) setOrderCustomer(String(f.customer || "").trim());
    if ("shipWith" in f) setShipWith(Array.isArray(f.shipWith) ? f.shipWith.map(String) : []);
    if ("notes" in f) setNotes(String(f.notes || ""));
    if ("stopSign" in f) setStopSign(f.stopSign === true);
    if ("tacking" in f) setTacking(f.tacking === true);
    if ("noInspection" in f) setNoInspection(f.noInspection === true);
    if ("inspection" in f) {
      const c = { ...(cachedFloorConfig()?.inspection || {}), ...(orderCounts(f.inspection) || {}) };
      const st = inspectRef.current.state();
      inspectRef.current.load({ ...st, full: c.full, every: c.every }); syncInspect();
      const was = vigilRef.current.state();
      vigilRef.current = createVigilance({ checks: c.selfCheck, log: m => console.log(m) });
      vigilRef.current.load({ ...was, remaining: Math.min(was.remaining, vigilRef.current.checks), checks: vigilRef.current.checks }); setChecksLeft(vigilRef.current.remaining);
    }
    setRosterEditAt(ed.at || Date.now());
    setRosterNotice({ words: String(ed.words || ""), by: String(ed.by || ""), at: ed.at || Date.now() });
  }, [syncInspect]);
  // Take a waiting box into this running order (fix 1): it becomes one of its open boxes, as a box taken at the start does,
  // without rebuilding anything already packed (addCarriedBox). Its number changes only if this order has that number.
  const takeWaitingBox = useCallback(async w => {
    setBoxNote("");
    let box;
    try { box = (await hub.takeOpenBox(w.id, { station: stationId(), order: orderNumber }))?.box; }
    catch (e) {
      setWaitingBoxes(list => list.filter(x => x.id !== w.id));
      setBoxNote(e?.status === 404 ? `The box from order ${w.from} is gone: another station took it, or it was given up.` : `Could not take the box from order ${w.from}: ${e?.message || "no answer from the server"}. Try again.`);
      return;
    }
    if (!box) return;
    const field = binFieldOf(binMap);
    const keys = new Set(field === "all" ? [ALL_KEY] : roster.map(r => teamKey(r[field]) || BLANK_KEY));
    const used = new Set(mapEntries(binMap || {}).filter(([, b]) => b !== null && b !== undefined).map(([k]) => k));
    const bk = openBoxKeys(box, { field, keys, used, anyBy: true }) || [];
    const { binMap: m, bin } = addCarriedBox(binMap, closedBins, box, bk);
    const entry = { ...box, bin, keys: bk, fromBin: String(box.bin ?? ""), fromRun: Number(box.run) || 0 };   // where it came from: the database joins the two orders' boxes
    setBinMap(m);
    setCarried(prev => [...prev, entry]);
    setShipWith(sw => shipWithFromCarried(sw, [...carried, entry], orderNumber));
    if (box.size) setBoxInfo(prev => ({ ...prev, [bin]: { size: box.size, openedAt: box.at || Date.now() } }));
    setBoxLabelled(prev => (prev.includes(bin) ? prev : [...prev, bin]));
    setWaitingBoxes(list => list.filter(x => x.id !== w.id));
    setBoxNote(`📦 Box ${bin} is the box from order ${box.from}: ${(box.items || []).length} in it${String(box.bin) !== bin ? ` (it was Box ${box.bin} there)` : ""}. Use that box, no new label.`);
  }, [orderNumber, binMap, closedBins, roster, carried]);
  const skipWaitingBox = useCallback(w => { notThisOrder.current.add(w.id); setWaitingBoxes(list => list.filter(x => x.id !== w.id)); }, []);
  const reportNow = useCallback((over = {}) => hub.report(stationId(), snapshotOf({ operatorName, role, orderNumber: sessionStarted ? orderNumber : "", orderRun: sessionStarted ? orderRun : 0, notes, jerseyType, garment: orderGarment, customer: orderCustomer, rosterFile: sessionStarted ? rosterFile : null, roster: sessionStarted ? roster : [], log: sessionStarted ? log : [], journal: sessionStarted ? (over.journal || journal) : [], lastConfirmed: sessionStarted ? lastConfirmed : null, binMap, closedBins: sessionStarted ? closedBins : [], binSummary: sessionStarted ? binSummary : [], idleSpells, awaySpells, finishedAt: sessionStarted ? finishedAt : null, shift: shiftNow(), noInspection: sessionStarted && noInspection, packedOnly: sessionStarted && packedOnly, shipWith: sessionStarted ? shipWith : [], construction: sessionStarted ? construction : null, inspection: sessionStarted ? inspectionInUse() : null, shipped: sessionStarted ? printed.shipped || null : null, ...(sessionStarted ? { carried, ship: printed.ship || null } : {}) })), [packedOnly, printed.shipped, sessionStarted, operatorName, role, orderNumber, orderRun, notes, jerseyType, orderGarment, orderCustomer, rosterFile, roster, log, journal, lastConfirmed, binMap, closedBins, binSummary, idleSpells, awaySpells, finishedAt, construction, noInspection, shipWith, carried, printed.ship]);
  useEffect(() => {
    if (!signedIn || (role === "supervisor" && !sessionStarted)) return;
    const send = () => reportNow({})
      .then(r => {
        setHubOk(true);
        // The supervisor named this order from the board: take the number; the next report confirms it.
        if (sessionStarted && r?.setOrder?.orderNumber && r.setOrder.orderNumber !== orderNumber) { setOrderNumber(r.setOrder.orderNumber); setOrderSetBy(r.setOrder); }
        // The supervisor changed this order on the board (note 22): its new fields, once, and a strip that says what changed.
        const ed = sessionStarted && hubRosterId ? (r?.rosterEdits || []).find(e => e.id === hubRosterId) : null;
        if (ed && ed.at > rosterEditAtRef.current) { rosterEditAtRef.current = ed.at; applyRosterEdit(ed); }
        // Boxes waiting for this order (fix 1): set only when the list changed, so the screen does not redraw every 5 s.
        const wait = sessionStarted ? (r?.waitingBoxes || []).filter(w => !notThisOrder.current.has(w.id) && !(shipMode && w.inShipment)) : [];   // the shipment's own boxes show on Packing, not here (16 Dec 2026)
        setWaitingBoxes(prev => (prev.map(w => `${w.id}:${w.count}`).join() === wait.map(w => `${w.id}:${w.count}`).join() ? prev : wait));
      })
      .catch(() => setHubOk(false));
    send();
    const t = setInterval(send, 5000);
    return () => clearInterval(t);
  }, [signedIn, sessionStarted, role, orderNumber, reportNow, hubRosterId, applyRosterEdit, shipMode]);

  // Open the complete modal once every row is accounted for (after at least one scan).
  useEffect(() => {
    if (!(roster.length > 0 && remaining === 0 && firstScanTime)) return;
    const t = setTimeout(() => setShowRosterComplete(true), 0);
    return () => clearTimeout(t);
  }, [remaining, roster.length, firstScanTime]);

  // ── Session lifecycle ─────────────────────────────────────────────────────
  const applyRoster = useCallback((parsed, fileName, { keepLog = false, binBy = "team", carried: boxesIn = [], construction: made = null, inspection: orderInspection = null, handTag: tagged = false } = {}) => {
    rosterVersion.current++;
    setRoster(parsed.map(r => ({ ...r, scanned: false })));
    setRosterFile(fileName);
    if (!keepLog) {
      setLog([]); setJournal([]); setLastResult(null); setLastConfirmed(null); setFirstScanTime(null); setIdleSpells([]); setAwaySpells([]);
      // A new order takes the floor's inspection counts as they are now (the admin panel,
      // phase 7; blank = the app's own 5 / 10 / 5) and its checklist (none saved = CHECKS); the
      // order keeps them to its end, a resume too.
      const counts = { ...(cachedFloorConfig()?.inspection || {}), ...(orderInspection || {}) };   // the supervisor's counts for this order over the floor's
      flagsRef.current = cachedFloorConfig()?.flags || null; setFlagCatalogue(flagsRef.current);
      setOrderLabels(labelStateOf());   // the label set the order starts with (the floor settings were fetched again as it started): kept whole in its session
      // The checks follow how the order is made (construction.js, 2 Dec 2026): with construction
      // settings saved, or a construction set on the order, the order's own; else the floor's list as before.
      const types = typesOf(made);
      const decorated = parsed.some(r => String(r.name ?? "").trim() || String(r.number ?? "").trim());   // names or numbers: Decoration is always checked (272765)
      const base = cachedFloorConfig()?.qc || types.length ? checksForOrder(qcInUse(), types, { decorated }) : cachedFloorConfig()?.checks;
      const checks = tagged ? withHandTag(base, CHECKS) : base;   // Hand tag: a tick on every garment (UAT, 15 Dec 2026)
      inspectRef.current = createInspection({ full: counts.full, every: counts.every, checks, log: m => console.log(m) }); syncInspect();
      const was = vigilRef.current.state();   // a self-check under way carries on into the new order, as before
      vigilRef.current = createVigilance({ checks: counts.selfCheck, log: m => console.log(m) });
      vigilRef.current.load({ ...was, remaining: Math.min(was.remaining, vigilRef.current.checks), checks: vigilRef.current.checks }); setChecksLeft(vigilRef.current.remaining);
    }
    setThumb(null); setOverlay(null); setShowRosterComplete(false); waitPedalRef.current = false; setWaitPedal(false);
    // Every order has a box: one team or size, or an order that is not
    // sorted, starts in Box 1. The box screen shows on every order, as the
    // team labels are printed from it.
    // A box an earlier ship-with order left open is this order's open box for its team or size
    // (it keeps its number); the others number around it.
    const field = binBy === "size" ? "size" : binBy === "team" ? "team" : "all";
    const existing = boxesIn.length ? { ...Object.fromEntries(boxesIn.flatMap(b => (Array.isArray(b.keys) && b.keys.length ? b.keys : [b.key]).map(k => [k, b.bin]))), ...(field === "size" ? { __by: "size" } : field === "all" ? { __by: "all" } : {}) } : {};
    const bins = buildBinMap(parsed, existing, binBy, [], { open: false });   // no box until the operator starts one (Start packing, the owner, 30 Nov 2026)
    setClosedBins([]); setBoxInfo(Object.fromEntries(boxesIn.filter(b => b.size).map(b => [b.bin, { size: b.size, openedAt: b.at || 0 }]))); setBinPrint(null); setPrinted(NO_PRINTED); setBoxLabelled(boxesIn.map(b => b.bin));   // a carried box keeps the size it was started with   // every roster row starts unscanned: no box is closed; a carried box has its label
    setBoxFilter(""); setDoneFilter(""); setRosterSearch("");    // the last order's box is not this order's
    setBinMap(binCount(bins) > 0 ? withBoxes(bins) : null); setShowBinSetup(binCount(bins) > 0); setBoxAuto(settings.boxAutoPrint === true);   // only a station that switched it on prints the labels by itself (the owner, 25 Nov 2026)
  }, [syncInspect, settings.boxAutoPrint]);

  // The order belongs to the station, not to a person: whoever is signed in
  // here now continues it under their own name.
  const resumeSession = useCallback((from = null) => {
    const s = from || savedSession;
    setPickedUp(s.pickedUp || null); setOrderRole(kindOfSession(s));
    // Boxes hold what was put in them (floor notes 6-10, 7 Dec 2026): an order saved before is turned into that form with
    // the same boxes holding the same garments (explicitBins in roster.js).
    const packed = explicitBins(s.roster || [], modernBins(s.binMap || null), s.closedBins || []);
    setRoster(packed.roster); setRosterFile(s.rosterFile || null);
    setShowBlanks(!s.finishedAt && allBlank(s.roster) && blankGroups(s.roster).some(g => g.next));   // a non-rostered order goes back to its count screen
    setOrderNumber(s.orderNumber || ""); setOrderRun(s.orderRun || s.savedAt || 0); setFinishedAt(s.finishedAt || null); setHubRosterId(s.hubRosterId || null); setNotes(s.notes || ""); setJerseyType(s.jerseyType || ""); setConstruction(cleanOrderConstruction(s.construction)); setStopSign(s.stopSign === true); setTacking(s.tacking === true); setHandTag(s.handTag === true);
    setNoInspection(s.noInspection === true); setRosterEditAt(Number(s.rosterEditAt) || 0); setRosterNotice(null);   // notes 22 and 23
    // A flag left on "where is the damage" (the page reloaded there, or the order was parked)
    // is cleared, unmarked: its ticket never printed, so it prints now, once, wherever it is in
    // the log (the held-ticket effect). Every other flag printed when it happened.
    const wasLocating = (s.log || []).filter(l => l?.locating).map(l => l.id);
    const loaded = (s.log || []).map(l => { if (!l?.locating) return l; const { locating: _locating, ...rest } = l; return { ...rest, spots: [] }; });
    heldTickets.current = new Set(wasLocating);
    setJournal(resumeJournal(s.journal, s.savedAt || Date.now()));   // a result that was up when the page went: ended "reload", kept under Not confirmed
    setLog(loaded); setOrderGarment(orderGarmentOf(s.garment)); setOrderCustomer(s.customer || ""); setBinMap(packed.binMap); setClosedBins(s.closedBins || []); setShipWith(s.shipWith || []); setCarried(s.carried || []); setShipMode(s.shipMode === true); setPackedOnly(s.packedOnly === true); setShipCard(null); setPeek([]); setShipNote(""); setBoxLabelled(s.boxLabelled || []); setBoxInfo(s.boxInfo || {}); setPrinted(printedOf(s.printed, s)); setFirstScanTime(s.firstScanTime || null); setIdleSpells(s.idleSpells || []); setAwaySpells(s.awaySpells || []);
    ticketPrinted.current = new Set((s.log || []).filter(l => l && !l.locating).map(l => l.id));   // printed when they happened
    damagedLabelled.current = (s.log || []).some(l => l?.status === S_FLAGGED);   // the DAMAGED box's label went with the first flag, if the floor's rules print it
    vigilRef.current.load(s.vigil); setChecksLeft(vigilRef.current.remaining);
    inspectRef.current.load(s.inspect); syncInspect();
    setOrderLabels(labelsOfSession(s));   // the labels the order began with, also after a reload (none saved: the app's own)
    flagsRef.current = s.flags || null; setFlagCatalogue(flagsRef.current);   // the order's own flags (none saved: the app's own, as before 2 Dec 2026)
    // An order that was finished (Finish order) and not yet cleared by New order comes back
    // on its done screen, so New order or "Back to this order" decides it: without it the
    // station scanned on while the board called the order finished (review of phase 2).
    if (s.finishedAt) setFinished({ status: "none", waiting: !orderComplete(orderSummary({ roster: s.roster || [], binMap: modernBins(s.binMap || null), closedBins: s.closedBins || [], flags: (s.log || []).filter(l => l?.status === S_FLAGGED) }).counts), text: `This order was finished at ${new Date(s.finishedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. Print the box lists again if they are missing, or start a new order.` });
    setSessionStarted(true); setResumeDecided(true);
  }, [savedSession, syncInspect]);

  // One last report of a SAVED order (the one the Resume dialog offers), with its reads as `journal` has them:
  // the hub's ledger then holds how each read ended, so a read open when the page went is never lost with the
  // order (review, 30 Nov 2026). binSummary null: the hub keeps the one it has. At most 10 s.
  const [asideErr, setAsideErr] = useState("");   // the Resume dialog's error line (Set it aside, Start a new order)
  const reportSaved = useCallback((s, journal) => Promise.race([
    hub.report(stationId(), snapshotOf({ operatorName: s.operatorName || operatorName, role, orderNumber: s.orderNumber || "", orderRun: s.orderRun || s.savedAt || 0, notes: s.notes || "", jerseyType: s.jerseyType || "", garment: s.garment || "", customer: s.customer || "",
      rosterFile: s.rosterFile || null, roster: s.roster || [], log: s.log || [], journal, lastConfirmed: null, binMap: s.binMap || null, closedBins: s.closedBins || [], binSummary: null, idleSpells: s.idleSpells || [], awaySpells: s.awaySpells || [], finishedAt: s.finishedAt || null, shipWith: s.shipWith || [], carried: s.carried || [], ship: s.printed?.ship || null })),
    new Promise((_, no) => setTimeout(() => no(new Error("no answer in 10 s")), 10000)),
  ]), [operatorName, role]);
  // Start a new order over a saved one: its reads that were open (on the screen when the page went) end "reload",
  // and if any read is open or not confirmed the order goes to the hub once more first, so the board, the day sheet
  // and the Not confirmed report keep them (review, 30 Nov 2026: clearSession deleted them with no trace). The hub
  // away: said, and a second press discards anyway (a click, never a key).
  const discardTried = useRef(false);
  const discardSession = useCallback(async () => {
    const s = savedSession;
    const journal = Array.isArray(s?.journal) ? s.journal : [];
    if (journal.some(e => e.ended === null) || unsettled(journal).length) {
      try { await reportSaved(s, resumeJournal(journal, s.savedAt || Date.now())); }
      catch (e) {
        if (!discardTried.current) { discardTried.current = true; setAsideErr(`The server did not answer (${e.message}), so it may not have this order's reads that were never passed or flagged. Check the network and try again, or press Start a new order again to discard it anyway.`); return; }
      }
    }
    discardTried.current = false; setAsideErr("");
    clearSession(); setResumeDecided(true);
  }, [savedSession, reportSaved]);
  // The saved order is of the other kind (a sorter's, and an inspector signed in, or the other way
  // round): it goes, whole, to the unfinished orders for its own role, and the station is free.
  // Its reads go to the hub's ledger first, ended "parked" (review, 30 Nov 2026), and the parked copy
  // keeps only the pictures of the reads not confirmed (the others are the log's, trimJournal level 1).
  const setAsideSaved = useCallback(async () => {
    const s = savedSession; if (!s) return;
    const st = stationId(), summary = outOf(s.roster), kind = kindOfSession(s);
    const parkedJournal = endOpen(s.journal || [], "parked");
    const session = { ...s, orderRole: kind, hubRosterId: null, finishedAt: null, journal: trimJournal(parkedJournal, 1) };   // put aside unfinished: not finished
    setAsideErr("");
    if (parkedJournal.length) await reportSaved(s, parkedJournal).catch(() => {});   // the park below says whether the server is there
    try { await hub.parkOrder({ id: s.pickedUp?.hubId || undefined, station: st, order: s.orderNumber, run: s.orderRun || s.savedAt || 0, operator: s.operatorName || "", jerseyType: s.jerseyType || "", kind: kind === "sorter" ? "sorter" : "", ...summary, out: outList(s.roster, s.log), session }); }
    catch (e) { setAsideErr(`It could NOT be saved on the server (${e.message}). Nothing was lost: try again, or sign out.`); return; }   // kept here until the server has it
    if (s.hubRosterId) hub.removeRoster(s.hubRosterId).catch(() => {});
    clearSession(); setResumeDecided(true);
  }, [savedSession, reportSaved]);

  // Clears the order; the operator stays signed in and goes straight to order setup.
  // The camera pane unmounts with the roster, so the stream must be released too.
  const resetOrder = useCallback(() => {
    clearSession(); setOrderLabels(null); damagedLabelled.current = false;
    streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null;   // stopCamera is declared below
    gateRef.current.disarm(); setArmed(false); setCameraOn(false);
    rosterVersion.current++;
    setSessionStarted(false); setResumeDecided(true); setPickedUp(null); setOrderRole("");
    setRoster([]); setRosterFile(null); setOrderNumber(""); setOrderRun(0); setFinishedAt(null); setHubRosterId(null); setNotes(""); setStopSign(false); setOrderGarment(DEFAULT_ORDER_GARMENT); setOrderCustomer(""); setLog([]); setJournal([]); setShowNotConfirmed(false); setShowFinishCheck(false); setMissingAsk(null); setBinMap(null); setClosedBins([]); setBoxInfo({}); setShipWith([]); setCarried([]); setShipMode(false); setPackedOnly(false); setShipCard(null); setPeek([]); setShipNote(""); setShipComplete(null); keptOpen.current = new Set(); shipNums.current = null; shipInfos.current = null; setBoxLabelled([]); setPrinted(NO_PRINTED); setBinPrint(null); setShowPacking(false); setFirstScanTime(null); setIdleSpells([]); setAwaySpells([]); setNewRosters([]); setOrderSetBy(null); setHandsFreePaused(false); setNoInspection(false); setRosterEditAt(0); setRosterNotice(null); setWaitingBoxes([]); setBoxNote(""); notThisOrder.current = new Set();
    setLastResult(null); setLastConfirmed(null); setOverlay(null); setThumb(null); setShowRosterComplete(false); setRetried(null);
    // the Packing screen, opened on the done screen, must not come back over the next order (review, 24 Nov 2026; setShowPacking above)
    waitPedalRef.current = false; setWaitPedal(false);
  }, []);
  // "← Back" on the set-out screen as the order starts (the owner, 1 Dec 2026): the order is undone before anything
  // happened in it and the order form comes back filled in as it was (`lastSetup`, kept in memory only: after a reload
  // the form starts empty). The order the supervisor sent is released (another station may take it again), and any box
  // borrowed from an order this one ships with is given back to the server as it was. Only while nothing has been
  // scanned, marked or packed (`canBackToSetup`).
  const lastSetup = useRef(null);
  const startingOrder = useRef(false);   // an order is being started (the floor settings are fetched again first): a second tap waits
  const [setupInitial, setSetupInitial] = useState(null);
  const canBackToSetup = log.length === 0 && journal.length === 0 && roster.every(r => !r.scanned) && closedBins.length === 0;
  const backToSetup = useCallback(() => {
    if (!canBackToSetup) return;
    if (hubRosterId) hub.releaseRoster(hubRosterId).catch(() => {});
    carried.forEach(b => { if (b.id) hub.giveBackOpenBox(b.id, { station: stationId(), order: orderNumber, items: b.items || [] }).catch(() => {}); });
    setSetupInitial(lastSetup.current);
    setShowBinSetup(false); setBoxAuto(false);
    resetOrder();
  }, [canBackToSetup, hubRosterId, carried, orderNumber, resetOrder]);

  // Finish order: the confirm screen, then back to waiting for an order.
  // ── Bins: full, closed, listed ─────────────────────────────────────────────
  // The 2 x 1 in roll takes at most 100 labels a request: send them in turn,
  // cut between lists only, so the hub can re-page a whole list for a tall roll (listChunks).
  const printOnTicketRoll = useCallback((labels, kind) => {
    const chunks = kind === "binlist" ? listChunks(labels, 100) : Array.from({ length: Math.ceil(labels.length / 100) }, (_, i) => labels.slice(i * 100, i * 100 + 100));
    if (!chunks.length) return Promise.reject(new Error("nothing to print"));
    // → { printer, count }: `count` is the hub's, the labels that really came out
    // (on a tall roll a list prints on fewer labels than were sent).
    return chunks.reduce((p, c) => p.then(t => hub.printLabels(c, { kind, station: stationId() }).then(r => ({ ...r, count: t.count + (Number.isFinite(r?.count) ? r.count : c.length) }))), Promise.resolve({ count: 0 }));
  }, []);
  // The order as printjobs.js takes it, right now (the Print menu's `printPack` is the same with more).
  const packNow = useMemo(() => ({ orderNumber, roster, binMap, closedBins, flags: log.filter(l => l.status === S_FLAGGED) }), [orderNumber, roster, binMap, closedBins, log]);
  // ── Printing at the end of an order (the owner, 2 Dec 2026) ──────────────────────
  // "No labels of the packing list, box detail summary and box number with order (customer and weight) should be
  // printed until the order is 100% complete with all the damages and missing sorted out. It must print what's
  // damaged, missing, duplicate and extra so we know what to do." And: "the app should not print twice because of a
  // sequence of buttons, that's just wasting labels; the operator can print again if they need."
  //   complete      every roster garment passed and in a box (orderComplete, packing.js)
  //   paperwork     a box's packing list (inside) and its two outside labels: Finish order on a
  //                 complete order prints them for every box with garments, once (`printed.paper`)
  //   open items    MISSING, DAMAGED, EXTRAS & DUPLICATES, the company's (for the order form): Finish order on an
  //                 order that is not complete, and "Print open items"; each list prints again only when it changed
  //                 (`printed.open`, the list's labels as one string)
  //   sign-off      the ticket with the Operator and Supervisor lines, for the order form: last at Finish order,
  //                 again only when what it says changed (`printed.signoff`)
  // `printed` is saved with the order (session, Finish later, pick-up), so a reload or a second Finish prints nothing
  // it printed before. The explicit reprints (Print again, Print the lists again, the Print menu) always print.
  const summaryNow = useMemo(() => orderSummary(packNow), [packNow]);
  const complete = useMemo(() => orderComplete(summaryNow.counts), [summaryNow]);
  const openItems = useMemo(() => (settings.binLists ? openItemsParts(packNow) : []), [packNow, settings.binLists]);
  // How many labels come out, as the hub counts them on the roll chosen in Settings (a tall roll holds ten lines a label).
  const countOnRoll = useCallback(labels => (settings.boxRoll ? printJobSafe(labels, labelDots(settings.boxRoll), "binlist", stationLabelSet()).count : labels.length), [settings.boxRoll]);
  const openLabelCount = useMemo(() => countOnRoll(openItems.flatMap(p => p.labels)), [openItems, countOnRoll]);
  // The sign-off ticket as it reads now; `sig` leaves out the date and time, which are stamped when it prints.
  const signoffNow = useMemo(() => {
    const labels = signoffJobs({ ...packNow, carried, customer: orderCustomer, final: true }, { station: stationLabel(stationId()), operator: operatorName });
    return { labels, sig: labelSig(labels) };
  }, [packNow, carried, orderCustomer, operatorName]);
  // What Finish order prints, as groups printed one after another, each recorded as soon as it is out (`done`): a
  // printer that stops halfway leaves the groups already out recorded, so trying again prints only the rest.
  // `again` (the done screen's "Print the lists again"): everything, printed before or not. `kept`: the boxes left open
  // for a ship-with order (their paperwork prints with the order that closes them).
  const finishGroupsOf = useCallback((again = false, kept = new Set()) => {
    if (!settings.binLists) return [];
    const groups = [], rules = stationPrintRules();   // the print rules (printrules.js): which labels Finish order prints by itself; the rest wait for a request
    if (complete) {
      const shipped = printed.shipped || null;
      const p = { orderNumber, roster, binMap, closedBins, carried, flags: packFlags, customer: orderCustomer, plan: null, final: true, ...(shipped ? { shipped } : {}) };
      const boxes = packBoxes(p).filter(b => b.count > 0 && !kept.has(String(b.bin)));
      // Shipping short (the owner, 3 Dec 2026): the first box that prints records what ships now (every garment of the
      // boxes printing at this Finish) and how many ship, so the boxes that went never change or print again.
      const shipNow = !shipped && summaryNow.counts.short > 0
        ? { ids: boxes.flatMap(b => b.rows.filter(r => !r.carried).map(r => String(r._id))), of: summaryNow.counts.total - summaryNow.counts.short, at: Date.now() } : null;
      // After it shipped, a late garment's box adds it to what has gone, once its paperwork is out.
      const went = (x, ids) => (x.shipped ? { shipped: { ...x.shipped, ids: [...new Set([...x.shipped.ids, ...ids.map(String)])] } } : {});
      for (const b of boxes) {
        const id = String(b.bin);
        let labels, key = id, late = [];
        if (shipped) {
          late = lateRows(p, b);
          if (!late.length && !again) continue;   // went with the shipment: final
          // A late garment in a box that went (it was still open): only the late garments' paperwork, on its own record.
          if (late.length && late.length < b.rows.filter(r => !r.carried).length) { key = `${id}:late`; labels = listOf(b.bin, b.label, true, late); }
        }
        labels = labels || listOf(b.bin, b.label, true);
        // The inside labels printed at Box done (3 Dec 2026): again here only when what is in the box changed since
        // (a garment taken out or put back in, a box never closed). The outside pair prints here as "Box X of Y" (floor
        // note 30, 8 Dec 2026), unless the last Box done of the complete order printed it already, and again only when
        // what it says changed (a garment out or in, the weight typed later, another box, Y with a ship-with order's new
        // boxes): the review of 2 Dec 2026 found a box remembered by its number alone. An order saved before 3 Dec kept
        // one record of both. One whose outside pair printed at Box done as "Box 1" (4-8 Dec 2026) prints it once more, with "of Y".
        // The floor's print rules (Admin → Labels → Print rules): the inside labels follow Box done (locked on), the
        // outside pair Finish order on a complete order.
        const inside = labelsFor(insideOf(labels), "boxDone", rules), outside = faceHeld ? [] : labelsFor(outsideOf(labels), "finishComplete", rules);
        const inRows = late.length ? late : b.rows, inSig = insideSig(inRows), outSig = labelSig(outside), was = printed.paper[key], wasIn = printed.inside?.[key];
        // A record from before 3 Dec 2026 holds the count label too: read without it (sigWithoutCount), so the box is not
        // printed again only because the count label was retired.
        const both = was !== undefined && (was === labelSig(labels) || sigWithoutCount(was) === labelSig(labels));
        const needIn = again || !(both || wasIn === inSig || wasIn === "*");
        const needOut = again || !(both || was === outSig || was === "*");
        if (!needIn && !needOut) continue;
        const lateIds = late.map(r => r._id);
        groups.push({ key: `box:${key}`, labels: [...(needIn ? inside : []), ...(needOut ? outside : [])],
          done: () => setPrinted(x => ({ ...x, paper: { ...x.paper, [key]: outSig }, inside: { ...(x.inside || {}), [key]: inSig }, ...(needOut && outside.length && shipNums.current ? { ship: shipNums.current } : {}), ...(shipNow && !x.shipped ? { shipped: shipNow } : went(x, lateIds)) })) });
      }
      // The MISSING list names the short-shipped garments, for the order form: what must follow (the owner, 3 Dec 2026).
      if (summaryNow.counts.short > 0 && printsOn(rules, "missing", "finishComplete")) for (const part of openItems.filter(x => x.key === "missing")) {
        if (!again && printed.open?.[part.key] === part.sig) continue;
        groups.push({ key: part.key, labels: part.labels, done: () => setPrinted(x => ({ ...x, open: { ...x.open, [part.key]: part.sig } })) });
      }
      // Extras and duplicates still open on a complete order (packing audit, 3 Dec 2026: an open "not on the roster" was
      // on the Finish screen and on no paper): their list, for the order form.
      if (printsOn(rules, "extras", "finishComplete")) for (const part of openItems.filter(x => x.key === "extras")) {
        if (!again && printed.open?.[part.key] === part.sig) continue;
        groups.push({ key: part.key, labels: part.labels, done: () => setPrinted(x => ({ ...x, open: { ...x.open, [part.key]: part.sig } })) });
      }
    } else {
      // Every box's outside pair as "Box N of Y" at Finish of an order that is not complete too (UAT, 15 Dec 2026: an order
      // finished with flags out printed no outside label). Y is the boxes it has now; again only when what it says changed.
      const p = { orderNumber, roster, binMap, closedBins, carried, flags: packFlags, customer: orderCustomer, plan: null, final: true };
      for (const b of packBoxes(p).filter(x => x.count > 0 && !kept.has(String(x.bin)))) {
        const key = String(b.bin), outside = faceHeld ? [] : labelsFor(outsideOf(listOf(b.bin, b.label, true)), "finishIncomplete", rules), outSig = labelSig(outside);
        if (!outside.length || (!again && printed.paper[key] === outSig)) continue;
        groups.push({ key: `box:${key}`, labels: outside, done: () => setPrinted(x => ({ ...x, paper: { ...x.paper, [key]: outSig }, ...(shipNums.current ? { ship: shipNums.current } : {}) })) });
      }
      for (const part of openItems) {
        // The print rules decide (the question of floor note 26 moved to Finish later, 9 Dec 2026).
        if (!printsOn(rules, OPEN_PART_TYPE[part.key], "finishIncomplete")) continue;
        if (!again && printed.open?.[part.key] === part.sig) continue;
        groups.push({ key: part.key, labels: part.labels, done: () => setPrinted(x => ({ ...x, open: { ...x.open, [part.key]: part.sig } })) });
      }
    }
    // What the shipment still waits for from the ship-with orders (the owner, 9 Dec 2026): STILL TO COME, a line an order with
    // something still to come and a line a box left open for it (shipwith.js shipWaitJobs). Once; again when it changed.
    if (shipWith.length) {
      const infos = shipInfos.current || shipWith.map(n => shipInfo.find(i => i.order === String(n))).filter(Boolean);
      const keptBoxes = openBins.filter(b => kept.has(String(b.bin)) && b.count > 0).map(b => ({ bin: b.bin, label: b.label, count: b.count }));
      const labels = shipWaitJobs(orderNumber, infos, keptBoxes), sig = labelSig(labels);
      if (labels.length && (again || printed.open?.shipwait !== sig)) groups.push({ key: "shipwait", labels, done: () => setPrinted(x => ({ ...x, open: { ...x.open, shipwait: sig } })) });
    }
    // The sign-off ticket goes LAST, so it comes off the printer first (the owner, 25 Nov 2026).
    if (printsOn(rules, "signoff", complete ? "finishComplete" : "finishIncomplete") && (again || printed.signoff !== signoffNow.sig)) groups.push({ key: "signoff", labels: signoffNow.labels, done: () => setPrinted(x => ({ ...x, signoff: signoffNow.sig })) });
    return groups.filter(g => g.labels.length);
  }, [settings.binLists, complete, orderNumber, roster, binMap, closedBins, carried, packFlags, orderCustomer, printed, listOf, openItems, signoffNow, summaryNow, shipWith, shipInfo, openBins, faceHeld]);
  const finishCount = useMemo(() => countOnRoll(finishGroupsOf(false).flatMap(g => g.labels)), [finishGroupsOf, countOnRoll]);
  // The labels Finish order would print by itself that the floor's print rules leave to a request (Admin → Labels → Print rules): the
  // Finish dialog names them, so nobody waits for outside labels that are not coming.
  const finishOnRequest = (() => {
    const rules = stationPrintRules(), ev = complete ? "finishComplete" : "finishIncomplete";
    const names = complete ? [["boxFace", "the outside labels"], ["extras", "the EXTRAS list"], ["signoff", "the sign-off ticket"]]
      : [["missing", "the MISSING list"], ["damagedList", "the DAMAGED list"], ["extras", "the EXTRAS list"], ["signoff", "the sign-off ticket"]];
    return names.filter(([t]) => !printsOn(rules, t, ev)).map(([, n]) => n);
  })();
  // Print groups in turn; each one's `done` runs once it is out. → { printer, count }; throws at the first that fails.
  const printGroups = useCallback(async groups => {
    let count = 0, printer = "";
    for (const g of groups) {
      const labels = g.key === "signoff" ? g.labels.map(l => ({ ...l, date: localDateStamp(), time: localTimeStamp().slice(11, 16) })) : g.labels;
      const r = await printOnTicketRoll(labels, "binlist");
      count += Number.isFinite(r?.count) ? r.count : labels.length; printer = r?.printer || printer;
      g.done?.();
    }
    return { printer, count };
  }, [printOnTicketRoll]);
  // Pass rate, flag rate and pace, as the order sheet's Summary has them. From the station's
  // own log; the board's order view takes them from the hub's events of the order, which are
  // this log as the snapshot sent it, so the two agree.
  const summaryStats = useMemo(() => summariseLog(log), [log]);
  // "Print open items" (Packing screen): the open-items lists as they are now, on request: they always print.
  const printOpenItems = useCallback(async () => {
    const labels = openItems.flatMap(p => p.labels), what = "Open items";
    if (!settings.binLists) { setBinPrint({ status: "off", text: "Box lists are switched off in Settings." }); return; }
    if (!labels.length) { setBinPrint({ status: "off", text: "Nothing is open: every garment of the order has passed and is in a box." }); return; }
    if (openLabelCount > 30 && !(await askConfirm(`Print ${openLabelCount} labels?`, { ok: "Print" }))) return;   // a 500-jersey order is dozens of labels (review, 24 Nov 2026)
    setBinPrint({ status: "printing", text: what });
    printGroups(openItems.map(part => ({ key: part.key, labels: part.labels, done: () => setPrinted(x => ({ ...x, open: { ...x.open, [part.key]: part.sig } })) })))
      .then(res => setBinPrint({ status: "done", text: `${what} printed (${openItems.map(p => ({ missing: "MISSING", damaged: "DAMAGED", extras: "EXTRAS & DUPLICATES" })[p.key]).join(", ")}): ${res.count} ${res.count === 1 ? "label" : "labels"} on ${res.printer}. For the order form.` }))
      .catch(e => setBinPrint({ status: "error", text: `${what}. ${printProblem(e)}` }));
  }, [openItems, openLabelCount, printGroups, settings.binLists]);
  // (Box full and Print list used to teach the box model the box size; with Start packing the size is chosen before the
  // box is filled, so nothing is taught from it: review, 30 Nov 2026. The weighed boxes teach the weights.)
  // ── Start packing, Box done (the owner, 30 Nov 2026; one way in, one way out since the floor notes of 7 Dec 2026) ──
  // A garment is in a box only when the packer put it in (roster.js explicit boxes): Start a box with the sizes tapped (all of
  // each on the table), Put in / Take out by a number typed once (8 Dec 2026). Nothing prints (the
  // BOX label inside the box was retired on 3 Dec 2026, the owner): the packing list goes in at Box done.
  // `picks` { rows: row ids, extras: log entry ids }; `hint` [{ key, sub }]: what an empty box is for.
  const startPacking = useCallback(async (size, picks = {}, hint = []) => {
    if (!binMap || !BOX_CHOICES.some(c => c.id === size)) return;
    const rows = picks.rows || [], extras = picks.extras || [];
    // The shipment hands out the number (one counter for every order that ships together): never a second Box 4.
    // `ref` stays with the box on the hub whatever number it gets (a merge renumbers it): the screen follows its box by it.
    let given = null, ref = "";
    if (shipOn) {
      ref = `${stationId()}-${Date.now().toString(36)}`;
      try { const a = await hub.shipStartBox({ order: String(orderNumber), station: stationId(), ref, size }); given = String(a.n); if (a.card) setShipCard(a.card); }
      catch (e) { setBinPrint({ status: "error", text: `No box started: the server did not give it a number (${e?.message || "no answer"}). Try again.` }); return; }
    }
    const r = openBoxWith(binMap, closedBins, roster, rows, hint, given);
    setBinMap(r.binMap); setRoster(r.roster); setBoxInfo(prev => ({ ...prev, [r.bin]: { size, openedAt: Date.now(), ...(ref ? { ref } : {}) } }));
    if (extras.length) setLog(prev => prev.map(l => (extras.includes(l.id) ? { ...l, into: String(r.bin), intoAt: Date.now() } : l)));
    const label = binEntries(r.roster, r.binMap).find(e => e.bin === r.bin)?.label || "";
    const sizeLabel = BOX_CHOICES.find(c => c.id === size)?.label || "";
    const n = rows.length + extras.length;
    setBinPrint({ status: "done", text: `Box ${r.bin} started: ${label === "Empty box" ? (extras.length ? "extras" : "nothing in it yet") : label} in a ${sizeLabel.toLowerCase()}, ${n} ${n === 1 ? "garment" : "garments"} in it. Its packing list prints at Box done.` });
  }, [binMap, closedBins, roster, shipOn, orderNumber]);
  // Garments into the open box `to`, or back on the table (`to` null; floor notes 8, 9, 13): `rows` roster row ids, `extras`
  // log entry ids (note 11), `anyway` flagged garments put in anyway (note 10). The status line says what moved, with Undo.
  const moveGarments = useCallback((to, { rows = [], extras = [], anyway = false } = {}, said = "") => {
    if (!binMap || !(rows.length + extras.length)) return;
    const was = Object.fromEntries(rows.map(id => { const r = roster.find(x => x._id === id); return [id, { into: r?.into ?? null, intoAt: r?.intoAt ?? null, anyway: r?.anyway === true }]; }));
    const wasX = Object.fromEntries(extras.map(id => { const l = log.find(x => x.id === id); return [id, { into: l?.into ?? null, intoAt: l?.intoAt ?? null, standsFor: l?.standsFor ?? null }]; }));
    let map = binMap, rs = roster;
    if (to === null) {
      const byBox = new Map();
      for (const id of rows) { const b = was[id]?.into; if (b !== null && b !== undefined) byBox.set(String(b), [...(byBox.get(String(b)) || []), id]); }
      for (const [bin, ids] of byBox) ({ binMap: map, roster: rs } = outOfBox(map, rs, bin, ids));
    } else ({ binMap: map, roster: rs } = putInBox(map, rs, to, rows, { anyway, closed: closedBins }));
    setRoster(rs); setBinMap(map);
    if (extras.length) setLog(prev => prev.map(l => { if (!extras.includes(l.id)) return l; const { into: _i, intoAt: _t, ...rest } = l; return to === null ? rest : { ...rest, into: String(to), intoAt: Date.now() }; }));
    const n = rows.length + extras.length;
    const text = said || (to === null ? `${n} ${n === 1 ? "garment" : "garments"} back on the table.` : `${n} ${n === 1 ? "garment goes" : "garments go"} in Box ${to}.`);
    setBinPrint({ status: "done", text, undo: { kind: "move", rows: was, extras: wasX, map: binMap, after: map } });
  }, [binMap, roster, log, closedBins]);
  // Undo the last move (a wrong tap): every garment back where it was. The map goes back only while nothing changed it since.
  const undoMove = useCallback(() => {
    const u = binPrint?.undo;
    if (!u || u.kind !== "move") { setBinPrint(null); return; }
    setRoster(rs => rs.map(r => { const p = u.rows[r._id]; if (!p) return r; const { into: _i, intoAt: _t, anyway: _a, ...rest } = r; return { ...rest, ...(p.into !== null && p.into !== undefined ? { into: p.into } : {}), ...(p.intoAt ? { intoAt: p.intoAt } : {}), ...(p.anyway ? { anyway: true } : {}) }; }));
    setLog(prev => prev.map(l => { const p = u.extras?.[l.id]; if (!p) return l; const { into: _i, intoAt: _t, standsFor: _s, ...rest } = l; return { ...rest, ...(p.into !== null && p.into !== undefined ? { into: p.into } : {}), ...(p.intoAt ? { intoAt: p.intoAt } : {}), ...(p.standsFor !== undefined && p.standsFor !== null ? { standsFor: p.standsFor } : {}) }; }));
    if (JSON.stringify(binMap) === JSON.stringify(u.after)) setBinMap(u.map);
    setBinPrint({ status: "done", text: "Undone: every garment is back where it was." });
  }, [binPrint, binMap]);
  // A flagged garment into a box anyway (note 10): its box list says it is flagged and its ticket stays on until it comes back.
  const putAnyway = useCallback((bin, id) => {
    const r = roster.find(x => x._id === id); if (!r || r.scanned !== "flag") return;
    moveGarments(bin, { rows: [id], anyway: true }, `#${r.number || "—"}${r.name ? " " + r.name : ""} goes in Box ${bin} anyway: it is still flagged, its ticket stays on it until it comes back.`);
  }, [roster, moveGarments]);
  // A duplicate in place of a damaged garment of its size (note 11, orders with no roster only): the box list says so; the
  // damaged one stays on the DAMAGED list.
  const standIn = useCallback((extraId, rowId) => {
    const l = log.find(x => x.id === extraId), r = roster.find(x => x._id === rowId);
    if (!l || !r || r.scanned !== "flag") return;
    setLog(prev => prev.map(x => (x.id === extraId ? { ...x, standsFor: rowId } : x)));
    const size = shortSize(String(r.size ?? "").trim());
    setBinPrint({ status: "done", text: `A duplicate ${size} is used in place of a damaged one. The damaged one stays on the DAMAGED list.`, undo: { kind: "move", rows: {}, extras: { [extraId]: { into: l.into ?? null, standsFor: null } }, map: binMap, after: binMap } });
  }, [log, roster, binMap]);
  // A garment that is no longer packable (flagged or un-checked since) lets go of its box; one that passed again is not
  // "put in anyway" any more (note 10).
  useEffect(() => {
    const stale = r => ((r.outOf !== undefined || r.into !== undefined || r.anyway !== undefined) && !packable(r)) || (r.anyway !== undefined && r.scanned !== "flag");
    if (roster.some(stale)) setRoster(rs => rs.map(r => {
      if (!stale(r)) return r;
      if (!packable(r)) { const { outOf: _o, into: _i, anyway: _a, ...rest } = r; return rest; }
      const { anyway: _a, ...rest } = r; return rest;
    }));
  }, [roster]);
  // A sealed box's "take it out" warning goes once the garment is in a box again: it was taken out (audit, 3 Dec 2026).
  useEffect(() => {
    const ids = closedBins.flatMap(c => c.left || []).filter(id => { const r = roster.find(x => x._id === id); return r && inBin(r) && binOfRow(binMap, closedBins, r) !== null; });
    if (ids.length) setClosedBins(prev => clearLeft(prev, null, ids));
  }, [roster, closedBins, binMap]);
  // "I took it out" on a sealed box's warning (audit, 3 Dec 2026: it could only go by printing the box again).
  const tookOut = useCallback(bin => { setClosedBins(prev => clearLeft(prev, bin)); setBinPrint({ status: "done", text: `Box ${bin}: noted, it is out of the box.` }); }, []);
  // Back from repair or found, its team's box closed: into that box (audit, 3 Dec 2026: a new box for one garment was
  // the only way). Its inside labels changed, so they print again for it.
  const putInClosedBox = useCallback((bin, id) => {
    const r = roster.find(x => x._id === id); if (!r || !inBin(r)) return;
    const closedNow = putInClosed(closedBins, bin, id);
    setClosedBins(closedNow);
    const who = `#${r.number || "—"}${r.name ? " " + r.name : ""}`;
    const p = { orderNumber, roster, binMap, closedBins: closedNow, carried, flags: packFlags, customer: orderCustomer, plan: null, ...(printed.shipped ? { shipped: printed.shipped } : {}) };
    const b = packBoxes(p).find(x => String(x.bin) === String(bin));
    const inside = b ? labelsFor(insideOf(boxListLabels(p, b, { tall: tallBoxRoll })), "boxDone", stationPrintRules()) : [];
    if (!settings.binLists || !inside.length) { setBinPrint({ status: "done", text: `${who} goes in Box ${bin}: open it and put it in.` }); return; }
    setBinPrint({ status: "printing", text: `${who} into Box ${bin}` });
    printOnTicketRoll(inside, "binlist")
      .then(res => { setPrinted(x => ({ ...x, inside: { ...(x.inside || {}), [String(bin)]: insideSig(b.rows) } })); setBinPrint({ status: "done", text: `${who} goes in Box ${bin}: open it, put it in, and swap in its new packing list (${res.count} ${res.count === 1 ? "label" : "labels"} on ${res.printer}).` }); })
      .catch(e => setBinPrint({ status: "error", text: `${who} goes in Box ${bin}. Its new packing list did not print: ${printProblem(e)} Print again from Box ${bin}'s row.` }));
  }, [roster, closedBins, orderNumber, binMap, carried, packFlags, orderCustomer, printed.shipped, tallBoxRoll, settings.binLists, printOnTicketRoll]);
  // An open box with nothing in it (started for the wrong team): taken away, its number free again (audit, 3 Dec 2026:
  // Box done closed it empty, its number used and its label printed).
  const removeEmptyBox = useCallback(bin => {
    if (!binMap || inBox(bin).length) return;
    setBinMap(moveBox(binMap, roster, bin, null));
    setBoxInfo(prev => { const { [bin]: _gone, ...rest } = prev; return rest; });
    setBinPrint({ status: "done", text: `Box ${bin} taken away: it had nothing in it.` });
    if (shipOn) hub.shipRemoveBox(shipCard.id, bin, me).then(r => { if (r?.card) setShipCard(r.card); if (r?.completed) completeShipmentRef.current(r.card.id, r.labels); }).catch(() => {});   // its number goes to the next box started
  }, [binMap, inBox, roster, shipOn, shipCard, me]);
  // The box size, changed while it is open (a medium swapped for a large): the fill bar and Box done follow it.
  const setOpenBoxSize = useCallback((bin, size) => {
    if (!BOX_CHOICES.some(c => c.id === size)) return;
    setBoxInfo(prev => ({ ...prev, [bin]: { ...(prev[bin] || { openedAt: Date.now() }), size } }));
    setBinPrint({ status: "done", text: `Box ${bin} is a ${(BOX_CHOICES.find(c => c.id === size)?.label || size).toLowerCase()} now.` });
  }, []);
  // Box done → Close it: the box size (from Start packing; asked at close only for a box that has none, a box carried
  // in from a ship-with order), and the weight off the scale (`weight` null: "No scale right now"). Every team in the
  // box is closed with it and waits for a new box if more of it comes; no next box is opened and no label prints for one.
  // It prints the box's lists (NOT IN BOX for a team with nothing left to scan, the packing list; the outside labels with
  // the weight in the WEIGHT square at Finish order), sends the weight to the hub for the weight regression and, when the
  // packer said how full the box was (`fill`, 11 Dec 2026), that to the box model.
  // `ids`: what went in ("What went in?", 30 Nov 2026); the rest of the box's garments stay on the table, in no box.
  // `carriedNow`: what the box holds of other orders of the shipment, read from the hub just before the close
  // (closeShared, 16 Dec 2026), so its packing list lists them; else the boxes carried in as before.
  const carriedInState = carriedIn;
  const binFull = useCallback((bin, { size = "", weight = null, ids = null, counted = null, fill = "", carriedNow = null } = {}) => {
    const carried = carriedNow || carriedState;
    const carriedIn = b => (carriedNow ? carriedNow.filter(c => c.bin === b).flatMap(c => (c.items || []).map(x => ({ ...x, scanned: "pass", carried: true }))) : carriedInState(b));
    const r = closeBin(roster, binMap, closedBins, bin, Date.now(), { next: false, ids }); if (!r) return;
    // The extras and duplicates put in it (note 11) close with it: the ticked ones ("x" and the log entry id), or all of them.
    const xIn = extrasInBox(bin).map(x => x.logId), xChosen = Array.isArray(ids) ? xIn.filter(id => ids.map(String).includes(`x${id}`)) : xIn;
    const sizeId = size || boxInfo[bin]?.size || "";
    const box = BOX_CHOICES.find(c => c.id === sizeId)?.label || "";
    const kg = Number.isFinite(weight) && weight > 0 && r.entry.ids.length + xChosen.length + carriedIn(bin).length > 0 ? Math.round(weight * 10) / 10 : null;   // an empty box (started for the wrong team, or nothing ticked) weighs nothing worth learning
    const leftOut = inBox(bin).length - carriedIn(bin).length - r.entry.ids.length - xChosen.length;   // garments of the box left on the table ("What went in?")
    // `counted`: the packer's own count at Box done (2 Dec 2026; since 8 Dec 2026 typed over the weight's estimate, "It is
    // 26"), `countOff` when it is not what went in; `byWeight`: what the weight said (only with the estimate on).
    let mine = null;
    const closedNow = r.closed.map(c => c === r.entry ? (mine = { ...c, box, size: sizeId, openedAt: boxInfo[bin]?.openedAt || null, ...(xChosen.length ? { extras: xChosen } : {}), ...(kg !== null ? { weight: kg } : {}), ...(fill ? { fill } : {}), ...(Number.isInteger(counted) ? { counted, countOff: counted !== r.entry.ids.length + xChosen.length + carriedIn(bin).length } : {}) }) : c);
    const rows = [...binContents(roster, r.binMap, closedNow, bin), ...carriedIn(bin), ...extrasIn(packFlags, r.binMap, closedNow, bin)];
    const est = kg !== null ? weighEst(rows, sizeId, kg) : null;
    if (mine && est) mine.byWeight = est.pieces;   // the entry was made just above: not in the state yet
    setBinMap(r.binMap); setClosedBins(closedNow);
    // What was in the open box and did not go in when it closed is on the table again; what went in is in the closed box
    // (its `ids`), so no garment points at the box any more. A flagged garment put in anyway keeps `anyway` (it is in the box).
    const kept = new Set(r.entry.ids.map(String));
    setRoster(rs => rs.map(x => { if (String(x.into) !== String(bin)) return x; const { into: _i, anyway: _a, ...rest } = x; return kept.has(String(x._id)) && x.anyway ? { ...rest, anyway: true } : rest; }));
    if (xIn.length) setLog(prev => prev.map(l => { if (String(l.into) !== String(bin)) return l; const { into: _i, ...rest } = l; return rest; }));
    // No room-model answer from a close by itself (review, 30 Nov 2026): the size was chosen before the box was filled, so a
    // part-filled last box would teach "8 jerseys need a large". Since 11 Dec 2026 the packer may say how full it is
    // (`fill`): "about right" is an answer as before, "room left" and "too full" bound the box's capacity (fitBoxModel).
    // `suggested`: what the model would have said; `shown`: whether a suggestion was on screen when the size was chosen.
    if (FILL_IDS.includes(fill) && rows.length && BOXES.some(x => x.id === sizeId)) {
      const counts = binCounts(rows, stitched);
      hub.boxAnswer({ counts, box: sizeId, fill, suggested: predictBox(counts, boxModel)?.id || "", shown: suggestFor(bin), station: stationId(), order: String(orderNumber || ""), bin }).catch(() => {});
    }
    // Every garment counts by its type since 8 Dec 2026 (socks as socks), so no `otherItems` any more; the packer's count
    // goes with it, and is what the regression learns (countsFor in boxmodel.js).
    if (kg !== null && rows.length && BOXES.some(x => x.id === sizeId)) hub.boxWeight({ counts: binCounts(rows, stitched), size: sizeId, weight: kg, station: stationId(), order: String(orderNumber || ""), bin, construction: packConstruction || "unknown", id: weighId(bin), ...(Number.isInteger(counted) ? { count: counted } : {}), ...(est ? { est: est.pieces } : {}) }).catch(() => {});
    // The box's INSIDE label (the packing list) prints here, so they go in before it is taped (the co-op, 3 Dec
    // 2026, after the packing audit: at Finish the operator had to reopen every taped box), and its OUTSIDE pair as "Box N"
    // (UAT, 15 Dec 2026, replacing floor note 30's "only once every box is closed"); Finish order prints every box's
    // outside pair again as "Box N of Y".
    const pAfter = { orderNumber, roster, binMap: r.binMap, closedBins: closedNow, carried, flags: packFlags, customer: orderCustomer, plan: null, ...(printed.shipped ? { shipped: printed.shipped } : {}), ...(packedOnly ? { packedOnly: true } : {}) };
    const boxesAfter = packBoxes(pAfter), boxNow = boxesAfter.find(x => x.bin === bin);
    const inside = boxNow && boxNow.count > 0 ? labelsFor(insideOf(boxListLabels(pAfter, boxNow, { tall: tallBoxRoll })), "boxDone", stationPrintRules()) : [];
    const inSig = boxNow ? insideSig(boxNow.rows) : "";
    // This box's outside labels print here too, as "Box N" with no "of Y" (UAT, 15 Dec 2026: the co-op wants them twice,
    // at Box done and at Finish order). They are not recorded, so Finish order prints every box's pair again as "Box N of Y".
    const outside = boxNow && boxNow.count > 0 ? labelsFor(outsideOf(boxListLabels({ ...pAfter, numbered: shipMode || getBinBase() > 0 }, boxNow, { tall: tallBoxRoll, boxes: boxesAfter })), "boxDone", stationPrintRules()) : [];
    // A team whose last box this is (nothing of it left to scan) and that still lacks garments gets what is NOT in the
    // box and why (the owner, 24 Nov 2026): the company's, for the order form, never for the box (2 Dec 2026). The closed
    // entry keeps the rows it named (`notIn`) once it has printed.
    const packAfter = { orderNumber, roster, binMap: r.binMap, closedBins: closedNow, flags: log.filter(l => l.status === S_FLAGGED) };
    const last = isLastBox(packAfter, bin);
    const notInIds = last ? notInBox(packAfter, bin).map(x => x.row._id) : null;
    // The same list printed already with an earlier box of the same team (a garment taken out of its sealed last box went
    // into a new one): not again (the review of 2 Dec 2026).
    const same = (a, b) => Array.isArray(a) && a.length === b.length && b.every(id => a.map(String).includes(String(id)));
    const before = notInIds && closedBins.some(c => (c.keys || [c.key]).some(k => (r.entry.keys || [r.entry.key]).includes(k)) && same(c.notIn, notInIds));
    const notIn = last && !before && printsOn(stationPrintRules(), "notInBox", "boxDone") ? notInBoxJobs(packAfter, bin, r.entry.label) : [];
    const what  = `Box ${bin} closed with ${rows.length} ${rows.length === 1 ? "garment" : "garments"}${kg !== null ? `, ${kg} lb` : ""}${carriedIn(bin).length ? ` (${carriedIn(bin).length} from order ${[...new Set(carriedIn(bin).map(x => x.order))].join(", ")})` : ""}${leftOut > 0 ? `; ${leftOut} stay on the table for the next box` : ""}${Number.isInteger(counted) && counted !== rows.length ? ` (counted ${counted}: look into it)` : ""}`;
    if (notInIds) setClosedBins(prev => prev.map(c => c.bin === bin ? { ...c, notIn: notInIds } : c));
    if (!settings.binLists) { setBinPrint({ status: "done", text: `${what}. Box lists are switched off in Settings: nothing printed.` }); return; }
    (async () => {
      const later = "Finish order prints every box's outside labels again, as Box N of Y.";
      if (!notIn.length && !inside.length && !outside.length) { setBinPrint({ status: "done", text: `${what}. ${later}` }); return; }
      setBinPrint({ status: "printing", text: what });
      // The inside labels first, then the outside pair, the NOT IN BOX list (the company's, for the order form) last on the strip.
      try {
        const res = await printOnTicketRoll([...inside, ...outside, ...notIn], "binlist");
        setPrinted(x => ({ ...x, ...(inside.length ? { inside: { ...(x.inside || {}), [String(bin)]: inSig } } : {}) }));
        const parts = [inside.length ? "its packing list (put it in the box)" : "", outside.length ? "its outside labels (stick them on)" : "", notIn.length ? "what it waits for (NOT IN BOX, for the order form, not the box)" : ""].filter(Boolean);
        const said = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
        setBinPrint({ status: "done", text: `${what}. Printed ${said}: ${res.count} ${res.count === 1 ? "label" : "labels"} on ${res.printer}.${later ? ` ${later}` : ""}` });
      } catch (e) { setBinPrint({ status: "error", text: `${what}. Its labels did not print: ${printProblem(e)} Print again from the box's row on the Packing screen.` }); }
    })();
  }, [roster, binMap, closedBins, boxInfo, orderNumber, settings.binLists, printOnTicketRoll, carriedInState, inBox, log, stitched, carriedState, packedOnly, shipMode, orderCustomer, printed.shipped, tallBoxRoll, packConstruction, extrasInBox, packFlags, weighEst, boxModel, suggestFor]);
  // ⚖ Weigh on an open box (8 Dec 2026): the weight now, and the packer's count when typed over the estimate. Kept on the
  // box (`boxInfo[bin].weighed`, saved with the order) and sent to the hub as a weighing of an open box (`open: true`), so
  // the regression learns from it. Weighed again with the same garments in it, it CORRECTS the last weighing (the same id:
  // the hub replaces it); with more or fewer garments it is a new weighing. A box with no size cannot teach (no empty box
  // to take off): kept on the screen only.
  const weighOpen = useCallback((bin, { lb, count = null }) => {
    const rows = inBox(bin), sizeId = boxInfo[bin]?.size || "", last = boxInfo[bin]?.weighed || null;
    if (!(lb > 0) || !rows.length) return;
    const est = weighEst(rows, sizeId, lb);
    const id = last && last.putIn === rows.length ? last.id : weighId(bin);
    const w = { id, lb, at: Date.now(), putIn: rows.length, est: est ? est.pieces : null, ...(Number.isInteger(count) ? { count } : {}) };
    setBoxInfo(prev => ({ ...prev, [bin]: { ...(prev[bin] || { openedAt: Date.now() }), weighed: w } }));
    if (BOXES.some(x => x.id === sizeId)) hub.boxWeight({ counts: binCounts(rows, stitched), size: sizeId, weight: lb, station: stationId(), order: String(orderNumber || ""), bin, construction: packConstruction || "unknown", id, open: true, ...(Number.isInteger(count) ? { count } : {}), ...(est ? { est: est.pieces } : {}) }).catch(() => {});
  }, [inBox, boxInfo, weighEst, stitched, orderNumber, packConstruction]);
  // The estimate for a box on the screen: its garments now, its size, a weight typed in.
  const estimateFor = useCallback((bin, lb, rows = null) => weighEst(rows || inBox(bin), boxInfo[bin]?.size || "", lb), [weighEst, inBox, boxInfo]);
  // ── The shipment's boxes (Arshil, 16 Dec 2026, step 2; src/lib/shipments.js) ──
  // The order is in the hub's shipment from its start: the hub hands out box numbers, keeps what is in every box, and tells
  // each station what the others did. This station still keeps its own garments in its own state (roster `into`, closed
  // boxes); the hub is told every change, and other orders' garments are read from it when a box closes.
  const shipPath = packedOnly ? "packed" : allBlank(roster) ? "counted" : "inspected";
  useEffect(() => {
    if (!sessionStarted || !shipMode || !orderNumber || typeof hub.shipOrder !== "function") { setShipCard(null); return; }
    let on = true;
    const take = r => { if (on && r?.card) setShipCard(r.card); };
    hub.shipOrder({ order: String(orderNumber), state: finishedAt ? "finished" : "running", station: stationId(), path: shipPath, shipWith }).then(take)
      .catch(() => hub.shipment(String(orderNumber)).then(take).catch(() => {}));
    const t = setInterval(() => hub.shipment(String(orderNumber)).then(take).catch(() => {}), 5000);
    return () => { on = false; clearInterval(t); };
  }, [sessionStarted, shipMode, orderNumber, shipWith, finishedAt, shipPath]);
  const refreshShip = useCallback(() => { if (shipMode && orderNumber) hub.shipment(String(orderNumber)).then(r => r?.card && setShipCard(r.card)).catch(() => {}); }, [shipMode, orderNumber]);
  // What other orders' garments in a box are named by on its card and packing list: their teams, else their sizes.
  const shipItemsLabel = items => [...new Set(items.map(i => String(i.team || "").trim() || shortSize(String(i.size || "").trim())).filter(Boolean))].join(" + ");
  // A garment as the hub keeps it (cleanItem in shipments.js): this order's rows by their id, extras as "x" + log id.
  // Its item word and its style go too (shipKind).
  const shipItemOfRow = useCallback(r => ({ order: String(orderNumber), id: String(r._id), number: r.number ?? "", name: r.name || "", size: r.size || "", team: r.team || "", ...shipKind(r), stitched }), [orderNumber, stitched]);
  const shipItemOfExtra = useCallback(l => ({ order: String(orderNumber), id: `x${l.id}`, number: l.match?.number ?? "", name: l.match?.name || "", size: l.match?.size || "", team: l.match?.team || "", ...shipKind(l.match), stitched }), [orderNumber, stitched]);
  // What this order has in each of its open boxes, as the hub should have it.
  const ownInBoxes = useMemo(() => {
    if (!shipOn || !binMap) return {};
    const m = {};
    for (const e of binEntries(roster, binMap)) {
      const own = binContents(roster, binMap, closedBins, e.bin).map(shipItemOfRow);
      const xs = packFlags.filter(l => isExtraEntry(l) && String(extraBox(l, binMap, closedBins)) === String(e.bin)).map(shipItemOfExtra);
      m[String(e.bin)] = [...own, ...xs];
    }
    return m;
  }, [shipOn, binMap, roster, closedBins, packFlags, shipItemOfRow, shipItemOfExtra]);
  // Every change (Start a box, Put in, Take out, Undo, a flagged one put in anyway …) reaches the hub here, in one place:
  // for each box whose own garments changed, what the hub has of this order in it is made the same.
  const sentOwn = useRef({}), pushing = useRef(new Set()), closingHere = useRef(new Set());   // closingHere: Box done pressed here, not "closed elsewhere"
  const heldElsewhere = useCallback((b, bin) => b.state === "open" && !!b.holder && b.holder !== me && !peek.includes(String(bin)), [me, peek]);
  // Is the shipment's box `b` this screen's box `bin`? Its number, and its `ref` when this screen knows one: after a merge the
  // numbers move (S06, 16 Dec 2026: the Packer's Box 1 became Box 2, and the older shipment's closed Box 1 was taken for it).
  // A box this screen knows no ref for (an order saved before the screen kept refs) is never one another station holds open,
  // unless it was brought here to look at (peek), and never one whose ref another box of this screen keeps (that box is
  // waiting to move onto this number): the number alone cannot tell them apart after a merge.
  const refsHere = useMemo(() => new Set(Object.values(boxInfo).map(i => i?.ref).filter(Boolean)), [boxInfo]);
  const isShipBoxOf = useCallback((b, bin) => String(b.n) === String(bin) && (boxInfo[bin]?.ref ? b.ref === boxInfo[bin].ref : !heldElsewhere(b, bin) && !(b.ref && refsHere.has(b.ref))), [boxInfo, heldElsewhere, refsHere]);
  // The shipment merged into another and renumbered its boxes: this screen's boxes take their new numbers, found by `ref`,
  // before anything is sent or closed by number. Open AND closed boxes (Fable's review, 16 Dec 2026: Box 1 open and Box 2
  // closed became Box 2 and Box 3, and only the open one moved, so two boxes were called 2): the bin map, the roster's and
  // the log's `into`, the closed list, sizes, carried garments, what printed for each box, the boxes peeked.
  // Never onto a name this screen already uses for a box that is not moving (a box with no ref, from a saved order or an
  // outside box): that move waits, and the screen says so, rather than two boxes becoming one. Not while a Box done is on
  // its way to the hub (closeBusy): the box would close under one number and be looked for under another.
  const closeBusy = useRef(0);
  useEffect(() => {
    if (!shipOn || !binMap || closeBusy.current) return;
    const local = [...binEntries(roster, binMap).map(e => String(e.bin)), ...closedBins.map(c => String(c.bin))];
    const { moves, stuck } = followRenumber(local, bin => boxInfo[bin]?.ref || "", shipCard);
    if (stuck.length) setShipNote(`The shipment renumbered ${stuck.map(b => `Box ${b}`).join(", ")}, and this screen already has a box with the new number: look at the boxes before you close them.`);
    if (!moves.length) return;
    const to = new Map(moves), tmp = bin => `~${bin}`, final = bin => (to.has(String(bin)) ? to.get(String(bin)) : bin);
    let map = binMap;
    for (const [bin] of moves) map = moveBox(map, roster, bin, tmp(bin));   // in two steps: 1 → 2 while 2 → 3
    for (const [bin, n] of moves) map = moveBox(map, roster, tmp(bin), n);
    const into = x => (x.into !== null && x.into !== undefined && to.has(String(x.into)) ? { ...x, into: to.get(String(x.into)) } : x);
    const rekey = o => (o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([k, v]) => [final(k), v])) : o);
    setBinMap(map); setRoster(rs => rs.map(into)); setLog(prev => prev.map(into));
    setClosedBins(prev => prev.map(c => (to.has(String(c.bin)) ? { ...c, bin: to.get(String(c.bin)) } : c)));
    setBoxInfo(prev => { const next = Object.fromEntries(Object.entries(prev).filter(([bin]) => !to.has(bin))); for (const [bin, n] of moves) if (prev[bin]) next[n] = prev[bin]; return next; });
    setCarried(prev => prev.map(c => (to.has(String(c.bin)) ? { ...c, bin: to.get(String(c.bin)) } : c)));
    setPrinted(x => ({ ...x, paper: rekey(x.paper), ...(x.inside ? { inside: rekey(x.inside) } : {}) }));
    setBoxLabelled(prev => prev.map(final));
    setPeek(p => p.map(final));
    setPackDoneFirst(d => (d ? final(d) : d));
    setBinPrint(b => (b?.undo ? { ...b, undo: undefined } : b));   // an Undo would put the garments back under the old numbers
    for (const [bin, n] of moves) { sentOwn.current[n] = sentOwn.current[bin]; sentOwn.current[bin] = undefined; }
  }, [shipOn, shipCard, binMap, closedBins, roster, boxInfo]);
  // An open box from an order saved before the screen kept refs: it takes the ref of the shipment's box of its number that
  // this station holds for this order, so the next merge finds it (before a merge, the only box of that number).
  useEffect(() => {
    if (!shipOn || !binMap) return;
    const adopt = binEntries(roster, binMap).map(e => String(e.bin)).filter(bin => !boxInfo[bin]?.ref)
      .map(bin => [bin, (shipCard.boxes || []).find(b => String(b.n) === bin && b.ref && !refsHere.has(b.ref) && b.state === "open" && b.holder === me && (b.orders || []).includes(String(orderNumber)))])
      .filter(([, b]) => b);
    if (adopt.length) setBoxInfo(prev => { const next = { ...prev }; for (const [bin, b] of adopt) next[bin] = { ...(prev[bin] || { size: b.size || "", openedAt: b.at || Date.now() }), ref: b.ref }; return next; });
  }, [shipOn, shipCard, binMap, roster, boxInfo, me, orderNumber, refsHere]);
  useEffect(() => {
    if (!shipOn) return;
    const known = new Set((shipCard.boxes || []).filter(b => isShipBoxOf(b, String(b.n))).map(b => String(b.n)));
    for (const [bin, items] of Object.entries(ownInBoxes)) {
      const sig = items.map(i => i.id).sort().join(",");
      if (sentOwn.current[bin] === sig || pushing.current.has(bin) || !known.has(bin)) continue;
      pushing.current.add(bin);
      (async () => {
        try {
          const there = (await hub.shipBox(shipCard.id, bin)).box;
          const mine = new Set(items.map(i => i.id)), had = new Set((there.items || []).filter(i => i.order === String(orderNumber)).map(i => i.id));
          const out = [...had].filter(id => !mine.has(id)).map(id => `${orderNumber}|${id}`), add = items.filter(i => !had.has(i.id));
          if (out.length) await hub.shipBoxDo(shipCard.id, bin, "out", { keys: out });
          if (add.length) await hub.shipBoxDo(shipCard.id, bin, "put", { items: add, station: stationId() });
          sentOwn.current[bin] = sig;
        } catch (e) {
          if (e?.body?.closed || e?.body?.merged) refreshShip();   // closed at another station, or renumbered: the card sync puts it right
          else if (e?.body?.twice) setShipNote(`Box ${bin}: ${e.message}. Look at the box before closing it.`);
        } finally { pushing.current.delete(bin); }
      })();
    }
  }, [shipOn, shipCard, ownInBoxes, orderNumber, refreshShip, isShipBoxOf]);
  // A box of this order closed at another station (Box done there, the shipment's box shared): closed here too, nothing
  // printed (its packing list printed where it closed), and the screen says so.
  useEffect(() => {
    if (!shipOn || !binMap) return;
    const local = new Set(binEntries(roster, binMap).map(e => String(e.bin)));
    const gone = (shipCard.boxes || []).filter(b => b.state === "closed" && local.has(String(b.n)) && isShipBoxOf(b, String(b.n)) && !closingHere.current.has(String(b.n)));
    if (!gone.length) return;
    let map = binMap, cl = closedBins, rs = roster;
    for (const b of gone) {
      const bin = String(b.n);
      const r = closeBin(rs, map, cl, bin, Date.now(), { next: false }); if (!r) continue;
      const kept = new Set(r.entry.ids.map(String));
      map = r.binMap;
      cl = r.closed.map(c => (c === r.entry ? { ...c, size: b.size || boxInfo[bin]?.size || "", ...(b.weight !== null && b.weight !== undefined ? { weight: b.weight } : {}), closedAt: b.closedBy?.station || "" } : c));
      rs = rs.map(x => { if (String(x.into) !== bin) return x; const { into: _i, anyway: _a, ...rest } = x; return kept.has(String(x._id)) && x.anyway ? { ...rest, anyway: true } : rest; });
      sentOwn.current[bin] = undefined;
    }
    setBinMap(map); setClosedBins(cl); setRoster(rs);
    setLog(prev => prev.map(l => { if (!gone.some(b => String(l.into) === String(b.n))) return l; const { into: _i, ...rest } = l; return rest; }));
    setPeek(p => p.filter(n => !gone.some(b => String(b.n) === n)));
    setBinPrint(null);
    setShipNote(gone.map(b => `Box ${b.n} was closed at ${b.closedBy?.station ? stationLabel(b.closedBy.station) : "another station"}${b.closedBy?.order && b.closedBy.order !== String(orderNumber) ? ` (${b.closedBy.order})` : ""}: its packing list printed there.`).join(" "));
  }, [shipOn, shipCard, binMap, closedBins, roster, boxInfo, orderNumber, isShipBoxOf]);
  // A box of the shipment on this station's screen as one of its open boxes: the other orders' garments in it are carried
  // (packing list, fill bar), its number kept. → the bin, or null when the hub did not answer.
  const ensureShipBox = useCallback(async n => {
    const bin = String(n);
    if (binMap && binEntries(roster, binMap).some(e => String(e.bin) === bin)) return bin;
    let box;
    try { box = (await hub.shipBox(shipCard.id, bin)).box; } catch (e) { setBinPrint({ status: "error", text: `Box ${bin}: ${e?.message || "no answer from the server"}.` }); return null; }
    const others = (box.items || []).filter(i => i.order !== String(orderNumber));
    const { binMap: m } = addCarriedBox(binMap, closedBins, { bin }, []);
    setBinMap(m);
    setCarried(prev => [...prev.filter(c => !(c.bin === bin && c.shipment)), ...(others.length ? [{ bin, shipment: true, from: [...new Set(others.map(i => i.order))], orders: [...new Set(others.map(i => i.order))], label: shipItemsLabel(others), items: others }] : [])]);
    if (box.size || box.ref) setBoxInfo(prev => ({ ...prev, [bin]: { size: box.size || "", openedAt: box.at || Date.now(), ...(box.ref ? { ref: box.ref } : {}) } }));
    sentOwn.current[bin] = "";
    return bin;
  }, [binMap, roster, closedBins, shipCard, orderNumber]);
  // ⤴ Let it go: the box leaves this station's screen; another station (or the Packer) takes it over. What this order put
  // in it stays in it.
  const letGoBox = useCallback(bin => {
    if (!shipOn) return;
    hub.shipBoxDo(shipCard.id, bin, "letgo", { station: stationId() }).then(r => { if (r?.card) setShipCard(r.card); setPeek(p => p.filter(x => x !== String(bin))); setBinPrint({ status: "done", text: `Box ${bin} let go: it stays open for the shipment, and any station can take it over.` }); })
      .catch(e => setBinPrint({ status: "error", text: `Box ${bin} was not let go: ${e?.message || "no answer from the server"}.` }));
  }, [shipOn, shipCard]);
  // ✋ Take it over: the box is this station's (a box let go, or one another station let go of).
  const takeOverBox = useCallback(async n => {
    if (!shipOn) return;
    try { const r = await hub.shipBoxDo(shipCard.id, n, "takeover", { station: stationId() }); if (r?.card) setShipCard(r.card); }
    catch (e) { setBinPrint({ status: "error", text: `Box ${n} was not taken over: ${e?.message || "no answer from the server"}.` }); return; }
    if (await ensureShipBox(n)) setBinPrint({ status: "done", text: `Box ${n} is on this station now.` });
  }, [shipOn, shipCard, ensureShipBox]);
  // ＋ Put in / Box done on a box held at another station: shown here in full, still held there.
  const peekBox = useCallback(async n => { const bin = await ensureShipBox(n); if (bin) setPeek(p => (p.includes(bin) ? p : [...p, bin])); return bin; }, [ensureShipBox]);
  // The shipment is complete, and this station made it so (the last Box done, the last Finish, the last empty box taken
  // away): every box's "Box N of Y" prints here, once, with a list of where each box is (step 3, 16 Dec 2026). The print
  // is claimed on the hub first (POST /shipments/:sid/labels), so it happens once whatever two stations do at the same
  // moment; a shipment opened again by a late order says so and prints nothing. A failed print can be printed again from
  // the card (it is claimed already).
  const completeShipment = useCallback(async (sid, plan) => {
    if (!sid || !plan || claiming.current.has(sid)) return;
    claiming.current.add(sid);
    try { await hub.shipLabels(sid, { station: me }); }
    catch (e) { claiming.current.delete(sid); if (e?.body?.printedBy !== me) setShipNote(e?.body?.printedBy ? `The shipment's labels printed already at ${stationLabel(e.body.printedBy)}.` : `The shipment's labels did not print: ${e?.message || "no answer from the server"}.`); return; }
    claiming.current.delete(sid);
    const boxes = {};
    await Promise.all(plan.boxes.map(p => hub.shipBox(sid, p.n).then(r => { boxes[p.n] = r.box; }).catch(() => {})));
    const orders = [...new Set(plan.boxes.flatMap(p => p.orders || []))];
    const faces = labelsFor(shipmentFaces(plan, boxes, { customer: orderCustomer, me: String(orderNumber) }), "finishComplete", stationPrintRules());
    const where = orders.length > 1 ? shipmentWhereJobs(plan, { orders, placeName: stationLabel }) : [];
    const labels = [...faces, ...where];
    const again = plan.was ? ` The shipment was ${plan.was} ${plan.was === 1 ? "box" : "boxes"} when its labels printed before: stick these over the old ones.` : "";
    const head = `Shipment complete: ${plan.y} ${plan.y === 1 ? "box" : "boxes"}${orders.length > 1 ? ` (orders ${orders.join(", ")})` : ""}.${again}`;
    setShipComplete({ plan, labels, status: "printing", text: head });
    if (!settings.binLists || !labels.length) { setShipComplete({ plan, labels, status: "done", text: `${head} Box lists are off in Settings: nothing printed.` }); return; }
    printOnTicketRoll(labels, "binlist")
      .then(r => setShipComplete({ plan, labels, status: "done", text: `${head} Printed every box's outside labels${where.length ? " and where each box is" : ""}: ${r.count} ${r.count === 1 ? "label" : "labels"} on ${r.printer}.` }))
      .catch(e => setShipComplete({ plan, labels, status: "error", text: `${head} The labels did not print: ${printProblem(e)} Fix the printer and press Print them again.` }));
  }, [me, orderCustomer, orderNumber, settings.binLists, printOnTicketRoll]);
  completeShipmentRef.current = completeShipment;
  // However the shipment completed (this station's last Box done or Finish, or its 5-second report telling the hub the
  // order finished), the card says so: completed here, labels not printed yet → print them.
  useEffect(() => {
    if (shipOn && shipCard.complete && !shipCard.labelsPrinted && shipCard.completedBy === me && shipCard.labels) completeShipment(shipCard.id, shipCard.labels);
  }, [shipOn, shipCard, me, completeShipment]);
  const reprintShipment = useCallback(() => {
    const c = shipComplete; if (!c?.labels?.length) return;
    setShipComplete({ ...c, status: "printing" });
    printOnTicketRoll(c.labels, "binlist")
      .then(r => setShipComplete({ ...c, status: "done", text: `${c.text.split(" Printed ")[0].split(" The labels did not")[0]} Printed again: ${r.count} ${r.count === 1 ? "label" : "labels"} on ${r.printer}.` }))
      .catch(e => setShipComplete({ ...c, status: "error", text: `The labels did not print: ${printProblem(e)}` }));
  }, [shipComplete, printOnTicketRoll]);
  // Box done on a box of the shipment: closed on the hub first (it may have closed at another station a moment ago), then
  // here with the other orders' garments read from the hub, so its packing list lists everything in it.
  const closeSharedNow = useCallback(async (bin, opts = {}) => {
    bin = String(bin);
    // Only a box open on this screen, under the number the shipment gives it now (Fable's review, 16 Dec 2026: a Box done
    // dialog opened on Box 1 and answered after the merge made it Box 2 closed Station 1's Box 1 in its place).
    if (!binMap || !binEntries(roster, binMap).some(e => String(e.bin) === bin)) { setBinPrint({ status: "error", text: `Box ${bin} was not closed: it is not open on this screen any more (the shipment may have renumbered it). Look at the open boxes and press Box done again.` }); return; }
    const mine = boxInfo[bin]?.ref, onCard = mine ? (shipCard.boxes || []).find(b => b.ref === mine) : null;
    if (onCard && String(onCard.n) !== bin) { refreshShip(); setBinPrint({ status: "error", text: `Box ${bin} was not closed: it is Box ${onCard.n} on the shipment now. Try again in a moment.` }); return; }
    let box = null;
    try { box = (await hub.shipBox(shipCard.id, bin)).box; } catch (e) {
      if (e?.status === 404) return binFull(bin, opts);
      if (e?.body?.merged) refreshShip();   // the shipment was joined with another a moment ago: the card sync gives the box its new number
      setBinPrint({ status: "error", text: `Box ${bin} was not closed: ${e?.body?.merged ? "the shipment was joined with another and its boxes renumbered" : e?.message || "no answer from the server"}. Try again.` }); return;
    }
    // Never another station's box under this number (S06, 16 Dec 2026: after a merge the Packer's Box 1 became Box 2, and
    // Box done closed 262181's open Box 1 in its place): the hub's box must be this screen's, by its `ref` when both know one.
    if (boxInfo[bin]?.ref && box?.ref !== boxInfo[bin].ref) { refreshShip(); setBinPrint({ status: "error", text: `Box ${bin} was not closed: its number changed on the shipment. Try again in a moment.` }); return; }
    // With no ref kept here (an order saved before the screen kept them), a box another station holds open is not closed
    // under this number: it may be that station's box of the same number after a merge.
    if (!boxInfo[bin]?.ref && box?.ref && refsHere.has(box.ref)) { refreshShip(); setBinPrint({ status: "error", text: `Box ${bin} was not closed: the shipment's Box ${bin} is another box of this screen under its new number. Look at the boxes with the supervisor.` }); return; }
    if (!boxInfo[bin]?.ref && heldElsewhere(box || {}, bin)) { refreshShip(); setBinPrint({ status: "error", text: `Box ${bin} was not closed: the shipment's Box ${bin} is open at ${stationLabel(box.holder)}, and this screen cannot tell it is the same box. Look at the boxes with the supervisor.` }); return; }
    // What went in ("What went in?"): this order's garments not ticked come out of the box on the hub too.
    if (Array.isArray(opts.ids)) {
      const chosen = new Set(opts.ids.map(String)), mineThere = (box.items || []).filter(i => i.order === String(orderNumber));
      const out = mineThere.filter(i => !chosen.has(i.id)).map(i => `${orderNumber}|${i.id}`);
      if (out.length) await hub.shipBoxDo(shipCard.id, bin, "out", { keys: out }).catch(() => {});
    }
    closingHere.current.add(String(bin));
    let closed = null;
    try {
      closed = await hub.shipBoxDo(shipCard.id, bin, "close", { station: stationId(), order: String(orderNumber), weight: opts.weight, size: opts.size || boxInfo[bin]?.size || "" });
      if (closed?.card) setShipCard(closed.card);
    } catch (e) {
      closingHere.current.delete(String(bin));
      if (e?.body?.closed) { refreshShip(); return; }   // closed at another station a moment ago: the card sync closes it here and says where
      setBinPrint({ status: "error", text: `Box ${bin} was not closed: ${e?.message || "no answer from the server"}. Try again.` }); return;
    }
    const others = (box.items || []).filter(i => i.order !== String(orderNumber));
    const carriedNow = [...carried.filter(c => !(c.bin === bin && c.shipment)), ...(others.length ? [{ bin, shipment: true, from: [...new Set(others.map(i => i.order))], orders: [...new Set(others.map(i => i.order))], label: shipItemsLabel(others), items: others }] : [])];
    setCarried(carriedNow); setPeek(p => p.filter(x => x !== String(bin)));
    sentOwn.current[bin] = undefined;
    binFull(bin, { ...opts, carriedNow });
    setTimeout(() => closingHere.current.delete(String(bin)), 0);
    if (closed?.completed) completeShipment(closed.card?.id || shipCard.id, closed.labels);   // the last box of a complete shipment
  }, [shipCard, binFull, orderNumber, boxInfo, carried, refreshShip, completeShipment, binMap, roster, heldElsewhere, refsHere]);
  const closeShared = useCallback(async (bin, opts = {}) => {
    if (!shipOn) return binFull(bin, opts);
    closeBusy.current += 1;   // no renumbering under this close (the renumber effect waits for it)
    try { return await closeSharedNow(bin, opts); } finally { closeBusy.current -= 1; }
  }, [shipOn, binFull, closeSharedNow]);
  // Which open boxes this station shows in full (held here, peeked, or new and not on the card yet), and the rest of the
  // shipment's open boxes as small cards ("At Station 2", "let go").
  // The shipment's box that is this screen's box `bin`: by number, and by ref when the screen knows one (isShipBoxOf), so a
  // box of another station that only has the same number after a merge is never taken for it.
  const holderOf = useMemo(() => Object.fromEntries(openBins.map(b => [String(b.bin), (shipCard?.boxes || []).find(c => isShipBoxOf(c, String(b.bin)))]).filter(([, c]) => c)), [shipCard, openBins, isShipBoxOf]);
  const openShown = useMemo(() => (shipOn ? openBins.filter(b => { const c = holderOf[String(b.bin)]; return !c || c.holder === me || peek.includes(String(b.bin)); }).map(b => ({ ...b, where: holderOf[String(b.bin)]?.holder || "" })) : openBins), [shipOn, openBins, holderOf, peek, me]);
  const awayBoxes = useMemo(() => {
    if (!shipOn) return [];
    const shown = new Set(openShown.map(b => String(b.bin)));
    return (shipCard.boxes || []).filter(b => b.state === "open" && !(shown.has(String(b.n)) && isShipBoxOf(b, String(b.n)))).map(b => ({ ...b, holderName: b.holder ? stationLabel(b.holder) : "" }));
  }, [shipOn, shipCard, openShown, isShipBoxOf]);
  // Over the weight limit at ⚖ Weigh (the owner, 8 Dec 2026): the limit (Settings → Packing, 45 lb unless set) and what a
  // garment of the box weighs, by the box model (estimates until boxes are weighed), for "take out about N".
  const weighCap = Number(settings.boxWeightCap) || BOX_PRIOR.weightCap;
  // Start a box's hint (11 Dec 2026): the boxes what was chosen needs, "1 large + 1 small" past one large box (predictBox's
  // `parts`). A box suggestion like any other, so only once the model is trusted (boxReady; the owner, 30 Nov 2026).
  const planFor = useCallback((rowIds, extraSizes = []) => {
    const ids = new Set((rowIds || []).map(String));
    const rows = [...roster.filter(r => ids.has(String(r._id))), ...extraSizes.map(size => ({ size }))];
    return rows.length ? predictBox(binCounts(rows, stitched), boxModel) : null;
  }, [roster, stitched, boxModel]);
  const pieceFor = useCallback(bin => { const rows = inBox(bin); return rows.length ? weightOf(binCounts(rows, stitched), boxModel) / rows.length : null; }, [inBox, stitched, boxModel]);
  // A box list printed from the Print menu counts as printed (packing audit, 3 Dec 2026: Finish printed it again): its
  // inside labels by what is in the box now, its outside pair as it read (floor note 30, 8 Dec 2026: a copy printed before
  // every box was closed says "Box 3" alone, so Finish still prints the "Box 3 of 4" one; a copy with "of 4" stands for it).
  const recordMenuPrint = useCallback(labels => {
    const bins = [...new Set((labels || []).filter(l => l && l.bin !== undefined && l.bin !== "" && !/^NOT IN BOX/.test(l.head || "") && !l.damaged).map(l => String(l.bin)))];
    if (!bins.length) return;
    const boxes = packBoxes({ orderNumber, roster, binMap, closedBins, carried, flags: packFlags });
    setPrinted(x => {
      const inside = { ...(x.inside || {}) }, paper = { ...x.paper };
      for (const bin of bins) {
        const mine = labels.filter(l => String(l.bin) === bin), b = boxes.find(y => String(y.bin) === bin);
        if (b && insideOf(mine).length) inside[bin] = insideSig(b.rows);
        if (outsideOf(mine).length) paper[bin] = labelSig(outsideOf(mine));   // as it read: one without "of Y" does not stand for Finish's (note 30)
      }
      return { ...x, inside, paper };
    });
  }, [orderNumber, roster, binMap, closedBins, carried, packFlags]);
  // "Print again" on a closed box: the operator's own reprint, so it always prints. Before the outside labels printed at
  // Finish, only the inside one (the packing list: 3 Dec 2026); after, all of them.
  const reprintBinList = useCallback(bin => {
    const b = binSummary.find(x => String(x.bin) === String(bin)); if (!b) return;
    const all = listOf(b.bin, b.label, true), outsideDone = printed.paper[String(bin)] !== undefined;
    const lists = outsideDone ? all : insideOf(all);
    if (!lists.length) return;
    const rowsNow = packBoxes({ orderNumber, roster, binMap, closedBins, carried, flags: packFlags }).find(x => String(x.bin) === String(bin))?.rows || [];
    setBinPrint({ status: "printing", text: `Box ${bin} labels` });
    printOnTicketRoll(lists, "binlist")
      .then(res => {
        setClosedBins(prev => listReprinted(prev, bin));
        setPrinted(x => ({ ...x, inside: { ...(x.inside || {}), [String(bin)]: insideSig(rowsNow) } }));
        setBinPrint({ status: "done", text: `Box ${bin} ${outsideDone ? "labels" : "packing list"} printed again: ${res.count} ${res.count === 1 ? "label" : "labels"} on ${res.printer}` });
      })
      .catch(e => setBinPrint({ status: "error", text: `Box ${bin} labels. ${printProblem(e)}` }));
  }, [binSummary, listOf, printOnTicketRoll, printed.paper, orderNumber, roster, binMap, closedBins, carried, packFlags]);

  const [showFinish, setShowFinish] = useState(false);
  // Finish order prints the list of every open box and then STAYS on the
  // "order is done" screen (`finished`: how the printing went). The order is
  // cleared by "New order" there, not before, so the lists can be printed
  // again and a reload still has the order.
  const [finished,   setFinished]   = useState(null);    // { status: "printing" | "done" | "error" | "none", text }
  // "Where is the damage" with its flag not yet recorded (`pending`, since 1 Dec 2026): the last such
  // screen, and whether it was left by its own Back, Done or Skip (`locateLeft`). Left any other way
  // (the roster's Mark menu, a new scan over it), its flag is recorded unmarked, as Skip would.
  const pendingLocate = useRef(null);
  const locateLeft = useRef(false);
  // The end of "where is the damage" (Done or Skip): see actions.locateDone.
  const finishLocate = useCallback((o, spots) => {
    const marked = cleanSpots(spots);
    const put = l => { if (!l || l.id !== o.entryId) return l; const { locating: _locating, ...rest } = l; return { ...rest, garment: o.garment, spots: marked }; };
    setLog(prev => prev.map(put)); setLastResult(put);
    setOverlay({ ...o, mode: "supervisor", spots: marked });
  }, []);
  // A flag still on "where is the damage" is let go unmarked first (Skip), so its ticket
  // prints here before the order can be cleared (review round 3, 24 Nov 2026).
  // Reads not confirmed (the scan journal) first get a check step, not the confirm (the owner, 30 Nov 2026: "give the
  // operator a chance to check what's wrong and what was missed"): Check them, or Finish anyway (finishAnyway).
  // A result on the screen (a green, a list, a red, ALREADY DONE) is answered first: Finish order does nothing while
  // one is up, as Upload & scan and Flag it do (review, 30 Nov 2026: a list left up was not counted by the check step,
  // and the order finished with the garment boxed and no pass). The header's button is greyed and says so.
  const askFinish    = useCallback(() => {
    if (overlay && !isRecordedScreen(overlay)) { setError("A scan result is on the screen: answer it first (pass, pick, flag or retry), then Finish order."); return; }
    if (overlay?.mode === "locate") finishLocate(overlay, []);
    setShowRosterComplete(false);
    if (notConfirmed.length > 0) { setShowNotConfirmed(false); setShowFinishCheck(true); return; }
    setShowFinish(true);
  }, [overlay, finishLocate, notConfirmed.length]);
  const finishAnyway = useCallback(() => { setShowFinishCheck(false); setShowNotConfirmed(false); setShowFinish(true); }, []);
  // Boxes left open at Finish order for a ship-with order: their lists do not print (they are not full).
  const keptOpen = useRef(new Set());
  // Finish order's printing (finishGroupsOf above): on a complete order every box's paperwork and the sign-off ticket;
  // on one that is not, what it waits for (open items) and the sign-off ticket, and the done screen offers Finish later.
  // Only what has not printed yet, unless `again` (the done screen's "Print the lists again").
  const printFinishLists = useCallback((note = "", again = false) => {
    const groups = finishGroupsOf(again, keptOpen.current);   // a box kept open for the ship-with order prints with the order that closes it (review, 24 Nov 2026)
    const pre = note ? note + " " : "", waiting = !complete;
    const shortN = complete ? summaryNow.counts.short || 0 : 0, lateShip = complete && !shortN && !!printed.shipped;
    // Shipping short (the owner, 3 Dec 2026): said plainly, on the done screen too (`shortShip`).
    const shipWords = shortN ? ` Shipping short: ${shortN} ${shortN === 1 ? "garment follows" : "garments follow"} later (${jerseyList(summaryNow.missing.marked.filter(r => r.scanned === "short"), 5)}). The MISSING list names ${shortN === 1 ? "it" : "them"} for the order form; Finish later keeps the order until ${shortN === 1 ? "it comes" : "they come"} back.` : "";
    const waitWords = (waiting ? ` Not complete yet (${openWords(openParts(summaryNow.counts)) || "garments in no box"}): the boxes' outside labels print when every garment has passed. Finish later keeps the order until then.` : "") + shipWords;
    const st = { waiting, ...(shortN ? { shortShip: shortN } : {}) };
    if (!groups.length) { setFinished({ status: "none", ...st, text: pre + (settings.binLists ? (waiting ? "Nothing new to print: the open-items lists and the sign-off ticket are as they printed." : lateShip ? "The boxes that shipped short do not print again, and nothing new is packed: nothing new to print." : "Every box's labels and the sign-off ticket have printed already: nothing new to print.") : "Box lists are switched off in Settings.") + waitWords }); return; }
    const words = waiting ? "what the order waits for (missing, damaged, extras) and the sign-off ticket"
      : shortN ? "the labels of every box that ships, the MISSING list and the sign-off ticket"
      : lateShip ? "the late garments' packing list (the boxes that shipped before do not print again) and the sign-off ticket"
      : finishPrintWords(groups.map(g => g.key));   // what really printed: a box left open for a ship-with order prints nothing
    setFinished({ status: "printing", ...st, text: `${pre}Printing ${words}…` });
    printGroups(groups)
      .then(r => setFinished({ status: "done", ...st, text: `${pre}Printed ${words}: ${r.count} ${r.count === 1 ? "label" : "labels"} on ${r.printer}.${waitWords}` }))
      .catch(e => setFinished({ status: "error", ...st, text: `${pre}Not everything printed. ${printProblem(e)}. Fix the printer and press Print again: what already came out is not printed twice.${waitWords}` }));
  }, [finishGroupsOf, complete, summaryNow, settings.binLists, printGroups, printed.shipped]);
  // `keep`: the boxes the operator left open for the ship-with order. They go to the hub
  // with everything in them (this order's and what they carried) and the orders they serve.
  const finishOrder  = useCallback(async (keep = []) => {
    setShowFinish(false);
    setFinishedAt(Date.now());
    if (shipOn) {
      // The shipment (16 Dec 2026): no box is "left open for an order" any more. Every open box with something in it stays
      // open for the shipment and is let go from this screen; its paperwork prints where it is closed. The outside labels'
      // "Box N of Y" waits for the shipment to be complete (step 3); a shipment of this order alone prints them now.
      const kept = new Set(openBins.filter(b => b.count > 0 || b.carriedCount > 0).map(b => String(b.bin)));
      await Promise.all([...kept].filter(bin => holderOf[bin]?.holder === me).map(bin => hub.shipBoxDo(shipCard.id, bin, "letgo", { station: me }).catch(() => {})));
      const r = await hub.shipOrder({ order: String(orderNumber), state: "finished", station: me, path: shipPath, shipWith }).catch(() => null);
      if (r?.card) setShipCard(r.card);
      keptOpen.current = kept;
      shipNums.current = null;
      const toCome = (r?.card || shipCard).orders.filter(o => o.order !== String(orderNumber) && o.state !== "finished").map(o => o.order);
      if (r?.completed) completeShipment(r.card.id, r.labels);   // this order was the last of the shipment, every box closed
      printFinishLists(kept.size ? `${[...kept].map(b => `Box ${b}`).join(", ")} ${kept.size === 1 ? "stays" : "stay"} open for the shipment${toCome.length ? ` (${toCome.join(", ")} still to come)` : ""}: ${kept.size === 1 ? "its labels print" : "their labels print"} where ${kept.size === 1 ? "it is" : "they are"} closed.` : "");
      return;
    }
    const kept = new Set(keep.map(String));
    let note = "";
    // A ship-with order sends its whole set of open boxes at every Finish, also none, so a second
    // Finish replaces what the first left on the hub instead of adding to it (code review M15).
    if (kept.size || shipWith.length) {
      const boxes = openBins.filter(b => kept.has(String(b.bin))).map(b => {
        const prev = carried.filter(c => c.bin === b.bin), own = binContents(roster, binMap, closedBins, b.bin);
        return { orders: [...new Set([...prev.flatMap(c => c.orders || []), String(orderNumber), ...shipWith].map(String).filter(Boolean))], by: binFieldOf(binMap),
          key: b.keys?.[0] || "", keys: b.keys || [], label: b.label, bin: b.bin, size: boxInfo[b.bin]?.size || "",   // a box of several teams: all of them (review, 30 Nov 2026)
          items: [...prev.flatMap(c => c.items || []), ...own.map(r => ({ order: String(orderNumber), number: r.number, name: r.name, size: r.size, team: r.team, ...(r.item ? { item: r.item } : {}), stitched }))] };   // stitched: the next order counts their room as this order's construction (9 Dec 2026)
      });
      // run: finished again, the same boxes are replaced on the hub, not added twice (M15).
      try {
        const r = await hub.leaveBoxesOpen({ boxes, station: stationId(), order: String(orderNumber), run: orderRun });
        const taken = r?.taken || [];   // taken by the next order since the last Finish: in that order's hands now
        if (kept.size) note = `${boxes.length} ${boxes.length === 1 ? "box is" : "boxes are"} left open for order ${shipWith.join(", ")} (${boxes.map(b => "Box " + b.bin).join(", ")}).`;
        if (taken.length) note += ` ${taken.map(t => `Box ${t.bin} was already taken by order ${t.order || "?"}`).join("; ")}: it is in that order's hands, nothing to do for it here.`;
      }
      catch (e) {
        if (kept.size) { kept.clear(); note = `The boxes could NOT be left open on the server (${e.message}): their lists print now, like a full box.`; }
        else note = `The server could not be told that no box is left open (${e.message}): boxes an earlier Finish of this order left open may still be offered to the next order.`;
      }
    }
    keptOpen.current = kept;
    // Every box is closed now: the outside labels print as "Box X of Y", Y with the ship-with orders' boxes (note 30).
    // A ship-with order asks the hub at every Finish: what its ship-with orders still owe prints as STILL TO COME (9 Dec 2026).
    if (complete || shipWith.length) { const place = await shipNumbers(); if (complete) shipNums.current = place; }
    printFinishLists(note);
  }, [printFinishLists, openBins, carried, roster, binMap, closedBins, orderNumber, orderRun, shipWith, boxInfo, complete, shipNumbers, stitched, shipOn, shipCard, holderOf, me, shipPath, completeShipment]);
  // New order clears the order from this station, so it first sends one last report and waits
  // for the hub to answer: with the hub away the station held the only full copy and New order
  // deleted it (code review M16; Finish later already waited the same way). The hub away, the
  // done screen says so and keeps the order; "Start a new order anyway" is a click, never a key.
  const [unsent, setUnsent] = useState("");
  const [sendingLast, setSendingLast] = useState(false);
  const newOrder     = useCallback(async (anyway = false) => {
    // A result still on screen under the done screen ends "neworder" (the scan journal), in the last report too.
    const lastJournal = endOpen(journal, "neworder");
    if (lastJournal !== journal) setJournal(lastJournal);
    if (anyway !== true) {
      setSendingLast(true);
      // At most 10 s: a server that takes the call and never answers must not leave the screen stuck.
      try { await Promise.race([reportNow({ journal: lastJournal }), new Promise((_, no) => setTimeout(() => no(new Error("no answer in 10 s")), 10000))]); }
      catch (e) { setSendingLast(false); document.activeElement?.blur?.(); setUnsent(`The server did not answer (${e.message}), so it may not have this order's last scans. New order would delete the order from this station. Check the network and press New order again.`); return; }
      setSendingLast(false);
    }
    setUnsent("");
    setFinished(null); setShowPrint(false); setTeamLabelsDone("");
    if (hubRosterId) hub.removeRoster(hubRosterId).catch(() => {});   // the hub keeps the order's record and sheets in its ledger
    if (pickedUp) { dropOrder(pickedUp.key).catch(() => {}); if (pickedUp.hubId) hub.dropUnfinished(pickedUp.hubId).catch(() => {}); }   // finished: out of the unfinished pile, and its file off the server's disk
    resetOrder();
  }, [resetOrder, hubRosterId, pickedUp, reportNow, journal]);
  // ── Finish later (23, 24): the order, whole, goes to the server's disk; any station picks it up ──
  const [showPark, setShowPark] = useState(false);
  const [parkErr,  setParkErr]  = useState("");
  const [parking,  setParking]  = useState(false);
  // What Finish later prints when asked (the owner, 9 Dec 2026: an order put aside has something flagged or missing, so
  // its lists print here, not at Finish order): the not-in-box list (the MISSING list: every garment in no box, and why)
  // and each box's packing list (what is in it), a box's only when it did not print as it is now. → [{ key, labels, apply }],
  // `apply` the print record after that group is out (the parked copy is saved with it, so a pick-up does not print it again).
  const parkPrintGroups = useCallback(() => {
    if (!settings.binLists) return [];
    // Only the MISSING list (UAT, 14 Dec 2026): the packing lists that go inside the boxes are not printed here.
    const groups = [];
    for (const part of openItems.filter(x => x.key === "missing")) groups.push({ key: part.key, labels: part.labels, apply: x => ({ ...x, open: { ...x.open, [part.key]: part.sig } }) });
    return groups;
  }, [settings.binLists, openItems]);
  const parkOrder = useCallback(async (printedNow = null) => {
    const st = stationId(), summary = outOf(roster);
    const kind = orderRole || kindOfRole(role);
    // The read on screen ends "parked", and the hub's ledger hears it first (review, 30 Nov 2026: it kept the read
    // open, so no Not confirmed count or report had it); the parked copy keeps only the not-confirmed reads' pictures
    // (trimJournal level 1: the passed and flagged ones are the log's, and the body has a 20 MB cap).
    const parkedJournal = endOpen(journal, "parked");   // not set here: the order is cleared once the server has it, and kept as it is if not
    const session = { sessionStarted: true, role, orderRole: kind, roster, rosterFile, orderNumber, orderRun, hubRosterId: null, operatorName, notes, jerseyType, stopSign, tacking, handTag, garment: orderGarment, customer: orderCustomer, log, journal: trimJournal(parkedJournal, 1), binMap, closedBins, shipWith, carried, boxLabelled, boxInfo, printed: printedNow || printed, firstScanTime, idleSpells, awaySpells, vigil: vigilRef.current.state(), inspect: inspectRef.current.state(), flags: flagsRef.current, construction, labels: orderLabelState(), ...(noInspection ? { noInspection: true } : {}), ...(shipMode ? { shipMode: true } : {}), ...(packedOnly ? { packedOnly: true } : {}) };   // shipMode and packedOnly as the saved session keeps them, so the order picked up is still in its shipment (16 Dec 2026)
    setParking(true); setParkErr("");
    await Promise.race([reportNow({ journal: parkedJournal }), new Promise((_, no) => setTimeout(() => no(new Error("no answer in 10 s")), 10000))]).catch(() => {});   // the park below says whether the server is there
    try { await hub.parkOrder({ id: pickedUp?.hubId || undefined, station: st, order: orderNumber, run: orderRun, operator: operatorName, jerseyType, kind: kind === "sorter" ? "sorter" : "", ...summary, out: outList(roster, log), session }); }
    catch (e) { setParkErr(`The order could NOT be saved on the server (${e.message}). Nothing was lost: it is still open here. Try again, or call the supervisor.`); return; }
    finally { setParking(false); }
    // The shipment boxes this station holds are let go by the hub's park route itself (16 Dec 2026, scenario 11), so they
    // go also when the shipment card has not loaded yet, and from the Resume dialog's set-aside too.
    if (pickedUp?.key) dropOrder(pickedUp.key).catch(() => {});   // an old copy on this PC, from before the server kept them
    if (hubRosterId) hub.removeRoster(hubRosterId).catch(() => {});
    setShowPark(false); setParkErr("");
    resetOrder();
  }, [roster, role, orderRole, rosterFile, orderNumber, orderRun, hubRosterId, operatorName, notes, jerseyType, construction, stopSign, tacking, handTag, orderGarment, orderCustomer, log, journal, binMap, closedBins, shipWith, carried, boxLabelled, boxInfo, printed, firstScanTime, idleSpells, awaySpells, pickedUp, resetOrder, reportNow, noInspection, shipMode, packedOnly]);
  // Pick an unfinished order up again, at any station: the server says this station has it
  // now (another station gets "open on Station N"), then sends the whole order. One put
  // aside before the server kept them is taken from this PC, or rebuilt from the order's record.
  // Finish later with its lists (the owner, 9 Dec 2026): print first, then put the order aside. A printer that fails stops
  // here with the order still open (nothing is lost), and says so; "Finish later, no print" still puts it aside.
  const parkWithLists = useCallback(async () => {
    const groups = parkPrintGroups();
    let now = printed;
    if (groups.length) {
      setParking(true); setParkErr("");
      try { await printGroups(groups.map(g => ({ ...g, done: () => { now = g.apply(now); } }))); }
      catch (e) { setParkErr(`Not printed: ${printProblem(e)}. The order is still open here. Try again, or press Finish later, no print.`); setPrinted(now); setParking(false); return; }
      setPrinted(now); setParking(false);
    }
    await parkOrder(now);
  }, [parkPrintGroups, printed, printGroups, parkOrder]);
  const pickUpOrder = useCallback(async ({ hubEntry }) => {
    const mine = kindOfRole(role);
    if (!hubEntry) return;
    if (kindOfEntry(hubEntry) !== mine) throw new Error(`Order ${hubEntry.order} is for ${mine === "sorter" ? "an inspector" : "a sorter"}.`);
    try { await hub.takeUnfinished(hubEntry.id, stationId(), operatorName); }
    catch (e) {
      if (e.status === 409) throw new Error(`Order ${hubEntry.order} is open on ${stationLabel(e.body?.openOn?.station)} right now (${e.body?.openOn?.operator || "someone"}). One station works an order: ask the supervisor to free it if that is wrong.`);
      throw new Error(`Could not reach the server (${e.message}). Try again in a moment.`);
    }
    try {
      const got = await hub.unfinishedOrder(hubEntry.id).catch(e => (e.status === 404 ? null : Promise.reject(e)));
      const entry = got?.entry || hubEntry;
      let session = got?.session ? applyCheckOff({ session: got.session }, entry).session : null;
      if (!session) {
        const old = await listOrders().then(a => a.find(r => r.key === entry.key)).catch(() => null);
        if (old) session = applyCheckOff(old, entry).session;
        else {
          const r = await hub.orders(entry.order);
          const o = (r.orders || []).find(x => `${x.station}|${x.order}|${x.run || 0}` === entry.key) || (r.orders || [])[0];
          if (!o) throw new Error("the server has no record of it any more");
          const p = packFromRecord(o);
          session = { sessionStarted: true, roster: p.roster, rosterFile: o.rosterFile || null, orderNumber: String(o.order), orderRun: o.run || Date.now(), notes: o.notes || "", jerseyType: o.jerseyType || "", garment: o.garment || rosterGarment(p.roster) || "", customer: o.customer || "", labels: { version: o.labelsVersion || LABELS_NONE },
            log: p.flags.map(f => ({ ...f, status: S_FLAGGED })), binMap: p.binMap, closedBins: p.closedBins, boxLabelled: [], boxInfo: {}, printed: { paper: {}, open: {}, signoff: "" }, firstScanTime: o.firstSeen || null, idleSpells: [], awaySpells: [] };
        }
      }
      resumeSession({ ...session, orderRole: kindOfSession(session) === "sorter" || entry.kind === "sorter" ? "sorter" : "inspector", pickedUp: { key: entry.key, hubId: entry.id } });
    } catch (e) {
      hub.releaseUnfinished(hubEntry.id).catch(() => {});   // not opened after all: free it for another station
      throw new Error(`Order ${hubEntry.order} could not be opened: ${e.message}`);
    }
  }, [resumeSession, role, operatorName]);
  // The order on this station, as the Print menu takes it (printjobs.js).
  const printPack = useMemo(() => !sessionStarted || !roster.length ? null
    : { orderNumber, roster, binMap, closedBins, carried, flags: log.filter(l => l.status === S_FLAGGED), station: stationId(), plan: null, finished: !!finishedAt, garment: orderGarment, customer: orderCustomer, operator: operatorName, ...(printed.shipped ? { shipped: printed.shipped } : {}), ...(printed.ship ? { final: true, ship: printed.ship } : {}) },   // ship: "Box X of Y" once the outside labels printed with it (note 30)   // finished: on the done screen a jersey never scanned is short (isLastBox)
  [sessionStarted, roster, orderNumber, binMap, closedBins, carried, log, finishedAt, orderGarment, orderCustomer, operatorName, printed.shipped, printed.ship]);
  const flagTag = useCallback(reason => severityOf(reason).tag, []);

  // Sign out leaves the station, not the order: an unfinished order stays saved
  // on this PC and is offered to the next person who signs in here (a mistaken
  // Sign out mid-order used to wipe it). The page reloads so nothing of the
  // previous operator lingers in memory.
  // A result on screen, or reads not confirmed (the scan journal, 30 Nov 2026), also ask first; the result
  // on screen is saved ended "signout", so it comes back under Not confirmed.
  const signOut = useCallback(async () => {
    const open = resultUp ? " A scan result is on the screen and not confirmed: it is kept under Not confirmed." : "";
    const nc = notConfirmed.length ? ` ${notConfirmed.length} ${notConfirmed.length === 1 ? "read is" : "reads are"} not confirmed.` : "";
    if (sessionStarted && (log.length > 0 || resultUp || notConfirmed.length > 0) && !(await askConfirm(`Sign out? Order ${orderNumber || "—"} stays on this station — the next person to sign in here can resume it.${open}${nc}`, { ok: "Sign out" }))) return;
    if (sessionStarted && savedRef.current && journal.some(e => e.ended === null)) {
      const out = endOpen(journal, "signout");
      saveSession({ ...savedRef.current, journal: out });
      // …and the hub hears it before the page goes (review, 30 Nov 2026: nobody may resume here). At most 3 s, then on.
      await Promise.race([reportNow({ journal: out }), new Promise(ok => setTimeout(ok, 3000))]).catch(() => {});
    }
    clearSignIn();
    // Free the station at once (another PC may sign in on it), but keep it on the board with its
    // day tally and the flags still on their way to the supervisor: deleting it lost both (code review M8).
    hub.signOutStation(stationId()).catch(() => {});
    window.location.reload();
  }, [sessionStarted, log.length, orderNumber, resultUp, notConfirmed.length, journal, reportNow]);

  // ── Camera ────────────────────────────────────────────────────────────────
  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    gateRef.current.disarm(); setArmed(false);
    setCameraOn(false);
  }, []);

  const startCamera = useCallback(async () => {
    setError(null);
    try {
      const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
      const fallback = { facingMode: "environment", ...size };
      let stream;
      if (settings.cameraId) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: settings.cameraId }, ...size }, audio: false });
        } catch (e) {
          // The saved camera is not on this machine (another PC, unplugged, or the browser gave it a new id):
          // use whatever camera there is rather than refusing to start.
          if (e?.name !== "OverconstrainedError" && e?.name !== "NotFoundError") throw e;
          console.log(`[camera] saved camera not found (${e.name}) — using the default camera`);
          stream = await navigator.mediaDevices.getUserMedia({ video: fallback, audio: false });
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({ video: fallback, audio: false });
      }
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      stream.getVideoTracks().forEach(t => { t.onended = () => { setError("Camera disconnected — check the USB cable, then press Start Camera."); stopCamera(); }; });
      setCameraOn(true);
      try { const devs = await navigator.mediaDevices.enumerateDevices(); setCameras(devs.filter(d => d.kind === "videoinput")); } catch { /* no device list; the dropdown stays on default */ }
    } catch (e) {
      setError(e?.name === "NotFoundError" || e?.name === "OverconstrainedError"
        ? "No camera found on this PC. Plug one in, or choose another in Settings."
        : "Camera access denied. Click the camera icon in your browser's address bar.");
      // List the cameras anyway so Settings can offer whatever is here.
      try { const devs = await navigator.mediaDevices.enumerateDevices(); setCameras(devs.filter(d => d.kind === "videoinput")); } catch { /* no device list */ }
    }
  }, [settings.cameraId, stopCamera]);

  // ── Core scan ─────────────────────────────────────────────────────────────
  const doRunScan = useCallback(async (base64, dataUrl, recapture = null, { auto = false } = {}) => {
    // One scan at a time (code review of 23 Nov 2026, M1). The `scanning` state only reaches doTriggerScan
    // after a re-render, so two presses in the same moment both saw "not scanning" and both scanned, and the
    // second result replaced the first without recording it. This ref is set at once and checked first.
    if (scanBusyRef.current) return;
    scanBusyRef.current = true;
    const takenAt = Date.now();   // when the frame was taken (the scan journal's `at`)
    const version = rosterVersion.current;
    if (!firstScanTime) setFirstScanTime(Date.now());
    gateRef.current.disarm(); setArmed(false);
    setScanning(true); setRetried(null);
    setThumb(dataUrl);
    playTone("scan");

    const readOne = async (b64, url) => {
      if (REPLAY_ON && replayReadRef.current) return replayReadRef.current;   // replay: yesterday's read stands in for the camera (src/lib/replay.js)
      // Send a smaller frame than the camera gives: same read, faster answer.
      // The model settings: .env.local's (config.js), with the admin panel's on top on development
      // and testing (phase 6; /config never hands them to a production station). Read at each scan.
      const ai = { model: MODEL, effort: EFFORT, thinking: THINKING, maxPx: SEND_MAX_PX, ...(cachedFloorConfig()?.ai || {}) };
      const sendB64 = await frameForUpload(url, ai.maxPx).catch(() => b64);
      const t0 = Date.now();
      const r = await readJersey({ base64: sendB64, model: ai.model, effort: ai.effort, thinking: ai.thinking, station: stationId(), orderNumbers: scanRoster.filter(x => !isDone(x)).map(x => x.number) });
      console.log(`Read in ${Date.now() - t0} ms: #${r.number}${r.number_complete ? "" : "?"} ${r.name}${r.name_complete ? "" : "…"}${r.laid_flat ? "" : " [not flat]"} (${r.jersey_colour || "?"}${r.trim_colour ? "/" + r.trim_colour : ""}; sleeves: ${r.sleeve_numbers.join(",") || "—"}; number ${r.number_position || "?"}${r.obstruction ? "; " + r.obstruction : ""}) — tokens in ${r.usage?.input_tokens}, out ${r.usage?.output_tokens}`);
      return r;
    };
    const matchOf = d => holdBack(matchRead(scanRoster, d));   // the read as the matcher's options: src/lib/scanpolicy.js

    let detected = { name: "", number: "" };
    let apiError = null;
    let m = null;
    let check = null;   // { agreed, second } when this scan was double-checked
    try {
      detected = await readOne(base64, dataUrl);
      m = matchOf(detected);
      // A jersey that is not the right way up reads 6 as 9, 18 as 81. When the
      // number read has such a twin open on the roster, turn the frame upright
      // and read it again; the upright read wins when it is whole and differs
      // only the way a turn would, otherwise the operator is asked with both.
      // The model mixes up left and right, so a turn can land upside down:
      // keep turning by what the latest read says, up to two more times.
      if (uprightRotation(detected.orientation) && turnMatters(detected, scanRoster) && version === rosterVersion.current) {   // the rows the matcher sees (scanRoster), not the raw roster (code review, low finding)
        let frame = dataUrl, total = 0, d2 = detected;
        for (let i = 0; i < 3 && uprightRotation(d2.orientation); i++) {
          const turn = uprightRotation(d2.orientation); total = (total + turn) % 360;
          const turned = await rotateDataUrl(frame, turn); if (!turned) break;
          console.log(`[upright] #${d2.number} on a garment that is ${d2.orientation} — turning the frame ${turn}° and reading again`);
          frame = turned; d2 = await readOne(turned.split(",")[1], turned);
        }
        if (d2 !== detected) {
          const r = settleTurned(detected, m, d2, matchOf(d2));
          if (!r.agreed) console.log("[upright] the turned read is not settled — asking the operator");
          detected = r.read || d2; m = r.match;
        }
      }
      // The STOP patch on a photo of a garment that is not the right way up (the co-op, 30 Nov
      // 2026): the read places the patch and judges its turn badly on a turned picture, and a
      // patch in its place must not go dark yellow for that. On an order with the patch, a turned
      // photo whose answer is not a clean yes is turned upright and read again for the patch
      // alone: the upright read's answer stands when it says the garment is upright. The match,
      // the number and the name stay those of the reads above.
      if (stopSignRef.current && detected.stop_sign !== "yes" && detected.jersey_present !== false && uprightRotation(detected.orientation) && version === rosterVersion.current) {
        // The model mixes up left and right: keep turning by what the latest read says, up to
        // three times, as for a 6 that may be a 9 above. Never upright: a patch it did see
        // (wrong place, turned) is left in its place, generous; "no" or unseen stay as read.
        let frame = dataUrl, d3 = detected;
        for (let i = 0; i < 3 && uprightRotation(d3.orientation); i++) {
          const turned = await rotateDataUrl(frame, uprightRotation(d3.orientation)); if (!turned) break;
          console.log(`[stop sign] "${d3.stop_sign || "not seen"}" on a garment that is ${d3.orientation} — reading the upright frame for the patch`);
          frame = turned; d3 = await readOne(turned.split(",")[1], turned);
        }
        const stop = d3.orientation === "upright" ? d3.stop_sign : ["misplaced", "turned"].includes(detected.stop_sign) ? "yes" : detected.stop_sign;
        detected = { ...detected, stop_sign: stop };
      }
      // Self-check: checks are owed after a mistake, so read a second frame and
      // let the two reads settle the screen between them — green only when
      // both say the same jersey. A silent empty-table read is left alone.
      if (!sortingRef.current && vigilRef.current.active && detected.jersey_present !== false && version === rosterVersion.current) {
        const again = recapture ? recapture() : null;
        console.log(`[self-check] ${vigilRef.current.remaining} to go — reading ${again ? "a second frame" : "the frame again"}`);
        const d2 = await readOne(again?.base64 || base64, again?.dataUrl || dataUrl);
        const r = reconcile(detected, m, d2, matchOf(d2));
        check = { agreed: r.agreed, second: d2 };
        if (!r.agreed) console.log("[self-check] the two reads disagree — asking the operator");
        m = r.match;
        // Agreed: the screen and the log take the read the match came from (reconcile's `read`, the
        // fuller one), and its picture. The second read used to be kept whichever matched (code review, low finding).
        if (r.agreed && r.read) { detected = r.read; if (r.read === d2 && again) dataUrl = again.dataUrl; }
      }
    } catch (e) {
      apiError = e.message;
    }

    if (version !== rosterVersion.current) { scanBusyRef.current = false; setScanning(false); return; }   // roster changed mid-flight
    let smallThumb, photo;
    try {
      setThumb(dataUrl);
      smallThumb = await shrinkDataUrl(dataUrl);
      // The photo a flag will carry to the supervisor: the frame cropped to the jersey.
      photo = await cropDataUrl(dataUrl, detected.jersey_box, 640);
    } finally {
      // The scan counts as busy until here, not before the two picture steps above (code review M1): "scanning"
      // used to go false first, and a pedal press or SCAN click while the pictures were made started a new scan
      // whose result replaced this one unrecorded. Nothing below waits, so this and the result screen
      // (setOverlay) land in the same render: there is no moment with neither a scan running nor a result up.
      scanBusyRef.current = false; setScanning(false);
    }
    // `shown` remembers what the app first put on the screen for this jersey,
    // so a correction later can be told apart from the operator answering a
    // question: a green overridden is a mistake, a pick from a list is not.
    // `jid`: the read's scan-journal entry. It rides on `scan` through every screen that follows from
    // this result (pick, reasons, by hand, the size screen…), so whatever takes the result off the screen
    // ends that entry with how it went (endJ).
    const scanId   = Date.now();
    const scanObj  = { id: scanId, jid: scanId, detected, thumb: dataUrl, smallThumb, photo, check, shown: null };
    // Which screen this read gets: src/lib/scanpolicy.js (screenFor), shared with the operator simulation.
    const sc = screenFor({ error: apiError, read: detected, match: m });
    // The scan journal: the read is kept before anything is shown (src/lib/scanjournal.js). A pedal read that
    // saw a garment but no name or number is kept too (ended "noread"); hands-free and the empty table stay silent
    // (the owner, 30 Nov 2026).
    if (sc.mode !== null || (!auto && !sc.empty)) {
      const ctx = journalCtx.current;
      const entry = journalEntry({ scan: { ...scanObj, at: takenAt }, mode: sc.mode, match: sc.match || null, candidates: sc.candidates || [], title: sc.title || (sc.mode === "pick" || sc.mode === "close" ? sc.reason : "") || "", auto, operator: ctx.operator, boxOf: ctx.boxOf, groupOf: ctx.groupOf, at: scanId });
      setJournal(j => openJournal(j, entry));
    }
    // Nothing readable at all — an empty table, or fabric and hands with no
    // name or number in view. There is nothing to enter, so never a red
    // screen: an empty table is learned for hands-free, a pedal press gets a
    // quiet notice for a moment, and the gate re-arms. Nothing in the log.
    if (sc.mode === null) {
      console.log(`[${auto ? "hands-free" : "scan"}] ${sc.empty ? "nothing on the table — learned it" : "no name or number in view"} — waiting for a garment`);
      if (sc.empty) gateRef.current.learnTable(lastScanFrameRef.current);
      if (sc.empty && measureOnRef.current && videoRef.current) { const f = learnTable(videoRef.current); if (f) measureBgRef.current = f; }   // the measuring lines' empty table too
      if (!auto) { setNoJersey(sc.empty ? "No garment in view" : "No name or number in view"); clearTimeout(noJerseyTimer.current); noJerseyTimer.current = setTimeout(() => setNoJersey(""), 2200); }
      armRef.current();
      return;
    }
    // A jersey reached the screen: one of the owed checks is spent on it (not on a failed read).
    if (!apiError && vigilRef.current.scanDone()) setChecksLeft(vigilRef.current.remaining);
    scanObj.shown = sc.shown;
    setOverlay({ mode: sc.mode, scan: scanObj, ...(sc.match ? { match: sc.match } : {}), ...(sc.candidates ? { candidates: sc.candidates } : {}), ...(sc.reason !== undefined ? { reason: sc.reason } : {}), ...(sc.twinOf ? { twinOf: sc.twinOf } : {}), ...(sc.title ? { title: sc.title } : {}) });
    if (sc.tone) playTone(sc.tone);
  }, [scanRoster, firstScanTime]);

  // ── Camera scan trigger ───────────────────────────────────────────────────
  // The current camera frame as { base64, dataUrl }, rotated as the settings
  // say; null when the camera is not live. Used for the scan, the self-check's
  // second frame (doRunScan's `recapture`) and the damage photo.
  const captureFrame = useCallback(() => {
    const video = videoRef.current, canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return null;
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || track.readyState !== "live") return null;
    lastScanFrameRef.current = sampleFrame(video, motionCanvasRef.current);
    const w = video.videoWidth, h = video.videoHeight;
    const rot = Number(settings.rotation) || 0, swap = rot === 90 || rot === 270;
    canvas.width = swap ? h : w; canvas.height = swap ? w : h;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rot * Math.PI / 180);
    ctx.drawImage(video, -w / 2, -h / 2, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    return { base64: dataUrl.split(",")[1], dataUrl };
  }, [settings.rotation]);

  // Is any dialog, full-screen panel or picker showing over the station? ONE list, so no screen is forgotten.
  // A NEW DIALOG MUST BE ADDED HERE (to dialogOverResult), or the pedal (Enter) and hands-free will scan behind it,
  // and the result would sit hidden under the dialog until the next pedal press confirmed a jersey nobody saw.
  // Rule: no scan while any dialog is open (code review of 23 Nov 2026, finding H1, and the floor's first rule:
  // no wrong green, no jersey passed unseen). The scan-result overlay is NOT in this list: it is the scan's own screen.
  // The pedal handler, hands-free and doTriggerScan stop on this list. A result already showing stops a new scan
  // too (doTriggerScan, the SCAN button; code review M1): Retry on the result screen is how a new read is asked for.
  // Found by listing every show* / dialog state of this component
  // (a test, no-scan-behind-dialog.test.js, re-checks the list against the source on every run).
  // Not listed on purpose: showFilters (a panel inside the roster table, no screen over the camera) and the
  // order-screen pickers (showUnfinished, showAssigned, showReplay), which only exist before an order is open.
  // The Packer's screen is Packing (step 4, 16 Dec 2026): up while its order runs, under its own dialogs.
  const packingUp = showPacking || (role === "packer" && sessionStarted && !finished && !showFinish && !showPark && !showPrint && !shipComplete && !showBinSetup && !showHelp);
  const dialogOverResult = showBinSetup     // "Set out the boxes" screen
    || showRosterComplete                   // all jerseys scanned: export / finish
    || showSettings                         // Settings
    || showResume                           // "resume the saved order?" at sign-in
    || showSupervisor                       // the supervisor board
    || showHistory                          // every jersey scanned this order
    || showFinish                           // Finish order confirm
    || !!finished                           // the "Order N is done" screen
    || showPrint                            // the Print menu
    || showPacking || packingUp             // the Packing screen: boxes, their lists, the summary (always up for the Packer)
    || showStillOut                         // picked-up order: what is still out
    || showIssues                           // Missing / Duplicate / Flagged lists
    || showPark                             // "Finish later" dialog
    || !!showNotConfirmed                   // the Not confirmed cards (the scan journal)
    || showFinishCheck                      // Finish order's check of the reads not confirmed
    || !!missingAsk                         // "Wait — is #N really missing?" (the garment was read)
    || !!showHelp                           // Help (it also takes every key while it is open: see HelpModal)
    || !!bigPhoto                           // a flag photo shown large
    || !!shipComplete;                      // the shipment complete: Box N of Y printed, where each box is
  // Blanks is the one dialog kept out of dialogOverResult: a result screen opened from it (its own "Flag one", History's
  // Flag it) is drawn as a card OVER it (countUnder, 14 Dec 2026) and takes the keys, while the count screen is paused
  // (countPaused); with showBlanks in dialogOverResult the result screen would be paused too.
  const anyDialogOpen = dialogOverResult || showBlanks;   // the blank-jersey counting screen is a dialog too
  // Working, not idle: packing (every box dialog is inside it), Still out, cleaning, the set-out screen, Finish order and the
  // done screen, the Print menu, Finish later and the Not confirmed checks (UAT, 15 Dec 2026: the idle screen came up while
  // a box was being started). The camera screen, the count screen, Settings and Help still count idle time.
  const idleBusy = !!packingUp || showStillOut || overlay?.mode === "clean" || !!showBinSetup || showFinish || !!finished || showPrint || showPark || !!showNotConfirmed || showFinishCheck || !!missingAsk || showRosterComplete;
  // The screen a ? Help chip over a dialog opens Help on (the top dialog first, as they stack), or null when no
  // dialog is up: the station's own screen has ❓ Help in its header, a result screen its own chip, the board its own.
  const dialogHelpScreen = !signedIn ? "signin"
    : showSupervisor ? null
    : showResume ? "resume"
    : showPrint ? "print"
    : showPacking ? "packing"
    : finished ? "done"
    : showSettings ? "settings"
    : showNotConfirmed || missingAsk ? "notconfirmed"
    : showFinishCheck || showFinish || showRosterComplete ? "finish"
    : showPark ? "later"
    : showStillOut ? "stillout"
    : showIssues ? "issues"
    : showHistory ? "history"
    : showBinSetup ? "setout"
    : showBlanks && !overlay ? "blanks"
    : !sessionStarted ? "setup"
    : null;
  // Call the supervisor (the owner, 1 Dec 2026): the button at the foot of Help. The board shows the call (and rings)
  // until the supervisor taps Done; the station asks the hub every 5 s while its call is open (every 30 s otherwise,
  // so a call made before a reload still shows), to show "on the way" and to clear it when it is done.
  const calling = !!helpCall;
  useEffect(() => {
    if (!signedIn || showSupervisor) return;
    let on = true;
    const load = () => hub.helpCalls().then(r => { if (on) setHelpCall((r.calls || []).find(c => c.station === stationId()) || null); }).catch(() => {});
    load(); const t = setInterval(load, calling ? 5000 : 30000);
    return () => { on = false; clearInterval(t); };
  }, [signedIn, showSupervisor, calling]);
  const callSupervisor = ({ screen, topic }) => {
    setHelpCallErr("");
    hub.callSupervisor({ station: stationId(), operator: operatorName, order: orderNumber, screen: HELP_SCREENS[screen] && screen !== "main" ? HELP_SCREENS[screen] : "", topic })
      .then(r => setHelpCall(r.call || { at: Date.now() }))
      .catch(() => setHelpCallErr("The board could not be reached. Go and tell the supervisor."));
  };
  const cancelHelpCall = () => hub.endHelpCall(stationId(), "cancelled").then(() => setHelpCall(null)).catch(() => setHelpCallErr("The board could not be reached to cancel the call."));
  // A result screen (green, yellow, red, flagged) that is up while a dialog is open must not take the pedal either:
  // the operator could tap History, Packing or Issues over a pick list, press the pedal, and pass a jersey unseen
  // (code review of 23 Nov 2026, H1, second half). ScanOverlay ignores its keys while this is true; the mouse still works.
  // showBlanks is deliberately not part of it (see above; a test checks it stays out).
  const overlayPaused = dialogOverResult;

  const doTriggerScan = useCallback((opts = {}) => {
    if (!videoRef.current || !canvasRef.current || scanning || !cameraOn || roster.length === 0 || inputMode !== "camera") return;
    if (anyDialogOpen) return;   // last line of defence: whatever calls this (pedal, SCAN button, hands-free), nothing scans behind a dialog
    // Nor over a result that is not recorded yet, nor while another scan is still reading (code review M1). A new
    // read is asked for with the result screen's own Retry, which closes the result first.
    if (overlay || scanBusyRef.current) return;
    if (opts?.auto !== true && waitPedalRef.current) { waitPedalRef.current = false; setWaitPedal(false); }   // the pedal (or the SCAN button) after a flag: hands-free may arm again after this one
    const video = videoRef.current;
    if (!video.videoWidth) { setError("Camera is still starting — try again in a second."); return; }
    // A dead track leaves the last frame frozen on screen; never scan that.
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || track.readyState !== "live") { setError("Camera disconnected — check the USB cable, then press Start Camera."); stopCamera(); return; }
    const f = captureFrame();
    if (f) doRunScan(f.base64, f.dataUrl, captureFrame, { auto: opts?.auto === true });
  }, [scanning, cameraOn, roster.length, inputMode, anyDialogOpen, overlay, captureFrame, doRunScan, stopCamera]);
  useEffect(() => { triggerRef.current = doTriggerScan; }, [doTriggerScan]);

  // ── Hands-free: after a confirm, scan when the picture changes and settles ─
  useEffect(() => {
    if (!cameraOn || inputMode !== "camera" || !handsFree) { gateRef.current.disarm(); return; }   // paused, or nothing left in the order: never scan the empty table
    const id = setInterval(() => {
      const gate = gateRef.current;
      if (anyDialogOpen) { if (gate.armed) { gate.disarm(); setArmed(false); } return; }   // never scan behind a dialog
      if (!gate.armed) { setArmed(a => a ? false : a); return; }
      if (overlay || scanning) return;
      const track = streamRef.current?.getVideoTracks?.()[0];
      if (!track || track.readyState !== "live") { gate.disarm(); setArmed(false); setError("Camera disconnected — check the USB cable, then press Start Camera."); stopCamera(); return; }
      const frame = sampleFrame(videoRef.current, motionCanvasRef.current);
      if (gate.tick(frame)) { setArmed(false); doTriggerScan({ auto: true }); }
      else if (!gate.armed) setArmed(false);
    }, 200);
    return () => clearInterval(id);
  }, [cameraOn, inputMode, handsFree, overlay, scanning, anyDialogOpen, doTriggerScan, stopCamera]);

  // A roster the supervisor sends while an order is running: say so quietly.
  // It is offered on the order screen when this order ends or on Finish order.
  useEffect(() => {
    if (!sessionStarted) { knownRosterIds.current = null; return; }
    const mine = stationId();
    const check = () => hub.rosters().then(r => {
      const list = (r.rosters || []).filter(x => !x.forStation || x.forStation === mine);   // sent to this station, or to any
      const seen = x => x.id;
      if (knownRosterIds.current === null) { knownRosterIds.current = new Set(list.map(seen)); return; }
      const fresh = list.filter(x => !x.takenBy && !knownRosterIds.current.has(seen(x)));
      if (!fresh.length) return;
      fresh.forEach(f => knownRosterIds.current.add(seen(f)));
      setNewRosters(prev => { const now = new Set(fresh.map(f => f.id)); return [...prev.filter(p => !now.has(p.id)), ...fresh]; });   // the same order once
    }).catch(() => {});
    check();
    const t = setInterval(check, 10000);
    return () => clearInterval(t);
  }, [sessionStarted]);

  const armAutoScan = useCallback(() => {
    if (!handsFree || !cameraOn || inputMode !== "camera" || anyDialogOpen || waitPedalRef.current) return;   // after a flag: the pedal scans the next one
    gateRef.current.arm(lastScanFrameRef.current); setArmed(true);
  }, [handsFree, cameraOn, inputMode, anyDialogOpen]);
  useEffect(() => { armRef.current = armAutoScan; }, [armAutoScan]);

  // Closing a dialog (complete modal, settings, supervisor view) hands the table
  // back to the operator: re-arm, so the next placement scans without the pedal. The
  // baseline is the last scan's frame, so the same jersey still lying there does
  // not scan again. `autoScan` overrides the setting when Settings just saved it.
  const closeDialog = useCallback((hide, autoScan = settings.autoScan) => {
    hide();
    if (overlay || !autoScan || handsFreePaused || remaining === 0 || !cameraOn || inputMode !== "camera" || waitPedalRef.current) return;
    gateRef.current.arm(lastScanFrameRef.current); setArmed(true);
  }, [overlay, settings.autoScan, handsFreePaused, remaining, cameraOn, inputMode]);
  // A list, Print, Packing or a flag screen opened from the count screen opens OVER it (the co-op, 14 Dec 2026: the
  // roster showed behind them); the count screen stays drawn, paused (countPaused), and is there again when it closes.
  const countPaused = dialogOverResult || !!overlay;
  // Pause/resume hands-free from the camera panel: the camera stays on and the scan key still scans.
  // One button, three states: off in Settings → turn it on; running → pause; paused → resume.
  // Resume is the operator's word that the table is ready, so it also ends the wait for the pedal after a flag.
  const toggleHandsFree = () => {
    if (!settings.autoScan) { changeSettings(s => ({ ...s, autoScan: true })); setHandsFreePaused(false); }
    else if (!handsFreePaused) { gateRef.current.disarm(); setArmed(false); setHandsFreePaused(true); return; }
    else setHandsFreePaused(false);
    pedalDone();
    if (cameraOn && inputMode === "camera" && !anyDialogOpen && !overlay && remaining > 0) { gateRef.current.arm(lastScanFrameRef.current); setArmed(true); }
  };

  // ── Photo upload ──────────────────────────────────────────────────────────
  const handlePhotoUpload = useCallback((e) => {
    const file = e.target.files[0]; if (!file) return;
    e.target.value = "";
    if (overlay) return;   // a result is up: answer it first (the scan journal, 30 Nov 2026: an upload replaced it unrecorded)
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => { const dataUrl = downscaleImage(img, 1280); doRunScan(dataUrl.split(",")[1], dataUrl); };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }, [doRunScan, overlay]);

  // ── Roster replacement ────────────────────────────────────────────────────
  const handleRosterUpload = useCallback(async (e) => {
    const file = e.target.files[0]; if (!file) return;
    e.target.value = ""; setError(null);
    if (log.length > 0 && !(await askConfirm(`Replace the roster? The ${log.length} scans so far stay in the log, but every roster row starts unscanned. Export first if in doubt.`))) return;
    try {
      const isExcel = /\.(xlsx|xls)$/i.test(file.name);
      const parsed  = isExcel ? await parseExcel(file) : parseCSV(await file.text());
      if (parsed.length === 0) { setError("No valid rows found. The file needs a header row with name and/or number columns."); return; }
      // The new rows get ids past every id the order has used (roster and log), as Add roster does:
      // row ids are positions in the file, so the old log's passes and flags attached to whichever
      // new row landed in the same position (code review M13). The order keeps the way it is sorted
      // into boxes (by size stayed by size; it used to go back to by team).
      const offset = nextRowId(roster, log);
      applyRoster(parsed.map((r, i) => ({ ...r, _id: offset + i })), file.name, { keepLog: true, binBy: binMap ? binFieldOf(binMap) : "size" });
    } catch (err) { setError("Failed to parse roster: " + err.message); }
  }, [applyRoster, log, roster, binMap]);

  // ── Add a roster mid-session (another team sheet, a late file) ────────────
  // Appends rows; scans so far, bins and the log all stay as they are.
  // The order as it is NOW: the file is read first (an Excel file takes a moment), and a jersey
  // passed meanwhile must not be lost by adding the rows to the roster as it was before the read
  // (code review, low finding).
  const orderNow = useRef({});
  useEffect(() => { orderNow.current = { roster, log, binMap, closedBins }; }, [roster, log, binMap, closedBins]);
  const handleRosterAdd = useCallback(async (e) => {
    const file = e.target.files[0]; if (!file) return;
    e.target.value = ""; setError(null);
    try {
      const isExcel = /\.(xlsx|xls)$/i.test(file.name);
      const parsed  = isExcel ? await parseExcel(file) : parseCSV(await file.text());
      if (parsed.length === 0) { setError("No valid rows found in the added file. It needs a header row with name and/or number columns."); return; }
      const { roster, log, binMap, closedBins } = orderNow.current;
      const offset = nextRowId(roster, log);   // past the log's ids too: a replaced roster's old rows are only in the log
      const next   = [...roster, ...parsed.map((r, i) => ({ ...r, _id: offset + i, scanned: false }))];
      setRoster(next);
      setRosterFile(f => f ? `${f} + ${file.name}` : file.name);
      setShowRosterComplete(false);
      if (binMap) {   // the order has bins: the added rows join them, by the same field
        const bins = buildBinMap(next, binMap, undefined, closedBins.map(c => c.bin), { open: false });   // a closed box's number is never handed out to another team or size
        const newBins = binCount(bins) > binCount(binMap);
        setBinMap(bins); if (newBins) setShowBinSetup(true);
      }
    } catch (err) { setError("Failed to parse roster: " + err.message); }
  }, []);

  // ── Overlay actions ───────────────────────────────────────────────────────
  const stamp = useCallback(() => ({ timestamp: localTimeStamp(), operator: operatorName }), [operatorName]);
  // The scan journal: end the read `jid` (the `jid` on a result's scan) with how it left the screen, and settle the
  // not-confirmed reads of a row that passed or was flagged ("passed" | "flagged"). A list read settles only when the
  // rest of its list is done too (scanjournal.js settleByRow).
  // A read that passed or was flagged also settles the red reads right before it that were scanned again
  // (Retry on NOT FOUND or SCAN FAILED, a pedal read with nothing read): the same garment (settleRescanned).
  const endJ = useCallback((jid, how, row = null) => {
    if (jid === undefined || jid === null) return;
    setJournal(j => { const out = endJournal(j, jid, how, { row }); return how === "passed" || how === "flagged" ? settleRescanned(out, jid, how, { row, by: operatorName }) : out; });
  }, [operatorName]);
  // A read ended by Retry, opened again (the retry strip brings its screen back, 2 Dec 2026).
  useEffect(() => { if (sessionStarted) touchDay(stationId()); }, [sessionStarted]);   // the day's clock starts with its first order
  const reopenJ = useCallback(jid => { if (jid === undefined || jid === null) return; setJournal(j => reopenJournal(j, jid)); }, []);
  const settleRow = useCallback((rowId, how) => {
    if (rowId === undefined || rowId === null) return;
    const done = id => { const r = orderNow.current.roster?.find(x => x._id === id); return !!r && (r.scanned === "pass" || r.scanned === "manual" || r.scanned === "flag"); };
    setJournal(j => settleByRow(j, rowId, how, { isDone: done, by: operatorName }));
  }, [operatorName]);
  // Idle and away spells name no one: they say the station's screen sat
  // untouched, or was left, not who was signed in (owner's decision, 9 Nov 2026).
  const overlayNow = useRef(null);
  useEffect(() => { overlayNow.current = overlay; }, [overlay]);
  const [onBreak, setOnBreak] = useState(null);   // { kind, since } while on a break; the "☕ Going on break" button that set it is off the header (the owner, 3 Dec 2026: breaks are not counted for now), so it stays null
  const leaveIdle = useCallback(() => {
    const o = overlayNow.current;
    if (!o || !["confirm", "pick", "close", "flag", "duplicate"].includes(o.mode)) return;   // a flag being made (reasons, where) stays as it is
    const read = o.match || o.scan?.detected || {};
    setRetried({ number: read.number || "", name: read.name || "", overlay: o, idle: true });
    endJ(o.scan?.jid, "idle");
    setOverlay(null); pedalNext("idle");
  }, [endJ, pedalNext]);
  const recordIdle = useCallback(spell => { setIdleSpells(prev => [...prev, spell]); addDaySpell(stationId(), spell); }, []);
  // What the idle watch counts as work: every pass, by-hand pass and flag, and every packing action (a box started, a
  // team added, a box closed, a garment taken out or put back). Packing audit, 3 Dec 2026: closing and weighing boxes
  // showed as idle time on the board.
  const idlePulse = useMemo(() => {
    const scans = log.filter(l => l.status === S_PASS || l.status === S_MANUAL || l.status === S_FLAGGED).length;
    const boxed = mapEntries(binMap).filter(([, v]) => v !== null).length + JSON.stringify(binMap?.__parts || {}).length;
    return `${scans}|${closedBins.length}|${Object.keys(boxInfo).length}|${boxed}|${roster.filter(r => r.outOf !== undefined).length}`;
  }, [log, binMap, closedBins, boxInfo, roster]);
  // Where the screen was while an order is open: hidden (minimised, another
  // tab, locked) or with another window in front. Kept with the order, on its
  // Excel export and on the hub's record; the page cannot see where the
  // operator went, only that this screen was left.
  useEffect(() => {
    if (!sessionStarted) return;
    const w = createAwayWatch({ onSpell: spell => setAwaySpells(prev => [...prev, spell].slice(-500)) });
    return () => w.stop();
  }, [sessionStarted]);

  const actions = useMemo(() => {
    // Commit a hand-typed jersey. On the roster: that row passes as MANUAL for
    // the supervisor to sign off. Not on the roster: nothing is added — the
    // roster is the order — it is flagged to the supervisor right away.
    const commitTyped = (o, { number, name, size, team }, exactRow, fromList = false) => {
      // What the app showed first for this jersey, against what the operator
      // says it is. The app was wrong when: a green was a different jersey (or
      // not on the roster); a list did not have it; it could not read a jersey
      // that is on the roster.
      const shown = o?.scan?.shown;
      if (shown?.mode === "confirm" && exactRow?._id !== shown.id) noteMistake("greenOverridden");
      else if ((shown?.mode === "pick" || shown?.mode === "close") && !(exactRow && shown.ids?.includes(exactRow._id)) && !fromList) noteMistake("notOnList");   // an extra jersey flagged from the list is not the app missing a row
      else if (shown?.mode === "flag" && exactRow) noteMistake("couldNotRead");
      // On the roster: the same green screen a scan gets (checklist, Confirm, Flag;
      // the owner, 20 Nov 2026). Confirm records a plain pass with "Entered by hand" as its reason.
      if (exactRow) {
        setOverlay({ mode: "confirm", scan: o.scan, match: exactRow, typed: { number, name, team }, note: "Entered by hand" });
        return;
      }
      const typedRow = { number, name, team, size, offRoster: true };   // no _id: never a roster row
      const label  = `#${number || "?"}${name ? " " + name : ""}${size ? " " + size : ""}${team ? " (" + team + ")" : ""}`;
      const reason = fromList ? `Not on the roster — ${label}` : `Not on the roster — operator typed ${label}`;   // from the pick list the size was picked at the station
      const entry  = { id: o.scan?.id || Date.now(), detected: o.scan?.detected, thumb: o.scan?.smallThumb, photo: o.scan?.photo || null, match: typedRow, status: S_FLAGGED, reason, ...stamp() };
      setLog(prev => [entry, ...prev]); setLastResult(entry); endJ(o.scan?.jid, "flagged");
      setOverlay({ mode: "supervisor", scan: o.scan, match: typedRow, reason: "Not on the roster.", route: "Supervisor → check the order", entryId: entry.id, photoFirst: false, damagePhotos: [] });
      playTone("flag");
    };
    // The scan journal on a flag: the read on screen ends "flagged", earlier reads of the row settle, and a
    // flag started from a Not confirmed card (`journalId`) settles that card.
    const journalFlagged = o => {
      endJ(o?.scan?.jid, "flagged", o?.match || null);
      if (o?.match?._id !== undefined) settleRow(o.match._id, "flagged");
      if (o?.journalId !== undefined && o?.journalId !== null) setJournal(j => settleEntry(j, o.journalId, SETTLED.flagged, operatorName));
    };
    // The inspection on a flag: the check that goes with the reason is asked on the next garments.
    const defectOf = r => { inspectRef.current.defect(checksOfReason(r.id, inspectRef.current.current().checks || CHECKS, CHECKS)); syncInspect(); };   // every check that catches it (construction.js)
    // A reason recorded: the flag in the log, its row out of its box, the journal settled, the
    // FLAGGED screen. `o` is the screen the reason was picked on (scan, match, reopened, late,
    // journalId); `mark` ({ garment, spots }) is what "where is the damage" gave, or null when it
    // was not asked. A missing STOP patch is the decoration's miss, not a workmanship fault: the
    // inspection goes on as it was.
    // `quiet`: "where is the damage" was left another way: the flag goes in the log as one still being
    // marked (`locating`), so the effect that lets go of such flags prints its ticket once, and the
    // screen that replaced the step stays.
    const recordReason = (o, r, mark, quiet = false) => {
      if (mark && !r.custom && !r.stopSpot) defectOf(r);   // asked where: its defect waited for Done or Skip (chooseReason)
      const kind = garmentOf(o.match, orderGarment);
      // Missing STOP sign (the co-op, 30 Nov 2026): never asked where; its one spot is the
      // patch's place, the back just below the collar, on the ticket and the board.
      const fixed = r.stopSpot ? { garment: kind, spots: [stopSpot(kind)] } : mark ? { garment: mark.garment || kind, spots: mark.spots || [] } : null;
      const entry = { id: o.reopened ? Date.now() : (o.scan?.id || Date.now()), detected: o.scan?.detected, thumb: o.scan?.smallThumb, photo: o.scan?.photo || null, match: o.match || null, status: S_FLAGGED, reason: o.reopened && o.late !== false ? `${r.label} — found after it passed` : r.label, reasonId: r.id, ...(fixed || {}), ...(quiet ? { locating: true } : {}), ...stamp() };
      if (o.match) { setRoster(prev => prev.map(x => x._id === o.match._id ? { ...x, scanned: "flag" } : x)); setClosedBins(prev => dropFromClosed(prev, o.match._id)); }   // flagged: it is out of the bin it was in, closed or not
      setLog(prev => [entry, ...prev]); setLastResult(entry); if (o.reopened) setLastConfirmed(c => (c?.match?._id === o.match?._id ? null : c));
      journalFlagged(o);
      if (quiet) return;
      setOverlay({ mode: "supervisor", scan: o.scan, match: o.match || null, reason: r.label, route: r.route, entryId: entry.id, photoFirst: !r.inScan, damagePhotos: [], ...(fixed || {}) });
      playTone("flag");
    };
    return {
    confirm() {
      if (!overlay?.match) return;
      const scan  = overlay.scan || {};
      // A number typed by hand passes like a scan (the owner, 20 Nov 2026: no supervisor sign-off); its reason says it was typed.
      const { cameBack: back, ...row } = overlay.match;   // back from repair, or found: its open flag or missing line closes
      const entry = { id: scan.id || Date.now(), detected: scan.detected, ...(overlay.typed ? { typed: overlay.typed } : {}), thumb: scan.smallThumb, match: row, status: S_PASS, reason: [back ? backWords(back) : "", overlay.note || ""].filter(Boolean).join(" · "), ...stamp() };
      setRoster(prev => prev.map(r => r._id === row._id ? { ...r, scanned: "pass" } : r));
      setLog(prev => [entry, ...(back ? closeOpenFor(prev, row._id, back.was === "flag" ? "Back from repair — passed" : "Found — passed") : prev)]);
      setLastResult(entry); setLastConfirmed(entry);
      endJ(scan.jid, "passed", row); settleRow(row._id, "passed");   // the scan journal: this read passed, and any earlier read of the row is settled
      // Typed By hand with no read of its own (after the red screen's Retry): the red reads just before it are this garment.
      if (scan.jid === undefined || scan.jid === null) setJournal(j => settleRescanned(j, null, "passed", { row, by: operatorName }));
      inspectRef.current.jerseyDone(); syncInspect();
      setOverlay({ mode: "done", scan, match: row });
      playTone("pass");
    },
    // Pass a jersey that came back without the camera (the Still out list, the roster's
    // Mark menu, the ALREADY DONE screen of a flagged one): a plain pass, said so in the log.
    // `quiet` (from the Still out list, the co-op, 2 Dec 2026): no green flash, the list stays open and shows it under "Passed now".
    passBack(id, { quiet = false } = {}) {
      const row = roster.find(r => r._id === id); if (!row || !["flag", "missing", "short"].includes(row.scanned)) return;
      const why = String(log.find(l => l.status === S_FLAGGED && l.match?._id === id && !l.resolution)?.reason || "").replace(/ — found after it passed$/, "");
      const back = row.scanned === "flag" ? { was: "flag", reason: why } : { was: "missing" };
      const passed = { ...row, scanned: "pass" };
      const entry = { id: Date.now(), detected: null, thumb: null, match: passed, status: S_PASS, reason: `${backWords(back)} — passed by hand`, ...stamp() };
      setRoster(prev => prev.map(r => r._id === id ? { ...r, scanned: "pass" } : r));
      setLog(prev => [entry, ...closeOpenFor(prev, id, back.was === "flag" ? "Back from repair — passed by hand" : "Found — passed by hand")]);
      setLastResult(entry); setLastConfirmed(entry); settleRow(id, "passed");
      if (overlay?.match?._id === id) endJ(overlay.scan?.jid, "passed", row);   // from its own ALREADY DONE screen ("Back from repair — pass it"): that read passed
      inspectRef.current.jerseyDone(); syncInspect();
      if (!quiet) setOverlay({ mode: "done", scan: {}, match: passed });
      playTone("pass");
    },
    // "✓ Pass it (demo)" from the roster's Mark menu (the co-op, 3 Dec 2026; DEMO_ON, development and the feature
    // server only): a garment not scanned yet passes as a confirmed green would, into its box, with no camera.
    demoPass(id) {
      if (!DEMO_ON) return;
      const row = roster.find(r => r._id === id); if (!row || row.scanned) return;
      const passed = { ...row, scanned: "pass" };
      const entry = { id: Date.now(), detected: null, thumb: null, match: passed, status: S_PASS, reason: "Passed from the roster (demo)", ...stamp() };
      setRoster(prev => prev.map(r => r._id === id ? { ...r, scanned: "pass" } : r));
      setLog(prev => [entry, ...prev]);
      setLastResult(entry); setLastConfirmed(entry); settleRow(id, "passed");
      setFirstScanTime(t => t || Date.now());
      inspectRef.current.jerseyDone(); syncInspect();
      playTone("pass");
    },
    // Put the result aside to look at the lists (the owner, 2 Dec 2026): like Retry, but hands-free
    // waits for the pedal, so nothing is scanned while the operator is in the roster or Not confirmed;
    // the amber strip brings the screen back.
    putAside() {
      const read = overlay?.match || overlay?.scan?.detected || overlay?.typed || {};
      setRetried({ number: read.number || "", name: read.name || "", overlay, aside: true });
      endJ(overlay?.scan?.jid, "aside");
      setOverlay(null); pedalNext("aside");
    },
    retry()  {
      const read = overlay?.match || overlay?.scan?.detected || {};
      setRetried({ number: read.number || "", name: read.name || "", overlay });   // the screen itself, so a tap on the strip brings it back
      endJ(overlay?.scan?.jid, "retry");   // kept under Not confirmed until the garment passes or is flagged
      setOverlay(null); playTone("retry"); armAutoScan();
    },
    // A row picked from a list, by key or by mouse. On a list the operator
    // typed for, the pick goes through commitTyped: the same green screen, then a pass "Entered by hand".
    pick(c)  {
      if (!overlay || !c || isDone(c)) return;
      if (overlay.typed) { commitTyped(overlay, overlay.typed, c); return; }
      // `fromList`: the list it was picked from, for "← Back to the list". A wrong pick had no way
      // back: Flag would have flagged the wrong row (code review, low finding).
      setOverlay({ mode: "confirm", scan: overlay.scan, match: c, note: overlay.note, fromList: overlay });
    },
    backToList() { const o = overlay; if (o?.fromList) setOverlay(o.fromList); },
    reasons() { setOverlay(o => ({ mode: "reasons", scan: o.scan, match: o.match || null, returnTo: o })); },
    // The jersey just passed turns out to have a problem: reopen it on the
    // reasons screen. The chosen reason flags it (its pass is taken back);
    // Back leaves it passed.
    reopen(c) {
      if (!c?.match || overlay?.mode === "locate") return;   // "where is the damage" is finished with Done or Skip first
      if (overlay && overlay.mode !== "done") return;        // nor over a result: it would be replaced unrecorded (the scan journal, 30 Nov 2026)
      // also reached from the roster table (flagRow) and the history list
      const scan = { id: c.id, detected: c.detected, thumb: c.thumb, smallThumb: c.thumb, photo: null };
      // `late`: the jersey had passed before this flag. A blank jersey flagged from the
      // counting screen never passed, so its reason does not say "found after it passed".
      const now = roster.find(r => r._id === c.match._id);
      setOverlay({ mode: "reasons", scan, match: c.match, returnTo: null, reopened: true, late: !now || now.scanned === "pass" || now.scanned === "manual" });
    },
    reopenLast() { actions.reopen(lastConfirmed); },
    // "Is there a STOP sign?" answered No on the green: flag it Missing STOP sign, with its spot.
    // The camera saw it in the wrong place or turned: No flags that instead (the co-op, 30 Nov 2026).
    stopMissing(seen) { if (overlay?.mode === "confirm") actions.chooseReason(flagOf(seen === "misplaced" ? "stop_sign_place" : seen === "turned" ? "stop_sign_turned" : "no_stop_sign")); },
    // The flag menu in two steps (the owner, 1 Dec 2026): a tap on an area (Sewing, Decoration,
    // Sublimation, General) opens its faults on the same screen; Back (or Esc) shuts it again.
    reasonGroup(id) { setOverlay(o => (o?.mode === "reasons" ? { ...o, group: id || null } : o)); },
    // Back with nowhere to go back to takes the result off the screen: the read ends "back" (the scan journal).
    // In an open area of the flag menu, Back returns to the areas: the menu's own `returnTo` (the
    // green it came from) is kept, so the menu's Back, and "It is clean now", still go back to it.
    back()   {
      const o = overlay; if (!o) return;
      if (o.mode === "reasons" && o.group) { setOverlay({ ...o, group: null }); return; }
      if (!o.returnTo) endJ(o.scan?.jid, "back");
      setOverlay(o.returnTo || null);
    },
    chooseReason(r) {
      const o = overlay; if (!o) return;
      // A physical defect asks where on the garment it is (`where` in config.js; the plan,
      // 23 Nov 2026) before the FLAGGED screen. Nothing is recorded yet (the user, 1 Dec 2026:
      // a wrong reason tapped had no way back): the flag, its inspection defect, the row, the
      // journal and the ticket all wait for Done or Skip (recordReason), so "← Back" (`backTo`,
      // the screen the reason was picked on) leaves no flag behind on the station or the hub.
      const where = !!r.where && !sortingRef.current;
      if (!r.stopSpot && !where) defectOf(r);
      // Dirt or a mark is cleaned at the station (a flag resolved at once, 5j): say so, and ask.
      // (Before 17 Nov 2026 the menu just closed, and nobody could tell what had happened.)
      // `journalId`: a flag started from a Not confirmed card rides on, so "It will not come out" settles that card too.
      if (r.inPlace) { setOverlay({ mode: "clean", fixing: r, scan: o.scan, match: o.match || null, returnTo: o.returnTo || null, reopened: !!o.reopened, late: o.late, journalId: o.journalId ?? null }); return; }
      if (where) {
        setOverlay({ mode: "locate", scan: o.scan, match: o.match || null, reason: r.label, route: r.route, garment: garmentOf(o.match, orderGarment), spots: [], pending: r, backTo: o });
        return;
      }
      recordReason(o, r, null);
    },
    // Where is the damage: Back to the screen the reason was picked on, nothing recorded.
    locateBack() { const o = overlay; if (o?.mode === "locate" && o.backTo) { locateLeft.current = true; setOverlay(o.backTo); } },
    // "Where is the damage" replaced by another screen before Back, Done or Skip (the effect below).
    recordPendingQuietly(o) { if (o?.pending) recordReason(o.backTo || o, o.pending, { garment: o.garment, spots: [] }, true); },
    // Where is the damage: a tap on the garment adds a spot (at most MAX_SPOTS), a tap on a
    // spot takes it off, Undo takes the last one off.
    locateTap(spot) { setOverlay(o => (o?.mode === "locate" && spot && (o.spots || []).length < maxSpots() ? { ...o, spots: [...(o.spots || []), spot] } : o)); },
    locateRemove(i) { setOverlay(o => (o?.mode === "locate" ? { ...o, spots: (o.spots || []).filter((_, k) => k !== i) } : o)); },
    locateUndo() { setOverlay(o => (o?.mode === "locate" ? { ...o, spots: (o.spots || []).slice(0, -1) } : o)); },
    // Done (with a spot or more) or Skip (none): the spots go on the flag, `locating` is
    // cleared, which prints its ticket (the effect on the newest entry), and the FLAGGED
    // screen follows exactly as it always did (the damage photo, Continue, the pedal).
    // A flag picked since 1 Dec 2026 (`pending`) is recorded here, with its spots; one recorded at
    // once before then (`locating` on its entry) has its spots put on it (finishLocate).
    locateDone() { const o = overlay; if (o?.mode !== "locate" || !(o.spots || []).length) return; if (o.pending) locateLeft.current = true; if (o.pending) recordReason(o.backTo || o, o.pending, { garment: o.garment, spots: cleanSpots(o.spots) }); else finishLocate(o, o.spots); },
    locateSkip() { const o = overlay; if (o?.mode !== "locate") return; if (o.pending) locateLeft.current = true; if (o.pending) recordReason(o.backTo || o, o.pending, { garment: o.garment, spots: [] }); else finishLocate(o, []); },
    // The "Clean it now" screen. Cleaned: the jersey carries on as it was — back
    // to the screen it came from, with a note for the record; one that had
    // already passed stays passed. Not cleaned: flagged like any other defect.
    cleaned() {
      const o = overlay; if (!o) return;
      // Fixed at the station is still a flag (the owner, 25 Nov 2026: "it should be flagged even
      // if it is resolved"): a flag entry, resolved at once, so the reports count it. The garment
      // itself stays as it was: its row is not set to flag, no ticket prints (the ticket effect
      // skips an entry born resolved), it stays in its box, and lastConfirmed / lastResult are left alone.
      if (o.fixing) {
        const f = o.fixing, entry = { id: Date.now(), detected: o.scan?.detected, thumb: o.scan?.smallThumb, photo: o.scan?.photo || null, match: o.match || null, status: S_FLAGGED, reason: f.label, reasonId: f.id, resolution: FIXED_AT_STATION, ...stamp() };
        setLog(prev => [entry, ...prev]);
      }
      if (o.reopened || !o.returnTo) { if (!o.reopened) endJ(o.scan?.jid, "back"); setOverlay(null); armAutoScan(); return; }
      setOverlay({ ...o.returnTo, note: o.fixing.inPlace.note });
    },
    cleanFailed() { if (overlay?.fixing) actions.chooseReason(overlay.fixing.inPlace.stays); },   // MARK_STAYS, THREAD_STAYS
    flagContinue() {
      const o = overlay; if (!o?.scan) return;
      const entry = { id: o.scan.id || Date.now(), detected: o.scan.detected, thumb: o.scan.smallThumb, photo: o.scan.photo || null, match: null, status: S_FLAGGED, reason: o.reason || "Flagged by operator", ...stamp() };
      setLog(prev => [entry, ...prev]); setLastResult(entry); endJ(o.scan.jid, "flagged"); setOverlay(null); playTone("flag"); pedalNext();
    },
    // Skip on ALREADY DONE (the pedal's default there): the read is kept under Not confirmed (the owner, 30 Nov 2026).
    skipDuplicate() { endJ(overlay?.scan?.jid, "skipped"); setOverlay(null); armAutoScan(); },
    // The duplicate is a SECOND garment, not the row that passed (review, 30 Nov 2026): its line carries the row's
    // number, name, size and team but no row id (`noRow`, as "Duplicate" on a list does), and `dup`, so the reports
    // count it as a garment of its own and never as a flag of the passed row, and Un-check or a repair of the row
    // never resolves it.
    flagDuplicate() {
      const o = overlay; if (!o?.scan) return;
      const { _id: _rowId, scanned: _was, ...seen } = o.match || {};
      const entry = { id: o.scan.id || Date.now(), detected: o.scan.detected, thumb: o.scan.smallThumb, photo: o.scan.photo || null, match: o.match ? { ...seen, noRow: true } : null, status: S_FLAGGED, reason: "Duplicate — scanned again after passing", dup: true, ...stamp() };
      setLog(prev => [entry, ...prev]); setLastResult(entry); endJ(o.scan.jid, "flagged", o.match || null); setOverlay(null); playTone("flag"); pedalNext();
    },
    // Off the flagged screen: the flagged jersey is most likely still under the
    // camera, so hands-free stays off until the pedal scans the next one.
    continueSupervisor() { setOverlay(null); pedalNext(); },
    // A photo of the damage itself for the supervisor: the live frame as the
    // operator framed it (no crop), kept on the flag's log entry. The scan
    // photo stays — it says which jersey; this one says what is wrong.
    async damagePhoto() {
      const o = overlay; if (o?.mode !== "supervisor") return false;
      const keep = lastScanFrameRef.current;              // the hands-free gate keeps comparing against the scan, not this frame
      const f = captureFrame(); lastScanFrameRef.current = keep;
      const photo = f ? await cropDataUrl(f.dataUrl, null, 640) : null;
      if (!photo) return false;
      setLog(prev => prev.map(l => l.id === o.entryId ? { ...l, damagePhotos: [...(l.damagePhotos || []), photo] } : l));
      setOverlay(cur => cur?.mode === "supervisor" && cur.entryId === o.entryId ? { ...cur, damagePhotos: [...(cur.damagePhotos || []), photo] } : cur);
      return true;
    },
    dropDamagePhoto() {   // Retake: the last damage photo goes
      const o = overlay; if (o?.mode !== "supervisor") return;
      setLog(prev => prev.map(l => l.id === o.entryId ? { ...l, damagePhotos: (l.damagePhotos || []).slice(0, -1) } : l));
      setOverlay(cur => cur?.mode === "supervisor" && cur.entryId === o.entryId ? { ...cur, damagePhotos: (cur.damagePhotos || []).slice(0, -1) } : cur);
    },
    dismissDone() { setOverlay(null); armAutoScan(); },
    // "No size tag" on the pick list (the owner, 19 Nov 2026): with no size to
    // read there is no row to pick, so the jersey is flagged as it is — the
    // number (and name) read, the team when every row on the list agrees, no
    // row marked — and goes to the stitcher for a tag.
    noSizeTag() {
      const o = overlay; if (!o) return;   // a number typed from By hand has no camera scan
      const d = o.scan?.detected || {};
      const who = flaggedAs(o);
      const teams = [...new Set((o.candidates || []).map(c => teamKey(c.team)).filter(Boolean))];
      const row = { number: who.number, name: who.name, team: o.typed ? who.team : teams.length === 1 ? (o.candidates.find(c => c.team)?.team || "") : "", size: "", noRow: true };
      const NO_SIZE_TAG = flagOf("no_size_tag");   // its words as the admin panel has them
      inspectRef.current.defect(checksOfReason(NO_SIZE_TAG.id, inspectRef.current.current().checks || CHECKS)); syncInspect();   // Size tag (the check that names No size tag) is ticked on the next 5 garments
      const entry = { id: o.scan?.id || Date.now(), detected: d, thumb: o.scan?.smallThumb, photo: o.scan?.photo || null, match: row, status: S_FLAGGED, reason: NO_SIZE_TAG.label, reasonId: NO_SIZE_TAG.id, ...stamp() };
      setLog(prev => [entry, ...prev]); setLastResult(entry); endJ(o.scan?.jid, "flagged");
      setOverlay({ mode: "supervisor", scan: o.scan, match: row, reason: NO_SIZE_TAG.label, route: NO_SIZE_TAG.route, entryId: entry.id, photoFirst: false, damagePhotos: [] });
      playTone("flag");
    },
    // "Not on the roster" on the pick list: an extra jersey. The size is asked
    // first (the roster has no row to take it from) so the ticket carries it.
    listFlag() {
      const o = overlay; if (!o) return;   // a number typed from By hand has no camera scan
      setOverlay({ mode: "listFlag", scan: o.scan, candidates: o.candidates, typed: o.typed, returnTo: o });
    },
    offRosterStart(kind = "off") {
      const o = overlay; if (!o) return;   // a number typed from By hand has no camera scan
      setOverlay({ mode: "offSize", kind, scan: o.scan, candidates: o.candidates, typed: o.typed, sizes: sizeChoiceGroups(roster), goalie: false, returnTo: o });
    },
    // The goalie box on the size screen: off until ticked (the owner, 19 Nov 2026).
    toggleGoalie() { setOverlay(o => (o?.mode === "offSize" ? { ...o, goalie: !o.goalie } : o)); },
    offRosterSize(size) {
      const o = overlay; if (!o) return;   // a number typed from By hand has no camera scan
      const d = o.scan?.detected || {};
      const sizeText = o.goalie && size ? asGoalie(size) : String(size || "");   // the size as it reads on the ticket (AG-XL, UAT 14 Dec 2026)
      const sizeBack = { ...o, threw: "" };   // where Back on the flagged screen returns
      const who = flaggedAs(o);
      if (o.kind === "dup") {   // one more of a number and size that has passed: flagged with no row, the size on the ticket
        const row = { number: who.number, name: who.name, team: who.team, size: sizeText, goalie: !!o.goalie, noRow: true };
        const reason = `Duplicate — #${row.number || "?"}${row.size ? " " + shortSize(row.size) : ""}`;
        const entry = { id: o.scan?.id || Date.now(), detected: d, thumb: o.scan?.smallThumb, photo: o.scan?.photo || null, match: row, status: S_FLAGGED, reason, dup: true, ...stamp() };
        setLog(prev => [entry, ...prev]); setLastResult(entry); endJ(o.scan?.jid, "flagged");
        if (o.journalId !== undefined && o.journalId !== null) setJournal(j => settleEntry(j, o.journalId, SETTLED.flagged, operatorName));   // flagged from its Not confirmed card
        setOverlay({ mode: "supervisor", scan: o.scan, match: row, reason: "Duplicate.", route: "Supervisor → check the order", entryId: entry.id, photoFirst: false, damagePhotos: [], sizeBack });
        playTone("flag"); return;
      }
      commitTyped(o, { number: who.number, name: who.name, size: sizeText, team: who.team }, null, true);
      setOverlay(cur => (cur?.mode === "supervisor" ? { ...cur, sizeBack } : cur));
    },
    // Back on the flagged screen of an extra jersey or a duplicate: the flag is taken
    // back and the size asked again; the tickets that printed are thrown away.
    backToSize() {
      const o = overlay; if (!o?.sizeBack) return;
      const wrong = shortSize(o.match?.size || "") || "no size";
      setLog(prev => prev.map(l => l.id === o.entryId && l.status === S_FLAGGED ? { ...l, status: "undo", reason: `Taken back — wrong size picked (${wrong})` } : l));
      setLastResult(r => (r?.id === o.entryId ? null : r));
      const jid = o.scan?.jid; if (jid !== undefined && jid !== null) setJournal(j => reopenJournal(j, jid));   // the flag is taken back: the read is open again (its `jid` rides on the new scan below)
      const card = o.sizeBack.journalId; if (card !== undefined && card !== null) setJournal(j => unsettleEntry(j, card));   // a flag made from a Not confirmed card: the card is back until the size is picked again
      // A new id for the next try, on this screen and the ones behind it: the log, the ticket
      // printer (once per id) and the hub's ledger tell entries apart by it, so the right
      // size's ticket must not share the wrong one's id.
      const scan = { ...o.sizeBack.scan, id: Date.now() };
      const rescan = ov => (ov ? { ...ov, scan, returnTo: rescan(ov.returnTo) } : ov);
      setOverlay({ ...rescan(o.sizeBack), threw: settings.flagTickets ? wrong : "" });
    },
    // "Enter by hand". On a list the operator already typed for (overlay.typed),
    // "None of these" adds the typed row instead of reopening the form — the
    // typed value is the truth, and the screen can never loop back on itself.
    manual() {
      const o = overlay;
      if (o?.mode === "locate") return;   // "where is the damage" is finished with Done or Skip first
      if (o?.typed) { commitTyped(o, o.typed, null); return; }
      setOverlay({ mode: "manual", scan: o?.scan, match: null, teams: teamNames, returnTo: o });
    },
    manualSubmit({ number, name, size, team }) {
      const o = overlay; if (!o) return;
      const typed = { number, name, size, team };
      let m = findMatches(scanRoster, name, number, { typed: true });
      // The team the operator chose settles same-number rows: one row of that
      // team is the jersey (or a duplicate if it is done); several keep the list,
      // narrowed to that team.
      // Only a row whose number IS the number typed, digit for digit (or no number
      // typed): a typed 7 with a team must not pass #07 of that team, nor a typed
      // 40 pass #4 (code review of 23 Nov 2026, N2; the matcher's own typed-number
      // rule did not reach this shortcut).
      if ((m.type === "pick" || m.type === "close") && team.trim()) {
        const same = m.candidates.filter(c => teamKey(c.team) === teamKey(team));
        const numberFits = r => !normNum(number) || normNum(r.number) === normNum(number);
        // …and whose name is the name typed, when both have one: typed SMITH 12 with team Navy must not
        // pass #12 JONES of Navy (phase 6 review: the team shortcut undid the typed-name rule in match.js,
        // and a team must never decide a green, N5).
        const nameFits = r => !norm(name) || !norm(r.name) || nameMatches(name, r.name);
        if (m.type === "pick" && same.length === 1 && numberFits(same[0]) && nameFits(same[0])) m = isDone(same[0]) ? { type: "duplicate", match: same[0] } : { type: "exact", match: same[0] };
        else if (same.length >= 1) m = { ...m, candidates: same };
      }
      m = holdBack(m);   // a flagged garment of an order not parked: on the list, a tap only (H3)
      // (a flagged row is open in scanRoster, so "duplicate" here is a passed row; the "is flagged" words are a safety net)
      if (m.type === "duplicate") { setOverlay({ mode: "duplicate", scan: o.scan, match: m.match, reason: `#${m.match.number}${m.match.name ? " · " + m.match.name : ""}${m.match.scanned === "flag" ? " is flagged." : " already passed this session."}` }); playTone("flag"); return; }
      if (m.type === "exact") { commitTyped(o, typed, m.match); return; }
      if (m.type === "pick" || m.type === "close") {
        // A near miss the operator has already rejected: they typed exactly what
        // the camera read, so the nearest rows were on the previous screen. Add it.
        const d = o.scan?.detected;
        const sameAsRead = d && String(d.number ?? "").trim() === number && String(d.name ?? "").trim().toLowerCase() === name.toLowerCase();
        if (m.type === "close" && sameAsRead) { commitTyped(o, typed, null); return; }
        setOverlay({ mode: "pick", scan: o.scan, candidates: m.candidates, typed,
          reason: m.type === "pick" ? "Which one?" : "Close to these — one of them?",
          note: "Typed by operator — the camera could not read it" });
        return;
      }
      // Nothing on the roster is like it: a check step before the flag. A typo (#400 for #40) went
      // straight to FLAGGED and printed a ticket, with no way back (code review M18). The typed
      // list's own screen is the step: "← Back" (first, so the pedal goes back to the form as typed),
      // "#N — not on the roster" to flag it as an extra jersey, and Flag.
      setOverlay({ mode: "pick", scan: o.scan, candidates: [], typed,
        reason: `#${number || "?"}${name ? " " + name : ""} is not on the roster — check the number`,
        note: "Typed by operator" });
    },
    // Back from a list the operator typed for: the form again, as it was typed.
    editTyped() {
      const o = overlay; if (!o?.typed) return;
      setOverlay({ mode: "manual", scan: o.scan, match: null, teams: teamNames, returnTo: null, initial: o.typed });
    },
    };
  }, [overlay, stamp, armAutoScan, pedalNext, roster, scanRoster, teamNames, noteMistake, lastConfirmed, syncInspect, captureFrame, settings.flagTickets, log, orderGarment, finishLocate, endJ, settleRow, operatorName]);

  // "Where is the damage" of a flag not yet recorded, replaced by another screen before its own Back,
  // Done or Skip (the roster's Mark menu, a scan over it): the flag is recorded unmarked, as Skip would,
  // and its ticket prints once (review of 24 Nov 2026: "exactly one ticket per flag"). A new spot or
  // an Undo is the same step (same reason, same screen behind it), not a new one.
  useEffect(() => {
    const prev = pendingLocate.current;
    const now = overlay?.mode === "locate" && overlay.pending ? overlay : null;
    pendingLocate.current = now;
    if (!prev || (now && now.pending === prev.pending && now.backTo === prev.backTo)) return;
    if (locateLeft.current) { locateLeft.current = false; return; }
    actions.recordPendingQuietly(prev);
  }, [overlay, actions]);

  // ── Flag resolution (from the result card) ────────────────────────────────
  const resolveFlag = useCallback((logId, decision, note) => {
    const entry = log.find(l => l.id === logId);
    const resolution = decision === "accept" ? `Accepted — manually verified${note ? ": " + note : ""}`
                     : decision === "reject" ? `Rejected — sent back for rework${note ? ": " + note : ""}`
                     : (note || "Note added");
    // The entry keeps its status (a flag stays a flag) and the decision goes in its
    // resolution and `outcome`. Accept and Reject used to rewrite a flag to "manual", and
    // the damage report, the defects sheet and the flag rate only count "flagged": the
    // flag vanished from every report (code review M6). The roster row still passes
    // (Accept) or opens again (Reject) below.
    const status = entry?.status || S_FLAGGED;
    const outcome = decision === "accept" ? "accepted" : decision === "reject" ? "rejected" : entry?.outcome;
    setLog(prev => prev.map(l => l.id === logId ? { ...l, status, resolution, ...(outcome ? { outcome } : {}) } : l));
    setLastResult(prev => prev?.id === logId ? { ...prev, status, resolution, ...(outcome ? { outcome } : {}) } : prev);
    // Accept: the jersey passes. Reject: it goes out for rework and comes back
    // through the camera, so its row opens again; until then a rescan shows FLAGGED.
    if (entry?.match?._id !== undefined && decision === "accept") {
      setRoster(prev => prev.map(r => r._id === entry.match._id ? { ...r, scanned: "pass" } : r));
      settleRow(entry.match._id, "passed");
    } else if (entry?.match?._id !== undefined && decision === "reject") {
      setRoster(prev => prev.map(r => r._id === entry.match._id && r.scanned === "flag" ? { ...r, scanned: false } : r));
    }
    if (entry?.match?._id !== undefined && decision === "reject") {
      setRoster(prev => prev.map(r => r._id === entry.match._id && r.scanned === "manual" ? { ...r, scanned: "flag" } : r));   // a rejected hand entry goes to the supervisor
    }
  }, [log, settleRow]);

  // Manual marks on roster rows: missing / clear. A missing mark goes to the
  // log the moment it is made, so the supervisor's board hears about it like
  // a flag. Clearing the mark closes that line. ("short" is read everywhere a
  // status is, for orders saved before the Short-shipped mark was removed on
  // 9 Nov 2026, but it can no longer be chosen.)
  const markRow = useCallback((id, mark) => {
    const row = roster.find(r => r._id === id); if (!row) return;
    setRoster(prev => prev.map(r => r._id === id ? { ...r, scanned: mark } : r));
    const isMark = l => l.match?._id === id && (l.status === "missing" || l.status === "short") && !l.resolution;
    if (mark === "missing") {
      const reason = "Marked missing — not in the box";
      setLog(prev => [{ id: Date.now(), match: { ...row, scanned: mark }, status: mark, reason, ...stamp() }, ...prev.map(l => isMark(l) ? { ...l, resolution: "Mark changed" } : l)]);
    } else {
      const resolution = `Mark removed by ${operatorName || "operator"}`;
      setLog(prev => prev.map(l => isMark(l) ? { ...l, resolution } : l));
    }
  }, [roster, operatorName, stamp]);

  // Un-check a jersey that was confirmed by mistake: it goes back to Remaining
  // and must be scanned again. The earlier log lines stay; a new line says who
  // un-checked it, and any open flag or by-hand entry for it is closed so the
  // supervisor's list drops it.
  // Flag a jersey that already passed, from the roster table: the reasons menu
  // opens for it, as "Flag it" does for the last one. The scan is looked up in
  // the log for its picture; a row with no scan on record (an old session) is
  // flagged from the row itself.
  const markHandler = useRef(() => {});
  const onMarkRow = useCallback((r, v) => markHandler.current(r, v), []);
  // Blank jerseys (no name, no number): the groups to count, and one count —
  // the next row of that team and size is passed exactly as a confirmed green
  // is: a log entry, the last pass, the inspection count.
  const isBlank = r => !!r && !String(r.name ?? "").trim() && !String(r.number ?? "").trim();
  // The count screen's foot (the co-op, 4 Dec 2026): the newest flag of a blank garment, when it came after the last pass.
  const blankLastFlag = (() => {
    const f = log.find(e => e.status === S_FLAGGED && isBlank(e.match) && !e.locating);
    return f && (!lastConfirmed || (f.id || 0) > (lastConfirmed.id || 0)) ? f : null;
  })();
  const blanks = useMemo(() => blankGroups(roster, binOf), [roster, binOf]);
  // The count screen is up (an order with no names or numbers): a flag screen then opens over it, not in the right half.
  const countUnder = showBlanks && blanks.length > 0;
  const historyCount = useMemo(() => new Set(log.filter(l => l.match && l.match._id !== undefined && (l.status === S_PASS || l.status === S_FLAGGED || l.status === S_MANUAL)).map(l => l.match._id)).size, [log]);
  // A non-rostered order (the co-op, 1 Dec 2026): every row a blank one. Its count screen opens by itself
  // when the spots are set out (BinSetupModal's confirm) and on resume.
  const typedOrder = useMemo(() => allBlank(roster), [roster]);
  const orderWords = typedOrder ? COUNT_WORDS : SCAN_WORDS;   // "to count" on an order of garments with no name and no number (floor note 1)
  const typedItem  = useMemo(() => [...new Set(roster.map(r => String(r.item || "").trim()).filter(Boolean))].join(" and ") || "garments", [roster]);
  const countBlank = g => {
    const row = g?.next && roster.find(r => r._id === g.next._id && !r.scanned); if (!row) return;
    const entry = { id: Date.now(), detected: null, thumb: null, match: row, status: S_PASS, reason: "Counted — blank garment, nothing to read", ...stamp() };
    if (!firstScanTime) setFirstScanTime(Date.now());
    setRoster(prev => prev.map(r => r._id === row._id ? { ...r, scanned: "pass" } : r));
    setLog(prev => [entry, ...prev]);
    setLastResult(entry); setLastConfirmed(entry); settleRow(row._id, "passed");
    inspectRef.current.jerseyDone(); syncInspect();
    playTone("pass");
  };
  const countBlankRef = useRef(countBlank); countBlankRef.current = countBlank;   // the replay counts through it (15 Dec 2026)
  // Duplicate and Extra on the count screen (the co-op, 1 Dec 2026): a garment with no row of the
  // order. A duplicate is one more of the size in hand (flagged as that size); an extra is a size
  // the order does not have (its size picked). Flagged with no row, so the summary counts it
  // under extras; the FLAGGED screen follows for its photo, and its ticket prints.
  const flagBlankNoRow = (kind, g, size) => {
    const item = g?.item || "", sz = String(size || g?.size || "");
    const row = { number: "", name: "", team: g?.team || "", size: sz, ...(item ? { item } : {}), goalie: isGoalieSize(sz), noRow: true };
    const word = kind === "dup" ? "Duplicate" : "Extra";
    const reason = `${word} — ${[item, shortSize(sz)].filter(Boolean).join(" ")}`;
    const entry = { id: Date.now(), detected: null, thumb: null, photo: null, match: row, status: S_FLAGGED, reason, ...stamp() };
    setLog(prev => [entry, ...prev]); setLastResult(entry);
    setOverlay({ mode: "supervisor", scan: {}, match: row, reason: `${word}.`, route: "Supervisor → check the order", entryId: entry.id, photoFirst: false, damagePhotos: [] });
    playTone("flag");
  };
  const flagRow = (r) => {
    const l = log.find(x => x.match?._id === r._id && (x.status === S_PASS || x.status === S_MANUAL));
    actions.reopen(l || { id: Date.now(), match: r, detected: null, thumb: null });
  };
  // ── Not confirmed: the cards' Pass it, Flag and Not this order (the scan journal; clicks only) ──
  // Nothing while a result is up or a read is on its way: it would replace it (the cards say so).
  const journalBusy = !!overlay || scanning;
  // Pass it: an open row passes as a scan would (its box, the inspection count), said so in the log;
  // a row that has passed or been flagged since only clears the card.
  // When row `rowId` was last flagged (ms), from its newest flag line; null when the log has none.
  const flaggedAt = rowId => {
    const l = log.find(x => x.status === S_FLAGGED && x.match?._id === rowId && !x.dup);
    if (!l) return null;
    if (typeof l.id === "number" && l.id > 1e12) return l.id;
    const t = Date.parse(String(l.timestamp || "").replace(" ", "T"));
    return Number.isFinite(t) ? t : null;
  };
  // The row is flagged and the read came after its flag: the garment read is back from repair (review, 30 Nov 2026).
  const repairedRead = (e, row) => { if (row?.scanned !== "flag" || !e) return false; const t = flaggedAt(row._id); return t !== null && t < e.at; };
  const passFromJournal = (e, rowId) => {
    if (journalBusy || !e) return;
    const row = roster.find(r => r._id === rowId); if (!row) return;
    const repaired = repairedRead(e, row);
    // Passed since (the card only clears, "passed later"), or flagged AFTER this read ("flagged later").
    if (row.scanned === "pass" || row.scanned === "manual" || (row.scanned === "flag" && !repaired)) { setJournal(j => settleEntry(j, e.id, row.scanned === "flag" ? SETTLED.flagged : SETTLED.passed, operatorName, Date.now(), row.scanned === "flag" ? null : rowId)); return; }
    // Flagged BEFORE this read: back from repair, it passes as passBack does and its flag line closes.
    const why = repaired ? String(log.find(l => l.status === S_FLAGGED && l.match?._id === rowId && !l.resolution)?.reason || "").replace(/ — found after it passed$/, "") : "";
    const back = repaired ? { was: "flag", reason: why } : row.scanned === "missing" || row.scanned === "short" ? { was: "missing" } : null;
    const passed = { ...row, scanned: "pass" };
    const entry = { id: Date.now(), detected: e.detected || null, thumb: e.smallThumb || null, match: passed, status: S_PASS, reason: [back ? backWords(back) : "", `Passed from Not confirmed — read at ${timeOf(e.at)}`].filter(Boolean).join(" · "), ...stamp() };
    if (!firstScanTime) setFirstScanTime(Date.now());
    setRoster(prev => prev.map(r => r._id === rowId ? { ...r, scanned: "pass" } : r));
    setLog(prev => [entry, ...(back ? closeOpenFor(prev, rowId, repaired ? "Back from repair — passed" : "Found — passed") : prev)]);
    setLastResult(entry); setLastConfirmed(entry);
    setJournal(j => settleEntry(j, e.id, SETTLED.passed, operatorName, Date.now(), rowId));
    settleRow(rowId, "passed");
    inspectRef.current.jerseyDone(); syncInspect();
    playTone("pass");
  };
  // Flag: the reasons menu, as Flag it after a pass opens it (`reopened`); its photo is the read's. The card
  // settles when the flag is made (journalFlagged); Back leaves it on the list. A row flagged after the read only
  // clears it. A row that has PASSED is not this garment's (review, 30 Nov 2026: Flag on an ALREADY DONE card
  // flagged the garment sealed in its box): the read is flagged as a duplicate with no row, its size asked first,
  // as "Duplicate" on a list does (offRosterSize, kind "dup"); the passed row is never touched.
  const flagFromJournal = (e, rowId) => {
    if (journalBusy || !e) return;
    const row = rowId !== null && rowId !== undefined ? roster.find(r => r._id === rowId) : null;
    if (rowId !== null && rowId !== undefined && !row) return;
    if (row?.scanned === "flag" && !repairedRead(e, row)) { setJournal(j => settleEntry(j, e.id, SETTLED.flagged, operatorName)); return; }
    setShowNotConfirmed(false); gateRef.current.disarm(); setArmed(false);
    const scan = { id: e.id, detected: e.detected || null, thumb: e.smallThumb || null, smallThumb: e.smallThumb || null, photo: e.photo || null };
    if (isDoneRow(row)) {
      const detected = { ...(e.detected || {}), number: String(e.detected?.number || row.number || ""), name: String(e.detected?.name || row.name || "") };
      setOverlay({ mode: "offSize", kind: "dup", scan: { ...scan, id: Date.now(), detected }, candidates: [row], typed: null, sizes: sizeChoiceGroups(roster), goalie: false, returnTo: null, journalId: e.id });
      return;
    }
    setOverlay({ mode: "reasons", scan, match: row ? { ...row } : null, returnTo: null, reopened: true, late: false, journalId: e.id });
  };
  const dismissJournal = e => { if (e) setJournal(j => settleEntry(j, e.id, SETTLED.dismissed, operatorName || "operator")); };
  const rescannedJournal = e => { if (e) setJournal(j => settleEntry(j, e.id, SETTLED.rescanned, operatorName || "operator")); };
  const journalPhoto = e => { const p = e?.photo || e?.smallThumb; if (p) setBigPhoto(photoSet(p, [], 0, photoCaption(e.number, e.name, `Not confirmed: ${ENDED_WORDS[e.ended] || e.ended}`))); };
  const rowOfId = id => rowById.get(id) || null;
  // Un-check a row (the Mark menu), after a yes to "Un-check #N?": it is to scan again.
  const unscan = useCallback(async (id) => {
    const row = roster.find(r => r._id === id); if (!row || !row.scanned) return;
    const was = { pass: "passed", manual: "entered by hand", flag: "flagged", missing: "marked missing", short: "marked short-shipped" }[row.scanned] || row.scanned;
    const sealedIn = closedBins.find(c => c.ids.includes(id));   // in a sealed box: the box and its printed list still have it (2 Dec 2026)
    // In an OPEN box: it leaves the box's list at once, so it must come out of the cardboard too (packing audit, 3 Dec 2026).
    const openIn = !sealedIn && inBin(row) ? binOfRow(binMap, closedBins, row) : null;
    if (!(await askConfirm(`Un-check #${row.number}${row.name ? " · " + row.name : ""} (${was})?${sealedIn ? `\n\nIt is in Box ${sealedIn.bin}, which is sealed: open the box, take it out, and print Box ${sealedIn.bin}'s list again (Packing).` : openIn !== null ? `\n\nIt is in Box ${openIn}: take it out of the box.` : ""}`))) return;
    if (row.scanned === "pass") noteMistake("unchecked");   // a pass taken back: the app, or the operator, got it wrong — check the next ones
    setRoster(prev => prev.map(r => { if (r._id !== id) return r; const { outOf: _out, ...rest } = r; return { ...rest, scanned: false }; }));   // scanned again, it goes in its box like any pass (no "taken out" left on it)
    // A pass taken back: the reads it settled by themselves are not confirmed again (the scan journal, review 30 Nov 2026).
    if (row.scanned === "pass" || row.scanned === "manual") setJournal(j => unsettleByRow(j, id));
    setClosedBins(prev => dropFromClosed(prev, id));   // taken back: it is no longer in the closed bin it was in
    const resolution = `Un-checked by ${operatorName || "operator"} — to be scanned again`;
    setLog(prev => [
      { id: Date.now(), match: { ...row, scanned: false }, status: "undo", reason: `Un-checked — was ${was}; scan it again`, ...stamp() },
      ...prev.map(l => l.match?._id === id && (l.status === S_FLAGGED || l.status === S_MANUAL || l.status === "missing" || l.status === "short") && !l.resolution ? { ...l, resolution } : l),
    ]);
    setLastResult(r => (r?.match?._id === id ? null : r)); setLastConfirmed(c => (c?.match?._id === id ? null : c));
  }, [roster, closedBins, binMap, operatorName, stamp, noteMistake]);
  // What a row's Mark menu does, kept current for the one stable handler the rows share.
  useEffect(() => { markHandler.current = (r, v) => {
    if (v === "unscan") unscan(r._id);
    else if (v === "demopass") { if (unanswered) return; actions.demoPass(r._id); }   // development and feature servers only (DEMO_ON)
    else if (v === "flag") flagRow(r);
    else if (v === "back") { if (unanswered) return; /* not over a result waiting for its answer: it would be replaced (the scan journal, review 30 Nov 2026) */ askConfirm(`Pass #${r.number}${r.name ? " · " + r.name : ""}${r.size ? " · " + shortSize(r.size) : ""}? ${r.scanned === "flag" ? "It is back from repair and fixed." : "It was missing and is here now."}${binMap && binOf(r) !== null ? " It goes in Box " + binOf(r) + "." : ""}`, { ok: "Pass it" }).then(ok => { if (ok) actions.passBack(r._id); }); }
    else if (v === "missing") {
      // A garment that was read and never confirmed may be in a box: ask before it is marked missing (the owner, 1 Dec 2026).
      const reads = readsForRow(journal, r._id);
      if (reads.length) { setMissingAsk({ row: r, reads }); return; }
      markRow(r._id, v);
    }
    else markRow(r._id, v || false);
  }; });

  // ── Global keyboard: the scan key, and the By hand key ──────────────────
  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat) return;
      if (overlay || anyDialogOpen || !sessionStarted) return;   // no scan behind any dialog; dialogs that use Enter themselves still get it (this handler never stops the key there)
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      // The By hand key (W by default) on the camera screen opens the form, as the
      // ⌨ By hand button does (the co-op, 25 Nov 2026: the key was set in Settings
      // but only the result screens read it, and none of them offers By hand any more).
      // A non-rostered order has nothing to read or type (the co-op, 1 Dec 2026): the pedal opens its
      // count screen, and By hand is not offered.
      if (typedOrder) { if (e.code === scanKey) { e.preventDefault(); setShowBlanks(true); } return; }
      if (byHandKey && e.code === byHandKey && e.code !== scanKey) {
        if (scanning || locatingUp) return;
        e.preventDefault();
        gateRef.current.disarm(); setArmed(false);
        actions.manual();
        return;
      }
      if (e.code !== scanKey) return;
      // The scan key is Enter by default, and Enter on a focused button clicks it
      // (the last button the mouse touched keeps the focus): the pedal must only
      // scan, so the button loses the focus and the default action is stopped.
      if (document.activeElement?.tagName === "BUTTON") document.activeElement.blur();
      e.preventDefault();
      gateRef.current.disarm(); setArmed(false);
      doTriggerScan();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [overlay, anyDialogOpen, sessionStarted, scanKey, byHandKey, scanning, locatingUp, actions, doTriggerScan, typedOrder]);

  // ── Replay (development only): yesterday's scans through today's screens ──
  // The station page with ?replay=<order> loads public/sim/replay-<order>.json
  // (the ledger's reads and what the operator did; the file stays out of git)
  // and, once that order is open, hands each read to the scan in place of the
  // camera, then acts as the operator did after a pause: confirms the green,
  // picks the same row on a list, flags the extra jersey. See src/lib/replay.js.
  // Or, on the development and testing servers, from the order screen's "Replay an order"
  // (the owner, 20 Nov 2026): a floor order found by its number (replay-plugin.js), no link.
  const replayName = REPLAY_ON ? replayRequested() : "";
  const blankReplay = name => ({ name, steps: [], i: 0, phase: "scan", playing: false, delay: 1500, seen: false, tally: {}, error: "" });
  const [replay, setReplay] = useState(() => { const r = REPLAY_ON && !replayName ? storedReplay() : null; if (r) holdPrints("Replay: nothing is printed"); return r ? { ...blankReplay(r.name), steps: replaySteps(r.events) } : null; });
  // The old way in: ?replay=<order> loads public/sim/replay-<order>.json.
  useEffect(() => {
    if (!replayName) return;
    fetch(`/sim/replay-${encodeURIComponent(replayName)}.json`).then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(d => setReplay({ ...blankReplay(replayName), steps: replaySteps(d.events) }))
      .catch(e => setReplay({ ...blankReplay(replayName), error: `No replay file for ${replayName} (${e.message})` }));
  }, [replayName]);
  const startReplay = useCallback(run => { holdPrints("Replay: nothing is printed"); storeReplay({ name: run.name, events: run.events }); setReplay({ ...blankReplay(run.name), steps: replaySteps(run.events) }); }, []);
  const endReplay = useCallback(() => { try { sessionStorage.removeItem("jerseyqc.replay"); } catch { /* fine */ } storeReplay(null); setReplay(null); }, []);
  // Nothing goes to a label printer while a replay is loaded (hub.js holdPrints). startReplay holds them at
  // once too: the set-out screen prints in its first effect, which runs before this one.
  useEffect(() => { holdPrints(replay ? "Replay: nothing is printed" : ""); }, [replay]);
  const replayStep = replay?.steps[replay.i] || null;
  // Skip ahead to `target` jerseys done (the station's Done count, 214 of 521; the
  // owner, 19 Nov 2026): the steps are done at once, as the operator did them,
  // with no screens — the passes land on their rows and in their boxes, the flags
  // and the marks in the log — until that many roster rows are done. Forward
  // only; the replay then carries on from there.
  const [replaySkip, setReplaySkip] = useState("");
  const replaySkipTo = useCallback(target => {
    if (!replay || !sessionStarted) return;
    const want = Math.min(roster.length, Math.floor(Number(target) || 0));
    const rows = roster.map(r => ({ ...r })), entries = [], base = Date.now();
    const doneNow = () => rows.filter(r => r.scanned).length;
    if (doneNow() >= want) return;
    const st = stamp();
    let to = replay.i;
    for (; to < replay.steps.length && doneNow() < want; to++) {
      const s = replay.steps[to], k = to - replay.i;
      const id = base + k, at = { ...st, id, detected: s.detected || null, thumb: null };
      if (s.kind === "undo")    { const r = findReplayRow(rows, s, true); if (r) { r.scanned = false; entries.push({ ...at, match: { ...r }, status: "undo", reason: "Un-checked — was passed; scan it again" }); } continue; }
      if (s.kind === "missing") { const r = findReplayRow(rows, s); if (r && !r.scanned) r.scanned = "missing"; continue; }
      if (s.kind !== "scan") continue;
      if (s.off) { entries.push({ ...at, match: { number: s.number, name: s.name || "", team: "", size: s.size || "", offRoster: true }, status: S_FLAGGED, reason: `Not on the roster — #${s.number || "?"}${s.size ? " " + s.size : ""}` }); continue; }
      if (s.dup) { entries.push({ ...at, match: { number: s.number, name: s.name || "", team: "", size: s.size || "", noRow: true }, status: S_FLAGGED, reason: `Duplicate — #${s.number || "?"}${s.size ? " " + s.size : ""}` }); continue; }
      const r = findReplayRow(rows, s); if (!r || r.scanned) continue;
      if (s.flag) { r.scanned = "flag"; entries.push({ ...at, match: { ...r }, status: S_FLAGGED, reason: s.flag.label }); continue; }
      r.scanned = "pass"; entries.push({ ...at, match: { ...r }, status: S_PASS, reason: "" });
    }
    if (to === replay.i) return;
    replayReadRef.current = null;
    setOverlay(null);
    setRoster(rows);
    setLog(prev => [...entries.reverse(), ...prev]);
    if (!firstScanTime) setFirstScanTime(base);
    setReplay(r => ({ ...r, i: to, phase: "scan", seen: false, playing: false, tally: { ...r.tally, skipped: (r.tally.skipped || 0) + (to - r.i) } }));
    setReplaySkip("");
  }, [replay, sessionStarted, roster, stamp, firstScanTime]);
  // The replay's player: while Play is on, each step is a scan read from the
  // ledger, then the operator's choice on the screen it made, then the next.
  useEffect(() => {
    if (!replay || !replay.playing || !sessionStarted || !replayStep) return;
    const next = () => setReplay(r => ({ ...r, i: r.i + 1, phase: "scan", seen: false }));
    if (replay.phase === "scan") {
      // A garment counted on the count screen: that screen open, then one more of its size counted (15 Dec 2026).
      if (replayStep.kind === "count") {
        if (scanning || overlay || dialogOverResult) return;
        if (!showBlanks) { setShowBlanks(true); return; }
        const g = blanks.find(x => x.next && shortSize(x.size || "") === shortSize(replayStep.size) && teamKey(x.team || "") === teamKey(replayStep.team));
        if (g) countBlankRef.current(g);
        setReplay(r => ({ ...r, phase: "act", tally: { ...r.tally, counted: (r.tally.counted || 0) + (g ? 1 : 0), skipped: (r.tally.skipped || 0) + (g ? 0 : 1) } }));   // "act" with no screen: on to the next after a moment
        return;
      }
      if (showBlanks && !dialogOverResult && !overlay && !scanning) { setShowBlanks(false); return; }   // back from the count screen to the camera
      if (scanning || overlay || anyDialogOpen) return;                  // the last screen is still up, or a dialog is open (same rule as the pedal)
      if (replayStep.kind === "typed") { setReplay(r => ({ ...r, phase: "act" })); actions.manual(); return; }   // By hand, typed as the operator did
      if (replayStep.kind === "scan") {
        replayReadRef.current = replayStep.detected;
        const frame = placeholderFrame(replayStep.detected.number, replayStep.detected.name);
        setReplay(r => ({ ...r, phase: "act" }));
        doRunScan(frame.split(",")[1], frame);
        return;
      }
      if (replayStep.kind === "undo")    { const row = findReplayRow(roster, replayStep, true); if (row) unscan(row._id); }
      if (replayStep.kind === "missing") { const row = findReplayRow(roster, replayStep); if (row) markRow(row._id, "missing"); }
      if (replayStep.kind === "skip")    setReplay(r => ({ ...r, tally: { ...r.tally, skipped: (r.tally.skipped || 0) + 1 } }));
      next(); return;
    }
    // "act": the screen is up (or came and went); after the pause, do what the operator did
    if (scanning) return;
    replayReadRef.current = null;
    if (!overlay) { const t = setTimeout(next, Math.min(400, replay.delay)); return () => clearTimeout(t); }   // the screen closed (or has not opened yet: the scan sets its state in two steps): on to the next scan after a moment
    if (!replay.seen) {                                                  // the first screen of this scan: count it
      const m = overlay.mode, list = m === "pick" || m === "close";
      setReplay(r => ({ ...r, seen: true, tally: { ...r.tally, screens: (r.tally.screens || 0) + 1, green: (r.tally.green || 0) + (m === "confirm" ? 1 : 0), list: (r.tally.list || 0) + (list ? 1 : 0), listRows: (r.tally.listRows || 0) + (list ? (overlay.candidates || []).length : 0), red: (r.tally.red || 0) + (m === "flag" ? 1 : 0), duplicate: (r.tally.duplicate || 0) + (m === "duplicate" ? 1 : 0) } }));
      return;
    }
    if (overlay.mode === "done") { if (replay.delay < 300) { const t = setTimeout(() => actions.dismissDone(), replay.delay); return () => clearTimeout(t); } return; }   // the green flash dismisses itself; super fast does not wait for it
    const t = setTimeout(() => {
      const o = overlay, s = replayStep, a = actions;
      switch (o.mode) {
        case "confirm": {
          if (s.off) { a.manual(); break; }
          // A garment the operator flagged: the same reason (by id, else by its words; one cleaned at the station passes).
          const r = s.flag && ((s.flag.id && flagOf(s.flag.id)) || [...reasonsFor("sublimated"), ...reasonsFor("echl")].find(x => x.label === s.flag.label));
          if (r && !r.inPlace) a.chooseReason(r); else a.confirm();
          break;
        }
        case "pick": case "close": {
          if (s.off) { a.offRosterStart(); break; }
          const c = (o.candidates || []).find(x => !isDone(x) && sameReplayRow(x, s));
          if (c) a.pick(c); else a.manual();                            // yesterday's row is not on today's list: typed in, as the operator would
          break;
        }
        case "offSize":    a.offRosterSize(s.size || ""); break;
        case "manual":     a.manualSubmit({ number: s.number, name: s.name || "", size: s.off ? "" : s.size || "", team: s.off ? "" : s.team || "" }); break;
        case "duplicate":  if (s.dup) a.flagDuplicate(); else a.skipDuplicate(); break;
        case "flag":       a.manual(); break;                            // could not read / not found: typed in
        case "supervisor": a.continueSupervisor(); break;
        case "locate":     a.locateSkip(); break;                         // the ledger has no spots to replay
        case "reasons": case "clean": a.back(); break;
        default: break;
      }
    }, replay.delay);
    return () => clearTimeout(t);
  }, [replay, replayStep, sessionStarted, scanning, overlay, anyDialogOpen, dialogOverResult, showBlanks, blanks, roster, actions, doRunScan, unscan, markRow]);

  const overlayKey = overlay ? `${overlay.mode}:${overlay.scan?.id}:${(overlay.candidates || []).map(c => c._id).join(",")}` : "";
  const exportMeta = { orderNumber, operatorName, notes, jerseyType: jerseyTypeLabel(jerseyType), idleSpells, awaySpells, bins: binSummary, categoryOf: reasonCategory, reads: journal };   // reads: the Scans sheet and the Summary's Not confirmed block

  // The Packer starts an order (step 4, 16 Dec 2026): its garments all passed and packed as they come, no set-out screen,
  // straight to Packing; the board's roster is taken, so no station starts it too.
  const startPacked = async ({ roster: rows, orderNumber: num, customer = "", binBy = "size", rosterFile: file = "", hubRosterId: rid = null, shipWith: sw = [], garment = "" }) => {
    if (startingOrder.current) return;
    startingOrder.current = true;
    try {
      await refreshFloorConfig().catch(() => {});
      if (rid) {
        try { await hub.takeRoster(rid, { station: stationId(), operator: operatorName }); }
        catch (e) { if (e.status === 409) throw new Error(`${stationLabel(e.body?.takenBy?.station)} is already working on order ${num}`); }
      }
      setBinMap(null);
      applyRoster(rows, file, { binBy });
      setRoster(prev => prev.map(r => ({ ...r, scanned: "pass", packed: true })));
      setShowBinSetup(false);
      setConstruction(null); setShipWith(sw.filter(n => n !== num)); setCarried([]);
      setOrderNumber(num); setOrderRun(Date.now()); setHubRosterId(rid); setNotes(""); setJerseyType(""); setStopSign(false); setTacking(false); setHandTag(false); setOrderGarment(orderGarmentOf(garment)); setOrderCustomer(String(customer || "").trim()); setOrderRole(kindOfRole(role));
      setNoInspection(true); setPackedOnly(true); setRosterEditAt(0); setRosterNotice(null);
      setShipMode(true); setShipCard(null); setPeek([]); setShipNote("");
      setSessionStarted(true); setResumeDecided(true);
    } finally { startingOrder.current = false; }
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div style={{ fontFamily: FONT_UI, background: "var(--k-page)", height: "100%", color: "var(--k-ink-1)", display: "flex", flexDirection: "column", overflow: "hidden" }}>

      {!signedIn && (
        <SignInModal initial={savedSignIn}
          onSignIn={({ role, name }) => {
            setRole(role); setOperatorName(name); setSignedIn(true); saveSignIn({ role, name });
            if (role === "supervisor") { setShowSupervisor(true); return; }
            // An operator's station goes full screen by itself: no tabs, no address bar. (The kiosk launcher locks the browser down for good.)
            else goFull();   // and kept: after a print, a file chooser or a reload the next tap puts it back (fullscreen.js)
          }} />
      )}

      {signedIn && showResume && <ResumeModal session={savedSession} role={role} onResume={() => resumeSession()} onDiscard={discardSession} onSetAside={setAsideSaved} error={asideErr} onSignOut={signOut} />}


      {showSupervisor && (OLD_BOARD
        ? <SupervisorPanel operatorName={operatorName} onSignOut={signOut} onHelp={() => setShowHelp("board")} />
        : <Suspense fallback={null}><Board operatorName={operatorName} onSignOut={signOut} onHelp={() => setShowHelp("board")} /></Suspense>)}

      {sessionStarted && !showSupervisor && <IdleWatch pulse={idlePulse} onSpell={recordIdle}
        onIdle={leaveIdle} left={retried?.idle ? { label: retried.number || retried.name ? `#${retried.number || "?"}${retried.name ? " " + retried.name : ""}` : "The garment" } : null}
        onLeft={bring => { const o = retried?.overlay; if (bring && o) { reopenJ(o.scan?.jid); setRetried(null); setOverlay(o); } }}
        away={onBreak} onAway={setOnBreak} busy={idleBusy} />}

      {!showResume && signedIn && !sessionStarted && !showSupervisor && role === "packer" && (
        <PackerStartModal operatorName={operatorName} onSignOut={signOut} onStart={startPacked} />
      )}
      {!showResume && signedIn && !sessionStarted && !showSupervisor && role !== "packer" && (
        <OrderSetupModal operatorName={operatorName} role={role} xlsxReady={xlsxReady} onSignOut={signOut} onPrint={() => setShowPrint(true)} stationLabel={stationLabel} onPickUp={pickUpOrder}
          onReplay={REPLAY_ON ? startReplay : null}
          initial={setupInitial}
          onStart={async ({ roster, orderNumber, notes, jerseyType, construction: made = null, inspection: orderInspection = null, stopSign: stop = false, tacking: tack = false, handTag: tag = false, garment, customer = "", binBy, rosterFile, hubRosterId = null, shipWith: sw = [], carried: boxesIn = [], form = null, noInspection: sortOnly = false, editAt = 0 }) => {
            if (startingOrder.current) return;
            startingOrder.current = true;
            try { await refreshFloorConfig(); } finally { startingOrder.current = false; }   // an order started right after a save must not take the old label set
            lastSetup.current = form; setSetupInitial(null);
            setBinMap(null);
            applyRoster(roster, rosterFile, { binBy: binBy || "size", carried: boxesIn, construction: cleanOrderConstruction(made), inspection: orderCounts(orderInspection), handTag: tag === true });
            setConstruction(cleanOrderConstruction(made));
            setShipWith(shipWithFromCarried(sw, boxesIn, orderNumber)); setCarried(boxesIn);   // a box taken from another order: this one ships with it
            setOrderNumber(orderNumber); setOrderRun(Date.now()); setHubRosterId(hubRosterId); setNotes(notes); setJerseyType(jerseyType || ""); setStopSign(stop === true); setTacking(tack === true); setHandTag(tag === true); setOrderGarment(orderGarmentOf(garment)); setOrderCustomer(String(customer || "").trim()); setOrderRole(kindOfRole(role));
            setNoInspection(sortOnly === true); setRosterEditAt(Number(editAt) || 0); setRosterNotice(null);   // notes 22 and 23
            setShipMode(true); setShipCard(null); setPeek([]); setShipNote("");   // the order's boxes are numbered and shared through its shipment (16 Dec 2026)
            setSessionStarted(true); setResumeDecided(true);
          }} />
      )}

      {showBinSetup && binMap && (
        <BinSetupModal entries={teamPlan} by={binFieldOf(binMap)} labels={teamLabels} autoPrint={boxAuto && teamLabelsDone !== teamSig && printsOn(stationPrintRules(), "teamSpot", "setOut")} onPrinted={boxesLabelled} onConfirm={() => { setShowBinSetup(false); setBoxAuto(false); if (typedOrder && blanks.some(g => g.next)) setShowBlanks(true); }}
          onBack={showBinSetup === "packing" ? () => { setShowBinSetup(false); setShowPacking(true); } : null}
          onBackToSetup={showBinSetup !== "packing" && canBackToSetup ? backToSetup : null} />
      )}


      {replay && replay.hidden && (
        <button onClick={() => setReplay(r => ({ ...r, hidden: false }))} title="Show the replay bar" style={{ position: "fixed", right: 10, bottom: 10, zIndex: 3000, background: "var(--k-page)", border: "2px solid var(--k-amber)", borderRadius: 10, padding: "4px 10px", color: "var(--k-amber-ink-2)", fontWeight: 800, fontSize: 13, cursor: "pointer", opacity: 0.85 }}>▲ Replay {Math.min(replay.i + 1, replay.steps.length)}/{replay.steps.length}{replay.playing ? " ▶" : " ⏸"}</button>
      )}
      {replay && !replay.hidden && (
        <div style={{ position: "fixed", left: "50%", bottom: 10, transform: "translateX(-50%)", zIndex: 3000, background: "var(--k-page)", border: "3px solid var(--k-amber)", borderRadius: 14, padding: "10px 16px", color: "var(--k-ink-1)", fontSize: 15, display: "flex", alignItems: "center", gap: 12, maxWidth: "96vw", boxShadow: "0 10px 30px rgba(0,0,0,0.6)" }}>
          <span style={{ fontWeight: 900, color: "var(--k-amber-ink-2)", whiteSpace: "nowrap" }}>▶ Replay {replay.name}</span>
          {replay.error ? <span style={{ color: "var(--k-red-ink)" }}>{replay.error}</span> : (<>
            <span style={{ whiteSpace: "nowrap", fontWeight: 800 }} title="Garments done, as on the station's Done tile">{roster.filter(r => r.scanned).length} / {roster.length}</span>
            <span style={{ whiteSpace: "nowrap", color: "var(--k-ink-3b)", fontSize: 13 }} title="Steps of yesterday’s record: every scan, flag and mark the operator made (flags, duplicates and marks are steps too)">step {Math.min(replay.i + 1, replay.steps.length)}/{replay.steps.length}</span>
            <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }} title="Skip until this many garments are done (as on the Done tile), with no screens; the roster list catches up">
              <input type="number" min={1} max={roster.length} value={replaySkip} placeholder="garments" onChange={e => setReplaySkip(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === "Enter") { replaySkipTo(replaySkip); e.currentTarget.blur(); } }} style={{ ...inputSt, width: 78, padding: "4px 6px", fontSize: 14 }} />
              <button onClick={() => replaySkipTo(replaySkip)} disabled={!sessionStarted || !(Number(replaySkip) > roster.filter(r => r.scanned).length)} style={{ ...btnGhost, padding: "4px 10px", fontSize: 14, opacity: sessionStarted && Number(replaySkip) > roster.filter(r => r.scanned).length ? 1 : 0.5 }}>⏭ Skip to</button>
            </span>
            <span style={{ color: "var(--k-ink-3)", maxWidth: 340, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{replayStep ? replayStep.label : "done"}</span>
            <span style={{ color: "var(--k-ink-3)", whiteSpace: "nowrap" }}>{replay.tally.counted ? `counted ${replay.tally.counted} · ` : ""}green {replay.tally.green || 0} · lists {replay.tally.list || 0}{replay.tally.list ? ` (${(replay.tally.listRows / replay.tally.list).toFixed(1)} rows)` : ""} · red {replay.tally.red || 0} · dup {replay.tally.duplicate || 0}</span>
            {!sessionStarted && <span style={{ color: "var(--k-amber-ink-2)" }}>start order {replay.name} first</span>}
            <button onClick={() => setReplay(r => ({ ...r, playing: !r.playing }))} style={{ ...btnPri, padding: "6px 14px", fontSize: 15 }}>{replay.playing ? "⏸ Pause" : "▶ Play"}</button>
            <select value={replay.delay} onChange={e => setReplay(r => ({ ...r, delay: Number(e.target.value) }))} style={{ ...inputSt, padding: "4px 8px", fontSize: 14 }}>
              {[[120, "super fast"], [600, "fast"], [1500, "normal"], [3000, "slow"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </>)}
          <button onClick={() => setReplay(r => ({ ...r, hidden: true }))} title="Hide the replay bar (it keeps playing)" style={{ ...btnGhost, padding: "4px 10px" }}>▼ Hide</button>
          <button onClick={endReplay} title="End the replay (printing comes back on)" style={{ ...btnGhost, padding: "4px 10px" }}>✕</button>
        </div>
      )}
      {showSettings && (
        <SettingsPanel settings={settings} cameras={cameras} measureTools={measureTools} onSave={changeSettings} onClose={saved => closeDialog(() => setShowSettings(false), saved ? saved.autoScan : undefined)} />
      )}
      {bigPhoto && <PhotoLightbox photo={bigPhoto} onClose={() => closeDialog(() => setBigPhoto(null))} />}

      {/* Help (the owner, 1 Dec 2026). Over a dialog or a screen of its own, a ? Help chip in the top right corner opens
          Help on that screen's topics only; the header's ❓ Help opens every topic; a result screen has its own chip. */}
      {dialogHelpScreen && !showHelp && <HelpChip onClick={() => setShowHelp(dialogHelpScreen)} style={{ position: "fixed", top: 12, right: 12, zIndex: 2600 }} />}
      {showHelp && <HelpModal key={showHelp} screen={showHelp} screenKeys={!canSupervise} onClose={() => closeDialog(() => setShowHelp(null))}
        call={showHelp === "board" ? undefined : { open: helpCall, error: helpCallErr, onCall: callSupervisor, onCancel: cancelHelpCall }} />}

      {retried && !overlay && !noJersey && (
        <div role={retried.overlay ? "button" : undefined} data-testid="retried-strip" title={retried.overlay ? "Tap to bring that screen back" : undefined}
          onMouseDown={e => e.preventDefault()}
          onClick={() => { const o = retried.overlay; if (!o) return; reopenJ(o.scan?.jid); setRetried(null); setOverlay(o); }}
          style={{ cursor: retried.overlay ? "pointer" : "default", position: "fixed", top: 72, left: "50%", transform: "translateX(-50%)", zIndex: 1950, background: "var(--k-field)", color: "var(--k-amber-ink-2)", border: "2px solid var(--k-amber)", borderRadius: 999, padding: "10px 22px", fontSize: 20, fontWeight: 800, boxShadow: "0 8px 30px rgba(0,0,0,0.5)", whiteSpace: "nowrap" }}>
          {retried.aside ? "⏸ Put aside" : retried.idle ? "⏸ Left while idle" : "↻ Scanned again"} · {retried.number || retried.name ? `#${retried.number || "?"}${retried.name ? " " + retried.name : ""} is` : "that garment is"} NOT checked{retried.aside || retried.idle ? "" : " — kept under Not confirmed"}{retried.overlay ? " · tap to bring it back" : ""}
        </div>
      )}
      {noJersey && (
        <div style={{ position: "fixed", top: 72, left: "50%", transform: "translateX(-50%)", zIndex: 1950, background: "var(--k-field)", color: "var(--k-amber-ink-2)", border: "2px solid var(--k-amber)", borderRadius: 999, padding: "10px 22px", fontSize: 20, fontWeight: 800, boxShadow: "0 8px 30px rgba(0,0,0,0.5)", pointerEvents: "none" }}>
          {noJersey}
        </div>
      )}
      {/* No team labels on the done screen: the set-out screen (z 1500) would open under it; the Print menu has them (review, 25 Nov 2026). */}
      {packingUp && (<WordsContext.Provider value={orderWords}>
        <PackingScreen startTab={showPacking === "summary" ? "summary" : "packing"} orderNumber={orderNumber} by={binFieldOf(binMap)} open={openShown} closed={closedList} cap={boxCap} short={shortByBox} damaged={flaggedRows}
          toScan={summaryNow.counts.notScanned} summary={summaryNow} stats={summaryStats} status={binPrint} openLabels={openLabelCount} paperDone={[...new Set([...Object.keys(printed.paper), ...Object.keys(printed.inside || {})])]} finished={!!finished}
          groups={teamPlan} extras={extrasPlan} onStart={startPacking} onMove={moveGarments} onAnyway={putAnyway} onStandIn={allBlank(roster) ? standIn : null} onUndo={undoMove} onPutInClosed={putInClosedBox} onTookOut={tookOut} onRemove={removeEmptyBox} reasons={flagReasons}
          onSize={setOpenBoxSize} outsideBy={operatorName} customer={orderCustomer} onShipSaved={() => setShipTick(t => t + 1)} shipList={shipWith} onEditShip={list => { setShipWith(list); setShipTick(t => t + 1); }}
          waitingBoxes={waitingBoxes} onSkipWaiting={skipWaitingBox} onTakeWaiting={w => { if (finished) { setFinished(null); setFinishedAt(null); setUnsent(""); } takeWaitingBox(w); }} ship={shipWith.length || waitingBoxes.length ? shipPanel : null} onWeigh={weighOpen} estimateFor={estimateFor} weighOn={weighOn} weighCap={weighCap} pieceFor={pieceFor} planFor={boxReady ? planFor : null}
          onFull={closeShared} onReprint={reprintBinList}
          shipCard={shipOn ? shipCard : null} away={awayBoxes} me={me} onLetGo={shipOn ? letGoBox : null} onTakeOver={shipOn ? takeOverBox : null} onPeek={shipOn ? peekBox : null} shipNote={shipNote} doneFirst={packDoneFirst}
          onLabels={finished ? null : () => { setShowPacking(false); setShowBlanks(false); setBoxAuto(false); setShowBinSetup("packing"); }}
          onExport={canSupervise ? () => exportRosterXLSX(roster, log, exportMeta, rosterCols, binOf) : null}
          onPrintOpen={printOpenItems}
          onFinish={finished ? null : () => { setShowPacking(false); setShowBlanks(false); askFinish(); }}
          onFinishLater={finished ? null : () => { setShowPacking(false); setShowBlanks(false); setShowPark(true); }}
          packer={packedOnly} onClose={() => closeDialog(() => { setShowPacking(false); setPackDoneFirst(""); })} />
      </WordsContext.Provider>)}
      {showPark && (
        <div style={modalBg}>
          <div style={{ ...modalCard, position: "relative", maxWidth: 640, width: "92vw" }}>
            <CardBrand />
            <div style={{ ...titleSt, fontSize: 32, marginBottom: 8 }}>⏸ Finish order {orderNumber} later?</div>
            {/* Plain words and big numbers (the owner, 19 Nov 2026: "Still out" was confusing). */}
            {(() => { const s = outOf(roster); const tiles = [
              { n: s.done, label: "Done", colour: "var(--k-green-ink)" },
              { n: s.toScan, label: "Unscanned", colour: "var(--k-ink-1)" },
              { n: s.flagged, label: "Flagged", colour: "var(--k-red-ink)" },
              { n: s.missing, label: "Missing", colour: "var(--k-amber-ink)" },
            ]; return (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 20, color: "var(--k-ink-1)", fontWeight: 700, marginBottom: 10 }}>{s.done} of {s.total} garments are done.</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginBottom: 12 }}>
                  {tiles.map(t => (
                    <div key={t.label} style={{ borderRadius: 10, background: "var(--k-page)", border: "1px solid var(--k-rule-0)", padding: "10px 6px", textAlign: "center" }}>
                      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 40, fontWeight: 800, lineHeight: 1, color: t.n ? t.colour : "var(--k-ink-5)" }}>{t.n}</div>
                      <div style={{ fontSize: 15, color: "var(--k-ink-2)", marginTop: 4 }}>{t.label}</div>
                    </div>
                  ))}
                </div>
                {(() => {
                  const g = outGroups(outList(roster, log));
                  const line = (label, list, colour) => (list.length ? <div style={{ fontSize: 17, color: colour, marginBottom: 6, lineHeight: 1.4 }}><strong>{label}:</strong> {list.slice(0, 8).map(j => jerseyWords(j) + (j.status === "flag" && j.reason ? ` (${j.reason})` : "")).join(", ")}{list.length > 8 ? ` and ${list.length - 8} more` : ""}</div> : null);
                  return <div style={{ marginBottom: 10 }}>{line("Waiting on repair", g.flag, "var(--k-red-ink-2)")}{line("Missing", g.missing, "var(--k-amber-ink-2)")}{line("Extra, flagged", g.extra, "var(--k-pink-ink)")}</div>;
                })()}
                <div style={{ fontSize: 17, color: "var(--k-ink-2)", lineHeight: 1.45 }}>
                  The order is saved on the server, with everything done so far. When the garments come back, at any station: <strong>Unfinished orders</strong> on the order screen, tap this order, and scan them. A garment that will not come back, the supervisor marks <strong>Ship short</strong> on the board.
                </div>
              </div>
            ); })()}
            {/* The scan journal (review, 30 Nov 2026): a read never passed or flagged may be a garment in a box with no pass. */}
            {(unanswered || notConfirmed.length > 0) && (() => { const n = notConfirmed.length + (unanswered ? 1 : 0); return (
              <div style={{ ...errSt, marginBottom: 12, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ flex: 1, minWidth: 260 }}>⚠ {n} {n === 1 ? "garment was" : "garments were"} read and never passed or flagged{unanswered ? " (one is on the screen now)" : ""}. One may be in a box without a pass. They stay with the order, under Not confirmed, and on the supervisor's board.</span>
                {notConfirmed.length > 0 && <button onClick={() => { setShowPark(false); setParkErr(""); setShowNotConfirmed(true); }} style={{ ...btnGhost, fontSize: 16, padding: "10px 16px", borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)" }}>Check them</button>}
              </div>
            ); })()}
            {/* Its lists print here (the owner, 9 Dec 2026): what is in no box and why, and each box's list not printed as it is now. */}
            {(() => { const g = parkPrintGroups(), missing = g.some(x => x.key === "missing"); return g.length > 0 && (
              <div data-testid="park-print" style={{ fontSize: 17, color: "var(--k-ink-1)", marginBottom: 12, padding: "10px 14px", borderRadius: 10, border: "2px solid var(--k-blue)", background: "var(--k-tint-blue-faint)", lineHeight: 1.4 }}>
                🖨 <strong>Print the missing list:</strong> {missing ? "what is in no box, and why" : ""}.
              </div>
            ); })()}
            {parkErr && <div style={{ ...errSt, marginBottom: 12 }}>{parkErr}</div>}
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {parkPrintGroups().length > 0
                ? <><button data-testid="park-print-yes" onClick={parkWithLists} disabled={parking} style={{ ...bigBtn, background: "var(--k-amber)", color: "var(--k-page)", flex: 1, opacity: parking ? 0.6 : 1 }}>{parking ? "Working…" : "🖨 Print the missing list and finish later"}</button>
                  <button data-testid="park-print-no" onClick={() => parkOrder()} disabled={parking} style={{ ...btnGhost, fontSize: 17, padding: "14px 18px" }}>⏸ Finish later, no print</button></>
                : <button onClick={() => parkOrder()} disabled={parking} style={{ ...bigBtn, background: "var(--k-amber)", color: "var(--k-page)", flex: 1, opacity: parking ? 0.6 : 1 }}>{parking ? "Saving on the server…" : "⏸ Finish later"}</button>}
              <button onClick={() => closeDialog(() => { setShowPark(false); setParkErr(""); })} style={{ ...btnGhost, fontSize: 17, padding: "14px 22px" }}>Keep going</button>
            </div>
          </div>
        </div>
      )}
      {showStillOut && <WordsContext.Provider value={orderWords}><StillOutModal orderNumber={orderNumber} groups={stillOut} rowOf={id => roster.find(r => r._id === id)} binOf={binMap ? binOf : null}
        onPass={id => { if (resultUp) return false; actions.passBack(id, { quiet: true }); return true; }} onClose={() => closeDialog(() => { setShowStillOut(false); })}
        openBoxes={binMap ? openBins : []} partOf={partOf} onPutIn={(bin, id) => moveGarments(bin, { rows: [id] })} /></WordsContext.Provider>}{/* nothing while a result is up: it would be replaced unrecorded */}
      {showNotConfirmed && (
        <NotConfirmedModal entries={notConfirmed} rowOf={rowOfId} binOf={binOf} groupOf={groupOf} busy={journalBusy} photoOpen={!!bigPhoto} repaired={repairedRead}
          onPass={passFromJournal} onFlag={flagFromJournal} onDismiss={dismissJournal} onRescanned={rescannedJournal} onPhoto={journalPhoto}
          onFinish={showNotConfirmed === "finish" ? () => { setShowNotConfirmed(false); askFinish(); } : null}
          onClose={() => closeDialog(() => setShowNotConfirmed(false))} />
      )}
      {missingAsk && (
        <MissingAskModal row={missingAsk.row} reads={missingAsk.reads} rowBox={binOf(missingAsk.row)} rowGroup={groupOf(missingAsk.row)}
          onLook={() => { setMissingAsk(null); setShowNotConfirmed(true); }}
          // The row as it is NOW: one that passed or was flagged while the warning was up is never marked
          // missing over that (review of 1 Dec 2026).
          onAnyway={() => { const id = missingAsk.row._id; setMissingAsk(null); const now = roster.find(r => r._id === id); if (now && (!now.scanned || now.scanned === "missing" || now.scanned === "short")) markRow(id, "missing"); }}
          onClose={() => closeDialog(() => setMissingAsk(null))} />
      )}
      {showFinishCheck && (
        <FinishCheckModal closedBins={closedBins} orderNumber={orderNumber} entries={notConfirmed} roster={roster} binMap={binMap} rowOf={rowOfId} binOf={binOf} groupOf={groupOf} photoOpen={!!bigPhoto} repaired={repairedRead} onPhoto={journalPhoto}
          onCheck={() => { setShowFinishCheck(false); setShowNotConfirmed("finish"); }} onAnyway={finishAnyway}
          onClose={() => closeDialog(() => setShowFinishCheck(false))} />
      )}
      {showIssues && <IssuesModal missing={issues.missing} dups={issues.dups} flagged={issues.flagged} binOf={binOf} onClose={() => closeDialog(() => { setShowIssues(false); })} />}
      {showHistory && (
        <HistoryModal log={log} roster={roster} binOf={binOf} onClose={() => closeDialog(() => { setShowHistory(false); })}
          onFlag={l => { if (resultUp) return; setShowHistory(false); actions.reopen(l); }} />
      )}
      {showRosterComplete && (
        <RosterCompleteModal roster={roster} counts={summaryNow.counts} canExport={canSupervise}
          onExport={() => { exportRosterXLSX(roster, log, exportMeta, rosterCols, binOf); closeDialog(() => setShowRosterComplete(false)); }}
          onPacking={() => { setShowRosterComplete(false); setShowPacking(true); }}
          onDismiss={() => closeDialog(() => setShowRosterComplete(false))} onFinish={askFinish} />
      )}
      {finished && (
        <FinishedModal orderNumber={orderNumber} status={finished} onReprint={() => printFinishLists("", true)} onRetry={() => printFinishLists("", false)} onFinishLater={() => closeDialog(() => { setFinished(null); setFinishedAt(null); setUnsent(""); setShowPark(true); })} onPrint={() => setShowPrint(true)} onPacking={() => setShowPacking(true)} onNew={() => newOrder()} onNewAnyway={() => newOrder(true)} unsent={unsent} sendingLast={sendingLast} onBack={() => closeDialog(() => { setFinished(null); setFinishedAt(null); setUnsent(""); })} />
      )}
      {countUnder && (
        <BlanksModal groups={blanks} boxOf={binOf} scanKey={scanKey} passLock={settings.passLock} lastFlag={blankLastFlag} last={lastConfirmed && isBlank(lastConfirmed.match) ? lastConfirmed : null}
          onCount={countBlank} title={typedOrder ? `Count the ${typedItem.toLowerCase()}` : ""} inspect={sorting ? null : inspect}
          counts={{ pass: passCount, total: roster.length, mis: issues.missing.length, dup: issues.dups.length, flag: issues.flagged.length,
            onPass: () => setShowHistory(true), onIssues: () => setShowIssues(true) }}
          onHistory={{ count: historyCount, open: () => setShowHistory(true) }}
          onStillOut={stillOut.total > 0 ? { count: stillOut.total, open: () => setShowStillOut(true) } : null}
          onPrint={() => setShowPrint(true)} paused={countPaused}
          onFlag={g => { if (g.next) flagRow(g.next); }} onDuplicate={g => flagBlankNoRow("dup", g)} onExtra={(g, size) => flagBlankNoRow("extra", g, size)}
          onMissing={g => { if (g.next) markRow(g.next._id, "missing"); }} onFound={g => { if (g.gone?.length) markRow(g.gone[0], false); }}
          onUndo={unscan} onClose={() => closeDialog(() => setShowBlanks(false))}
          onPacking={() => setShowPacking(true)} onLater={() => { setShowBlanks(false); setShowPark(true); }} />
      )}
      {showPrint && (
        <PrintModal current={printPack} tagOf={flagTag} onPrinted={recordMenuPrint} onClose={() => closeDialog(() => { setShowPrint(false); })} />
      )}
      {showFinish && (
        <FinishOrderModal orderNumber={orderNumber} roster={roster} offRosterFlags={summaryNow.counts.extra} counts={summaryNow.counts} scans={log.length} complete={complete} binLists={finishCount} onRequest={finishOnRequest} bins={binSummary.filter(b => b.count > 0)} sortBy={binFieldOf(binMap) || "team"} short={shortList} shipWith={shipWith} waiting={waitingBoxes} onTakeWaiting={takeWaitingBox} onSkipWaiting={skipWaitingBox} unboxed={[...teamPlan.filter(g => g.onTable > 0), ...openBins.filter(b => (b.takenOut || []).length).map(b => ({ key: `out:${b.bin}`, label: `taken out of Box ${b.bin}`, onTable: b.takenOut.length }))]}
          packed={packedOnly} shipCard={shipOn ? shipCard : null} me={me} onCloseBox={shipOn ? async (n, count) => {
            setShowFinish(false);
            if (!count) { if (binMap && binEntries(roster, binMap).some(e => String(e.bin) === String(n))) removeEmptyBox(String(n)); else hub.shipRemoveBox(shipCard.id, n, me).then(r => { if (r?.card) setShipCard(r.card); if (r?.completed) completeShipment(r.card.id, r.labels); }).catch(() => {}); return; }
            if (!(await peekBox(n))) return;
            setPackDoneFirst(String(n)); setShowPacking(true);
          } : null}
          onConfirm={finishOrder} onCancel={() => closeDialog(() => setShowFinish(false))} onSummary={() => { setShowFinish(false); setShowPacking("summary"); }} onPack={() => { setShowFinish(false); setShowPacking(true); }} />
      )}

      {shipComplete && <ShipmentCompleteCard c={shipComplete} placeName={stationLabel} onReprint={reprintShipment} onClose={() => closeDialog(() => setShipComplete(null))} />}

      {/* Header: a dark brand band (the co-op, 27 Nov 2026) so the buttons and pills, white chips on it, stand out.
          Inside it --k-card is the chip colour, so every Pill picks it up. */}
      <div className="k-head" style={{ "--k-card": "var(--k-head-chip)", background: "repeating-linear-gradient(120deg, var(--k-head-stripe) 0 10px, transparent 10px 26px), linear-gradient(100deg, var(--k-head-bg) 30%, var(--k-head-bg-2))", borderBottom: "1px solid var(--k-head-accent)", padding: "0 16px", height: 58, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "nowrap", flexShrink: 0, overflow: "hidden" }}>
        <div style={{ flex: "0 1000 auto", minWidth: 168, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <BrandMark height={22} title="" />
            {/* The app's name beside the logo (the owner, 30 Nov 2026), lined up with its "Athletic Knit"
                (brandName), but never at the pills' cost: this block gives way first (flex-shrink 1000
                against the pills' 1, down to the logo's width, 168) and the name, once it cannot show whole,
                wraps onto a hidden second line (the empty first item), so a header full of pills looks as it
                did before. */}
            <span title="Jersey QC" style={{ flex: "0 1000 auto", minWidth: 0, height: 30, overflow: "hidden", display: "flex", flexWrap: "wrap", alignItems: "center", marginLeft: 10 }}>
              <span style={{ width: 0, height: 30 }} />
              <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, ...brandName(22), color: "var(--k-head-ink)", whiteSpace: "nowrap", paddingRight: 4 }}>Jersey QC</span>
            </span>
          </div>
          {rosterFile && (
            <div style={{ fontSize: 13, color: "var(--k-head-ink-dim)", whiteSpace: "nowrap", maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", marginTop: 2 }}>
              {rosterFile}{operatorName ? ` · ${operatorName}` : ""}{role ? ` (${role})` : ""}
            </div>
          )}
        </div>
        <input value={orderNumber} onChange={e => setOrderNumber(e.target.value)} placeholder="Order number…" title="Order number"
          onKeyDown={e => { if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur(); }}
          style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid var(--k-rule-3)", background: "var(--k-head-chip)", color: "var(--k-ink-1)", fontSize: 16, fontWeight: 700, width: 140, flexShrink: 0, marginLeft: 2 }} />
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "nowrap", flexShrink: 0 }}>
          {sessionStarted && <button onClick={() => setShowPrint(true)} title="Print any label of this order again, or of an order done before" style={{ ...btnGhost, ...headChip }}>🖨 Print</button>}
          {sessionStarted && <button onClick={() => setShowPark(true)} disabled={locatingUp} title="Put this order aside: it is saved on the server until the garments come back. Any station opens it again from Unfinished orders" style={{ ...btnGhost, ...headChip, borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)" }}>⏸ Finish later</button>}
          {sessionStarted && <button onClick={askFinish} disabled={locatingUp || unanswered} title={unanswered ? "A scan result is on the screen: answer it first" : "Close this order, after a confirm, and go back to waiting for the next — no PIN needed"} style={{ ...btnGhost, ...headChip, borderColor: "var(--k-green)", color: "var(--k-green-ink)" }}>🏁 Finish order</button>}
          {signedIn && <button onClick={signOut} title="End your shift at this station" style={{ ...btnGhost, ...headChip }}>Sign out</button>}
          <button onClick={toggleFullscreen} title={isFullscreen ? "Leave full screen (Esc also works)" : "Full screen — hides the browser's tabs and address bar (F11 does the same)"} style={{ ...btnGhost, ...headChip }}>{isFullscreen ? "⛶ Exit" : "⛶"}</button>
          {fsHint && <span style={{ fontSize: 14, color: "var(--k-head-ink)" }}>{fsHint}</span>}
          <button onClick={() => setShowHelp("main")} title="Help: what every screen means and what to do next" data-testid="help-header" style={{ ...btnGhost, ...headChip, fontWeight: 800 }}>❓ Help</button>
          <button onClick={() => setShowSettings(true)} title="Settings" style={{ ...btnGhost, ...headChip, fontSize: 16 }}>⚙</button>
        </div>
      </div>

      {/* The order's status pills (Pass, Mis · Dup · Flag, Not confirmed, Inspect fully …) sit on the right of the row
          under the header, the garment type and STOP sign on its left (the co-op, 2 Dec 2026: in the header, in full
          screen on a 27" monitor, the first pills were cut off). */}
      {(sessionStarted || notes || jerseyType || stopSign || tacking || handTag || typesOf(construction).length > 0 || hubOk === false || saveOk === false || helpCall) && (
        <div style={{ background: "var(--k-tint-blue-faint)", borderBottom: "1px solid var(--k-rule)", borderLeft: "5px solid var(--k-blue)", padding: "7px 16px", fontSize: 16, color: "var(--k-ink-1)", flexShrink: 0, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
          {jerseyType && <span style={{ border: "1px solid var(--k-blue-ink)", color: "var(--k-blue-ink-2)", borderRadius: 999, padding: "2px 12px", fontWeight: 700, whiteSpace: "nowrap" }}>{jerseyTypeLabel(jerseyType)} · {jerseyTypeOf(jerseyType)?.construction}</span>}
          {typesOf(construction).length > 0 && <span data-testid="construction-pill" title="How this order is made: it decides the checks on the green screen" style={{ border: "1px solid var(--k-blue-ink)", color: "var(--k-blue-ink-2)", borderRadius: 999, padding: "2px 12px", fontWeight: 700, whiteSpace: "nowrap" }}>{typesOf(construction).map(t => typeLabel(qcInUse(), t)).join(" · ")}{construction?.stock === true ? " · stock" : ""}</span>}
          {stopSign && <span style={{ border: "1px solid var(--k-red)", color: "var(--k-red-ink)", borderRadius: 999, padding: "2px 12px", fontWeight: 700, whiteSpace: "nowrap" }}>🛑 STOP sign</span>}
          {tacking && <span style={{ border: "1px solid var(--k-rule-3)", color: "var(--k-ink-2)", borderRadius: 999, padding: "2px 12px", fontWeight: 700, whiteSpace: "nowrap" }}>🧵 Tacking</span>}
          {handTag && <span style={{ border: "1px solid var(--k-rule-3)", color: "var(--k-ink-2)", borderRadius: 999, padding: "2px 12px", fontWeight: 700, whiteSpace: "nowrap" }}>🏷 Hand tag</span>}
          {notes && <span><strong style={{ color: "var(--k-blue-ink-2)" }}>Order notes:</strong> {notes}</span>}
          <div data-testid="head-pills" style={{ display: "flex", gap: "4px 8px", alignItems: "center", flexWrap: "wrap", marginLeft: "auto", justifyContent: "flex-end" }}>
            <Pill color="var(--k-green)" active={rosterFilter === "pass"} onClick={() => filterRoster("pass")} title="Show the passed garments">{passCount} Pass</Pill>
            {/* The order's tracker in the header, always in view (the co-op, 27 Nov 2026: in the bottom bar it was cut off on a
                smaller screen). It replaces the Flag and Missing pills; a tap opens the Missing · Duplicate · Flagged lists. */}
            {sessionStarted && (() => { const n = issues.missing.length + issues.dups.length + issues.flagged.length; return (
              <Pill color={n ? "var(--k-amber)" : "var(--k-ink-4)"} active={showIssues} onClick={() => setShowIssues(true)} title="The lists of what is missing, what came twice and what is flagged">
                ⚠ Mis <span style={{ color: "var(--k-amber-ink)" }}>{issues.missing.length}</span> · Dup <span style={{ color: "var(--k-purple)" }}>{issues.dups.length}</span> · Flag <span style={{ color: "var(--k-red-ink)" }}>{issues.flagged.length}</span>
              </Pill>
            ); })()}
            {/* The scan journal (30 Nov 2026): reads that left the screen with no pass and no flag. Only when there are any. */}
            {sessionStarted && notConfirmed.length > 0 && (
              <Pill color="var(--k-amber)" active onClick={() => setShowNotConfirmed(true)} title="Garments read and never passed or flagged (Retry, Skip, Back, a reload…): pass, flag or clear each one">
                <span style={{ color: "var(--k-amber-ink)" }}>Not confirmed · {notConfirmed.length}</span>
              </Pill>
            )}
            {sorting && <span title={noInspection ? "The supervisor sent this order as sort only: no inspection, whoever signs in" : "Signed in as a sorter: sorting only, no inspection"} data-testid="sorting-pill"><Pill color="var(--k-violet)">{noInspection ? "Sort only — no inspection" : "Sorting"}</Pill></span>}
            {!sorting && checksLeft > 0 && <span title="After a mistake the next garments are read twice and must agree before a green"><Pill color="var(--k-blue-ink)">Checking · {checksLeft}</Pill></span>}
            {!sorting && sessionStarted && <span title={`After a defect, inspect the next ${inspect.full} fully; after ${inspect.every} clean, one spot check`}><Pill color={inspect.phase === "quick" ? "var(--k-ink-3)" : "var(--k-amber)"}>{inspectLabel(inspect, inspect.checks || CHECKS)}</Pill></span>}
            {/* Full inspection by hand (the owner, 2 Dec 2026): 5 more garments a press (5, 10, 15 …), then the quick look; it only adds. */}
            {!sorting && sessionStarted && <button type="button" data-testid="more-full" onMouseDown={e => e.preventDefault()}
            onClick={e => { e.currentTarget.blur(); inspectRef.current.moreFull(5); syncInspect(); }}
            title="Inspect the next garments fully: 5 more for each press"
            style={{ ...btnGhost, padding: "2px 12px", fontSize: 14, fontWeight: 800, borderRadius: 999, borderColor: "var(--k-amber)", background: "var(--k-card)", color: "var(--k-amber-ink-2)", whiteSpace: "nowrap" }}>🔍 Inspect fully +5</button>}
            {manualCount > 0 && <Pill color="var(--k-amber)" active={rosterFilter === "manual"} onClick={() => filterRoster("manual")} title="Show the garments entered by hand">{manualCount} By hand</Pill>}
            {helpCall && <Pill alert={!helpCall.coming} color={helpCall.coming ? "var(--k-green)" : "var(--k-red)"} onClick={() => setShowHelp("main")} title="You called the supervisor from Help. Tap to open Help (Cancel the call is at its foot).">🙋 {helpCall.coming ? "Supervisor is coming" : `Supervisor called · ${Math.max(0, Math.round((Date.now() - helpCall.at) / 60000))} min`}</Pill>}
            {hubOk === false && <Pill alert color="var(--k-red-ink)" title="The supervisor's board cannot be reached; scanning still works">Board offline</Pill>}
            {saveOk === false && <Pill alert color="var(--k-red-ink)" title="This PC's storage is full or blocked: the order is not being saved, so a reload or a crash would lose the work since. Tell the supervisor; do not close or reload this page.">⚠ NOT SAVING — tell the supervisor</Pill>}

          </div>
        </div>
      )}

      {/* Note 22: the supervisor changed this order on the board. Big enough to read from the station; ✕ hides it. */}
      {sessionStarted && rosterNotice && (
        <div role="status" data-testid="roster-edit-notice" style={{ background: "var(--k-tint-blue)", borderBottom: "2px solid var(--k-blue)", padding: "10px 16px", fontSize: 20, color: "var(--k-ink-1)", flexShrink: 0, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <span>✎ <strong>{rosterNotice.by || "The supervisor"} changed this order:</strong> {rosterNotice.words || "see the order"}.</span>
          <button onClick={() => setRosterNotice(null)} title="Hide" aria-label="Hide the change notice" style={{ background: "transparent", border: 0, color: "var(--k-ink-2)", cursor: "pointer", fontSize: 22, lineHeight: 1, padding: "4px 8px" }}>✕</button>
        </div>
      )}
      {/* Fix 1 (10 Dec 2026): a box another order of the shipment left open after this order started. */}
      {sessionStarted && waitingBoxes.map(w => (
        <div key={w.id} role="status" data-testid="waiting-box" style={{ background: "var(--k-tint-blue)", borderBottom: "2px solid var(--k-blue)", padding: "10px 16px", fontSize: 20, color: "var(--k-ink-1)", flexShrink: 0, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span>📦 <strong>Order {w.from} left a box open for this order:</strong> {w.label || `Box ${w.bin}`}, {w.count} {w.count === 1 ? "piece" : "pcs"}{w.manual ? ", packed by hand" : ""}. Do this order's jerseys go into that same box? Take it. If not, Not for this order.</span>
          <span style={{ display: "flex", gap: 8 }}>
            <button data-click-only onClick={() => takeWaitingBox(w)} data-testid="waiting-box-take" style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: "var(--k-blue)", color: "var(--k-on-blue)", fontWeight: 700, fontSize: 18, cursor: "pointer" }}>Take it as a box of this order</button>
            <button data-click-only onClick={() => skipWaitingBox(w)} data-testid="waiting-box-skip" style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid var(--k-ink-5)", background: "var(--k-field)", color: "var(--k-ink-1)", fontWeight: 700, fontSize: 18, cursor: "pointer" }}>Not for this order</button>
          </span>
        </div>
      ))}
      {sessionStarted && boxNote && (
        <div role="status" data-testid="waiting-box-note" style={{ background: "var(--k-tint-green)", borderBottom: "1px solid var(--k-tint-green-line)", padding: "9px 16px", fontSize: 18, color: "var(--k-green-ink-3)", flexShrink: 0, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <span>{boxNote}</span>
          <button onClick={() => setBoxNote("")} title="Hide" aria-label="Hide" style={{ background: "transparent", border: 0, color: "var(--k-ink-2)", cursor: "pointer", fontSize: 22, lineHeight: 1, padding: "4px 8px" }}>✕</button>
        </div>
      )}
      {sessionStarted && orderSetBy && (
        <div style={{ background: "var(--k-tint-green)", borderBottom: "1px solid var(--k-tint-green-line)", padding: "9px 16px", fontSize: 16, color: "var(--k-green-ink-3)", flexShrink: 0, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <span>🔢 <strong>{orderSetBy.by || "The supervisor"} set this order's number to {orderSetBy.orderNumber}.</strong> Reports and the board use it from now on.</span>
          <button onClick={() => setOrderSetBy(null)} title="Hide" style={{ background: "transparent", border: 0, color: "var(--k-green-ink-3)", cursor: "pointer", fontSize: 18, lineHeight: 1, padding: "4px 8px" }}>✕</button>
        </div>
      )}
      {sessionStarted && newRosters.length > 0 && (
        <div style={{ background: "var(--k-tint-blue)", borderBottom: "1px solid var(--k-tint-blue-line)", padding: "9px 16px", fontSize: 16, color: "var(--k-blue-ink-3)", flexShrink: 0, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <span>📋 <strong>{newRosters.map(r => `Order ${r.orderNumber || "—"} from ${r.by || "the supervisor"} (${r.rowCount} ${r.rowCount === 1 ? "garment" : "garments"}${r.forStation ? ", for this station" : ""})`).join(" · ")}</strong> is waiting for you — it is offered when this order ends, or on Finish order.</span>
          <button onClick={() => setNewRosters([])} title="Hide" style={{ background: "transparent", border: 0, color: "var(--k-blue-ink-3)", cursor: "pointer", fontSize: 18, lineHeight: 1, padding: "4px 8px" }}>✕</button>
        </div>
      )}

      {roster.length > 0 && (
        <div style={{ height: 8, background: "var(--k-field)", flexShrink: 0 }}>
          <div style={{ height: "100%", background: rosterComplete ? "var(--k-green)" : "var(--k-blue)", width: `${(scannedRows.length / roster.length) * 100}%`, transition: "width 0.4s ease" }} />
        </div>
      )}

      {/* Main layout */}
      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>

        {/* LEFT: Camera */}
        <div style={{ width: "min(580px, 46vw)", flexShrink: 0, display: "flex", flexDirection: "column", borderRight: "1px solid var(--k-rule)", background: "var(--k-page)" }}>
          <canvas ref={canvasRef} style={{ display: "none" }} />
          <canvas ref={motionCanvasRef} style={{ display: "none" }} />

          {roster.length === 0 ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 32, textAlign: "center" }}>
              <div style={{ fontSize: 48, marginBottom: 10 }}>📋</div>
              <div style={{ fontWeight: 700, fontSize: 22, marginBottom: 8 }}>No roster loaded</div>
              <div style={{ fontSize: 15, color: "var(--k-ink-3)", marginBottom: 16 }}>
                CSV or Excel: <code style={codeSt}>name</code> <code style={codeSt}>number</code> <code style={codeSt}>team</code> <code style={codeSt}>size</code>
              </div>
              {error && <p style={{ fontSize: 15, color: "var(--k-red-ink)", marginTop: 10 }}>{error}</p>}
            </div>
          ) : (
            <>
              <div style={{ display: "flex", borderBottom: "1px solid var(--k-rule)" }}>
                {["camera", "upload"].map(m => (
                  <button key={m} onClick={() => { setInputMode(m); if (m === "upload") stopCamera(); }}
                    style={{ flex: 1, padding: "11px 0", border: "none", background: inputMode === m ? "var(--k-tint-blue)" : "transparent", color: inputMode === m ? "var(--k-blue-ink)" : "var(--k-ink-4)", fontWeight: 700, fontSize: 16, borderBottom: inputMode === m ? "2px solid var(--k-blue)" : "2px solid transparent", cursor: "pointer" }}>
                    {m === "camera" ? "📷 Webcam" : "🖼 Upload"}
                  </button>
                ))}
              </div>

              {inputMode === "camera" && (
                <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                  <div style={{ position: "relative", background: "#000", flex: 1, overflow: "hidden" }}>
                    <video ref={videoRef} autoPlay playsInline muted
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: cameraOn ? "block" : "none", transform: `rotate(${settings.rotation || 0}deg)` }} />
                    {cameraOn && measureOn && <MeasureOverlay videoRef={videoRef} bgRef={measureBgRef} frameIn={Number(settings.measureFrameIn) || 0} paused={scanning || !!overlay} rotation={settings.rotation} onMeasure={onMeasure} />}
                    {!cameraOn && (
                      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8 }}>
                        <span style={{ fontSize: 52 }}>📷</span>
                        <span style={{ fontSize: 20, color: "#A2ADC6" }}>Camera off</span>
                      </div>
                    )}
                    {cameraOn && (
                      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
                        <div style={{ width: 220, height: 132, border: "3px solid rgba(255,255,255,0.4)", borderRadius: 8, boxShadow: "0 0 0 9999px rgba(0,0,0,0.25)" }} />
                      </div>
                    )}
                    {scanning && (
                      <div style={{ position: "absolute", inset: 0, background: "var(--k-tint-blue)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <div style={{ color: "#fff", fontWeight: 700, fontSize: 26, background: "rgba(0,0,0,0.65)", padding: "14px 32px", borderRadius: 999 }}>⏳ Reading…</div>
                      </div>
                    )}
                    {cameraOn && !scanning && (
                      <>
                        <div style={{ position: "absolute", top: 10, right: 10, display: "flex", alignItems: "center", gap: 9, background: "rgba(0,0,0,0.65)", padding: "8px 16px", borderRadius: 999 }}>
                          <div style={{ width: 12, height: 12, borderRadius: "50%", background: armed && handsFree ? "#FFB547" : handsFreePaused || (waitPedal && handsFree) ? "#A2ADC6" : "#6FD08C", boxShadow: `0 0 5px ${armed && handsFree ? "#FFB547" : handsFreePaused || (waitPedal && handsFree) ? "#A2ADC6" : "#6FD08C"}` }} />
                          <span style={{ fontSize: 17, fontWeight: 700, color: "#EEF1F8" }}>{armed && handsFree ? "Waiting for the next garment…" : !settings.autoScan ? `Ready — ${keyLabel} to scan` : handsFreePaused ? `Hands-free paused — ${keyLabel} to scan` :roster.length > 0 && remaining === 0 ? "Order done — hands-free off" : waitPedal === "aside" || waitPedal === "idle" ? `Screen put aside — ${keyLabel} scans the next garment` : waitPedal ? `Flagged — press ${keyLabel} to scan the next garment` : "Ready"}</span>
                        </div>
                        {!sorting && checksLeft > 0 && (
                          <div title="After a mistake the next garments are read twice and must agree before a green" style={{ position: "absolute", top: 54, right: 10, display: "flex", alignItems: "center", gap: 9, background: "rgba(0,81,155,0.92)", padding: "8px 16px", borderRadius: 999 }}>
                            <span style={{ fontSize: 17, fontWeight: 700, color: "#fff" }}>Double-checking · {checksLeft} to go</span>
                          </div>
                        )}
                        <div style={{ position: "absolute", bottom: 10, left: "50%", transform: "translateX(-50%)", background: "rgba(0,0,0,0.65)", color: "#EEF1F8", fontSize: 15, padding: "6px 14px", borderRadius: 999, whiteSpace: "nowrap" }}>
                          Press <kbd style={{ background: "#2A3555", padding: "2px 7px", borderRadius: 4, fontSize: 15, fontWeight: 700 }}>{keyLabel}</kbd> to scan
                        </div>
                      </>
                    )}
                  </div>
                  <div style={{ padding: "12px 14px", display: "flex", flexWrap: "wrap", gap: 10, borderTop: "1px solid var(--k-rule)" }}>{/* wraps: on an order half rostered, half not, Count garments was cut off on the right (UAT, 14 Dec 2026) */}
                    {!cameraOn
                      ? <button onClick={startCamera} style={{ ...btnPri, flex: 1, fontSize: 22, padding: "16px" }}>Start camera</button>
                      : <>
                          <button onClick={stopCamera} title="Stop the camera" style={{ ...btnGhost, width: 56, fontSize: 18 }}>■</button>
                          {/* Turn the camera a quarter at a time, kept on this PC (floor notes, 7 Dec 2026: no trip to Settings). */}
                          <button data-testid="rotate-camera" onClick={e => { e.currentTarget.blur(); changeSettings(s => ({ ...s, rotation: ((Number(s.rotation) || 0) + 90) % 360 })); }}
                            title={`Turn the camera 90° (now ${Number(settings.rotation) || 0}°)`} aria-label="Turn the camera 90 degrees" style={{ ...btnGhost, width: 56, fontSize: 22 }}>↻</button>
                          {/* Hands-free is an option in Settings, off by default (floor notes, 7 Dec 2026): the button shows only when it is on. */}
                          {settings.autoScan && <button onClick={toggleHandsFree} title={handsFreePaused ? "Resume hands-free scanning" : `Pause hands-free — the camera stays on and ${keyLabel} still scans`}
                            style={{ ...btnGhost, padding: "0 14px", fontSize: 16, fontWeight: 700, borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)", background: handsFree ? "var(--k-tint-amber)" : "transparent", whiteSpace: "nowrap" }}>{handsFree ? "⏸ Pause scan" : "▶ Hands-free"}</button>}
                          <button onClick={() => { gateRef.current.disarm(); setArmed(false); doTriggerScan(); }} disabled={scanning || anyDialogOpen || !!overlay}
                            style={{ ...btnPri, flex: 1, fontFamily: FONT_DISPLAY, fontSize: 30, fontWeight: 900, letterSpacing: 1, padding: "14px", opacity: scanning ? 0.4 : 1 }}>
                            {scanning ? "Reading…" : "⚡ SCAN"}
                          </button>
                        </>
                    }
                    {!typedOrder && <button onClick={() => { gateRef.current.disarm(); setArmed(false); actions.manual(); }} disabled={scanning || anyDialogOpen || locatingUp} title="Type the garment in — when the camera cannot read it"
                      style={{ ...btnGhost, padding: "0 14px", fontSize: 16, fontWeight: 700, whiteSpace: "nowrap" }}>⌨ By hand{byHandKey ? <> <Kbd>{formatKey(byHandKey)}</Kbd></> : null}</button>}
                    {/* Count garments (it was "Blanks"; the co-op, 1 Dec 2026): as big as Start camera, the two sharing the row. */}
                    {blanks.length > 0 && (
                      <button onClick={() => { gateRef.current.disarm(); setArmed(false); setShowBlanks(true); }} title="Garments with no name and no number: inspect and count them by size"
                        style={{ ...btnPri, flex: "1 1 240px", fontSize: 22, padding: "16px", whiteSpace: "nowrap", background: "var(--k-green)", color: "var(--k-page)" }}>✋ Count garments · {blanks.reduce((t, g) => t + (g.total - g.done - g.flagged), 0)}</button>
                    )}
                  </div>
                  {error && <p style={{ padding: "0 14px 10px", fontSize: 15, color: "var(--k-red-ink)" }}>{error}</p>}
                </div>
              )}

              {inputMode === "upload" && (
                <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 20, gap: 12 }}>
                  {thumb
                    ? <img src={thumb} alt="uploaded" style={{ width: "100%", borderRadius: 8, maxHeight: 300, minHeight: 0, flex: "0 1 auto", objectFit: "contain" }} />
                    : <div style={{ width: "100%", aspectRatio: "4/3", background: "var(--k-page)", borderRadius: 8, border: "2px dashed var(--k-rule-2)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, color: "var(--k-ink-5)" }}>
                        <span style={{ fontSize: 48 }}>🖼</span>
                        <span style={{ fontSize: 16 }}>No photo selected</span>
                      </div>
                  }
                  <input ref={photoRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handlePhotoUpload} />
                  <button onClick={() => photoRef.current.click()} disabled={scanning || locatingUp || !!overlay}
                    style={{ ...btnPri, width: "100%", fontSize: 20, padding: "14px", opacity: scanning || overlay ? 0.5 : 1 }}>
                    {scanning ? "⏳ Reading…" : "⚡ Upload & scan"}
                  </button>
                  {error && <p style={{ fontSize: 15, color: "var(--k-red-ink)" }}>{error}</p>}
                </div>
              )}

              {lastConfirmed && (
                <div style={{ padding: "10px 14px", borderTop: "1px solid var(--k-rule)", display: "flex", alignItems: "center", gap: 14, background: "var(--k-tint-green-faint)", flexShrink: 0, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 14, color: "var(--k-ink-3)", whiteSpace: "nowrap" }}>Last passed</span>
                  <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 30, lineHeight: 1 }}>#{lastConfirmed.match?.number}{lastConfirmed.match?.name ? <span style={{ fontFamily: FONT_READ, fontWeight: 700 }}>{` · ${lastConfirmed.match.name}`}</span> : ""}</span>
                  {lastConfirmed.match?.size && <span style={{ fontFamily: FONT_DISPLAY, fontSize: 26, lineHeight: 1, color: "var(--k-green-ink)", fontWeight: 800 }}>{shortSize(lastConfirmed.match.size)}</span>}
                  {binOf(lastConfirmed.match) !== null && <span style={{ fontFamily: FONT_DISPLAY, fontSize: 26, lineHeight: 1, color: "var(--k-blue-ink)", fontWeight: 800 }}>Box {binOf(lastConfirmed.match)}</span>}
                  {lastConfirmed.match?._id !== undefined && roster.some(r => r._id === lastConfirmed.match._id && r.scanned) && (
                    <button onClick={() => unscan(lastConfirmed.match._id)} title="Un-check it; it must be scanned again" style={{ ...btnGhost, padding: "5px 12px", fontSize: 14, borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)", whiteSpace: "nowrap" }}>↶ Undo</button>
                  )}
                  {lastConfirmed.match?._id !== undefined && roster.some(r => r._id === lastConfirmed.match._id && (r.scanned === "pass" || r.scanned === "manual")) && (
                    <button onClick={actions.reopenLast} disabled={locatingUp || resultUp} title="Found a problem after confirming? Flag this garment" style={{ ...btnGhost, padding: "5px 12px", fontSize: 14, borderColor: "var(--k-red)", color: "var(--k-red-ink-2)", whiteSpace: "nowrap" }}>🚩 Flag it</button>
                  )}
                  <span style={{ fontSize: 14, color: "var(--k-ink-3b)", marginLeft: "auto" }}>{lastConfirmed.timestamp}</span>
                </div>
              )}

              {lastResult && lastResult.status !== S_PASS && !overlay && (
                <div style={{ padding: "0 10px 10px", flexShrink: 0 }}>
                  <ResultCard result={lastResult} onResolve={resolveFlag} canResolve={canSupervise} />
                </div>
              )}

              {/* Bottom-left, under the last pass: the order's history, where the hand already is. */}
              {sessionStarted && (
                <div style={{ padding: "8px 14px", borderTop: "1px solid var(--k-rule)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0, minWidth: 0, overflow: "hidden" }}>{/* one line, short labels, never under the roster (the owner, 19 Nov 2026) */}
                  {stillOut.total > 0 && <button onClick={() => setShowStillOut(true)} title="The garments this order is waiting for: back from repair, missing, extra. Scan one when it comes back, or pass it here" style={{ ...btnGhost, padding: "7px 14px", fontSize: 15, fontWeight: 800, whiteSpace: "nowrap", borderColor: "var(--k-sky)", color: "var(--k-sky-ink)" }}>🔧 Still out · {stillOut.total}</button>}
                  <button onClick={() => setShowHistory(true)} title="Every garment scanned this order, latest first — flag one after the fact" style={{ ...btnGhost, padding: "7px 14px", fontSize: 15, fontWeight: 700, whiteSpace: "nowrap" }}>🕘 History · {historyCount}</button>
                  <button onClick={() => setShowPacking(true)} title="Packing: what to do next, each open box with its list (Print list, Box done), and the order summary" style={{ ...btnGhost, padding: "7px 14px", fontSize: 15, fontWeight: 700, whiteSpace: "nowrap", ...(heavyBin ? { background: "var(--k-red)", borderColor: "var(--k-red)", color: "var(--k-on-red)" } : { borderColor: "var(--k-green)", color: "var(--k-green-ink-2)" }) }}>{heavyBin ? `📦 Box ${heavyBin.bin} ~${Math.round(heavyBin.weight)} lb — close it` : "📦 Packing / Summary"}</button>
                </div>
              )}

            </>
          )}
        </div>

        {/* RIGHT: Info panel — the result screen takes this half so the camera stays in view */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0, position: "relative" }}>
          {overlay && (   /* the result screen takes this half, so the camera stays in view: one layout on every PC */
            /* ...except over the count screen (the co-op, 14 Dec 2026): a flag from there opens as a card over the count
               screen, not in the station's right half with the roster behind. display: contents keeps it in this half otherwise. */
            <div style={countUnder ? { position: "fixed", inset: 0, zIndex: 1700, background: "var(--k-scrim)", display: "flex", alignItems: "center", justifyContent: "center" } : { display: "contents" }}>
              <div data-testid={countUnder ? "count-flag-card" : undefined} style={countUnder ? { position: "relative", width: "min(1200px, 64vw)", height: "84%", borderRadius: 16, overflow: "hidden", border: "2px solid var(--k-blue)" } : { display: "contents" }}>
            <ScanOverlay key={overlayKey} inspect={sorting ? null : inspect} sorter={sorting} embedded state={overlay} actions={actions} binMap={binMap} extraCols={extraCols} jerseyType={flagMenuType} rosterHas={rosterHas} tacking={tacking} stopSign={stopSign} confirmKey={confirmKey} cancelKey={cancelKey} upKey={upKey} retryKey={retryKey} byHandKey={byHandKey} ticket={overlay?.mode === "supervisor" ? ticketFor(overlay.entryId) : null} reprintTicket={reprintTicket} listSort={settings.listSort} lastSize={lastConfirmed?.match?.size || ""} paused={overlayPaused} onHelp={setShowHelp}
              stream={cameraOn ? streamRef.current : null} rotation={settings.rotation} canPhoto={cameraOn && inputMode === "camera" && !sorting} />
            </div></div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", borderBottom: "1px solid var(--k-rule)", flexShrink: 0 }}>{/* no ETA here (the owner, 19 Nov 2026): it is on the board */}
            {[
              { label: "Done",      value: `${scannedRows.length} / ${roster.length}`, color: "var(--k-ink-1)" },
              { label: "Remaining", value: remaining,  color: remaining === 0 ? "var(--k-green)" : "var(--k-amber)" },
              { label: "Open",      value: openCount,  color: openCount > 0 ? "var(--k-red)" : "var(--k-ink-4)" },
            ].map(s => (
              <div key={s.label} style={{ padding: "14px 0 12px", textAlign: "center", borderRight: "1px solid var(--k-rule)" }}>
                <div style={{ fontFamily: FONT_DISPLAY, fontSize: 54, fontWeight: 800, color: s.color, lineHeight: 1 }}>{s.value}</div>
                <div style={{ fontSize: 15, color: "var(--k-ink-3)", marginTop: 4 }}>{s.label}</div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", borderBottom: "1px solid var(--k-rule)", flexShrink: 0 }}>
            {["roster", "log"].map(v => (
              <button key={v} onClick={() => setView(v)} style={{ flex: 1, padding: "11px 0", border: "none", background: "transparent", color: view === v ? "var(--k-blue)" : "var(--k-ink-4)", fontWeight: 700, fontSize: 16, borderBottom: view === v ? "2px solid var(--k-blue)" : "2px solid transparent", cursor: "pointer", textTransform: "capitalize" }}>
                {v === "log" ? `Log (${log.length})` : `Roster (${roster.length})`}
              </button>
            ))}
            {canSupervise && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 12px", borderLeft: "1px solid var(--k-rule)", flexWrap: "wrap" }}>
              {roster.length > 0 && (
                <>
                  <button onClick={() => addRef.current.click()} title="Append another roster file to this order" style={{ ...btnGhost, padding: "6px 12px", fontSize: 14 }}>+ Add</button>
                  <input ref={addRef} type="file" accept=".csv,.xlsx,.xls,.tsv,.txt" style={{ display: "none" }} onChange={handleRosterAdd} />
                  <button onClick={() => rosterRef.current.click()} title="Replace the roster (scans stay in the log)" style={{ ...btnGhost, padding: "6px 12px", fontSize: 14 }}>Replace</button>
                  <input ref={rosterRef} type="file" accept=".csv,.xlsx,.xls,.tsv,.txt" style={{ display: "none" }} onChange={handleRosterUpload} />
                  <button onClick={() => exportRosterXLSX(roster, log, exportMeta, rosterCols, binOf)}
                    style={{ ...btnPri, padding: "6px 14px", fontSize: 14, background: rosterComplete ? "var(--k-green)" : "var(--k-blue)" }}>
                    {rosterComplete ? "✅ Export" : "⬇ Export"}
                  </button>
                  {log.some(l => l.status === S_FLAGGED) && (
                    <button onClick={() => exportDamageReportXLSX(buildDamageRows(log, { operatorName, orderNumber, jerseyType, typeLabel: jerseyTypeLabel }), { name: orderNumber || "order", title: `Damage report — order ${orderNumber || "—"}${jerseyType ? " · " + jerseyTypeLabel(jerseyType) : ""}` }).catch(e => setError(e.message))}
                      title="Every flagged garment of this order with its photo, as Excel" style={{ ...btnGhost, padding: "6px 14px", fontSize: 14, borderColor: "var(--k-red)", color: "var(--k-red-ink)" }}>⬇ Damage report</button>
                  )}
                  {notConfirmed.length > 0 && (
                    <button onClick={() => exportNotConfirmedXLSX(buildNotConfirmedRows(journal, { operatorName, orderNumber }), { name: orderNumber || "order", title: `Not confirmed — order ${orderNumber || "—"}` }).catch(e => setError(e.message))}
                      title="Every garment of this order the camera read and nobody passed or flagged, with its picture and the box to look in, as Excel" style={{ ...btnGhost, padding: "6px 14px", fontSize: 14, borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)" }}>⬇ Not confirmed</button>
                  )}
                </>
              )}
            </div>
            )}
          </div>

          {view === "roster" && (
            <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
              {/* Sort by / Show stay put above the list; only the table scrolls. */}
              {roster.length > 0 && (
                <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 10, padding: "6px 14px", background: "var(--k-card)", borderBottom: "1px solid var(--k-rule)", fontSize: 15, flexWrap: "wrap" }}>
                  {/* Search first: on a 500-jersey order, finding one jersey is the commonest thing asked of
                      this table. Enter or Esc leaves the box (Esc also empties it), so the pedal scans again:
                      while the cursor is in a box the scan key types, it does not scan. */}
                  <span style={{ position: "relative", display: "flex", alignItems: "center" }}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--k-ink-3)" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" style={{ position: "absolute", left: 9, pointerEvents: "none" }}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
                    <input ref={searchRef} value={rosterSearch} onChange={e => setRosterSearch(e.target.value)} onFocus={() => setSearchKeys(true)} onBlur={() => setSearchKeys(false)} placeholder="Number or name" aria-label="Find a garment by number or name" title="Find a garment: 57, smith, or 57 smith. Enter keeps it, Esc clears it."
                      onKeyDown={e => { e.stopPropagation(); if (e.key === "Escape") { setRosterSearch(""); e.currentTarget.blur(); } else if (e.key === "Enter") e.currentTarget.blur(); }}
                      style={{ width: 190, boxSizing: "border-box", padding: "5px 26px 5px 30px", borderRadius: 6, border: `1px solid ${rosterSearch ? "var(--k-blue-ink)" : "var(--k-rule-3)"}`, background: "var(--k-field)", color: "var(--k-ink-1)", fontSize: 15, fontWeight: rosterSearch ? 800 : 500 }} />
                    {rosterSearch && <button onMouseDown={e => e.preventDefault()} onClick={() => setRosterSearch("")} aria-label="Clear the search" title="Clear the search" style={{ position: "absolute", right: 4, border: "none", background: "transparent", color: "var(--k-ink-3)", fontSize: 16, lineHeight: 1, cursor: "pointer", padding: "2px 5px" }}>×</button>}
                  </span>
                  {/* The sort is one menu, not six buttons: fewer words on the bar. It lets go of the
                      keyboard as soon as something is chosen: a menu with the cursor in it would take the
                      station's keys as its own (a letter key jumps to a choice: B to "Box"). */}
                  <label style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--k-ink-3)", fontWeight: 700 }}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" /></svg>
                    <select value={rosterSort} onChange={e => { setRosterSort(e.target.value); e.currentTarget.blur(); }} aria-label="Sort the table by" title="Sort the table: Status puts what is still to do first (then missing, flagged, passed); Size is the rack order (youth before adult, XS before 3XL). Settings sets the order it opens on"
                      style={{ background: "var(--k-field)", color: "var(--k-ink-1)", border: "1px solid var(--k-rule-3)", borderRadius: 6, fontSize: 14, padding: "5px 8px", fontWeight: 700 }}>
                      {ROSTER_SORTS.filter(x => x.id !== "bin" || binMap).map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
                    </select>
                  </label>
                  {(rosterSort === "status" || rosterSort === "bin") && (
                    <button onClick={() => setDoneFirst(d => !d)} title="Which end the finished garments sit at" style={{ ...btnGhost, padding: "3px 10px", fontSize: 14, borderColor: "var(--k-amber)", color: "var(--k-amber-ink-2)" }}>⇅ {doneFirst ? "Done first" : "To do first"}</button>
                  )}
                  {(() => {
                    // The filters sit behind one funnel button, like a shop's search page: the
                    // row stays short, the button says how many are on, and the panel opens under it.
                    const on = [sizeFilter, teamFilter, boxFilter, doneFilter].filter(Boolean).length;
                    return (
                      <button onClick={() => setShowFilters(v => !v)} title="Show only one size, team or box, or only what is done or still to do" aria-expanded={showFilters}
                        style={{ ...btnGhost, marginLeft: 6, padding: "3px 12px", fontSize: 14, display: "flex", alignItems: "center", gap: 7, borderColor: on || showFilters ? "var(--k-blue-ink)" : "var(--k-rule-2)", color: on || showFilters ? "var(--k-strong)" : "var(--k-ink-3)", background: on ? "var(--k-tint-blue)" : "transparent", fontWeight: on ? 800 : 500 }}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 5h18l-7 8.5V19l-4 2v-7.5L3 5z" /></svg>
                        Filters{on ? ` · ${on}` : ""} <span style={{ fontSize: 11 }}>{showFilters ? "▲" : "▼"}</span>
                      </button>
                    );
                  })()}
                  {searchKeys && (
                    <div style={{ flexBasis: "100%", borderTop: "1px solid var(--k-rule)", marginTop: 2, paddingBottom: 6 }}>
                      {/* The stations have no keyboard: the keys come up when the search box is clicked and go when
                          Done is pressed or anything else is clicked. The table under them filters as each key lands.
                          They sit BEFORE the "N shown" line, so that line appearing never moves the keys under the finger. */}
                      <ScreenKeys layout="search" onKey={k => setRosterSearch(v => typeKey(v, k))} onEnter={() => searchRef.current?.blur()} enterLabel="Done" />
                    </div>
                  )}
                  {(rosterFilter || rosterSearch.trim() || sizeFilter || teamFilter || boxFilter || doneFilter) && (
                    <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10, fontWeight: 700, color: rosterFilter === "pass" ? "var(--k-green)" : rosterFilter === "flag" ? "var(--k-red-ink)" : rosterFilter ? "var(--k-amber-ink)" : "var(--k-ink-2)" }}>
                      <span>{shownRows.length + (rosterFilter === "flag" ? offRosterFlags : 0)} {rosterFilter === "pass" ? "passed" : rosterFilter === "flag" ? "flagged" : rosterFilter ? "by hand" : "shown"}{sizeFilter ? ` · ${sizeFilter}` : ""}{teamFilter ? ` · ${teamFilter}` : ""}{boxFilter ? ` · Box ${boxFilter}` : ""}{doneFilter === "done" ? " · done" : doneFilter === "todo" ? " · to do" : ""}{rosterSearch.trim() ? ` · “${rosterSearch.trim()}”` : ""}</span>
                      <button onClick={() => { setRosterFilter(null); setSizeFilter(""); setTeamFilter(""); setBoxFilter(""); setDoneFilter(""); setRosterSearch(""); }} style={{ ...btnGhost, padding: "3px 10px", fontSize: 13 }}>Show all</button>
                    </span>
                  )}
                  {showFilters && (() => {
                    const ch = rosterChoices(roster);
                    const selSt = (on, c, b) => ({ background: "var(--k-field)", color: on ? c : "var(--k-ink-2)", border: `1px solid ${on ? b : "var(--k-rule-3)"}`, borderRadius: 6, fontSize: 15, padding: "6px 10px", fontWeight: on ? 800 : 500 });
                    const field = (label, control) => <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12, fontWeight: 700, color: "var(--k-ink-3)", letterSpacing: 0.5 }}>{label}{control}</label>;
                    return (
                      <div style={{ flexBasis: "100%", display: "flex", alignItems: "flex-end", gap: 14, flexWrap: "wrap", padding: "8px 2px 4px", borderTop: "1px solid var(--k-rule)", marginTop: 2 }}>
                        {binSummary.length > 0 && field("BOX",
                          <select value={boxFilter} onChange={e => { setBoxFilter(e.target.value); e.currentTarget.blur(); }} title="Only this box: what is in it, and what is still to go in it" style={selSt(boxFilter, "var(--k-blue-ink-2)", "var(--k-blue)")}>
                            <option value="">All boxes</option>
                            {binSummary.map(b => <option key={b.bin} value={String(b.bin)}>Box {b.bin} · {b.label} · {b.count} in it{b.open ? "" : " · closed"}</option>)}
                          </select>)}
                        {field("DONE OR TO DO",
                          <select value={doneFilter} onChange={e => { setDoneFilter(e.target.value); e.currentTarget.blur(); }} title={`Done = passed or entered by hand, so in a box. To do = ${orderWords.not}.`} style={selSt(doneFilter, "var(--k-green-ink-2)", "var(--k-green)")}>
                            <option value="">Both</option>
                            <option value="done">Done only</option>
                            <option value="todo">To do only</option>
                          </select>)}
                        {ch.sizes.length > 1 && field("SIZE",
                          <select value={sizeFilter} onChange={e => { setSizeFilter(e.target.value); e.currentTarget.blur(); }} title="Only this size" style={selSt(sizeFilter, "var(--k-amber-ink)", "var(--k-amber)")}>
                            <option value="">All sizes</option>
                            {ch.sizes.map(x => <option key={x} value={x}>{shortSize(x)}</option>)}
                          </select>)}
                        {ch.teams.length > 1 && field("TEAM",
                          <select value={teamFilter} onChange={e => { setTeamFilter(e.target.value); e.currentTarget.blur(); }} title="Only this team or colour" style={selSt(teamFilter, "var(--k-blue-ink-2)", "var(--k-blue)")}>
                            <option value="">All teams</option>
                            {ch.teams.map(t => <option key={t} value={t}>{t}</option>)}
                          </select>)}
                      </div>
                    );
                  })()}
                </div>
              )}
              <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
              {roster.length === 0
                ? <div style={{ padding: 32, textAlign: "center", color: "var(--k-ink-3)", fontSize: 17 }}>No roster loaded.</div>
                : (
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 18 }}>
                    <thead style={{ position: "sticky", top: 0, background: "var(--k-card)", zIndex: 1 }}>
                      <tr>
                        <th style={thSt}>Status</th>
                        {rosterCols.map(c => <th key={c} style={thSt}>{cap(c)}</th>)}
                        {binMap && <th style={thSt}>Box</th>}
                        <th style={thSt}>Mark</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shownRows.map((r, i) => <RosterRow key={r._id} alt={i % 2 === 1} r={r} cols={rosterColsStable} hasBins={!!binMap} bin={binMap ? binOf(r) : null} canSupervise={canSupervise} onMark={onMarkRow} />)}
                      {shownRows.length === 0 && !(rosterFilter === "flag" && offRosterFlags > 0) && (
                        <tr><td colSpan={rosterColsStable.length + (binMap ? 3 : 2)} style={{ ...tdSt, textAlign: "center", color: "var(--k-ink-3)", padding: "28px 12px", fontSize: 17 }}>
                          No garment on this order matches{rosterSearch.trim() ? ` “${rosterSearch.trim()}”` : " these filters"}. Press Show all to see the whole roster.
                        </td></tr>
                      )}
                    </tbody>
                  </table>
                )
              }
              {/* Flags with no roster row (not on the roster, duplicate, no size tag) are in the
                  header's Flag count too, so the Flag filter lists them under the table (the owner,
                  20 Nov 2026: "4 Flag" showed 3 jerseys). */}
              {rosterFilter === "flag" && offRosterFlags > 0 && (
                <div style={{ padding: "12px 14px" }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "var(--k-red-ink-2)", letterSpacing: 0.5, marginBottom: 6 }}>NOT ON THE ROSTER · DUPLICATE · NO SIZE TAG ({offRosterFlags})</div>
                  {offRosterList.map(l => (
                    <div key={l.id} style={{ display: "flex", gap: 14, alignItems: "baseline", padding: "8px 4px", borderBottom: "1px solid var(--k-rule)", fontSize: 18 }}>
                      <span style={{ color: "var(--k-red-ink)" }}>🛑</span>
                      <span style={{ fontWeight: 800, color: "var(--k-strong)", minWidth: 60 }}>#{l.match?.number || "?"}</span>
                      {l.match?.name && <span style={{ color: "var(--k-ink-1)", fontFamily: FONT_READ }}>{l.match.name}</span>}
                      {l.match?.size && <span style={{ color: "var(--k-amber-ink)", fontWeight: 700 }}>{shortSize(l.match.size)}</span>}
                      <span style={{ color: "var(--k-red-ink-2)" }}>{l.reason}</span>
                      <span style={{ marginLeft: "auto", color: "var(--k-ink-4)", fontSize: 14 }}>{String(l.timestamp || "").slice(-8)}</span>
                    </div>
                  ))}
                </div>
              )}
              </div>
            </div>
          )}

          {view === "log" && (
            <div style={{ flex: 1, overflowY: "auto", padding: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span style={{ fontSize: 15, color: "var(--k-ink-3)" }}>{log.length} scans this session</span>
                {canSupervise && log.length > 0 && <button onClick={() => exportLogCSV(log, orderNumber, binOf)} style={{ ...btnGhost, fontSize: 14, padding: "6px 12px" }}>⬇ Export log</button>}
              </div>
              {log.length === 0
                ? <div style={{ textAlign: "center", padding: 28, color: "var(--k-ink-3)", fontSize: 17 }}>No scans yet.</div>
                : log.map(l => (
                  <div key={l.id} style={{ ...card, borderLeft: `3px solid ${statusColor(l.status)}`, padding: "10px 12px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      {(l.photo || l.thumb) && <img src={l.photo || l.thumb} alt="" title={l.photo ? "Photo kept for the supervisor — click to enlarge" : ""} onClick={l.photo ? () => setBigPhoto(photoSet(l.photo, l.damagePhotos, 0, photoCaption(l.match?.number, l.match?.name, l.reason))) : undefined} style={{ width: l.photo ? 72 : 48, height: l.photo ? 54 : 36, objectFit: "cover", borderRadius: 4, flexShrink: 0, cursor: l.photo ? "zoom-in" : "default", border: l.photo ? "1px solid var(--k-red)" : "none" }} />}
                      {(l.damagePhotos || []).map((p, i) => <img key={i} src={p} alt="" title="Damage photo — click to enlarge" onClick={() => setBigPhoto(photoSet(l.photo, l.damagePhotos, (l.photo ? 1 : 0) + i, photoCaption(l.match?.number, l.match?.name, l.reason)))} style={{ width: 72, height: 54, objectFit: "cover", borderRadius: 4, flexShrink: 0, cursor: "zoom-in", border: "2px solid var(--k-red)" }} />)}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ fontSize: 14, fontWeight: 700, color: statusColor(l.status) }}>{cap(l.status)}</span>
                        <div style={{ fontWeight: 700, fontSize: 18, marginTop: 2, fontFamily: FONT_READ }}>{l.typed ? `Typed: #${l.typed.number || "?"} · ${l.typed.name || "—"}` : `Read: #${l.detected?.number || "?"} · ${l.detected?.name || "—"}`}</div>
                        {l.match && (
                          <div style={{ fontSize: 15, color: "var(--k-ink-2)", marginTop: 2, fontFamily: FONT_READ }}>
                            Matched: {l.match.name || "—"} #{l.match.number}{l.match.size ? ` · ${shortSize(l.match.size)}` : ""}{l.match.team ? ` · ${l.match.team}` : ""}{binOf(l.match) !== null ? ` · Box ${binOf(l.match)}` : ""}
                          </div>
                        )}
                        {l.reason     && <div style={{ fontSize: 15, color: "var(--k-amber-ink)", marginTop: 3 }}>⚠ {l.reason}</div>}
                        {l.resolution && <div style={{ fontSize: 15, color: "var(--k-ink-2)", marginTop: 3 }}>Resolution: {l.resolution}</div>}
                      </div>
                      <div style={{ fontSize: 13, color: "var(--k-ink-3b)", whiteSpace: "nowrap", textAlign: "right", lineHeight: 1.5 }}>{l.timestamp}<br />{l.operator}</div>
                    </div>
                  </div>
                ))
              }
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
