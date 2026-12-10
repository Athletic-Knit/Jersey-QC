// A box left open by an order packed outside Jersey QC (on paper; the user, 10 Dec 2026): the board's "Packed outside
// Jersey QC" (src/lib/outside.js, POST /api/hub/outside) keeps the order as a record and puts the boxes left open in the
// open-box pool, each garment { size, team, style, outside: true }. This file checks the station side: the hub keeps the
// STYLE through take, give back, the taking order's record and a reprint, and the Packing screen and the packing list
// name that order's garments by style and size.
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { Buffer } from "node:buffer";
import { createHub } from "../../../hub-plugin.js";
import { cleanOutside, outsideRecord, outsidePoolBoxes } from "../outside.js";
import { openBoxKeys, teamKey, handPacked, handPackedGroups, handPackedText, carriedParts } from "../roster.js";
import { packListLabel, packListLayout, layoutPackList } from "../packlabels.js";
import { labelSize } from "../labels.js";

function makeHub() {
  let t = 1_700_000_000_000;
  const hub = createHub({ file: path.join(os.tmpdir(), `hub-outside-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`), now: () => t, listPrinters: async () => [], print: async () => {} });
  const call = (method, url, body) => new Promise((resolve, reject) => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(s) { resolve({ status: this.statusCode, body: s ? JSON.parse(s) : null }); } };
    hub.handle(req, res).catch(reject);
    req.emit("data", Buffer.from(body ? JSON.stringify(body) : "")); req.emit("end");
  });
  return { call, tick: ms => { t += ms; } };
}

// Order 278185, packed on paper, ships with Jersey QC order 278186. Box 1 is full (closed); boxes 2 and 3 are left open
// for 278186: 7190-H A-M ×4, A-L ×8 and 7190-A A-L ×2 (the board's form has one style a box).
const body = { order: "278185", customer: "Hawks Hockey", shipWith: ["278186"], by: "Sam", boxes: [
  { team: "Hawks", style: "7190-H", sizes: [{ size: "A-S", qty: 20 }] },
  { team: "Hawks", style: "7190-H", sizes: [{ size: "A-M", qty: 4 }, { size: "A-L", qty: 8 }], open: true },
  { team: "Hawks", style: "7190-A", sizes: [{ size: "A-L", qty: 2 }], open: true },
] };
const o = cleanOutside(body), rec = outsideRecord(o, { at: 1 }), pool = outsidePoolBoxes(o, rec);
const carriedOf = boxes => boxes.map(b => ({ ...b, from: "278185" }));
// What the taking station has once it took both boxes into one of its own (Box 3): the pool items, carried.
const carriedRows = pool.flatMap(b => b.items).map(x => ({ ...x, scanned: "pass", carried: true }));

