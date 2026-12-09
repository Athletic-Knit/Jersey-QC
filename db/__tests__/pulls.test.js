// The server's own pulls (the co-op, 9 Dec 2026): Paragon first, by the road .env.local picks (off, a dump file,
// BigQuery through a stand-in client: the real one was not reachable), then the website's rosters of the open orders,
// with the website's order details kept (migration 008). The shapes are the guide's and pull.sql's; the names made up.
import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDb } from "../client.js";
import { migrate } from "../migrate.js";
import { createPulls, openOrdersForWebsite, pullSettings } from "../pulls.js";
import { paragonConfig, paragonSql, paragonSince, plainRow, queryBigQuery, PARAGON_OVERLAP_MIN } from "../paragon/source.js";

const header = (number, over = {}) => ({ number, order_id: 118204, order_status: "issued", otype: "Custom", customer: "SIL4B", customer_name: "Silverstar Sports Inc",
  created: "2026-12-01", due: "2026-12-20", rush: false, modified: "2026-12-08 10:00", magento_id: "195350", team: "Hawks U15", notepad: "Ship with 278301", salesrep: "Rep", csr: "Kim", ...over });
const line = (id, over = {}) => ({ lines_id: id, item_name: "H850-A-L", style: "H850", color: "", ms: "H850", pt: "C&S Jer", gender: "M", scale: "Adult", size: "L", qty: 2, ...over });
const dump = () => [{ ...header("278300"), ...line(1) }, { ...header("278300"), ...line(2, { size: "M", item_name: "H850-A-M" }) }];

const player = (id, number, name, size) => ({ id, name, number, _team_name: "HAWKS", size_group: "adult_sizes", size_group_label: "Adult", size, size_label: size });
const apiOrder = (num, players = [player("1", "17", "MARTIN", "M"), player("2", "9", "JONES", "L")], over = {}) => ({ order_id: 1, increment_id: "000503393", paragon_number: num,
  account_no: "SIL4B", account_name: "Silverstar Sports Inc", team_name_reference: "Hawks U15",
  items: [{ item_id: 1, sku: "H850", qty_ordered: players.length, paragon_number: num,
    roster: { id: "9725", name: "Hawks U15", rush: 1, order_form_due_date: "2026-12-18", decoration_departments: ["Tackle Twill"], ship_to: "Hawks Hockey Club",
      product_info: [{ sku: "H850", fabrics: [{ fabric: "Body", colour_name: "Royal", colour_code: "#1D4F91" }] }], players } }], ...over });
// The website: the orders it has, by Paragon number; anything else is "No order found."
const website = (orders, asked = []) => async url => {
  const n = new URL(url).searchParams.get("paragonNumber"); asked.push(n);
  return orders[n] ? { ok: true, status: 200, json: async () => [{ orders: [orders[n]] }] } : { ok: false, status: 404, json: async () => ({ message: "No order found." }) };
};

let db;
beforeEach(async () => { db = await openDb({ pglite: true }); await migrate(db); });
const order = async n => (await db.query("SELECT * FROM orders WHERE order_number = $1", [n])).rows[0];
const lastLog = async src => (await db.query("SELECT * FROM sync_log WHERE source = $1 ORDER BY id DESC LIMIT 1", [src])).rows[0];

describe("the settings", () => {
  it("Paragon is off until PARAGON_SOURCE says otherwise; each road says what it still needs", () => {
    expect(paragonConfig({})).toMatchObject({ mode: "off", ready: false });
    expect(paragonConfig({ PARAGON_SOURCE: "file" })).toMatchObject({ ready: false, why: expect.stringMatching(/PARAGON_FILE/) });
    expect(paragonConfig({ PARAGON_SOURCE: "bigquery" })).toMatchObject({ ready: false, why: expect.stringMatching(/PARAGON_BQ_PROJECT/) });
    expect(paragonConfig({ PARAGON_SOURCE: "BigQuery", PARAGON_BQ_PROJECT: "ak-erp-bq-import" })).toMatchObject({ mode: "bigquery", ready: true });
    expect(paragonConfig({ PARAGON_SOURCE: "api" })).toMatchObject({ ready: false, why: expect.stringMatching(/must be off, file, bigquery/) });
    expect(pullSettings({})).toMatchObject({ minutes: 15, websiteMax: 25, websiteDays: 21, token: "" });
    expect(pullSettings({ JQC_PULL_MINUTES: "0", JQC_WEBSITE_PULL_MAX: "5" })).toMatchObject({ minutes: 0, websiteMax: 5 });
  });
  it("pull.sql's two 14-day bounds become @since; the window reaches 30 minutes back past the last good pull", () => {
    const sql = paragonSql({ since: "2026-12-09T12:00:00.000Z" });
    expect(sql.match(/@since/g)).toHaveLength(2);
    expect(sql).not.toMatch(/INTERVAL 14 DAY/);
    expect(paragonSql()).toMatch(/INTERVAL 14 DAY/);   // by hand: as written
    expect(() => paragonSql({ since: "x", sql: "SELECT 1" })).toThrow(/14-day window twice/);
    expect(paragonSince("2026-12-09T12:00:00.000Z")).toBe(new Date(Date.parse("2026-12-09T12:00:00.000Z") - PARAGON_OVERLAP_MIN * 60000).toISOString());
    expect(paragonSince(null, new Date("2026-12-09T12:00:00.000Z"))).toBe("2026-11-25T12:00:00.000Z");
    expect(plainRow({ due: { value: "2026-12-20" }, qty: 2, notepad: null })).toEqual({ due: "2026-12-20", qty: 2, notepad: null });
  });
});

