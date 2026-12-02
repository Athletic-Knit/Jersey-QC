// Test round 4 (2 Dec 2026, an order parked on one station and finished on another, in the browser).
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { openDb } from "../client.js";
import { migrate } from "../migrate.js";
import { importHub } from "../import-hub.js";
import { reference } from "../reference.js";

const T0 = Date.UTC(2026, 11, 2, 15, 0);
const rows = n => Array.from({ length: n }, (_, i) => ({ _id: i + 1, number: String(i + 1), size: "L-M", _status: "open" }));
const rec = (station, { passed, finishedAt = null, lastSeen, bins = { "*": "1", __by: "all" } }) => {
  const r = rows(6).map(x => x._id <= passed ? { ...x, _status: "pass" } : x);
  return { station, order: "276796", run: T0, rows: r, bins, closedBins: [], finishedAt, lastSeen, firstSeen: T0,
    binSummary: [{ bin: "1", open: true, size: "medium", count: passed }] };
};
const hub = (extra = {}) => ({
  ledger: { "2026-12-02": { events: {}, orders: {
    "st-station2|276796|1": rec("st-station2", { passed: 3, lastSeen: T0 + 60000 }),
    "st-station3|276796|1": rec("st-station3", { passed: 5, lastSeen: T0 + 300000, finishedAt: T0 + 300000 }),
  } } },
  unfinished: { u1: { id: "u1", order: "276796", run: T0, station: "st-station2", closed: null } },
  ...extra,
});

describe("test round 4", () => {
  let db;
  beforeEach(async () => { db = await openDb({ pglite: true }); await migrate(db); });
  afterEach(async () => { await db.close(); });

  it("a run picked up on another station is handed over on the first, finished on the second", async () => {
    await importHub(db, hub(), { reference: reference() });
    const runs = (await db.query("SELECT station_id, state FROM run ORDER BY station_id")).rows;
    expect(runs).toEqual([{ station_id: "st-station2", state: "handed_over" }, { station_id: "st-station3", state: "finished" }]);
  });

  it("a parked run still on its station stays parked", async () => {
    const h = hub(); delete h.ledger["2026-12-02"].orders["st-station3|276796|1"];
    await importHub(db, h, { reference: reference() });
    expect((await db.query("SELECT state FROM run")).rows[0].state).toBe("parked");
  });

  it("Finish order closes the open box, unless it was left open for an order it ships with", async () => {
    await importHub(db, hub(), { reference: reference() });
    let box = (await db.query("SELECT size, closed_at FROM box")).rows[0];
    expect(box.size).toBe("medium");
    expect(new Date(box.closed_at).getTime()).toBe(T0 + 300000);

    const db2 = await openDb({ pglite: true }); await migrate(db2);
    await importHub(db2, hub({ openBoxes: { b1: { id: "b1", from: "276796", run: T0, bin: "1", station: "st-station3" } } }), { reference: reference() });
    box = (await db2.query("SELECT closed_at FROM box")).rows[0];
    expect(box.closed_at).toBeNull();
    await db2.close();
  });
});
