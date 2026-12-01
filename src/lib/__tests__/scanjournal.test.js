// The scan journal (src/lib/scanjournal.js): every read that reached a screen is kept, ends with
// how it left the screen, and stays "not confirmed" until it is passed, flagged or dismissed.
import { describe, it, expect } from "vitest";
import { journalEntry, openJournal, endJournal, endOpen, reopenJournal, resumeJournal, unsettled, isUnsettled, settleEntry, unsettleEntry, settleByRow, unsettleByRow, settleRescanned, trimJournal, missedFor, readsForRow, likelyHere, readText, screenOf, SETTLED, ENDED, SCREEN_WORDS, ENDED_WORDS } from "../scanjournal.js";
import { applyCheckOff } from "../orderstore.js";
import { sessionBody } from "../persist.js";

const row = (id, number, name, size = "A-L", team = "Navy", scanned = false) => ({ _id: id, number, name, size, team, scanned });
const roster = [row(1, "12", "SMITH"), row(2, "12", "JONES", "A-M"), row(3, "7", "LEE", "Y-M", "Red"), row(4, "40", "KIM", "A-L", "Red")];
const binMap = { navy: "1", red: "2" };
const boxOf = r => binMap[String(r.team || "").toLowerCase()] ?? null;
const groupOf = r => r.team || "";
const scan = (id, number, name, extra = {}) => ({ id, detected: { number, name, number_complete: true, name_complete: true, usage: { input_tokens: 9 } }, smallThumb: "thumb" + id, photo: "photo" + id, ...extra });
const green = (id, r) => journalEntry({ scan: scan(id, r.number, r.name), mode: "confirm", match: r, operator: "Pat", boxOf, groupOf, at: id });
const list = (id, rows) => journalEntry({ scan: scan(id, rows[0].number, ""), mode: "pick", candidates: rows, boxOf, groupOf, at: id });

describe("a journal entry", () => {
  it("keeps the read, the screen, the row and the box it would go to", () => {
    const e = green(100, roster[0]);
    expect(e).toMatchObject({ id: 100, at: 100, read: "#12 SMITH", screen: "green", rowId: 1, candidateIds: [], number: "12", name: "SMITH", size: "A-L", team: "Navy", box: "1", group: "Navy", smallThumb: "thumb100", photo: "photo100", operator: "Pat", ended: null, settled: null });
    expect(e.detected.usage).toBeUndefined();                    // the model's figures are not kept twice
  });
  it("a list keeps its rows, and a box only when they share one", () => {
    const e = list(101, [roster[0], roster[1]]);
    expect(e).toMatchObject({ screen: "list", rowId: null, candidateIds: [1, 2], box: "1", team: "Navy", size: "" });
    expect(e.candidates.map(c => c.name)).toEqual(["SMITH", "JONES"]);
    expect(list(102, [roster[0], roster[3]]).box).toBeNull();
  });
  it("a pedal read with no name or number is kept, already ended", () => {
    const e = journalEntry({ scan: scan(103, "", ""), mode: null, at: 103 });
    expect(e).toMatchObject({ screen: "none", ended: "noread", read: "nothing read" });
    expect(isUnsettled(e)).toBe(true);
  });
  it("names the screens and the endings in plain words", () => {
    expect(["confirm", "pick", "close", "flag", "duplicate", null].map(screenOf)).toEqual(["green", "list", "list", "red", "duplicate", "none"]);
    for (const s of ["green", "list", "red", "duplicate", "none"]) expect(SCREEN_WORDS[s]).toBeTruthy();
    for (const h of ENDED) expect(ENDED_WORDS[h]).toBeTruthy();
    expect(readText({ number: "93", number_complete: false, name: "BOZZ" })).toBe("#93? BOZZ");
  });
});

describe("ending a read", () => {
  it("the first ending stands; a pass or a flag is confirmed, anything else is not", () => {
    let j = openJournal([], green(1, roster[0]));
    expect(unsettled(j)).toEqual([]);                            // open: still on the screen
    j = endJournal(j, 1, "retry");
    j = endJournal(j, 1, "passed");                              // too late: it already ended
    expect(j[0].ended).toBe("retry");
    expect(unsettled(j).map(e => e.id)).toEqual([1]);
    let k = endJournal(openJournal([], green(2, roster[0])), 2, "passed", { row: roster[0] });
    expect(k[0]).toMatchObject({ ended: "passed", became: { id: 1, number: "12" }, photo: null, smallThumb: "thumb2" });
    expect(unsettled(k)).toEqual([]);
    k = endJournal(openJournal([], green(3, roster[0])), 3, "flagged");
    expect(unsettled(k)).toEqual([]);
  });
  it("an unknown ending or id changes nothing", () => {
    const j = openJournal([], green(1, roster[0]));
    expect(endJournal(j, 1, "lost")).toBe(j);
    expect(endJournal(j, 9, "retry")).toBe(j);
    expect(endJournal(j, undefined, "retry")).toBe(j);
  });
  it("a new order, a sign-out or Finish later ends what is open; a reload too, on resume", () => {
    const j = openJournal(openJournal([], green(1, roster[0])), green(2, roster[2]));
    expect(endOpen(j, "parked").map(e => e.ended)).toEqual(["parked", "parked"]);
    expect(resumeJournal(j).map(e => e.ended)).toEqual(["reload", "reload"]);
    expect(resumeJournal(undefined)).toEqual([]);
    expect(unsettled(resumeJournal(j))).toHaveLength(2);
  });
  it("Back on an extra's flagged screen opens the read again", () => {
    const j = endJournal(openJournal([], green(1, roster[0])), 1, "flagged");
    expect(reopenJournal(j, 1)[0].ended).toBeNull();
  });
});