describe("the Paragon pull", () => {
  it("off: nothing is asked and nothing logged", async () => {
    const out = await createPulls({ db, env: {} }).pullParagon();
    expect(out).toMatchObject({ ok: null, skipped: expect.stringMatching(/off/) });
    expect(await lastLog("paragon")).toBeUndefined();
  });
  it("a dump file: its orders come in through the importer, the log says from where", async () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "jqc-pull-")), "paragon.json");
    fs.writeFileSync(f, JSON.stringify(dump()));
    const out = await createPulls({ db, env: { PARAGON_SOURCE: "file", PARAGON_FILE: f } }).pullParagon();
    expect(out).toMatchObject({ ok: true, rows: 2, orders: 1, added: 1 });
    expect(await order("278300")).toMatchObject({ source: "paragon", customer_name: "Silverstar Sports Inc", order_type: "Custom" });
    expect((await lastLog("paragon")).message).toMatch(/2 rows from .*paragon\.json/);
  });
  it("BigQuery: pull.sql with @since, the 1 GB cap and the label; BigQuery's value objects made plain", async () => {
    const asked = [];
    const client = { query: async opts => { asked.push(opts); return [dump().map(r => ({ ...r, due: { value: r.due } }))]; } };
    const now = () => new Date("2026-12-09T15:00:00.000Z");
    const pulls = createPulls({ db, env: { PARAGON_SOURCE: "bigquery", PARAGON_BQ_PROJECT: "ak-erp-bq-import" }, bigQuery: client, now });
    expect(await pulls.pullParagon()).toMatchObject({ ok: true, rows: 2, added: 1, since: "2026-11-25T15:00:00.000Z" });
    expect(asked[0]).toMatchObject({ useLegacySql: false, maximumBytesBilled: "1000000000", labels: { app: "jersey-qc" }, location: "US" });
    expect(asked[0].query.match(/@since/g)).toHaveLength(2);
    expect(asked[0].params.since.toISOString()).toBe("2026-11-25T15:00:00.000Z");
    expect(String((await order("278300")).due_date)).toMatch(/2026-12-20|Dec 20 2026/);
    // The next pull starts 30 minutes before this one began (the importer logged it as good).
    await pulls.pullParagon();
    const good = (await db.query("SELECT max(started_at) AS t FROM sync_log WHERE source = 'paragon' AND ok")).rows[0].t;
    expect(asked[1].params.since.getTime()).toBe(new Date(good).getTime() - 30 * 60000);
  });
  it("a failed pull is logged as failed and changes nothing; without the client installed it says what to install", async () => {
    const client = { query: async () => { throw new Error("Access Denied: BigQuery: User does not have permission"); } };
    const out = await createPulls({ db, env: { PARAGON_SOURCE: "bigquery", PARAGON_BQ_PROJECT: "p" }, bigQuery: client }).pullParagon();
    expect(out).toMatchObject({ ok: false, error: expect.stringMatching(/Access Denied/) });
    expect(await lastLog("paragon")).toMatchObject({ ok: false });
    expect((await db.query("SELECT count(*)::int AS n FROM orders")).rows[0].n).toBe(0);
    await expect(queryBigQuery({ env: { PARAGON_BQ_PROJECT: "p" }, sql: "SELECT 1" })).rejects.toThrow(/npm install @google-cloud\/bigquery/);
  });
  it("a pull that reaches pull.sql's limit is refused", async () => {
    const many = { length: 500000 };
    const client = { query: async () => [Array.from(many, () => ({}))] };
    const out = await createPulls({ db, env: { PARAGON_SOURCE: "bigquery", PARAGON_BQ_PROJECT: "p" }, bigQuery: client }).pullParagon();
    expect(out).toMatchObject({ ok: false, error: expect.stringMatching(/reached its limit/) });
  });
});

