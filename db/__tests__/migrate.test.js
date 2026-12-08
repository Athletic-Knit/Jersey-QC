// The migrations apply on a fresh database, apply only once, and refuse a file changed after it was applied.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDb } from "../client.js";
import { migrate, MIGRATIONS_DIR } from "../migrate.js";

describe("migrations", () => {
  it("apply on an empty database, then do nothing the second time", async () => {
    const db = await openDb({ pglite: true });
    const first = await migrate(db);
    expect(first).toEqual(fs.readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith(".sql")).sort());
    expect(await migrate(db)).toEqual([]);
    const tables = (await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")).rows.map(r => r.table_name);
    for (const t of ["orders", "garment", "garment_event", "run", "scan_read", "flag", "box", "box_item", "photo", "reason"]) expect(tables).toContain(t);
    const views = (await db.query("SELECT table_name FROM information_schema.views WHERE table_schema = 'reporting'")).rows.map(r => r.table_name);
    for (const v of ["pace_day_station", "pace_day_operator", "pace_day", "pace_day_run", "pace_run", "productivity_run", "productivity_garment", "productivity_box", "order_summary", "defects", "not_confirmed"]) expect(views).toContain(v);
    expect((await db.query("SELECT * FROM reporting.pace_day")).rows).toEqual([]);
    await db.close();
  });
  it("refuse a migration changed after it was applied", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jqc-mig-"));
    fs.writeFileSync(path.join(dir, "001_a.sql"), "CREATE TABLE a (x int);");
    const db = await openDb({ pglite: true });
    await migrate(db, { dir });
    fs.writeFileSync(path.join(dir, "001_a.sql"), "CREATE TABLE a (x int, y int);");
    await expect(migrate(db, { dir })).rejects.toThrow(/changed after it was applied/);
    await db.close();
  });
  it("roll a failing migration back whole", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jqc-mig-"));
    fs.writeFileSync(path.join(dir, "001_a.sql"), "CREATE TABLE a (x int); SELECT nope_no_such_function();");
    const db = await openDb({ pglite: true });
    await expect(migrate(db, { dir })).rejects.toThrow();
    expect((await db.query("SELECT to_regclass('a') AS t")).rows[0].t).toBe(null);
    await db.close();
  });
});