describe("settling", () => {
  it("a row that passes later settles every read of it", () => {
    let j = [green(1, roster[0]), green(2, roster[0]), green(3, roster[2])];
    j = j.map(e => endJournal([e], e.id, "retry")[0]);
    j = settleByRow(j, 1, "passed", { by: "Pat", at: 50 });
    expect(j.map(e => e.settled)).toEqual([SETTLED.passed, SETTLED.passed, null]);
    expect(j[0]).toMatchObject({ settledBy: "Pat", settledAt: 50 });
    expect(unsettled(j).map(e => e.id)).toEqual([3]);
    expect(settleByRow(j, 3, "flagged")[2].settled).toBe("flagged later");
  });
  it("a list settles only when the rest of its rows are done too", () => {
    const j = [endJournal([list(1, [roster[0], roster[1]])], 1, "retry")[0]];
    expect(settleByRow(j, 1, "passed")).toBe(j);                                   // #12 JONES is still open: it may have been him
    expect(settleByRow(j, 1, "passed", { isDone: id => id === 2 })[0].settled).toBe("passed later");
  });
  it("an open read is not settled behind the screen, and a confirmed one never", () => {
    const open = [green(1, roster[0])];
    expect(settleByRow(open, 1, "passed")).toBe(open);
    const passed = endJournal(open, 1, "passed");
    expect(settleByRow(passed, 1, "passed")).toBe(passed);
  });
  it("a card dismissed: not this order", () => {
    const j = settleEntry(endJournal([green(1, roster[0])], 1, "skipped"), 1, SETTLED.dismissed, "Pat");
    expect(j[0]).toMatchObject({ settled: "dismissed: not this order", settledBy: "Pat" });
    expect(unsettled(j)).toEqual([]);
  });
  it("a supervisor's check-off settles the reads of the rows it passes", () => {
    const j = [endJournal([green(1, roster[0])], 1, "retry")[0], endJournal([green(2, roster[2])], 2, "retry")[0]];
    const rec = { session: { roster: roster.map(r => ({ ...r })), log: [], journal: j } };
    const out = applyCheckOff(rec, { checkedOff: [{ rowId: 1, at: 77, by: "Sam" }, { rowId: 3, as: "short", at: 78 }] });
    expect(out.session.journal.map(e => e.settled)).toEqual(["passed later", null]);   // shipped short: the read stays
    expect(out.session.journal[0].settledBy).toBe("Sam");
    expect(applyCheckOff({ session: { roster: roster.map(r => ({ ...r })), log: [] } }, { checkedOff: [{ rowId: 1 }] }).session.journal).toBeUndefined();
  });
});

describe("the saved session", () => {
  const pic = n => "data:image/jpeg;base64," + "P".repeat(n);
  it("the pictures of settled reads go first, the not-confirmed ones' last", () => {
    const j = [
      { ...endJournal([green(1, roster[0])], 1, "retry")[0], photo: pic(100), smallThumb: pic(10) },
      { ...endJournal([green(2, roster[2])], 2, "passed")[0], smallThumb: pic(10) },
    ];
    expect(trimJournal(j, 1)[0].photo).toBe(pic(100));
    expect(trimJournal(j, 1)[1].smallThumb).toBeNull();
    expect(trimJournal(j, 3)[0]).toMatchObject({ photo: null, smallThumb: pic(10) });
    expect(trimJournal(j, 4)[0]).toMatchObject({ photo: null, smallThumb: null, read: "#12 SMITH", rowId: 1 });
  });
  it("sessionBody keeps the not-confirmed photos while the log's thumbnails can go", () => {
    const thumb = "data:image/jpeg;base64," + "A".repeat(6700);
    const big = Array.from({ length: 600 }, (_, i) => ({ id: i, status: "pass", match: { _id: i }, thumb }));
    const j = [{ ...endJournal([green(1, roster[0])], 1, "retry")[0], photo: pic(40000) }, ...Array.from({ length: 300 }, (_, i) => ({ ...endJournal([green(10 + i, roster[2])], 10 + i, "passed")[0], smallThumb: thumb }))];
    const s = { sessionStarted: true, orderRun: 9191, roster, log: big, journal: j };
    const back = JSON.parse(sessionBody(s, 3_000_000));
    expect(back.journal.length).toBe(301);
    expect(back.journal[0].photo).toBe(pic(40000));
    expect(back.journal.slice(1).every(e => !e.smallThumb)).toBe(true);
  });
});