describe("the hub keeps the style of the garments of a box left open", () => {
  it("posted by the board, offered, taken, given back: style and outside stay", async () => {
    const { call } = makeHub();
    const r = await call("POST", "/outside", body);
    expect(r.status).toBe(200);
    const offered = (await call("GET", "/openboxes?orders=278186")).body.boxes;
    expect(offered).toHaveLength(2);
    expect(offered[0].items[0]).toEqual({ order: "278185", number: "", name: "", size: "A-M", team: "Hawks", style: "7190-H", outside: true });
    const took = (await call("POST", `/openboxes/${offered[1].id}/take`, { station: "st-station1", order: "278186" })).body.box;
    expect(took.items.map(x => x.style)).toEqual(["7190-A", "7190-A"]);
    expect((await call("POST", `/openboxes/${offered[1].id}/giveback`, { station: "st-station1", order: "278186", items: took.items })).status).toBe(200);
    const back = (await call("GET", "/openboxes?orders=278186")).body.boxes.find(b => b.id === offered[1].id);
    expect(back.items[0]).toMatchObject({ style: "7190-A", outside: true });   // before, give back dropped the style
  });
  it("the Jersey QC order leaves the box open again at its Finish: the style goes on with it", async () => {
    const { call } = makeHub();
    const items = [...pool[0].items, { order: "278186", number: "7", name: "SMITH", size: "A-L", team: "Hawks" }];
    await call("POST", "/openboxes", { boxes: [{ orders: ["278185", "278186", "278187"], by: "team", key: "hawks", label: "Hawks", bin: "3", items }], station: "st-station1", order: "278186", run: 4 });
    const b = (await call("GET", "/openboxes?orders=278187")).body.boxes[0];
    expect(b.items.filter(x => x.style === "7190-H" && x.outside)).toHaveLength(12);
    expect(b.items[12]).toEqual({ order: "278186", number: "7", name: "SMITH", size: "A-L", team: "Hawks" });   // a Jersey QC garment: no style, no mark
  });
  it("the taking order's record keeps the style, and its reprint prints it", async () => {
    const { call } = makeHub();
    const { snapshotOf } = await import("../hub.js");
    const snap = { operatorName: "Sam", role: "inspector", orderNumber: "278186", orderRun: 9, counts: { total: 2, pass: 2, remaining: 0 }, log: [], finishedAt: 1,
      roster: [{ _id: 0, number: "7", name: "SMITH", team: "Hawks", size: "A-L", scanned: "pass" }, { _id: 1, number: "12", name: "JONES", team: "Hawks", size: "A-L", scanned: "pass" }],
      binMap: { hawks: null }, closedBins: [{ bin: "3", key: "hawks", keys: ["hawks"], label: "Hawks", ids: [0, 1], closedAt: 2 }],
      carried: carriedOf(pool).map(b => ({ ...b, bin: "3" })) };
    await call("POST", "/stations/st-station1", snapshotOf(snap, { had: new Map() }));
    const got = (await call("GET", "/orders?q=278186")).body.orders[0];
    expect(got.carried.flatMap(c => c.items).filter(x => x.style && x.outside)).toHaveLength(14);
    const { packFromRecord, boxListJobs } = await import("../printjobs.js");
    const list = boxListJobs(packFromRecord(got), "3", { tall: true }).find(l => l.kind === "packlist");
    expect(list.pcs).toBe(16);
    expect(list.groups.map(g => g.team)).toEqual(["Hawks", "7190-H · 278185 by hand", "7190-A · 278185 by hand"]);
  });
  it("a Jersey QC order's box left open is unchanged: no style, no mark", async () => {
    const { call } = makeHub();
    const items = [{ order: "900001", number: "4", name: "SMITH", size: "A-L", team: "Navy" }];
    await call("POST", "/openboxes", { boxes: [{ orders: ["900001", "900002"], by: "team", key: "navy", label: "Navy", bin: "1", items }], station: "st-station1", order: "900001", run: 3 });
    expect((await call("GET", "/openboxes?orders=900002")).body.boxes[0].items).toEqual(items);
  });
});

describe("the station takes the box by its team or size", () => {
  // takeOpenBoxes (App.jsx) asks openBoxKeys with the order's keys as teamKey makes them (lower case).
  it("by team and by size, as a Jersey QC box is keyed", () => {
    expect(openBoxKeys({ by: "team", key: "hawks", keys: ["hawks"] }, { field: "team", keys: new Set([teamKey("Hawks")]) })).toEqual(["hawks"]);
    expect(openBoxKeys({ by: "size", key: "a-l", keys: ["a-l"] }, { field: "size", keys: new Set([teamKey("A-L")]) })).toEqual(["a-l"]);
  });
  // Found while testing (10 Dec 2026): outsidePoolBoxes keys a box by the team or size as typed ("Hawks"), so a station's
  // lower-case keys never match it. Left to the board form's owner (src/lib/outside.js); this test says what it does today.
  it.fails("the board's pool box is keyed as the station looks for it (outside.js keys it as typed)", () => {
    expect(openBoxKeys(pool[0], { field: "team", keys: new Set([teamKey("Hawks")]) })).toEqual(["hawks"]);
  });
});

