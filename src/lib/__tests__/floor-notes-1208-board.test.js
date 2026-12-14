// Floor notes 22-25 and 27 of 7 Dec 2026 (the owner's answers of 8 Dec 2026), the supervisor's side:
// Edit an assigned order (22), No inspection (23), the Letter list of every garment by box (24), the orders an
// order ships with (25), "Also in this order" lines and the values the hub learns from them (27).
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import { cleanAlso, alsoRows, alsoText, baseRows, learnValues, learnAlso, rosterChanges, refusedWhenTaken, changesText, EDIT_WHEN_TAKEN, LEARN_CAP } from "../rosteredit.js";
import { a4Sections, a4Html, jerseysByBox, statusWord, A4_SECTIONS } from "../a4.js";
import { shipWithInfo, shipBoxTotal, shipWithWords } from "../shipwith.js";
import { binListLabels } from "../labels.js";
import { blankGroups } from "../roster.js";

function makeHub() {
  let t = 1_700_000_000_000;
  const hub = createHub({ file: path.join(os.tmpdir(), `hub-1208-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`), now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
  return { call, tick: ms => { t += ms; } };
}
const rows = [{ name: "SMITH", number: "7", team: "Navy", size: "A-L" }, { name: "JONES", number: "9", team: "Navy", size: "A-M" }];
const laces = { item: "Laces", length: '84"', colour: "White", qty: 3 };

describe("Also in this order (note 27)", () => {
  it("lines are cleaned: an item and a quantity, length and colour free text", () => {
    expect(cleanAlso([laces, { item: "", qty: 4 }, { item: "Tape", qty: 0 }, { item: " Socks ", length: "", colour: " Red ", qty: "2" }]))
      .toEqual([{ item: "Laces", length: '84"', colour: "White", qty: 3 }, { item: "Socks", length: "", colour: "Red", qty: 2 }]);
    expect(cleanAlso("nope")).toEqual([]);
    expect(cleanAlso([{ item: "Laces", qty: 99999 }])[0].qty).toBe(1000);
  });
  it("each piece is a counted row: no name, no number, the item, its length and colour as the size", () => {
    const r = alsoRows([laces]);
    expect(r).toHaveLength(3);
    expect(r[0]).toEqual({ name: "", number: "", team: "", size: '84" White', item: "Laces", also: true });
    expect(alsoText(laces)).toBe('3x Laces 84" White');
    expect(baseRows([...rows, ...r])).toEqual(rows);
    // the count screen counts them as one kind
    const g = blankGroups(r.map((x, i) => ({ ...x, _id: i })));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ item: "Laces", size: '84" White', total: 3 });
  });
  it("a box list prints them as the board wrote them", () => {
    const inBox = [...rows.map((x, i) => ({ ...x, _id: i })), ...alsoRows([{ ...laces, qty: 24 }]).map((x, i) => ({ ...x, _id: 10 + i }))];
    const items = binListLabels(inBox, { bin: "1.1", orderNumber: "264247" }).flatMap(l => l.items);
    expect(items).toContain('24x Laces 84" White');
    expect(items.filter(x => /SMITH|JONES/.test(x))).toHaveLength(2);
  });
  it("learnt values: newest first, one of each whatever the case, capped", () => {
    expect(learnValues(["White", "Black"], ["white", "Red"])).toEqual(["white", "Red", "Black"]);
    const many = Array.from({ length: LEARN_CAP + 30 }, (_, i) => `C${i}`);
    expect(learnValues([], many)).toHaveLength(LEARN_CAP);
    expect(learnAlso({}, [laces, { item: "Laces", length: '72"', colour: "white", qty: 1 }])).toEqual({ length: ['84"', '72"'], colour: ["White"] });
  });
});

describe("the edit rules (note 22)", () => {
  const old = { orderNumber: "1", customer: "", shipWith: [], notes: "", stopSign: false, inspection: null, noInspection: false, jerseyType: "", garment: "", binBy: "size", rows };
  it("lists only what differs", () => {
    expect(rosterChanges(old, { orderNumber: "1", customer: "" })).toEqual([]);
    const c = rosterChanges(old, { orderNumber: "2", noInspection: true, rows: [...rows, rows[0]] });
    expect(c.map(x => x.field)).toEqual(["orderNumber", "noInspection", "rows"]);
    expect(changesText(c)).toBe("order number 1 → 2 · sort only, no inspection · 3 garments");
  });
  it("a running order refuses rows, garment and boxes, and allows the rest", () => {
    expect(refusedWhenTaken(rosterChanges(old, { rows: [rows[0]], binBy: "team", customer: "X" }))).toEqual(["binBy", "rows"]);
    expect(refusedWhenTaken(rosterChanges(old, { orderNumber: "2", customer: "X", shipWith: ["3"], notes: "n", stopSign: true, inspection: { full: 3 }, noInspection: true }))).toEqual([]);
    expect(EDIT_WHEN_TAKEN).toEqual(["orderNumber", "customer", "shipWith", "notes", "stopSign", "tacking", "inspection", "noInspection"]);
  });
});