describe("what was missed, for the Finish check", () => {
  const r = roster.map(x => ({ ...x }));
  it("the unscanned rows of the read's team", () => {
    const e = endJournal([green(1, r[2])], 1, "retry")[0];
    expect(missedFor(e, r, binMap)).toMatchObject({ by: "group" });
    expect(missedFor(e, r, binMap).rows.map(x => x._id)).toEqual([3, 4]);
  });
  it("by the number read when there is no row", () => {
    const e = journalEntry({ scan: scan(5, "12", "WHO"), mode: "flag", at: 5 });
    expect(missedFor(e, r, null)).toMatchObject({ by: "number" });
    expect(missedFor(e, r, null).rows.map(x => x._id)).toEqual([1, 2]);
  });
  it("the whole order when it is not sorted", () => {
    const e = endJournal([green(1, r[0])], 1, "retry")[0];
    expect(missedFor(e, r, { "*": "1", __by: "all" }).rows).toHaveLength(4);
  });
});

// The review of 30 Nov 2026: what settles a read by itself, and what does not.
describe("settling, after the review", () => {
  const red = (id, number, at = id) => ({ ...journalEntry({ scan: scan(id, number, ""), mode: "flag", at }), ended: "retry", endedAt: at + 1 });
  it("an ALREADY DONE read is never settled by its row: it is a second garment", () => {
    const dup = endJournal([journalEntry({ scan: scan(1, "12", "SMITH"), mode: "duplicate", match: roster[0], at: 1 })], 1, "skipped");
    expect(settleByRow(dup, 1, "flagged")[0].settled).toBeNull();
    expect(settleByRow(dup, 1, "passed")[0].settled).toBeNull();
    expect(applyCheckOff({ session: { roster: [{ ...roster[0], scanned: "flag" }], log: [], journal: dup } }, { checkedOff: [{ rowId: 1, by: "Sam", at: 5, as: "pass" }] }).session.journal[0].settled).toBeNull();
  });
  it("an Un-check opens again the reads its pass settled, not the ones dismissed or flagged", () => {
    let j = [endJournal([green(1, roster[0])], 1, "retry")[0], endJournal([green(2, roster[2])], 2, "retry")[0]];
    j = settleByRow(j, 1, "passed", { by: "Pat" });
    expect(j[0]).toMatchObject({ settled: SETTLED.passed, settledRow: 1 });
    j = settleEntry(j, 2, SETTLED.dismissed, "Pat");
    const back = unsettleByRow(j, 1);
    expect(isUnsettled(back[0])).toBe(true);
    expect(back[1].settled).toBe(SETTLED.dismissed);
    expect(unsettleByRow(j, 3)).toBe(j);
    // a card passed as that row (settleEntry with its row) opens again too
    const card = settleEntry([endJournal([green(5, roster[3])], 5, "retry")[0]], 5, SETTLED.passed, "Pat", 9, 4);
    expect(isUnsettled(unsettleByRow(card, 4)[0])).toBe(true);
  });
  it("a flag taken back opens its card again (unsettleEntry)", () => {
    const j = settleEntry([endJournal([green(1, roster[0])], 1, "retry")[0]], 1, SETTLED.flagged, "Pat");
    expect(isUnsettled(unsettleEntry(j, 1)[0])).toBe(true);
  });
  it("a red read scanned again at once settles when the rescan passes; only a number that fits, only in an unbroken run", () => {
    const pass = id => endJournal([green(id, roster[0])], id, "passed", { row: roster[0] })[0];   // #12 SMITH, row 1
    // newest first: the pass, then the red reads before it
    let j = [pass(300), red(250, ""), red(200, "12")];
    j = settleRescanned(j, 300, "passed", { row: roster[0], by: "Pat" });
    expect(j.slice(1).map(e => e.settled)).toEqual([SETTLED.rescanned, SETTLED.rescanned]);
    expect(j[1].settledRow).toBe(1);
    expect(unsettled(j)).toHaveLength(0);
    // "#2?" (not whole) fits #12; "#7" does not, and stops the run
    const doubt = { ...red(250, "2"), detected: { number: "2", name: "", number_complete: false } };
    expect(settleRescanned([pass(300), doubt], 300, "passed", { row: roster[0] })[1].settled).toBe(SETTLED.rescanned);
    const other = settleRescanned([pass(300), red(250, "7"), red(200, "")], 300, "passed", { row: roster[0] });
    expect(other.slice(1).map(e => e.settled)).toEqual([null, null]);
    // too long before, or a read with a row in between: left on the list
    expect(settleRescanned([pass(300000), red(1000, "")], 300000, "passed", { row: roster[0] })[1].settled).toBeNull();
    const between = settleRescanned([pass(300), endJournal([green(260, roster[2])], 260, "retry")[0], red(250, "")], 300, "passed", { row: roster[0] });
    expect(between.slice(1).map(e => e.settled)).toEqual([null, null]);
    // a pedal read with nothing read before a flag
    const none = { ...journalEntry({ scan: scan(250, "", ""), mode: null, at: 250 }) };
    expect(settleRescanned([pass(300), none], 300, "flagged", { row: roster[0] })[1].settled).toBe(SETTLED.rescanned);
  });
  it("a number typed By hand after a red Retry (no read of its own) settles the red reads just before it, by its row", () => {
    const typed = settleRescanned([red(250, ""), red(200, "12")], null, "passed", { row: roster[0], at: 300, by: "Pat" });
    expect(typed.map(e => e.settled)).toEqual([SETTLED.rescanned, SETTLED.rescanned]);
    expect(typed[0].settledRow).toBe(1);
    expect(settleRescanned([red(250, "7")], null, "passed", { row: roster[0], at: 300 })[0].settled).toBeNull();   // another number: stays
    expect(settleRescanned([red(1000, "")], null, "passed", { row: roster[0], at: 300000 })[0].settled).toBeNull();   // too long before
    const j = [red(250, "")];
    expect(settleRescanned(j, null, "passed", { at: 300 })).toBe(j);   // no row: nothing to go by
  });
});

