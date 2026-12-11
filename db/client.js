// One way to talk to the database, whichever Postgres it is:
//   - a real server (Docker, a VM): openDb({ url: "postgres://…" }) uses `pg`;
//   - PGlite, real Postgres compiled to WebAssembly and run inside Node: openDb({ pglite: true })
//     in memory (the tests), or openDb({ pglite: "data/pg" }) kept in a folder (a trial with no server).
// Both give the same three calls:
//   db.query(sql, params) → { rows }       one statement, $1 … parameters
//   db.tx(async t => …)                     a transaction: commit when the function returns, roll back if it throws
//   db.close()
// Large inserts pass their rows as ONE json parameter and read it with
// jsonb_to_recordset (see `upsert` in import-hub.js): one round trip, the same on both.
// Both are PostgreSQL 18.7 (the server on Shiv's PC, docker-compose.yml, PGlite 0.5.17): write SQL that runs on 18.
// Guide: docs/DATABASE.md.

export async function openDb({ url = process.env.DATABASE_URL, pglite = null } = {}) {
  if (pglite || !url) {
    const { PGlite } = await import("@electric-sql/pglite");
    // A `date` column as its string ("2026-11-24"), as the pg path below does: never a Date at local midnight.
    const parsers = { 1082: v => v };
    const pg = pglite && pglite !== true ? new PGlite(pglite, { parsers }) : new PGlite({ parsers });
    await pg.waitReady;
    const query = (sql, params = []) => pg.query(sql, params);
    return {
      kind: "pglite",
      query,
      exec: sql => pg.exec(sql),
      tx: fn => pg.transaction(t => fn({ query: (sql, params = []) => t.query(sql, params), exec: sql => t.exec(sql) })),
      close: () => pg.close(),
    };
  }
  const { default: pgmod } = await import("pg");
  // Dates as strings, as PGlite gives them: a `date` column is the floor's day ("2026-11-24"), never a
  // midnight shifted by the time zone.
  pgmod.types.setTypeParser(1082, v => v);
  const pool = new pgmod.Pool({ connectionString: url, max: 5 });
  // An idle connection the server dropped (a restart, the network) is reported here; without a listener
  // it would end the process. The next query opens a new connection.
  pool.on("error", e => console.error("database connection lost:", e.message));
  return {
    kind: "pg",
    query: (sql, params = []) => pool.query(sql, params),
    exec: sql => pool.query(sql),
    async tx(fn) {
      const c = await pool.connect();
      let broken = null;   // a connection whose ROLLBACK failed is not handed back to the pool
      try {
        await c.query("BEGIN");
        const out = await fn({ query: (sql, params = []) => c.query(sql, params), exec: sql => c.query(sql) });
        await c.query("COMMIT");
        return out;
      } catch (e) {
        await c.query("ROLLBACK").catch(err => { broken = err; });
        throw e;
      } finally {
        c.release(broken || undefined);
      }
    },
    close: () => pool.end(),
  };
}