describe("the website pull", () => {
  it("the open orders' rosters and details come in; the details fill only what Paragon has not given", async () => {
    // 278300 from Paragon (due 20 Dec), 278301 only known to the floor (no Paragon yet), 278302 not on the website.
    await createPulls({ db, env: { PARAGON_SOURCE: "file", PARAGON_FILE: (() => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "jqc-pull-")), "p.json"); fs.writeFileSync(f, JSON.stringify(dump())); return f; })() } }).pullParagon();
    await db.query("INSERT INTO orders (order_number, source) VALUES ('278301', 'hub'), ('278302', 'hub')");
    const asked = [];
    const pulls = createPulls({ db, env: { AK_ROSTERS_TOKEN: "t" }, fetch: website({ 278300: apiOrder("278300"), 278301: apiOrder("278301") }, asked) });
    const out = await pulls.pullWebsite();
    expect(out).toMatchObject({ ok: true, orders: 3, found: 2, rosters: 2, lines: 4, details: 2, failed: 0 });
    expect(asked.sort()).toEqual(["278300", "278301", "278302"]);
    const p = await order("278300"), w = await order("278301");
    expect(String(p.due_date)).toMatch(/2026-12-20|Dec 20 2026/);   // Paragon's, not the website's 18 Dec
    expect(p.rush).toBe(false);
    expect(p.website).toMatchObject({ due: "2026-12-18", rush: true, colours: [{ fabric: "Body", colour: "Royal", code: "#1D4F91" }], shipTo: "Hawks Hockey Club" });
    expect(String(w.due_date)).toMatch(/2026-12-18|Dec 18 2026/);   // no Paragon yet: the website's
    expect(w).toMatchObject({ rush: true, team_reference: "Hawks U15" });
    expect(await lastLog("website")).toMatchObject({ ok: true, rows_in: 4 });
    // The next round asks the ones fetched longest ago first.
    expect((await openOrdersForWebsite(db, { max: 1 }))[0]).toBe("278302");
  });
  it("leaves out what is not open: void, complete, finished on the floor, long past due, not an order number", async () => {
    await db.query(`INSERT INTO orders (order_number, source, paragon_status, due_date) VALUES
      ('100001', 'paragon', 'void', NULL), ('100002', 'paragon', 'complete', NULL), ('100003', 'hub', '', current_date - 10),
      ('100004', 'hub', '', current_date + 5), ('22222', 'hub', '', NULL), ('100005', 'hub', '', NULL)`);
    const o5 = (await order("100005")).id;
    await db.query("INSERT INTO run (run_key, order_id, finished_at, state) VALUES ('k1', $1, now(), 'finished')", [o5]);
    expect(await openOrdersForWebsite(db)).toEqual(["100004"]);
  });
  it("no token: the website pull is off and says why; one failing order does not stop the others", async () => {
    expect(await createPulls({ db, env: {} }).pullWebsite()).toMatchObject({ ok: null, skipped: expect.stringMatching(/AK_ROSTERS_TOKEN/) });
    await db.query("INSERT INTO orders (order_number, source) VALUES ('278300', 'hub'), ('278301', 'hub')");
    const flaky = async url => { if (new URL(url).searchParams.get("paragonNumber") === "278300") throw new Error("socket hang up"); return website({ 278301: apiOrder("278301") })(url); };
    const out = await createPulls({ db, env: { AK_ROSTERS_TOKEN: "t" }, fetch: flaky }).pullWebsite();
    expect(out).toMatchObject({ ok: true, found: 1, failed: 1, errors: [expect.stringMatching(/278300: .*socket hang up/)] });
  });
  it("an order with no team on the website keeps an empty team (the column is never null; seen on a real pull, 9 Dec 2026)", async () => {
    await db.query("INSERT INTO orders (order_number, source) VALUES ('222222', 'hub')");
    const noTeam = apiOrder("222222", undefined, { team_name_reference: null });
    noTeam.items[0].roster.name = "";
    const out = await createPulls({ db, env: { AK_ROSTERS_TOKEN: "t" }, fetch: website({ 222222: noTeam }) }).pullWebsite();
    expect(out).toMatchObject({ ok: true, found: 1, failed: 0 });
    expect((await order("222222")).team_reference).toBe("");
  });
  it("one round: Paragon first, then the website, one round at a time", async () => {
    const order$ = [];
    const client = { query: async () => { order$.push("paragon"); return [dump()]; } };
    const pulls = createPulls({ db, env: { PARAGON_SOURCE: "bigquery", PARAGON_BQ_PROJECT: "p", AK_ROSTERS_TOKEN: "t" }, bigQuery: client,
      fetch: async url => { order$.push(`website ${new URL(url).searchParams.get("paragonNumber")}`); return website({ 278300: apiOrder("278300") })(url); } });
    const [a, b] = [pulls.round(), pulls.round()];
    expect(a).toBe(b);
    const out = await a;
    expect(order$).toEqual(["paragon", "website 278300"]);
    expect(out).toMatchObject({ paragon: { ok: true }, website: { ok: true, rosters: 1 } });
    expect(pulls.status()).toMatchObject({ every: "15 min", paragon: { source: "bigquery", ready: true }, website: { ready: true, max: 25 } });
  });
});
