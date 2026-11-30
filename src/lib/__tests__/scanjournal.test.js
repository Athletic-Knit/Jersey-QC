// The scan journal (src/lib/scanjournal.js): every read that reached a screen is kept, ends with
// how it left the screen, and stays "not confirmed" until it is passed, flagged or dismissed.
import { describe, it, expect } from "vitest";
import { journalEntry, openJournal, endJournal, endOpen, reopenJournal, resumeJournal, unsettled, isUnsettled, settleEntry, settleByRow, trimJournal, missedFor, readText, screenOf, SETTLED, ENDED, SCREEN_WORDS, ENDED_WORDS } from "../scanjournal.js";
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
