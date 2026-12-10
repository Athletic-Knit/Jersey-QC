// A box left open by an order packed outside Jersey QC (on paper; the user, 10 Dec 2026): the packer knows only how many
// of each size went in, and the order form gives the style. The box is posted to the hub's open-box pool like a box a
// Jersey QC order left open (manual: true), the next Jersey QC order takes it, and its packing list, Packing screen and
// outside label name the other order's garments by style and size.
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { Buffer } from "node:buffer";
import { createHub, manualBox } from "../../../hub-plugin.js";
import { openBoxKeys, teamKey, handPacked, handPackedGroups, handPackedText, carriedParts } from "../roster.js";
import { packListLabel, packListLayout, layoutPackList } from "../packlabels.js";
import { labelSize } from "../labels.js";
import { shipWithInfo, shipBoxTotal, shipPlace, shipWithWords, shipWaitLines } from "../shipwith.js";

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

// Box 3 of order 278185, packed by hand for team Hawks: 7190-H A-M ×4, A-L ×8; 7190-A A-L ×2.
const handItems = (team = "Hawks") => [
  ...Array.from({ length: 4 }, () => ({ order: "278185", number: "", name: "", size: "A-M", team, style: "7190-H" })),
  ...Array.from({ length: 8 }, () => ({ order: "278185", number: "", name: "", size: "A-L", team, style: "7190-H" })),
  ...Array.from({ length: 2 }, () => ({ order: "278185", number: "", name: "", size: "A-L", team, style: "7190-A" })),
];
const handBox = (extra = {}) => ({ orders: ["278185", "278186"], from: "278185", by: "team", key: "hawks", keys: ["hawks"], label: "Hawks", bin: "3", manual: true, boxesTotal: 3, items: handItems(), ...extra });

describe("the hub keeps the style of a box's garments, and marks a box packed by hand", () => {
  it("left open, taken, reported on the order's record and printed again from it: the style stays", async () => {
    const { call } = makeHub();
    const { ids } = (await call("POST", "/openboxes", { boxes: [handBox()], station: "board", order: "278185", run: 0 })).body;
    const offered = (await call("GET", "/openboxes?orders=278186")).body.boxes[0];
    expect(offered).toMatchObject({ bin: "3", from: "278185", manual: true, boxesTotal: 3, key: "hawks" });
    expect(offered.items).toHaveLength(14);
    expect(offered.items[0]).toEqual({ order: "278185", number: "", name: "", size: "A-M", team: "Hawks", style: "7190-H", manual: true });
    const took = (await call("POST", `/openboxes/${ids[0]}/take`, { station: "st-station1", order: "278186" })).body.box;
    expect(took.items.map(x => x.style)).toEqual([...Array(12).fill("7190-H"), "7190-A", "7190-A"]);
    // The station that took it reports it; the order's record keeps it for a reprint.
    const carried = [{ ...took, keys: ["hawks"] }];
    const snap = { operatorName: "Sam", role: "inspector", orderNumber: "278186", orderRun: 9, counts: { total: 2, pass: 2, remaining: 0 }, log: [], finishedAt: 1,
      roster: [{ _id: 0, number: "7", name: "SMITH", team: "Hawks", size: "A-L", scanned: "pass" }, { _id: 1, number: "12", name: "JONES", team: "Hawks", size: "A-L", scanned: "pass" }],
      binMap: { hawks: null }, closedBins: [{ bin: "3", key: "hawks", keys: ["hawks"], label: "Hawks", ids: [0, 1], closedAt: 2 }], carried };
    const { snapshotOf } = await import("../hub.js");
    await call("POST", "/stations/st-station1", snapshotOf(snap, { had: new Map() }));   // as a station reports
    const rec = (await call("GET", "/orders?q=278186")).body.orders[0];
    expect(rec.carried[0]).toMatchObject({ bin: "3", from: "278185", manual: true, boxesTotal: 3 });
    expect(rec.carried[0].items[13]).toMatchObject({ style: "7190-A", manual: true });
    const { packFromRecord, boxListJobs } = await import("../printjobs.js");
    const list = boxListJobs(packFromRecord(rec), "3", { tall: true }).find(l => l.kind === "packlist");
    expect(list.pcs).toBe(16);
    expect(list.groups.map(g => g.team)).toEqual(["Hawks", "7190-H · 278185 by hand", "7190-A · 278185 by hand"]);
  });
  it("a style is cut to 60 letters; a box not marked manual keeps no manual mark", () => {
    expect(manualBox({ manual: true, boxesTotal: 4 })).toEqual({ manual: true, boxesTotal: 4 });
    expect(manualBox({ manual: true, boxesTotal: 0 })).toEqual({ manual: true });
    expect(manualBox({ boxesTotal: 4 })).toEqual({});
  });
  it("a Jersey QC order's box left open is unchanged: no style, no manual", async () => {
    const { call } = makeHub();
    const items = [{ order: "900001", number: "4", name: "SMITH", size: "A-L", team: "Navy" }];
    await call("POST", "/openboxes", { boxes: [{ orders: ["900001", "900002"], by: "team", key: "navy", label: "Navy", bin: "1", items }], station: "st-station1", order: "900001", run: 3 });
    const b = (await call("GET", "/openboxes?orders=900002")).body.boxes[0];
    expect(b.items).toEqual(items);
    expect(b).not.toHaveProperty("manual");
  });
});