describe("a read of a garment that is about to be marked missing (1 Dec 2026)", () => {
  const green = (id, r, ended = "retry", at = id) => ({ ...journalEntry({ scan: { id, at, detected: { number: r.number, name: r.name } }, mode: "confirm", match: r, at }), ended, endedAt: at + 1 });
  const list = (id, rows, ended = "back") => ({ ...journalEntry({ scan: { id, at: id, detected: { number: "12", name: "" } }, mode: "pick", candidates: rows, at: id }), ended, endedAt: id + 1 });
  it("readsForRow: the unsettled reads pointing at the row, newest first", () => {
    const j = [green(300, roster[0]), green(100, roster[0], "back"), list(200, [roster[0], roster[1]]), green(50, roster[2])];
    expect(readsForRow(j, 1).map(e => e.id)).toEqual([300, 200, 100]);
    expect(readsForRow(j, 3).map(e => e.id)).toEqual([50]);
    expect(readsForRow(j, 4)).toEqual([]);
    expect(readsForRow(j, null)).toEqual([]);
  });
  it("readsForRow leaves out settled, passed, flagged and still-open reads", () => {
    const settled = { ...green(10, roster[0]), settled: SETTLED.passed };
    const open = journalEntry({ scan: { id: 11, detected: { number: "12", name: "SMITH" } }, mode: "confirm", match: roster[0] });
    expect(readsForRow([settled, open, green(12, roster[0], "passed"), green(13, roster[0], "flagged")], 1)).toEqual([]);
  });
  it("likelyHere: a green read has its row; a row passed since has none", () => {
    expect(likelyHere(green(1, roster[0]), roster)).toEqual({ rows: [roster[0]], marked: false });
    expect(likelyHere(green(1, roster[0]), [{ ...roster[0], scanned: "pass" }])).toEqual({ rows: [], marked: false });
    expect(likelyHere(green(1, roster[0]), [{ ...roster[0], scanned: "flag" }]).rows).toEqual([]);
  });
  it("likelyHere: marked missing is said; a list gives the rows still open", () => {
    const miss = { ...roster[0], scanned: "missing" };
    expect(likelyHere(green(1, roster[0]), [miss])).toEqual({ rows: [miss], marked: true });
    const l = list(2, [roster[0], roster[1]]);
    expect(likelyHere(l, roster).rows.map(r => r._id)).toEqual([1, 2]);
    expect(likelyHere(l, [{ ...roster[0], scanned: "pass" }, roster[1]]).rows.map(r => r._id)).toEqual([2]);
    expect(likelyHere(l, [miss, roster[1]]).marked).toBe(false);
  });
  it("likelyHere: a red read with no row gives nothing", () => {
    const red = journalEntry({ scan: { id: 3, detected: { number: "99", name: "" } }, mode: "flag" });
    expect(likelyHere({ ...red, ended: "retry" }, roster)).toEqual({ rows: [], marked: false });
  });
});
