// Self-test end to end: a station's session goes through the app's own report
// (hub.js snapshotOf) to the REAL hub (hub-plugin.js createHub, POST
// /stations/:id), and the hub's state is imported. What the database then
// says is what the station had: garments by status, the flag with its reason,
// category, spot and photo on disk, the closed box and what is in each box,
// the reads, and the run finished. A second report (the station re-sends
// everything every 5 s) adds only what is new.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../hub-plugin.js";
import { snapshotOf } from "../../src/lib/hub.js";
import { openDb } from "../client.js";
import { migrate } from "../migrate.js";
import { importHub } from "../import-hub.js";
import { purgePhotos } from "../photos.js";
import { reference } from "../reference.js";
import { stamp } from "./fixtures.js";

function makeHub(t0) {
  let t = t0;
  const hub = createHub({ file: path.join(os.tmpdir(), `jqc-db-hub-${Date.now().toString(36)}${Math.random().toString(36).slice(2)}.json`), now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
  return { call, tick: ms => { t += ms; }, state: () => hub.state(), close: () => hub.close?.() };
}

// A 1x1 jpeg.
const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

describe("a station's session, through the real hub, into the database", () => {
  it("arrives whole, and a re-sent report adds only what is new", async () => {
    const t0 = new Date(2026, 10, 30, 9, 0).getTime();
    const hub = makeHub(t0);
    const run = t0;
    const roster = [
      { _id: 0, number: "7", name: "SMITH", team: "Navy", size: "A-M", scanned: "pass" },
      { _id: 1, number: "9", name: "JONES", team: "Navy", size: "A-L", scanned: "pass" },
      { _id: 2, number: "12", name: "LEACH", team: "Red", size: "Y-L", scanned: "flag" },
      { _id: 3, number: "4", name: "LEE", team: "Red", size: "A-S", scanned: "manual" },
      { _id: 4, number: "21", name: "BROWN", team: "Red", size: "A-M", scanned: "missing" },
      { _id: 5, number: "30", name: "MARTIN", team: "Navy", size: "A-XL", scanned: false },
    ];
    const at = s => stamp(t0 + s * 1000);
    const m = r => ({ _id: r._id, number: r.number, name: r.name, team: r.team, size: r.size });
    const log = [
      { id: 101, timestamp: at(30), status: "pass", match: m(roster[0]), detected: { number: "7", name: "SMITH" }, operator: "Pat" },
      { id: 102, timestamp: at(75), status: "pass", match: m(roster[1]), detected: { number: "9", name: "JONES" }, operator: "Pat" },
      { id: 103, timestamp: at(130), status: "flagged", match: m(roster[2]), detected: { number: "12", name: "LEACH" }, reason: "Bad stitching", operator: "Pat",
        photo: PHOTO, garment: "hockey", spots: [{ side: "back", x: 0.4, y: 0.6 }] },
      { id: 104, timestamp: at(190), status: "manual", match: m(roster[3]), typed: { number: "4", name: "LEE" }, operator: "Pat" },
      { id: 105, timestamp: at(240), status: "missing", match: m(roster[4]), operator: "Pat" },
      { id: 106, timestamp: at(300), status: "flagged", match: { number: "88", name: "", size: "A-M", team: "", offRoster: true }, reason: "Not on the roster — #88 A-M", operator: "Pat" },
    ].reverse();   // the station's log is newest first
    const journal = [
      { id: 101, at: t0 + 28000, endedAt: t0 + 30000, detected: { number: "7", name: "SMITH" }, screen: "green", ended: "passed", became: m(roster[0]), rowId: 0 },
      { id: 107, at: t0 + 310000, endedAt: t0 + 312000, detected: { number: "3", name: "" }, screen: "list", ended: "retry", rowId: null },
    ];
    const binMap = { navy: "3", red: "2" };   // keyed as the app keys them (roster.js teamKey)
    const closedBins = [{ bin: "1", key: "navy", keys: ["navy"], label: "Navy", ids: [0], closedAt: t0 + 200000, box: "medium" }];
    const session = { operatorName: "Pat", role: "inspector", orderNumber: "264247", orderRun: run, notes: "", jerseyType: "echl", garment: "hockey", customer: "U11 Tigers",
      rosterFile: "264247.xlsx", roster, log, journal, lastConfirmed: null, binMap, closedBins, binSummary: [], idleSpells: [{ start: t0 + 400000, end: t0 + 600000, minutes: 3 }], awaySpells: [], finishedAt: null };
    hub.tick(320000);
    const first = await hub.call("POST", "/stations/st-station1", snapshotOf(session, { had: new Map() }));
    expect(first.status).toBe(200);

    const db = await openDb({ pglite: true });
    await migrate(db);
    const photos = fs.mkdtempSync(path.join(os.tmpdir(), "jqc-photos-"));
    const out = await importHub(db, hub.state(), { reference: reference(), photosDir: photos });
    expect(out).toMatchObject({ orders: 1, runs: 1, events: 6, reads: 2, flags: 2, orphans: 0 });

    const g = (await db.query("SELECT row_key, run_stamp::text AS run_stamp, on_roster, status, number FROM garment ORDER BY on_roster DESC, row_key")).rows;
    expect(g.filter(x => x.on_roster).map(x => [x.row_key, x.status])).toEqual([0, 1, 2, 3, 4, 5].map(i => `${run}|${i}`).map((k, i) => [k, ["pass", "pass", "flag", "manual", "missing", "open"][i]]));
    expect(g.every(x => x.run_stamp === String(run))).toBe(true);
    expect(g.filter(x => !x.on_roster).map(x => [x.status, x.number])).toEqual([["flag", "88"]]);
    const flag = (await db.query(`SELECT f.reason_id, f.category, f.route, s.side, s.x, p.path, p.bytes FROM flag f
      JOIN garment_event e ON e.id = f.event_id JOIN garment gm ON gm.id = e.garment_id
      LEFT JOIN flag_spot s ON s.flag_event_id = f.event_id LEFT JOIN photo_link l ON l.event_id = f.event_id LEFT JOIN photo p ON p.id = l.photo_id
      WHERE gm.row_key = '${run}|2'`)).rows[0];
    expect(flag).toMatchObject({ reason_id: "stitching", category: "Sewing", route: "Supervisor → stitcher", side: "back" });
    expect(flag.x).toBeCloseTo(0.4);
    expect(fs.existsSync(path.join(photos, flag.path))).toBe(true);
    const off = (await db.query("SELECT category FROM reporting.defects WHERE reason = 'Not on the roster'")).rows;
    expect(off).toEqual([{ category: "Order" }]);
    // Boxes: #7 in the closed box 1 (medium); #9 in Navy's open box 3; #4 (by hand) in Red's open box 2.
    const boxes = (await db.query(`SELECT b.box_no, b.size, b.closed_at IS NOT NULL AS closed, string_agg(g.number, ',' ORDER BY g.number) AS inside
      FROM box b LEFT JOIN box_item bi ON bi.box_id = b.id AND bi.out_at IS NULL LEFT JOIN garment g ON g.id = bi.garment_id GROUP BY b.id ORDER BY b.box_no`)).rows;
    expect(boxes).toEqual([{ box_no: "1", size: "medium", closed: true, inside: "7" }, { box_no: "2", size: null, closed: false, inside: "4" }, { box_no: "3", size: null, closed: false, inside: "9" }]);
    const reads = (await db.query("SELECT camera_read, ended FROM reporting.not_confirmed")).rows;
    expect(reads).toEqual([{ camera_read: "#3", ended: "retry" }]);
    const pace = (await db.query("SELECT passed::int, by_hand::int, flagged::int, off_roster::int, missing::int FROM reporting.productivity_run")).rows[0];
    expect(pace).toEqual({ passed: 2, by_hand: 1, flagged: 1, off_roster: 1, missing: 1 });
    expect((await db.query("SELECT kind, seconds::int AS seconds FROM attention_spell")).rows).toEqual([{ kind: "idle", seconds: 180 }]);

    // Five seconds later the station re-sends everything, with #30 passed and the order finished.
    roster[5].scanned = "pass";
    session.log = [{ id: 108, timestamp: at(330), status: "pass", match: m(roster[5]), operator: "Pat" }, ...log];
    session.finishedAt = t0 + 340000;
    hub.tick(30000);
    expect((await hub.call("POST", "/stations/st-station1", snapshotOf(session, { had: new Map() }))).status).toBe(200);
    const again = await importHub(db, hub.state(), { reference: reference(), photosDir: photos });
    expect(again).toMatchObject({ events: 7, reads: 2 });
    expect((await db.query("SELECT count(*)::int AS n FROM garment_event")).rows[0].n).toBe(7);
    expect((await db.query("SELECT state, finished_at IS NOT NULL AS f FROM run")).rows[0]).toEqual({ state: "finished", f: true });
    expect((await db.query(`SELECT status FROM garment WHERE row_key = '${run}|5'`)).rows[0].status).toBe("pass");
    expect((await db.query("SELECT count(*)::int AS n FROM photo")).rows[0].n).toBe(1);

    // Photos older than 30 days lose their file, not their row.
    const purged = await purgePhotos(db, photos, { now: new Date(t0 + 31 * 86400000) });
    expect(purged).toMatchObject({ purged: 1, days: 30 });
    expect(fs.existsSync(path.join(photos, flag.path))).toBe(false);
    expect((await db.query("SELECT purged_at IS NOT NULL AS p FROM photo")).rows[0].p).toBe(true);
    await db.close();
    hub.close();
  });
});