describe("the next Jersey QC order takes a box packed by hand", () => {
  it("by team: its key is the team", () => {
    const keys = new Set(["hawks", "tigers"]);
    expect(openBoxKeys(handBox(), { field: "team", keys })).toEqual(["hawks"]);
    expect(openBoxKeys(handBox({ key: teamKey("Bears"), keys: ["bears"] }), { field: "team", keys })).toBeNull();   // a team this order does not have
  });
  it("by size: its key is the size", () => {
    const box = handBox({ by: "size", key: teamKey("A-L"), keys: ["a-l"], label: "A-L" });
    expect(openBoxKeys(box, { field: "size", keys: new Set(["a-m", "a-l"]) })).toEqual(["a-l"]);
    expect(openBoxKeys(box, { field: "team", keys: new Set(["hawks"]) })).toBeNull();   // sorted another way: not this order's box
  });
});

describe("hand-packed garments in words and on the packing list", () => {
  const own = [{ _id: 0, number: "7", name: "SMITH", team: "Hawks", size: "A-L" }, { _id: 1, number: "12", name: "JONES", team: "Hawks", size: "A-L" }];
  const carried = handItems().map(x => ({ ...x, manual: true, carried: true, scanned: "pass" }));

  it("what counts as packed by hand", () => {
    expect(handPacked({ number: "", name: "", manual: true })).toBe(true);
    expect(handPacked({ number: "", name: "", style: "7190-H", order: "278185" }, "278186")).toBe(true);   // before the hub stamped them
    expect(handPacked({ number: "", name: "", style: "7190-H", order: "278186" }, "278186")).toBe(false);   // this order's own
    expect(handPacked({ number: "", name: "", item: "Hockey socks", order: "900001" }, "900002")).toBe(false);   // a Jersey QC order's socks
    expect(handPacked({ number: "7", name: "", manual: true })).toBe(false);
  });
  it("the Packing screen's line: by style, then size in rack order", () => {
    const [g] = handPackedGroups(carried);
    expect(handPackedText(g)).toBe("7190-H A-M ×4 · A-L ×8 · 7190-A A-L ×2");
    const parts = carriedParts([...carried, { order: "900001", number: "4", name: "", size: "A-L" }], "278186");
    expect(parts).toEqual([
      { order: "278185", n: 14, manual: true, text: "7190-H A-M ×4 · A-L ×8 · 7190-A A-L ×2" },
      { order: "900001", n: 1, manual: false, text: "#4" },
    ]);
  });
  it("a by-team box: this order's team, then a team line a style with a ×N row a size; no blank lines", () => {
    const l = packListLabel([...own, ...carried], { bin: "3", label: "Hawks", orderNumber: "278186 (2) + 278185 (14)", me: "278186" });
    expect(l.pcs).toBe(16);
    expect(l.groups).toEqual([
      { team: "Hawks", pcs: 2, sizes: [{ size: "A-L", rows: [{ number: "12", name: "JONES" }, { number: "7", name: "SMITH" }] }] },
      { team: "7190-H · 278185 by hand", pcs: 12, outside: true, sizes: [{ size: "A-M", rows: [{ number: "×4", name: "", qty: 4 }] }, { size: "A-L", rows: [{ number: "×8", name: "", qty: 8 }] }] },
      { team: "7190-A · 278185 by hand", pcs: 2, outside: true, sizes: [{ size: "A-L", rows: [{ number: "×2", name: "", qty: 2 }] }] },
    ].map(g => (g.outside ? g : { ...g, sizes: g.sizes.map(s => ({ ...s, rows: [...s.rows].sort((a, b) => Number(a.number) - Number(b.number)) })) })));
    for (const size of ["2x3", "2x4"]) {
      const { zpl, pages } = layoutPackList(l, labelSize(size));
      expect(zpl).toContain("×8");
      expect(zpl).toContain("7190-H");
      const boxes = pages.flatMap(p => p.boxes.map(b => ({ ...b, W: p.PAGE_W, H: p.PAGE_H })));
      for (const b of boxes) { expect(b.lx).toBeGreaterThanOrEqual(0); expect(b.ly + b.h).toBeLessThanOrEqual(b.H); }
      expect(zpl).not.toMatch(/2 TEAMS/);   // the other order is not one of this order's teams
    }
  });
  it("a by-size box keeps the other order's styles apart when it merges its own sizes", () => {
    const mine = [{ _id: 0, number: "7", name: "SMITH", team: "Hawks", size: "A-L" }, { _id: 1, number: "3", name: "BAKER", team: "Tigers", size: "A-M" }];
    const l = packListLabel([...mine, ...carried], { bin: "3", label: "A-M + A-L", orderNumber: "278186", by: "size", me: "278186" });
    expect(l.groups.filter(g => g.outside).map(g => g.team)).toEqual(["7190-H · 278185 by hand", "7190-A · 278185 by hand"]);
    const lay = packListLayout(l, labelSize("2x3"));
    const bands = lay.pages.flatMap(p => p.items.filter(i => i.band).map(i => i.band));
    expect(bands).toEqual(expect.arrayContaining(["7190-H · 278185 by hand", "7190-A · 278185 by hand"]));
    const qty = lay.pages.flatMap(p => p.items.filter(i => i.r?.qty)).reduce((t, i) => t + i.r.qty, 0);
    expect(qty).toBe(14);
  });
  it("a box with only the other order's garments in it", () => {
    const l = packListLabel(carried, { bin: "3", label: "Hawks", orderNumber: "278185 (14)", me: "278186" });
    expect(l.pcs).toBe(14);
    expect(l.groups.map(g => g.team)).toEqual(["7190-H · 278185 by hand", "7190-A · 278185 by hand"]);
  });
  it("a Jersey QC order's socks carried in print as before", () => {
    const socks = Array.from({ length: 3 }, () => ({ order: "900001", number: "", name: "", size: "A-L", team: "", item: "Hockey socks", carried: true }));
    const l = packListLabel(socks, { bin: "2", label: "A-L", orderNumber: "900002", me: "900002" });
    expect(l.groups.some(g => g.outside)).toBe(false);
    expect(l.groups[0].sizes[0].rows).toEqual([{ number: "×3", name: "", qty: 3 }]);
  });
});

