// The six ship-with fixes of 10 Dec 2026, board and hub side (fixes 2 to 5): a box packed outside Jersey QC is keyed the
// way the Jersey QC order is sorted, a save again keeps a box a station took, and a box the outside order went into can be
// left open again for a third order. Found by running 11 ship-with cases through the real hub (the user: "is there a way
// it breaks?").
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import { cleanOutside, outsideRecord, outsidePoolBoxes, outsideBoxKeys, boxFit, targetOf, boxesOfRecord, stationName } from "../outside.js";
import { openBoxKeys, fieldKey, ALL_KEY } from "../roster.js";

function makeHub() {
  let t = 1_765_000_000_000;
  const hub = createHub({ file: path.join(os.tmpdir(), `hub-fixes-${Math.random().toString(36).slice(2)}.json`), now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
  return { call, tick: ms => { t += ms; } };
}
// A station starting an order takes what it can (takeOpenBoxes in App.jsx).
async function take(call, order, shipWith, field, values) {
  const boxes = (await call("GET", `/openboxes?orders=${[order, ...shipWith].join(",")}`)).body.boxes;
  const keys = new Set(field === "all" ? [ALL_KEY] : values.map(v => fieldKey(field, v))), used = new Set(), got = [];
  for (const b of boxes) {
    const bk = openBoxKeys(b, { field, keys, used }); if (!bk) continue;
    const r = await call("POST", `/openboxes/${b.id}/take`, { station: "st-station1", order });
    if (r.status === 200) { got.push({ ...r.body.box, keys: bk }); bk.forEach(k => used.add(k)); }
  }
  return got;
}

describe("fixes 2 and 3: a box is keyed the way the Jersey QC order is sorted", () => {
  it("by team, by size (every size in the box), not sorted (the whole order)", () => {
    expect(outsideBoxKeys({ team: "U13", sizes: [{ size: "A-S" }] }, "team")).toEqual(["u13"]);
    expect(outsideBoxKeys({ team: "Yukon", sizes: [{ size: "A-M" }, { size: "A-L" }] }, "size")).toEqual([fieldKey("size", "A-M"), fieldKey("size", "A-L")]);
    expect(outsideBoxKeys({ team: "Yukon", sizes: [{ size: "A-M" }] }, "all")).toEqual([ALL_KEY]);
  });
  it("an order sorted by size, or not sorted, now takes the box (both were skipped before)", async () => {
    const { call } = makeHub();
    await call("POST", "/outside", { order: "278186", shipWith: ["278185"], binBy: "size", boxes: [{ team: "Yukon", sizes: [{ size: "A-M", qty: 6 }, { size: "A-L", qty: 4 }], open: true }] });
    const got = await take(call, "278185", ["278186"], "size", ["A-S", "A-M", "A-L"]);
    expect(got).toHaveLength(1);
    expect(got[0].keys.sort()).toEqual([fieldKey("size", "A-L"), fieldKey("size", "A-M")].sort());
    const { call: c2 } = makeHub();
    await c2("POST", "/outside", { order: "278186", shipWith: ["278185"], binBy: "all", boxes: [{ sizes: [{ size: "A-M", qty: 6 }], open: true }] });
    expect(await take(c2, "278185", ["278186"], "all", [])).toHaveLength(1);
  });
  it("refuses a box left open for an order sorted by team with no team picked", () => {
    expect(cleanOutside({ order: "278186", binBy: "team", boxes: [{ sizes: [{ size: "A-M", qty: 6 }], open: true }] }).error).toMatch(/pick its team/);
  });
  it("the form's check: a team the order has, a team it has not, two boxes for one team", () => {
    const target = targetOf([{ team: "U13", size: "A-S" }, { team: "U11", size: "Y-L" }, { team: "u13", size: "A-M" }], "team");
    expect(target.teams).toEqual(["U13", "U11"]);
    expect(boxFit({ team: "U13", sizes: [{ size: "A-S", qty: 3 }] }, target)).toMatchObject({ ok: true, words: "for U13" });
    // Since 15 Dec 2026 (the user) a team or size the order lacks, or a second box for one team, is a box of its own, not a stop.
    expect(boxFit({ team: "U-13", sizes: [{ size: "A-S", qty: 3 }] }, target)).toMatchObject({ ok: true, own: true, keys: [] });
    expect(boxFit({ team: "U13", sizes: [{ size: "A-S", qty: 3 }] }, target, new Set(["u13"]))).toMatchObject({ ok: true, own: true, words: expect.stringMatching(/already for the same team/) });
    expect(boxFit({ team: "", sizes: [{ size: "A-S", qty: 3 }] }, target)).toMatchObject({ ok: true, own: true });
    expect(boxFit({ team: "X", sizes: [] }, { ...target, binBy: null }).ok).toBe(false);
  });
});

describe("fix 4: a save again keeps a box a station took", () => {
  const body = { order: "278186", shipWith: ["278185"], binBy: "team", customer: "The Hockey Shop", boxes: [{ team: "Yukon", style: "SOCK", sizes: [{ size: "A-M", qty: 20 }], open: true }, { team: "Yukon", sizes: [{ size: "A-L", qty: 28 }] }] };
  it("taken, then saved again unchanged: kept taken, not offered a second time", async () => {
    const { call } = makeHub();
    await call("POST", "/outside", body);
    expect(await take(call, "278185", ["278186"], "team", ["Yukon"])).toHaveLength(1);
    const again = await call("POST", "/outside", { ...body, customer: "The Hockey Shop - SDC", boxes: body.boxes.map((b, i) => ({ ...b, bin: String(i + 1) })) });
    expect(again.status).toBe(200);
    expect(again.body.taken).toEqual([{ bin: "1", order: "278185", station: "st-station1" }]);
    expect((await call("GET", "/openboxes?orders=278185")).body.boxes).toHaveLength(0);
  });
  it("a change to what is in the taken box, or dropping it, is refused and changes nothing", async () => {
    const { call } = makeHub();
    await call("POST", "/outside", body);
    await take(call, "278185", ["278186"], "team", ["Yukon"]);
    const changed = await call("POST", "/outside", { ...body, boxes: [{ ...body.boxes[0], bin: "1", sizes: [{ size: "A-M", qty: 19 }] }, { ...body.boxes[1], bin: "2" }] });
    expect(changed.status).toBe(409);
    expect(changed.body.error).toMatch(/already at Station 1 for order 278185/);
    const dropped = await call("POST", "/outside", { ...body, boxes: [{ ...body.boxes[1], bin: "2" }] });
    expect(dropped.status).toBe(409);
    expect((await call("GET", "/orders?q=278186")).body.orders[0].rows).toHaveLength(48);   // the first save stands
  });
  it("the form gets its boxes back, numbered as saved, the taken one locked", async () => {
    const { call } = makeHub();
    await call("POST", "/outside", body);
    await take(call, "278185", ["278186"], "team", ["Yukon"]);
    const rec = (await call("GET", "/orders?q=278186")).body.orders.find(o => o.station === "outside");
    const boxes = boxesOfRecord(rec);
    expect(boxes.map(b => [b.bin, b.team, b.style, b.sizes, b.open])).toEqual([["1", "Yukon", "SOCK", [{ size: "A-M", qty: "20" }], true], ["2", "Yukon", "", [{ size: "A-L", qty: "28" }], false]]);
    expect(boxes[0]).toMatchObject({ takenBy: "278185", takenStation: "st-station1" });
    expect(stationName(boxes[0].takenStation)).toBe("Station 1");
  });
  it("a box nobody took yet is replaced in place (same id), not added again", async () => {
    const { call } = makeHub();
    await call("POST", "/outside", body);
    const before = (await call("GET", "/openboxes?orders=278185")).body.boxes;
    await call("POST", "/outside", { ...body, boxes: body.boxes.map((b, i) => ({ ...b, bin: String(i + 1) })) });
    const after = (await call("GET", "/openboxes?orders=278185")).body.boxes;
    expect(after.map(b => b.id)).toEqual(before.map(b => b.id));
  });
});

describe("fix 5: a box the outside order went into can be left open again", () => {
  it("Jersey QC -> paper -> Jersey QC: the third order gets the box whole, the jerseys keep their names", async () => {
    const { call } = makeHub();
    await call("POST", "/openboxes", { station: "st-station1", order: "278190", run: 1, boxes: [{ orders: ["278190", "278191", "278192"], by: "team", key: "wolves", keys: ["wolves"], label: "Wolves", bin: "1",
      items: [{ order: "278190", number: "2", name: "QUINN", size: "A-M", team: "Wolves" }, { order: "278190", number: "6", name: "RAMOS", size: "A-M", team: "Wolves" }] }] });
    const pid = (await call("GET", "/openboxes?orders=278191")).body.boxes[0].id;
    const r = await call("POST", "/outside", { order: "278191", shipWith: ["278190", "278192"], binBy: "team", boxes: [{ team: "Wolves", style: "5510-S", sizes: [{ size: "A-L", qty: 4 }], into: pid, open: true }] });
    expect(r.status).toBe(200);
    const got = await take(call, "278192", ["278191"], "team", ["Wolves"]);
    expect(got).toHaveLength(1);
    expect(got[0].items).toHaveLength(6);
    expect(got[0].items.filter(x => x.outside)).toHaveLength(4);
    expect(got[0].items.filter(x => x.name).map(x => x.name)).toEqual(["QUINN", "RAMOS"]);
    expect(got[0].orders).toEqual(expect.arrayContaining(["278190", "278191", "278192"]));
  });
  it("the pool box keeps the earlier items first, then this order's pieces", () => {
    const o = cleanOutside({ order: "278191", shipWith: ["278192"], binBy: "team", boxes: [{ team: "Wolves", sizes: [{ size: "A-L", qty: 2 }], into: "p1", open: true }] });
    const rec = outsideRecord(o, { at: 5, taken: { p1: { from: "278190", label: "Wolves", orders: ["278190"], keys: ["wolves"], items: [{ order: "278190", number: "2", name: "QUINN", size: "A-M", team: "Wolves" }] } } });
    const [pb] = outsidePoolBoxes(o, rec);
    expect(pb.items.map(x => x.name || "-")).toEqual(["QUINN", "-", "-"]);
    expect(pb.orders).toEqual(["278190", "278191", "278192"]);
    expect(rec.carried[0].poolId).toBe("p1");
  });
});

describe("no silent limits", () => {
  it("a body past a limit is refused with the reason, never cut", () => {
    const boxes = Array.from({ length: 301 }, () => ({ sizes: [{ size: "A-M", qty: 1 }] }));
    expect(cleanOutside({ order: "278186", boxes }).error).toMatch(/300 boxes/);
    expect(cleanOutside({ order: "278186", shipWith: Array.from({ length: 21 }, (_, i) => String(278000 + i)), boxes: [{ sizes: [{ size: "A-M", qty: 1 }] }] }).error).toMatch(/20 orders/);
    expect(cleanOutside({ order: "278186", boxes: Array.from({ length: 300 }, () => ({ sizes: [{ size: "A-M", qty: 1 }] })) }).ok).toBe(true);
  });
});

describe("Box X of Y counts a box shared along a chain once (found by the 520-jersey test, 10 Dec 2026)", () => {
  it("paper -> QC -> QC: the first order's taken boxes and the middle order's are not counted twice", async () => {
    const { shipPlace, shipBoxTotal } = await import("../shipwith.js");
    // P1 has 32 boxes, 4 taken by Q1; Q1 has 21 boxes (the 4 among them), 1 taken by Q3; Q3 has 2 boxes (that 1 among them).
    const P1 = { order: "278185", state: "done", boxes: 32, took: {} }, Q1 = { order: "278186", state: "done", boxes: 21, took: { "278185": 4 } };
    expect(shipBoxTotal(2, [P1, Q1], [{ from: "278186" }], "278187")).toBe(28 + 20 + 2);
    // Q1 reprinted after Q3: its own box Q3 took counts at Q3 (gave), so Y is the 50 boxes on the floor.
    const Q3 = { order: "278187", state: "done", boxes: 2, took: { "278186": 1 } };
    const p = shipPlace([P1, Q3], [{ from: "278185" }, { from: "278185" }, { from: "278185" }, { from: "278185" }], "278186");
    expect(p).toMatchObject({ others: 28 + 2, gave: 1 });
    expect(21 - p.gave + p.others).toBe(50);
    // Without its number the old rule holds: only this order's own takes are taken off.
    expect(shipBoxTotal(5, [{ order: "1", boxes: 3 }], [{ from: "1" }])).toBe(5 + 2);
  });
});

describe("an order packed outside Jersey QC gets box labels like every box (10 Dec 2026)", () => {
  const load = async () => ({ ...(await import("../shipwith.js")), ...(await import("../printjobs.js")) });
  const paper = (extra = {}) => cleanOutside({ order: "278185", customer: "Riverside Hockey Club", shipWith: ["278186"], binBy: "team",
    boxes: [{ team: "Hawks", style: "7190-H", sizes: [{ size: "A-M", qty: 6 }, { size: "A-L", qty: 8 }], open: true }, { team: "Hawks", style: "7190-H", sizes: [{ size: "A-L", qty: 2 }, { size: "A-XL", qty: 4 }] }], ...extra });
  const qc = (at, carried = []) => ({ ...outsideRecord(cleanOutside({ order: "278186", boxes: [{ team: "Hawks", sizes: [{ size: "A-L", qty: 8 }] }, { team: "Eagles", sizes: [{ size: "A-L", qty: 8 }] }] }), { at }), station: "st-station1", carried });
  it("paper first, its open box went on: only its own box prints, Box 1 of 3, 6 of 20, the style block on the list", async () => {
    const { outsidePack, boxFaceJobs, boxListJobs } = await load();
    const rec = { ...outsideRecord(paper(), { at: 1000 }), leftOpen: [{ bin: "1", for: ["278186"], takenBy: "278186" }] };
    const p = outsidePack(rec, [rec, qc(2000, [{ bin: "1", from: "278185", items: [] }])]);
    expect(p.gone).toEqual({ 1: "went on with order 278186: labelled there" });
    const faces = boxFaceJobs(p);
    expect(faces.map(l => [l.bin, l.boxNo, l.boxes, l.pcs, l.pcsTotal])).toEqual([["2", 1, 3, 6, 20]]);
    const lists = boxListJobs(p);
    expect(lists.filter(l => l.type === "packList").map(l => l.groups.map(g => `${g.team}:${g.pcs}`))).toEqual([["7190-H · 278185 by hand:6"]]);
  });
  it("paper after the Jersey QC order finished: its boxes come after that order's", async () => {
    const { outsidePack, boxFaceJobs } = await load();
    const rec = outsideRecord(paper({ boxes: [{ team: "Hawks", sizes: [{ size: "A-L", qty: 5 }] }] }), { at: 3000 });
    const p = outsidePack(rec, [rec, qc(2000)]);
    expect(boxFaceJobs(p).map(l => `Box ${l.boxNo} of ${l.boxes}`)).toEqual(["Box 3 of 3"]);
  });
  it("a box left open that nobody took yet is not printed here but still counts in Y", async () => {
    const { outsidePack, boxFaceJobs } = await load();
    const rec = { ...outsideRecord(paper(), { at: 1000 }), leftOpen: [{ bin: "1", for: ["278186"] }] };
    const p = outsidePack(rec, [rec]);
    expect(p.gone[1]).toMatch(/left open for order 278186: labelled where it is closed/);
    expect(boxFaceJobs(p).map(l => `Box ${l.boxNo} of ${l.boxes}`)).toEqual(["Box 1 of 2"]);
  });
});

// The user, 10 Dec 2026: a size is capped at what the roster has; more go under Extras, typed apart; the Ships with chips
// say "packed by hand" and "not sent to a station yet".
import { inHub, chipOf } from "../shipcheck.js";
describe("extras on an order packed outside Jersey QC, and the Ships with words", () => {
  it("extras are saved as garments marked extra, and come back apart", () => {
    const o = cleanOutside({ order: "262598", boxes: [{ team: "Red Devils", sizes: [{ size: "A-M", qty: 3 }, { size: "A-M", qty: 2, extra: true }, { size: "A-XS", qty: 1, extra: true }] }] });
    expect(o.ok).toBe(true);
    const rec = outsideRecord(o, { at: 1 });
    expect(rec.rows.length).toBe(6);
    expect(rec.rows.filter(r => r.extra).map(r => r.size)).toEqual(["A-M", "A-M", "A-XS"]);
    const [b] = boxesOfRecord(rec);
    expect(b.sizes).toEqual([{ size: "A-M", qty: "3" }]);
    expect(b.extras).toEqual([{ size: "A-M", qty: "2" }, { size: "A-XS", qty: "1" }]);
  });
  it("a number recorded only as packed by hand says so; one only on the website is not sent yet", () => {
    const hand = inHub("278144", { records: [{ order: "278144", station: "outside", customer: "Ernies" }] });
    expect(chipOf("278144", { state: "jqc", ...hand }).words).toBe("✓ 278144 · Ernies · packed by hand");
    const both = inHub("278145", { records: [{ order: "278145", station: "outside" }, { order: "278145", station: "st-station1", customer: "Ernies" }] });
    expect(chipOf("278145", { state: "jqc", ...both }).words).toBe("✓ 278145 · Ernies · in Jersey QC");
    expect(chipOf("278146", { state: "found", customer: "Ernies" }).words).toBe("✓ 278146 · Ernies · not sent to a station yet");
  });
});

// The user, 10 Dec 2026: the box kept 278144's sizes (A-L, A-XL, A-2XL, A-4XL Goalie) after the order number was changed to
// 278185 (A-S 8, A-M 22, A-L 6, A-4XL Goalie 4).
import { fitBoxesToOrder } from "../outside.js";
describe("the boxes follow the order found", () => {
  const order = { "A-S": 8, "A-M": 22, "A-L": 6, "A-4XL Goalie": 4 };
  it("a box's size boxes become the order's; a size it does not have and a number over it move to Extras", () => {
    const typed = [{ team: "Yukon", sizes: [{ size: "A-L", qty: "3" }, { size: "A-XL", qty: "6" }, { size: "A-2XL", qty: "5" }, { size: "A-4XL Goalie", qty: "5" }], extras: [] }];
    const { boxes, moved } = fitBoxesToOrder(typed, order);
    expect(boxes[0].sizes).toEqual([{ size: "A-S", qty: "" }, { size: "A-M", qty: "" }, { size: "A-L", qty: "3" }, { size: "A-4XL Goalie", qty: "4" }]);
    expect(boxes[0].extras).toEqual([{ size: "A-4XL Goalie", qty: "1" }, { size: "A-XL", qty: "6" }, { size: "A-2XL", qty: "5" }]);
    expect(moved).toEqual([
      { box: 0, size: "A-4XL Goalie", qty: 1, why: "over" },
      { box: 0, size: "A-XL", qty: 6, why: "none" },
      { box: 0, size: "A-2XL", qty: 5, why: "none" },
    ]);
  });
  it("the cap counts the boxes in order; extras typed already stay; no roster, nothing moves", () => {
    const { boxes } = fitBoxesToOrder([
      { sizes: [{ size: "A-L", qty: "4" }], extras: [{ size: "Y-S", qty: "2" }] },
      { sizes: [{ size: "A-L", qty: "4" }], extras: [] },
    ], order);
    expect(boxes[0].sizes.find(x => x.size === "A-L").qty).toBe("4");
    expect(boxes[0].extras).toEqual([{ size: "Y-S", qty: "2" }]);
    expect(boxes[1].sizes.find(x => x.size === "A-L").qty).toBe("2");
    expect(boxes[1].extras).toEqual([{ size: "A-L", qty: "2" }]);
    const same = [{ sizes: [{ size: "A-XL", qty: "6" }] }];
    expect(fitBoxesToOrder(same, {}).boxes).toBe(same);
  });
  it("the fit line names sizes as written, not as keys", () => {
    const f = boxFit({ sizes: [{ size: "A-L", qty: 3 }, { size: "A-4XL Goalie", qty: 4 }] }, { binBy: "size", teams: [], sizes: [] });
    expect(f.words).toBe("for A-L, A-4XL Goalie");
  });
});

describe("fitting again, and a taken box", () => {
  const a = { "A-L": 1, "A-XL": 17 }, b = { "A-M": 22, "A-L": 6 };
  it("fitting to one order and then another starts from what was typed, and back again restores it", () => {
    const typed = [{ sizes: [{ size: "A-L", qty: "5" }, { size: "A-M", qty: "6" }], extras: [] }];
    const once = fitBoxesToOrder(typed, a);
    const withMoved = once.boxes.map((x, i) => ({ ...x, moved: once.moved.filter(m => m.box === i) }));
    expect(withMoved[0].extras).toEqual([{ size: "A-L", qty: "4" }, { size: "A-M", qty: "6" }]);
    const twice = fitBoxesToOrder(withMoved, b);
    expect(twice.boxes[0].sizes).toEqual([{ size: "A-M", qty: "6" }, { size: "A-L", qty: "5" }]);
    expect(twice.boxes[0].extras).toEqual([]);
    expect(twice.moved).toEqual([]);
  });
  it("a box taken by a station is left as it is, and counts against the order", () => {
    const taken = { takenBy: "278186", sizes: [{ size: "A-L", qty: "4" }, { size: "A-XL", qty: "9" }], extras: [] };
    const { boxes } = fitBoxesToOrder([taken, { sizes: [{ size: "A-L", qty: "4" }], extras: [] }], b);
    expect(boxes[0]).toBe(taken);
    expect(boxes[1].sizes.find(x => x.size === "A-L").qty).toBe("2");
    expect(boxes[1].extras).toEqual([{ size: "A-L", qty: "2" }]);
  });
});

describe("a box packed outside Jersey QC of a size the order lacks (15 Dec 2026)", () => {
  it("the station takes it under a key of its own; a Jersey QC box of a strange size is still left", async () => {
    const { openBoxKeys } = await import("../roster.js");
    const keys = new Set(["y-l", "a-s"]);
    const outside = { by: "size", keys: ["a-xl"], key: "a-xl", label: "A-XL", bin: "3", from: "278144", manual: true };
    expect(openBoxKeys(outside, { field: "size", keys, anyBy: false })).toBeNull();
    const k = openBoxKeys(outside, { field: "size", keys, anyBy: true });
    expect(k).toHaveLength(1);
    expect(k[0]).toMatch(/A-XL · 278144 · Box 3/);
    const twin = openBoxKeys({ ...outside, bin: "4" }, { field: "size", keys, used: new Set(k), anyBy: true });
    expect(twin[0]).not.toBe(k[0]);                     // two such boxes are both taken
  });
});

describe("one box numbering for a shipment (15 Dec 2026)", () => {
  it("a new box goes on after the ship-with orders' boxes; a box taken from one keeps its number", async () => {
    const { nextBinNumber, addCarriedBox, setBinBase } = await import("../roster.js");
    // 272762: 3 boxes, 272765: 2 boxes (its Box 5 left open). 272764 takes Box 5, then starts another.
    const { binMap, bin } = addCarriedBox({ __by: "size", __boxes: [] }, [], { bin: "5", from: "272765" }, ["@x"]);
    expect(bin).toBe("5");
    expect(nextBinNumber(binMap, [], null, 5)).toBe("6");
    expect(nextBinNumber({ __boxes: [] }, [], null, 5)).toBe("6");    // nothing taken: still after the shipment's 5
    expect(nextBinNumber({ __boxes: [] }, [], null, 0)).toBe("1");    // no ship-with order: from 1, as before
    setBinBase(5); expect(nextBinNumber({ __boxes: [] }, [])).toBe("6"); setBinBase(0);
  });
  it("an order packed outside Jersey QC keeps the numbers it was saved under", async () => {
    const { outsideRecord, outsidePoolBoxes } = await import("../outside.js");
    const o = { order: "272765", customer: "", shipWith: ["272764", "272762"], by: "", binBy: "size",
      boxes: [{ team: "", style: "", sizes: [{ size: "A-S", qty: 20 }], open: false, into: "", bin: "4" }, { team: "", style: "", sizes: [{ size: "A-L Goalie", qty: 1 }], open: true, into: "", bin: "5" }] };
    const rec = outsideRecord(o, { at: 1 });
    expect(rec.closedBins.map(c => c.bin)).toEqual(["4", "5"]);
    expect(outsidePoolBoxes(o, rec)[0].bin).toBe("5");
  });
});