describe("the hub: noInspection, also, edit, learned", () => {
  it("a sent roster keeps noInspection and its extra lines; the hub learns their values", async () => {
    const { call } = makeHub();
    const { body: { id } } = await call("POST", "/rosters", { orderNumber: "264247", rows: [...rows, ...alsoRows([laces])], noInspection: true, also: [laces], by: "Sam" });
    const list = (await call("GET", "/rosters")).body.rosters;
    expect(list[0]).toMatchObject({ id, noInspection: true, also: [laces], rowCount: 5 });
    expect((await call("GET", `/rosters/${id}`)).body.noInspection).toBe(true);
    expect((await call("GET", "/learned")).body).toEqual({ length: ['84"'], colour: ["White"] });
    await call("POST", "/rosters", { orderNumber: "264248", rows, also: [{ item: "Laces", length: '96"', colour: "white", qty: 2 }] });
    expect((await call("GET", "/learned")).body).toEqual({ length: ['96"', '84"'], colour: ["white"] });
  });

  it("before a station takes it, everything changes, the rows too", async () => {
    const { call } = makeHub();
    const { body: { id } } = await call("POST", "/rosters", { orderNumber: "1", rows, binBy: "size" });
    const r = await call("POST", `/rosters/${id}/edit`, { orderNumber: "2", rows: [rows[0]], binBy: "team", garment: "socks", noInspection: true, also: [laces], by: "Sam" });
    expect(r.status).toBe(200);
    expect(r.body.changes).toEqual(expect.arrayContaining(["orderNumber", "rows", "binBy", "noInspection", "also"]));
    const full = (await call("GET", `/rosters/${id}`)).body;
    expect(full).toMatchObject({ orderNumber: "2", binBy: "team", noInspection: true, also: [laces] });
    expect(full.rows).toHaveLength(1);
    expect(full.edit).toMatchObject({ by: "Sam" });
    expect(full.edit.fields).toBeUndefined();   // nobody has it: nothing to tell a station
    expect((await call("POST", `/rosters/${id}/edit`, { rows: [] })).status).toBe(400);
    expect((await call("POST", `/rosters/${id}/edit`, { orderNumber: " " })).status).toBe(400);
    expect((await call("POST", "/rosters/nope/edit", { orderNumber: "3" })).status).toBe(404);
  });

  it("once a station has it, rows never change; the allowed fields do, and the station hears it on its next report", async () => {
    const { call, tick } = makeHub();
    const { body: { id } } = await call("POST", "/rosters", { orderNumber: "264247", rows, binBy: "size" });
    await call("POST", `/rosters/${id}/take`, { station: "st-station1", operator: "Pat" });
    const refused = await call("POST", `/rosters/${id}/edit`, { rows: [rows[0]], customer: "Northside" });
    expect(refused.status).toBe(409);
    expect(refused.body.refused).toEqual(["rows"]);
    let full = (await call("GET", `/rosters/${id}`)).body;
    expect(full.rows).toHaveLength(2);
    expect(full.customer).toBe("");   // refused whole
    expect((await call("POST", `/rosters/${id}/edit`, { binBy: "team" })).status).toBe(409);
    expect((await call("POST", `/rosters/${id}/edit`, { rows })).status).toBe(200);   // the same rows: no change, allowed
    tick(1000);
    const ok = await call("POST", `/rosters/${id}/edit`, { orderNumber: "264250", customer: "Northside", noInspection: true, by: "Sam" });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ taken: true, words: "order number 264247 → 264250 · customer Northside · sort only, no inspection" });
    tick(1000);
    await call("POST", `/rosters/${id}/edit`, { notes: "rush", by: "Sam" });   // a second edit before the station reports
    const rep = await call("POST", "/stations/st-station1", { operatorName: "Pat", orderNumber: "264247", orderRun: 5, counts: { total: 2, remaining: 2 }, rows: [], events: [], attention: [] });
    expect(rep.body.rosterEdits).toHaveLength(1);
    expect(rep.body.rosterEdits[0]).toMatchObject({ id, by: "Sam", words: "new notes", fields: { orderNumber: "264250", customer: "Northside", noInspection: true, notes: "rush" } });
    // another station hears nothing
    const other = await call("POST", "/stations/st-station2", { operatorName: "Lee", orderNumber: "", counts: { total: 0, remaining: 0 }, rows: [], events: [], attention: [] });
    expect(other.body.rosterEdits).toBeUndefined();
    full = (await call("GET", `/rosters/${id}`)).body;
    expect(full).toMatchObject({ orderNumber: "264250", customer: "Northside", noInspection: true, notes: "rush" });
  });

  it("the ledger record of a sort-only order says so, with its ship-with orders", async () => {
    const { call } = makeHub();
    await call("POST", "/stations/st-station1", { operatorName: "Pat", orderNumber: "264247", orderRun: 5, counts: { total: 2, remaining: 2 }, rows: [], events: [], attention: [], noInspection: true, shipWith: ["264248"] });
    const rec = (await call("GET", "/orders?q=264247")).body.orders[0];
    expect(rec).toMatchObject({ noInspection: true, shipWith: ["264248"] });
  });
});