describe("Box X of Y counts the boxes of an order packed outside Jersey QC", () => {
  const carried = [handBox()];   // the station's carried box (Box 3 of that order's 3)
  it("its info, words and nothing still to come from it", () => {
    const info = shipWithInfo("278185", { records: [], rosters: [], manual: carried });
    expect(info).toMatchObject({ order: "278185", inJqc: false, outside: true, state: "done", boxes: 3, packed: 14 });
    expect(shipWithWords(info)).toBe("packed outside Jersey QC · 3 boxes");
    expect(shipWaitLines([info], [])).toEqual([]);
    expect(shipWithInfo("278185").state).toBe("none");   // without the box: not in Jersey QC, as before
    expect(shipWithInfo("278185", { manual: [{ ...handBox(), boxesTotal: undefined }] }).boxes).toBe(1);   // no total said: the boxes seen
  });
  it("the shipment: this order's 2 boxes (one of them the carried Box 3) and the outside order's other 2", () => {
    const info = shipWithInfo("278185", { manual: carried });
    expect(shipBoxTotal(2, [info], carried)).toBe(4);
    expect(shipPlace([info], carried)).toEqual({ before: 2, others: 2 });
  });
  it("the outside label of this order's one box (the carried Box 3) reads Box 3 of 3 and names both orders", async () => {
    const { boxFaceLabel, packBoxes } = await import("../printjobs.js");
    const roster = [{ _id: 0, number: "7", name: "SMITH", team: "Hawks", size: "A-L", scanned: "pass", into: "3" }];
    const pack = { orderNumber: "278186", roster, binMap: { hawks: "3", __boxes: ["3"] }, closedBins: [], finished: true, final: true, ship: shipPlace([shipWithInfo("278185", { manual: carried })], carried),
      carried: carried.map(c => ({ ...c, items: c.items.map(x => ({ ...x, manual: true })) })) };
    const boxes = packBoxes(pack), b = boxes.find(x => x.bin === "3");
    const face = boxFaceLabel(pack, b, boxes);
    expect(face).toMatchObject({ orderNumber: "278186", withOrders: ["278185"], boxNo: 3, boxes: 3 });
  });
});