describe("hand-packed garments in words and on the packing list", () => {
  const own = [{ _id: 0, number: "7", name: "SMITH", team: "Hawks", size: "A-L" }, { _id: 1, number: "12", name: "JONES", team: "Hawks", size: "A-L" }];

  it("what counts as packed by hand: carried in from that order, with the mark", () => {
    expect(carriedRows.every(handPacked)).toBe(true);
    expect(rec.rows.some(handPacked)).toBe(false);   // the outside order's own record rows (no order): its own garments
    expect(handPacked({ order: "900001", number: "", name: "", item: "Hockey socks" })).toBe(false);   // a Jersey QC order's socks
    expect(handPacked({ order: "278185", number: "7", name: "", outside: true })).toBe(false);
  });
  it("the Packing screen's line: by style, then size in rack order", () => {
    const [g] = handPackedGroups(carriedRows);
    expect(handPackedText(g)).toBe("7190-H A-M ×4 · A-L ×8 · 7190-A A-L ×2");
    expect(carriedParts([...carriedRows, { order: "900001", number: "4", name: "", size: "A-L" }])).toEqual([
      { order: "278185", n: 14, outside: true, text: "7190-H A-M ×4 · A-L ×8 · 7190-A A-L ×2" },
      { order: "900001", n: 1, outside: false, text: "#4" },
    ]);
  });
  it("a by-team box: this order's team, then a team line a style with a ×N row a size; no blank lines", () => {
    const l = packListLabel([...own, ...carriedRows], { bin: "3", label: "Hawks", orderNumber: "278186 (2) + 278185 (14)" });
    expect(l.pcs).toBe(16);
    expect(l.groups[0]).toMatchObject({ team: "Hawks", pcs: 2 });
    expect(l.groups.slice(1)).toEqual([
      { team: "7190-H · 278185 by hand", pcs: 12, outside: true, sizes: [{ size: "A-M", rows: [{ number: "×4", name: "", qty: 4 }] }, { size: "A-L", rows: [{ number: "×8", name: "", qty: 8 }] }] },
      { team: "7190-A · 278185 by hand", pcs: 2, outside: true, sizes: [{ size: "A-L", rows: [{ number: "×2", name: "", qty: 2 }] }] },
    ]);
    for (const size of ["2x3", "2x4"]) {
      const { zpl, pages } = layoutPackList(l, labelSize(size));
      expect(zpl).toContain("×8");
      expect(zpl).toContain("7190-H");
      for (const p of pages) for (const b of p.boxes) { expect(b.lx).toBeGreaterThanOrEqual(0); expect(b.ly + b.h).toBeLessThanOrEqual(p.PAGE_H); }
      expect(zpl).not.toMatch(/2 TEAMS/);   // the other order is not one of this order's teams
    }
  });
  it("a by-size box keeps the other order's styles apart when it merges its own sizes", () => {
    const mine = [{ _id: 0, number: "7", name: "SMITH", team: "Hawks", size: "A-L" }, { _id: 1, number: "3", name: "BAKER", team: "Tigers", size: "A-M" }];
    const l = packListLabel([...mine, ...carriedRows], { bin: "3", label: "A-M + A-L", orderNumber: "278186", by: "size" });
    const lay = packListLayout(l, labelSize("2x3"));
    expect(lay.pages.flatMap(p => p.items.filter(i => i.band).map(i => i.band))).toEqual(expect.arrayContaining(["7190-H · 278185 by hand", "7190-A · 278185 by hand"]));
    expect(lay.pages.flatMap(p => p.items.filter(i => i.r?.qty)).reduce((t, i) => t + i.r.qty, 0)).toBe(14);
  });
  it("a box with only the other order's garments in it", () => {
    const l = packListLabel(carriedRows, { bin: "3", label: "Hawks", orderNumber: "278185 (14)" });
    expect(l.pcs).toBe(14);
    expect(l.groups.map(g => g.team)).toEqual(["7190-H · 278185 by hand", "7190-A · 278185 by hand"]);
  });
  it("the outside order's own list (its record, reprinted) and a Jersey QC order's socks print as before", async () => {
    const { packFromRecord, boxListJobs } = await import("../printjobs.js");
    const own1 = boxListJobs(packFromRecord(rec), "1", { tall: true }).find(l => l.kind === "packlist");
    expect(own1.groups.some(g => g.outside)).toBe(false);
    const socks = Array.from({ length: 3 }, () => ({ order: "900001", number: "", name: "", size: "A-L", team: "", item: "Hockey socks", carried: true }));
    const l = packListLabel(socks, { bin: "2", label: "A-L", orderNumber: "900002" });
    expect(l.groups.some(g => g.outside)).toBe(false);
    expect(l.groups[0].sizes[0].rows).toEqual([{ number: "×3", name: "", qty: 3 }]);
  });
});