describe("the Letter list of every garment by box (note 24)", () => {
  const roster = [
    { _id: 0, number: "7", name: "SMITH", team: "Navy", size: "A-L", scanned: "pass" },
    { _id: 1, number: "9", name: "JONES", team: "Navy", size: "A-M", scanned: "flag" },
    { _id: 2, number: "12", name: "DAVIS", team: "Navy", size: "A-L", scanned: "missing" },
    { _id: 3, number: "30", name: "BROWN", team: "Navy", size: "A-XL", scanned: false },
    { _id: 4, number: "4", name: "GREEN", team: "Navy", size: "A-S", scanned: "pass" },
    ...alsoRows([{ item: "Laces", length: '84"', colour: "White", qty: 2 }]).map((r, i) => ({ ...r, _id: 5 + i, scanned: "pass" })),
  ];
  const pack = { orderNumber: "264247", roster, binMap: { navy: null, __boxes: [] }, closedBins: [{ bin: "1.1", key: "navy", label: "Navy", ids: [0, 5, 6], closedAt: 1 }], flags: [] };
  it("groups by box, then the ones in no box, with their status", () => {
    const g = jerseysByBox(pack);
    expect(g.map(x => x.title)).toEqual(["Box 1.1 · Navy", "Not in a box"]);
    expect(g[0].lines).toEqual([
      { number: "7", name: "SMITH", team: "Navy", size: "A-L", status: "passed" },
      { number: "", name: "2x Laces", team: "", size: '84" White', status: "passed" },
    ]);
    expect(g[1].lines.map(l => `${l.number} ${l.status}`)).toEqual(["4 passed", "9 flagged", "12 missing", "30 not scanned"]);
    expect(statusWord({ scanned: "manual" })).toBe("passed (by hand)");
  });
  it("is a section of the Letter page, printed only when ticked", () => {
    const data = a4Sections(pack, { now: new Date(2026, 11, 8, 9, 0) });
    expect(A4_SECTIONS.find(s => s.id === "jerseys")).toMatchObject({ off: true });
    expect(a4Html(data)).not.toContain("Every garment by box");
    const html = a4Html(data, { pick: ["jerseys"] });
    expect(html).toContain("Every garment by box");
    expect(html).toContain("Box 1.1 · Navy");
    expect(html).toContain("Not in a box");
    expect(html).toContain("2x Laces");
    expect(html.match(/<table class="sec">/g)).toHaveLength(1);
  });
});

describe("the orders an order ships with (note 25)", () => {
  const rec = { order: "264248", station: "st-station2", run: 1, lastSeen: 9, customer: "Northside", finishedAt: null,
    rows: [{ _id: 0, number: "1", scanned: "pass" }, { _id: 1, number: "2", scanned: "pass" }, { _id: 2, number: "3", scanned: false }, { _id: 3, number: "4", scanned: "flag" }],
    bins: { "*": null, __by: "all", __boxes: [] }, closedBins: [{ bin: "1.1", key: "*", label: "Whole order", ids: [0], closedAt: 1 }, { bin: "1.2", key: "*", label: "Whole order", ids: [1], closedAt: 2 }] };
  it("from the hub's record: boxes so far and what is still to come", () => {
    const i = shipWithInfo("264248", { records: [rec] });
    expect(i).toMatchObject({ order: "264248", inJqc: true, state: "running", customer: "Northside", boxes: 2, toScan: 1, flagged: 1, onTable: 0 });
    expect(shipWithWords(i)).toBe("2 boxes so far · 1 still to scan · 1 flagged");
  });
  it("a roster not started yet, and an order Jersey QC never saw", () => {
    expect(shipWithInfo("264249", { rosters: [{ orderNumber: "264249", rowCount: 12, customer: "X" }] })).toMatchObject({ inJqc: true, state: "waiting", total: 12 });
    const none = shipWithInfo("555555", { records: [rec], rosters: [] });
    expect(none).toMatchObject({ inJqc: false, boxes: 0 });
    expect(shipWithWords(none)).toBe("not in Jersey QC");
  });
  it("shipBoxTotal counts the whole shipment, a carried box once", () => {
    const infos = [shipWithInfo("264248", { records: [rec] }), shipWithInfo("555555")];
    expect(shipBoxTotal(3, infos)).toBe(5);
    expect(shipBoxTotal(3, infos, [{ from: "264248", bin: "1.2" }])).toBe(4);
    expect(shipBoxTotal({ roster: [], binMap: null, closedBins: [{ bin: "1.1" }] }, [])).toBe(1);
  });
});