describe("building the box (the board's form and the station's entry share it)", async () => {
  const { stylesOfLookup, outsideBoxItems, outsideBoxBody, outsideBoxProblem } = await import("../outsidebox.js");
  it("the styles of the order form, from Paragon's garments, else the website roster", () => {
    const paragon = { garments: [{ style: "7190-H", size: "Adult L", qty: 10 }, { style: "7190-H", size: "Adult M", qty: 4 }, { style: "7190-A", size: "A-L", qty: 2 }, { style: "", size: "A-S", qty: 1 }] };
    expect(stylesOfLookup(paragon)).toEqual([{ style: "7190-H", sizes: [{ size: "A-M", qty: 4 }, { size: "A-L", qty: 10 }] }, { style: "7190-A", sizes: [{ size: "A-L", qty: 2 }] }]);
    const web = { garments: [], roster: [{ style: "ZH101", size: "Y-L" }, { style: "ZH101", size: "Y-L" }, { style: "ZH101", size: "A-S" }] };
    expect(stylesOfLookup(web)).toEqual([{ style: "ZH101", sizes: [{ size: "Y-L", qty: 2 }, { size: "A-S", qty: 1 }] }]);
    expect(stylesOfLookup({ found: false })).toEqual([]);
  });
  it("counts become one garment each, with the style", () => {
    const items = outsideBoxItems("278185", [{ style: "7190-H", size: "A-L", n: 2 }, { style: "", size: "A-M", n: 1 }, { style: "X", size: "A-S", n: 0 }], "Hawks");
    expect(items).toEqual([
      { order: "278185", number: "", name: "", size: "A-L", team: "Hawks", style: "7190-H" },
      { order: "278185", number: "", name: "", size: "A-L", team: "Hawks", style: "7190-H" },
      { order: "278185", number: "", name: "", size: "A-M", team: "Hawks" },
    ]);
    expect(outsideBoxItems("1", [{ size: "A-L", n: 9999 }])).toHaveLength(500);
  });
  it("the hub's body, by team, by size and not sorted; the hub takes it and the next order's box keys match", async () => {
    const lines = [{ style: "7190-H", size: "A-L", n: 8 }];
    const team = outsideBoxBody({ outside: "278185", jqc: "278186", bin: "3", by: "team", group: "Hawks", lines, boxesTotal: 3 });
    expect(team).toMatchObject({ station: "board", order: "278185", run: 0, boxes: [{ orders: ["278185", "278186"], from: "278185", by: "team", key: "hawks", keys: ["hawks"], label: "Hawks", bin: "3", manual: true, boxesTotal: 3 }] });
    expect(openBoxKeys(team.boxes[0], { field: "team", keys: new Set(["hawks"]) })).toEqual(["hawks"]);
    const size = outsideBoxBody({ outside: "278185", jqc: "278186", bin: "3", by: "size", group: "A-L", lines });
    expect(size.boxes[0]).toMatchObject({ by: "size", key: "a-l", label: "A-L" });
    expect(size.boxes[0].items[0].team).toBe("");
    expect(openBoxKeys(size.boxes[0], { field: "size", keys: new Set(["a-l"]) })).toEqual(["a-l"]);
    const all = outsideBoxBody({ outside: "278185", jqc: "278186", bin: "3", by: "all", lines });
    expect(all.boxes[0]).toMatchObject({ by: "all", key: "*", label: "Box 3" });
    expect(openBoxKeys(all.boxes[0], { field: "all", keys: new Set(["*"]) })).toEqual(["*"]);
    const { call } = makeHub();
    expect((await call("POST", "/openboxes", team)).status).toBe(200);
    const got = (await call("GET", "/openboxes?orders=278186")).body.boxes[0];
    expect(got).toMatchObject({ manual: true, boxesTotal: 3, from: "278185" });
    expect(got.items).toHaveLength(8);
    expect(got.items[0]).toMatchObject({ style: "7190-H", manual: true });
  });
  it("what stops it", () => {
    const ok = { outside: "278185", jqc: "278186", bin: "3", by: "team", group: "Hawks", lines: [{ size: "A-L", n: 1 }] };
    expect(outsideBoxProblem(ok)).toBe("");
    expect(outsideBoxProblem({ ...ok, outside: "" })).toMatch(/order number/);
    expect(outsideBoxProblem({ ...ok, jqc: "278185" })).toMatch(/another order/);
    expect(outsideBoxProblem({ ...ok, bin: "" })).toMatch(/number written/);
    expect(outsideBoxProblem({ ...ok, group: "" })).toMatch(/team/);
    expect(outsideBoxProblem({ ...ok, by: "all", group: "" })).toBe("");
    expect(outsideBoxProblem({ ...ok, lines: [] })).toMatch(/size and how many/);
  });
});
