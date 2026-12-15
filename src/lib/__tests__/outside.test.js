// An order packed outside Jersey QC (the owner, 10 Dec 2026): typed on the board, kept as a finished order record, so
// the shipment's Box X of Y counts its boxes; a box can be left open for the Jersey QC order, or be one that order left open.
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import { cleanOutside, outsideRecord, outsidePoolBoxes, packedBySize, poolBoxTeam } from "../outside.js";
import { shipWithInfo, shipPlace } from "../shipwith.js";
import { packFromRecord, packBoxes } from "../printjobs.js";
import { openBoxKeys, fieldKey } from "../roster.js";

function makeHub() {
  let t = 1_700_000_000_000;
  const hub = createHub({ file: path.join(os.tmpdir(), `hub-outside-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`), now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
  return { call, tick: ms => { t += ms; } };
}
const navy = { team: "Navy", sizes: [{ size: "A-M", qty: 12 }, { size: "A-L", qty: 18 }] };
const red = { team: "Red", style: "Home", sizes: [{ size: "A-M", qty: 5 }] };

describe("cleanOutside / outsideRecord", () => {
  it("refuses a bad number or no boxes; drops empty sizes and its own number from Ships with", () => {
    expect(cleanOutside({ order: "12", boxes: [navy] }).error).toMatch(/six or seven/);
    expect(cleanOutside({ order: "278190", boxes: [{ team: "X", sizes: [{ size: "A-M", qty: 0 }] }] }).error).toMatch(/at least one box/);
    const o = cleanOutside({ order: "278190", shipWith: ["278185", "278190"], boxes: [navy, { sizes: [] }] });
    expect(o.shipWith).toEqual(["278185"]);
    expect(o.boxes).toHaveLength(1);
  });
  it("one passed row a garment, one closed box a box; the record reads as a finished order of 2 boxes", () => {
    const o = cleanOutside({ order: "278190", customer: "Eagle Beaver", boxes: [navy, red] });
    const rec = outsideRecord(o, { at: 5 });
    expect(rec.rows).toHaveLength(35);
    expect(rec.rows.every(r => r.scanned === "pass")).toBe(true);
    expect(rec.closedBins.map(c => [c.bin, c.label, c.ids.length])).toEqual([["1", "Navy", 30], ["2", "Red", 5]]);
    const boxes = packBoxes(packFromRecord(rec));
    expect(boxes.map(b => b.count)).toEqual([30, 5]);
    expect(shipWithInfo("278190", { records: [rec] })).toMatchObject({ state: "done", boxes: 2, packed: 35, toScan: 0, customer: "Eagle Beaver" });
    expect(outsidePoolBoxes(o, rec)).toEqual([]);
  });
  it("a box left open is keyed as a station keys its boxes, so the Jersey QC order's station takes it (by team and by size)", () => {
    const byTeam = cleanOutside({ order: "278190", shipWith: ["278185"], boxes: [{ team: "Hawks", sizes: [{ size: "A-L", qty: 3 }], open: true }] });
    const [pt] = outsidePoolBoxes(byTeam, outsideRecord(byTeam));
    expect(openBoxKeys(pt, { field: "team", keys: new Set([fieldKey("team", "Hawks")]) })).toEqual(["hawks"]);
    const bySz = cleanOutside({ order: "278190", shipWith: ["278185"], boxes: [{ sizes: [{ size: "A-L", qty: 3 }], open: true }] });
    const [ps] = outsidePoolBoxes(bySz, outsideRecord(bySz));
    expect(openBoxKeys(ps, { field: "size", keys: new Set([fieldKey("size", "A-L")]) })).toEqual([fieldKey("size", "A-L")]);
  });
  it("packed by size against the order's sizes", () => {
    expect(packedBySize([navy, red], { "A-M": 17, "A-L": 20, "A-XL": 2 })).toEqual([
      { size: "A-M", want: 17, packed: 17 }, { size: "A-L", want: 20, packed: 18 }, { size: "A-XL", want: 2, packed: 0 }]);
  });
});

describe("POST /api/hub/outside", () => {
  it("the outside order came first: its boxes count in the shipment, and the box left open is offered to the Jersey QC order", async () => {
    const { call } = makeHub();
    expect((await call("POST", "/outside", { order: "1" })).status).toBe(400);
    const r = await call("POST", "/outside", { order: "278190", customer: "Eagle Beaver", shipWith: ["278185"], by: "Sam", boxes: [navy, { ...red, open: true }] });
    expect(r.body).toMatchObject({ ok: true, garments: 35, boxes: 2 });
    expect(r.body.open).toHaveLength(1);
    const recs = (await call("GET", "/orders?q=278190")).body.orders;
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({ station: "outside", outside: true, customer: "Eagle Beaver" });
    expect(shipWithInfo("278190", { records: recs })).toMatchObject({ state: "done", boxes: 2 });
    expect(shipPlace([shipWithInfo("278190", { records: recs })])).toEqual({ before: 2, others: 2 });
    const pool = (await call("GET", "/openboxes?orders=278185")).body.boxes;
    expect(pool).toHaveLength(1);
    expect(pool[0]).toMatchObject({ from: "278190", bin: "2", label: "Red", manual: true, station: "outside" });
    expect(pool[0].items).toHaveLength(5);
    expect(pool[0].items[0]).toMatchObject({ order: "278190", size: "A-M", team: "Red", style: "Home", outside: true });
    // The Jersey QC order took the box: the outside order counts it once (shipPlace takes the carried box off its own).
    expect(shipPlace([shipWithInfo("278190", { records: recs })], [{ from: "278190", bin: "1" }])).toEqual({ before: 1, others: 1 });
    // Saved again: replaces the record and the untaken open box.
    await call("POST", "/outside", { order: "278190", boxes: [navy] });
    expect((await call("GET", "/orders?q=278190")).body.orders[0].rows).toHaveLength(30);
    expect((await call("GET", "/openboxes?orders=278185")).body.boxes).toHaveLength(0);
  });

  it("the outside order came after: it went into the box the Jersey QC order left open, which is then taken", async () => {
    const { call } = makeHub();
    const left = await call("POST", "/openboxes", { station: "st-station1", order: "278185", run: 1, boxes: [{ orders: ["278185", "278190"], by: "team", key: "Navy", label: "Navy", bin: "3", items: [{ order: "278185", number: "7", name: "SMITH", size: "A-L", team: "Navy" }] }] });
    const id = left.body.ids[0];
    const r = await call("POST", "/outside", { order: "278190", shipWith: ["278185"], boxes: [navy, { team: "Navy", sizes: [{ size: "A-XL", qty: 4 }], into: id }] });
    expect(r.body).toMatchObject({ ok: true, garments: 34, boxes: 2 });
    expect((await call("GET", "/openboxes?orders=278190")).body.boxes).toHaveLength(0);   // taken, not offered again
    const rec = (await call("GET", "/orders?q=278190")).body.orders[0];
    // The box it went into is its first (11 Dec 2026): numbered before its own boxes across the shipment.
    expect(rec.carried).toEqual([expect.objectContaining({ bin: "1", from: "278185" })]);
    const box2 = packBoxes(packFromRecord(rec)).find(b => b.bin === "1");
    expect(box2.count).toBe(5);   // its 4 and the SMITH the Jersey QC order left in it
    expect(box2.label).toMatch(/Navy/);
    // Another outside order cannot take the same box.
    expect((await call("POST", "/outside", { order: "278191", boxes: [{ team: "Navy", sizes: [{ size: "A-S", qty: 1 }], into: id }] })).status).toBe(409);
  });
});
// "Into Box 1 of 278190" filled the team in as "wolves" (the walkthrough of 10 Dec 2026): the box's key is in small letters.
describe("DELETE /api/hub/outside/:order (UAT, 14 Dec 2026)", () => {
  it("removes the record and the box it left open, so the shipment no longer counts them; refused once a station took a box", async () => {
    const { call } = makeHub();
    expect((await call("POST", "/outside", { order: "563252", shipWith: ["274529"], binBy: "size", boxes: [{ ...navy, open: true }] })).status).toBe(200);
    expect((await call("GET", "/openboxes?orders=274529")).body.boxes).toHaveLength(1);
    expect((await call("DELETE", "/outside/563252")).status).toBe(200);
    expect((await call("GET", "/openboxes?orders=274529")).body.boxes).toHaveLength(0);
    expect((await call("GET", "/orders?q=563252")).body.orders || []).toHaveLength(0);
    expect((await call("DELETE", "/outside/563252")).status).toBe(404);
    await call("POST", "/outside", { order: "563253", shipWith: ["274530"], binBy: "size", boxes: [{ ...navy, open: true }] });
    const box = (await call("GET", "/openboxes?orders=274530")).body.boxes[0];
    expect((await call("POST", `/openboxes/${box.id}/take`, { station: "st-station1", order: "274530" })).status).toBe(200);
    expect((await call("DELETE", "/outside/563253")).status).toBe(409);
  });
});

describe("poolBoxTeam", () => {
  it("takes the team as written on the box's garments, then its label, then the key", () => {
    expect(poolBoxTeam({ by: "team", key: "wolves", label: "Wolves", items: [{ team: "Wolves", size: "A-M" }] })).toBe("Wolves");
    expect(poolBoxTeam({ by: "team", key: "red wings", label: "Box 3", items: [{ team: "Red Wings" }] })).toBe("Red Wings");
    expect(poolBoxTeam({ by: "team", key: "wolves", label: "Wolves", items: [] })).toBe("Wolves");
    expect(poolBoxTeam({ by: "team", key: "wolves", label: "Wolves + Hawks" })).toBe("wolves");
  });
  it("is empty for a box not sorted by team, or no box", () => {
    expect(poolBoxTeam({ by: "size", key: "a-m", label: "A-M" })).toBe("");
    expect(poolBoxTeam(null)).toBe("");
  });
  it("gives the team a station's own left-open box was keyed by", () => {
    const key = fieldKey("team", "Wolves");
    expect(poolBoxTeam({ by: "team", key, label: "Wolves", items: [{ team: "Wolves" }] })).toBe("Wolves");
  });
});

// Three orders in one shipment, two packed by hand (the user, 11 Dec 2026): the second order closes Box 1 and 2 and leaves
// Box 3 open; the third goes into that box and adds two of its own. Printed, the shipment reads Box 1-3 for the second order
// (its Box 3 labelled where it is closed) and Box 3, 4, 5 for the third: the box it went into keeps its number.
describe("three orders of one shipment, two packed by hand", () => {
  it("the third order's own boxes go on from the second's", async () => {
    const { call, tick } = makeHub();
    const a = { sizes: [{ size: "A-L", qty: 2 }] };
    const r2 = await call("POST", "/outside", { order: "278003", shipWith: ["278100", "278004"], binBy: "size", boxes: [a, a, { ...a, open: true }] });
    expect(r2.body.open).toHaveLength(1);
    const pool = (await call("GET", "/openboxes?orders=278004")).body.boxes;
    expect(pool).toHaveLength(1);
    tick(60000);
    await call("POST", "/outside", { order: "278004", shipWith: ["278100", "278003"], binBy: "size", boxes: [{ ...a, into: pool[0].id }, a, a] });
    const recs = ["278003", "278004"].map(async n => (await call("GET", `/orders?q=${n}`)).body.orders.find(o => String(o.order) === n));
    const [rec2, rec3] = await Promise.all(recs);
    const { outsidePack } = await import("../shipwith.js");
    const { boxFaceJobs } = await import("../printjobs.js");
    const nums = rec => boxFaceJobs(outsidePack(rec, [rec2, rec3])).map(l => `${l.boxNo}/${l.boxes}`);
    expect(nums(rec2)).toEqual(["1/5", "2/5"]);            // its Box 3 went on with 278004
    expect(nums(rec3)).toEqual(["3/5", "4/5", "5/5"]);     // that box first, then its own
  });
});

// Several teams in one box (the user, 11 Dec 2026), and a box left open still offered to an order already finished.
describe("a box of several teams", () => {
  it("keeps each team's garments, is named and keyed by every team, and a finished order is still offered it", async () => {
    const o = cleanOutside({ order: "278805", shipWith: ["278804"], binBy: "team", boxes: [{ team: "", sizes: [{ size: "A-M", qty: 2, team: "PURP" }, { size: "A-M", qty: 1, team: "BK" }], open: true }] });
    expect(o.ok).toBe(true);
    const rec = outsideRecord(o, { at: 5 });
    expect(rec.rows.map(r => r.team)).toEqual(["PURP", "PURP", "BK"]);
    expect(rec.closedBins[0].label).toBe("PURP + BK");
    expect(rec.closedBins[0].keys).toEqual([fieldKey("team", "PURP"), fieldKey("team", "BK")]);
    const { boxFit, boxesOfRecord } = await import("../outside.js");
    expect(boxFit({ team: "", teams: ["PURP", "BK"], sizes: [{ size: "A-M", qty: 3 }] }, { binBy: "team", teams: ["PURP", "BK"], sizes: [] })).toMatchObject({ ok: true, words: "for PURP + BK" });
    expect(boxFit({ team: "", teams: ["PURP", "GOLD"], sizes: [{ size: "A-M", qty: 3 }] }, { binBy: "team", teams: ["PURP", "BK"], sizes: [] })).toMatchObject({ ok: true, own: true, keys: [] });   // a team that order lacks: a box of its own (15 Dec 2026)
    expect(boxesOfRecord(rec)[0]).toMatchObject({ team: "", teams: ["PURP", "BK"], split: { PURP: { "A-M": "2" }, BK: { "A-M": "1" } } });

    const { call } = makeHub();
    await call("POST", "/outside", { order: "278805", shipWith: ["278804"], binBy: "team", boxes: [{ sizes: [{ size: "A-M", qty: 2, team: "PURP" }, { size: "A-M", qty: 1, team: "BK" }], open: true }] });
    const r = await call("POST", "/stations/st-station1", { orderNumber: "278804", shipWith: ["278805"], finishedAt: 99, events: [], roster: [] });
    expect(r.body.waitingBoxes).toEqual([expect.objectContaining({ from: "278805", count: 3, manual: true })]);
  });
});
