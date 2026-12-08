// Writes db/migrations/002_reporting.sql: the read-only `reporting` views that
// managers, Power BI and 4D-MPC read (and nothing else).
//
//   node db/gen-reporting.mjs
//
// The pace views (passed, by hand, flags, active minutes, garments per hour,
// median seconds, flag and pass rates) are the day sheet's summarise() in
// src/lib/export.js, written once in SQL and repeated for each way of grouping
// (station and day, operator and day, day, run and day, run). The same template
// for every level, so the levels cannot drift apart. db/__tests__/reporting
// checks each against export.js on random ledgers. Edit the template here and
// run this again; never edit the .sql by hand. Changing a view after it has
// been applied needs a NEW migration file (this one is applied once).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Where it writes: the file named on the command line, else 002_reporting.sql. An existing file is
// never overwritten without --force: once a migration has been applied anywhere, rewriting it makes
// `migrate` refuse to run (its checksum changes). A view change after that goes in a new migration
// (write the views to it, after DROP SCHEMA reporting CASCADE and CREATE SCHEMA reporting).
const argv = process.argv.slice(2);
const force = argv.includes("--force");
const OUT = path.resolve(argv.find(a => !a.startsWith("--")) || path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations", "002_reporting.sql"));
if (fs.existsSync(OUT) && !force) { console.error(`${OUT} exists: pass --force to write over it (only while it has been applied nowhere)`); process.exit(1); }

// One pace view. `keys`: [column expression, output name] pairs taken from reporting.event_base.
function paceView(name, keys, comment) {
  const k = keys.map(([, n]) => n);
  // A key that is already a column of event_base under its own name is not selected twice.
  const sel = keys.filter(([e, n]) => e !== `e.${n}`).map(([e, n]) => `${e} AS ${n}, `).join("");
  const by = k.join(", ");
  // The keys are never NULL (event_base coalesces station, operator and run), so the joins are plain equalities
  // the planner can hash.
  const on = (a, b) => k.map(c => `${a}.${c} = ${b}.${c}`).join(" AND ");
  return `
-- ${comment}
CREATE VIEW reporting.${name} AS
WITH ev AS (
  SELECT ${sel}e.* FROM reporting.event_base e
),
gaps AS (
  SELECT ${by}, extract(epoch FROM at - lag(at) OVER (PARTITION BY ${by} ORDER BY at)) AS gap_s
  FROM ev WHERE at IS NOT NULL
),
act AS (
  SELECT ${by}, coalesce(sum(gap_s) FILTER (WHERE gap_s <= lim.s), 0) AS active_s
  FROM gaps CROSS JOIN (SELECT reporting.active_gap_seconds() AS s) lim GROUP BY ${by}
),
pgaps AS (
  SELECT ${by}, extract(epoch FROM at - lag(at) OVER (PARTITION BY ${by} ORDER BY at)) AS g
  FROM ev WHERE kind = 'pass' AND at IS NOT NULL
),
med AS (
  SELECT ${by}, percentile_cont(0.5) WITHIN GROUP (ORDER BY g) AS median_s
  FROM pgaps WHERE g > 0 AND g <= 600 GROUP BY ${by}
),
net AS (
  SELECT ${by}, gkey,
         sum(CASE WHEN kind IN ('pass', 'manual') THEN 1 WHEN undid_pass OR undid_manual THEN -1 ELSE 0 END) AS n
  FROM ev WHERE counted GROUP BY ${by}, gkey
),
fl AS (
  SELECT ${k.map(c => `f.${c}`).join(", ")},
         count(DISTINCT f.gkey) AS flagged_garments,
         count(DISTINCT f.gkey) FILTER (WHERE coalesce(n.n, 0) <= 0) AS flagged_only
  FROM ev f LEFT JOIN net n ON ${on("n", "f")} AND n.gkey = f.gkey
  WHERE f.kind = 'flagged' GROUP BY ${k.map(c => `f.${c}`).join(", ")}
),
cnt AS (
  SELECT ${by},
         greatest(0, count(*) FILTER (WHERE kind = 'pass') - count(*) FILTER (WHERE undid_pass)) AS passed,
         count(*) FILTER (WHERE kind = 'manual') AS by_hand,
         count(*) FILTER (WHERE kind = 'flagged' AND NOT off_roster) AS flagged,
         count(*) FILTER (WHERE kind = 'flagged' AND off_roster) AS off_roster,
         count(*) FILTER (WHERE kind = 'undo') AS undone,
         count(*) FILTER (WHERE kind = 'missing') AS missing,
         count(*) FILTER (WHERE kind = 'short') AS short,
         count(*) AS events,
         min(at) AS first_at, max(at) AS last_at,
         string_agg(DISTINCT operator, ', ') AS operators,
         string_agg(DISTINCT order_number, ', ') AS orders,
         string_agg(DISTINCT station_id, ', ') AS stations
  FROM ev GROUP BY ${by}
)
-- The arithmetic is the day sheet's, in doubles as JavaScript does it, and reporting.js_round is
-- Math.round (a half goes up), so a rate on an exact half rounds the same way in both.
SELECT c.*,
       reporting.js_round((coalesce(a.active_s, 0) * 1000)::float8 / 60000)::int AS active_minutes,
       CASE WHEN a.active_s >= 120 THEN reporting.js_round(c.passed::float8 / ((a.active_s * 1000)::float8 / 3600000))::int END AS per_active_hour,
       reporting.js_round(m.median_s::float8)::int AS median_seconds,
       coalesce(f.flagged_garments, 0) AS flagged_garments,
       c.passed + c.by_hand + coalesce(f.flagged_only, 0) AS inspected,
       CASE WHEN c.passed + c.by_hand + coalesce(f.flagged_only, 0) > 0
            THEN reporting.js_round(coalesce(f.flagged_garments, 0)::float8 / (c.passed + c.by_hand + coalesce(f.flagged_only, 0)) * 1000) / 10 END AS flag_rate,
       CASE WHEN c.passed + c.by_hand + coalesce(f.flagged_only, 0) > 0
            THEN reporting.js_round(c.passed::float8 / (c.passed + c.by_hand + coalesce(f.flagged_only, 0)) * 1000) / 10 END AS pass_rate
FROM cnt c
LEFT JOIN act a ON ${on("a", "c")}
LEFT JOIN med m ON ${on("m", "c")}
LEFT JOIN fl f ON ${on("f", "c")};
`;
}

const sql = `-- GENERATED by db/gen-reporting.mjs: do not edit by hand.
-- The read-only views for managers, Power BI and 4D-MPC. Outside tools get the
-- jqc_reader role, which can read this schema and nothing else, so the app's
-- own tables can change without breaking their reports.

CREATE SCHEMA IF NOT EXISTS reporting;

-- The day sheet leaves out gaps longer than this between two events (breaks).
-- SECURITY DEFINER: the views call it for jqc_reader, who cannot read the setting table itself.
CREATE FUNCTION reporting.active_gap_seconds() RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp AS $$
  SELECT coalesce((SELECT (value #>> '{}')::numeric FROM public.setting WHERE key = 'active_gap_minutes'), 10) * 60
$$;

-- JavaScript's Math.round: the nearest whole number, a half up (Postgres's round() on a double rounds a half to even).
CREATE FUNCTION reporting.js_round(x float8) RETURNS float8 LANGUAGE sql IMMUTABLE AS $$ SELECT floor(x + 0.5) $$;

-- Every scan event (not the reads), with what each report groups by. gkey is the
-- garment as the day sheet counts it: a roster garment in its run, or the event
-- itself for a flag with no roster row (extra, duplicate, not on the roster).
CREATE VIEW reporting.event_base AS
SELECT e.id AS event_id, e.day, e.at, e.kind, e.reason, e.resolution, e.off_roster, e.dup,
       e.undid_pass, e.undid_manual,
       coalesce(e.station_id, '') AS station_id,
       coalesce(nullif(op.name, ''), '—') AS operator,
       o.order_number,
       coalesce(e.run_id, 0) AS run_id,
       e.garment_id,
       (g.on_roster AND NOT e.off_roster AND NOT e.dup) AS counted,
       -- keyed by the run's stamp as the day sheet keys it (order|run|row), whichever station it was on
       CASE WHEN g.on_roster AND NOT e.off_roster AND NOT e.dup
            THEN e.garment_id::text || '|' || coalesce(r.run_stamp, 0)::text
            ELSE 'e' || e.id::text END AS gkey
FROM garment_event e
JOIN garment g ON g.id = e.garment_id
JOIN orders o ON o.id = g.order_id
LEFT JOIN run r ON r.id = e.run_id
LEFT JOIN operator op ON op.id = e.operator_id;
${paceView("pace_day_station", [["e.day", "day"], ["e.station_id", "station"]], "The day sheet's Summary tab: a row per station and day.")}
${paceView("pace_day_operator", [["e.day", "day"], ["e.operator", "operator_name"]], "The day sheet's Operators tab: a row per operator and day.")}
${paceView("pace_day", [["e.day", "day"]], "The day sheet's All stations row: a row per day.")}
${paceView("pace_day_run", [["e.day", "day"], ["e.run_id", "run"]], "The day sheet's Orders tab: a row per run of an order and day.")}
${paceView("pace_run", [["e.run_id", "run"]], "A row per run of an order, every day it ran.")}

-- ── For 4D-MPC (productivity) ───────────────────────────────────────────────

-- A run of an order on a station: who, when, how long it was worked, how fast.
CREATE VIEW reporting.productivity_run AS
SELECT r.id AS run_id, o.order_number, s.id AS station, s.label AS station_label, op.name AS operator,
       r.started_at, r.last_seen_at, r.finished_at, r.state,
       (r.counts ->> 'total')::int AS garments_on_order,
       p.passed, p.by_hand, p.flagged, p.off_roster, p.undone, p.missing, p.short,
       p.first_at AS first_scan_at, p.last_at AS last_scan_at,
       p.active_minutes, p.per_active_hour, p.median_seconds, p.inspected, p.flag_rate, p.pass_rate,
       (SELECT coalesce(sum(a.seconds), 0) FROM attention_spell a WHERE a.run_id = r.id AND a.kind = 'idle') AS idle_seconds,
       (SELECT coalesce(sum(a.seconds), 0) FROM attention_spell a WHERE a.run_id = r.id AND a.kind = 'away') AS away_seconds
FROM run r
JOIN orders o ON o.id = r.order_id
LEFT JOIN station s ON s.id = r.station_id
LEFT JOIN operator op ON op.id = r.operator_id
LEFT JOIN reporting.pace_run p ON p.run = r.id
WHERE r.state <> 'abandoned';   -- a start taken back is not work done

-- Every scan event with its timing: seconds since the previous event of the
-- same run, and for a camera scan the seconds from the read to the decision.
CREATE VIEW reporting.productivity_garment AS
SELECT e.id AS event_id, e.day, e.at, e.kind, o.order_number, g.number, g.name, g.team, g.size, g.on_roster,
       e.station_id AS station, op.name AS operator, e.run_id,
       extract(epoch FROM e.at - lag(e.at) OVER (PARTITION BY e.run_id ORDER BY e.at, e.id))::numeric AS seconds_since_previous,
       extract(epoch FROM sr.decided_at - sr.at)::numeric AS seconds_read_to_decision,
       sr.screen AS first_screen, e.reason
FROM garment_event e
JOIN garment g ON g.id = e.garment_id
JOIN orders o ON o.id = g.order_id
LEFT JOIN operator op ON op.id = e.operator_id
LEFT JOIN scan_read sr ON sr.id = e.read_id;

CREATE VIEW reporting.productivity_day_station AS SELECT * FROM reporting.pace_day_station;
CREATE VIEW reporting.productivity_day_operator AS SELECT * FROM reporting.pace_day_operator;
CREATE VIEW reporting.productivity_day AS SELECT * FROM reporting.pace_day;

-- A box: opened to closed, what went in.
CREATE VIEW reporting.productivity_box AS
SELECT b.id AS box_id, o.order_number, b.box_no, b.group_key, b.label, b.size, b.weight_lb,
       b.opened_at, b.closed_at,
       extract(epoch FROM b.closed_at - b.opened_at)::numeric / 60 AS minutes_open,
       (SELECT count(*) FROM box_item bi WHERE bi.box_id = b.id AND bi.out_at IS NULL) AS garments
FROM box b LEFT JOIN orders o ON o.id = b.order_id;

-- ── For managers ────────────────────────────────────────────────────────────

-- An order now: the garments of its LATEST run by status (an order started again is counted once, as
-- its newest run has it), and what came in from Paragon.
CREATE VIEW reporting.order_summary AS
WITH latest AS (SELECT order_id, max(run_stamp) AS run_stamp FROM garment GROUP BY order_id)
SELECT o.order_number, o.due_date, o.rush, o.order_type, o.paragon_status, o.garment_type, o.garment_kind, o.sort_by,
       coalesce(c.name, o.customer_name) AS customer,
       count(g.id) FILTER (WHERE g.on_roster) AS on_roster,
       count(g.id) FILTER (WHERE g.on_roster AND g.status = 'pass') AS passed,
       count(g.id) FILTER (WHERE g.on_roster AND g.status = 'manual') AS by_hand,
       count(g.id) FILTER (WHERE g.on_roster AND g.status = 'flag') AS flagged,
       count(g.id) FILTER (WHERE g.on_roster AND g.status IN ('missing', 'short')) AS missing,
       count(g.id) FILTER (WHERE g.on_roster AND g.status = 'open') AS not_scanned,
       count(g.id) FILTER (WHERE NOT g.on_roster AND g.status <> 'removed') AS extras,
       (SELECT max(r.finished_at) FROM run r WHERE r.order_id = o.id) AS finished_at,
       (SELECT count(*) FROM box b WHERE b.order_id = o.id) AS boxes,
       (SELECT count(*) FROM run r WHERE r.order_id = o.id AND r.state <> 'abandoned') AS runs
FROM orders o
LEFT JOIN customer c ON c.id = o.customer_id
LEFT JOIN latest l ON l.order_id = o.id
LEFT JOIN garment g ON g.order_id = o.id AND g.run_stamp = l.run_stamp
GROUP BY o.id, c.name;

-- Every flag by day, category and reason (the day sheet's Defects tab).
CREATE VIEW reporting.defects AS
SELECT e.day, e.station_id AS station, o.order_number,
       CASE WHEN e.off_roster THEN 'Order' ELSE coalesce(f.category, 'Other') END AS category,
       CASE WHEN e.off_roster THEN 'Not on the roster'
            ELSE regexp_replace(coalesce(nullif(e.reason, ''), '—'), ' — found after it passed$', '') END AS reason,
       f.route, e.resolution, e.at
FROM garment_event e
JOIN garment g ON g.id = e.garment_id
JOIN orders o ON o.id = g.order_id
LEFT JOIN flag f ON f.event_id = e.id
WHERE e.kind = 'flagged';

-- Reads never passed, flagged or settled: where to look for the garment.
CREATE VIEW reporting.not_confirmed AS
SELECT sr.id AS read_id, sr.day, sr.at, sr.station_id AS station, op.name AS operator, o.order_number,
       sr.camera_read, sr.screen, sr.ended, sr.became, sr.candidates, sr.box
FROM scan_read sr
LEFT JOIN run r ON r.id = sr.run_id
LEFT JOIN orders o ON o.id = r.order_id
LEFT JOIN operator op ON op.id = sr.operator_id
WHERE (sr.ended IS NOT NULL AND sr.ended NOT IN ('passed', 'flagged') AND coalesce(sr.settled, '') = '')
   OR (sr.ended IS NULL AND coalesce(sr.settled, '') = '' AND sr.at < now() - interval '30 minutes');

-- ── The read-only role for outside tools ───────────────────────────────────
-- Created without a password: an administrator gives it one (ALTER ROLE
-- jqc_reader PASSWORD '…') on the server. Skipped where roles cannot be made.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jqc_reader') THEN
    CREATE ROLE jqc_reader NOLOGIN;
  END IF;
  GRANT USAGE ON SCHEMA reporting TO jqc_reader;
  GRANT SELECT ON ALL TABLES IN SCHEMA reporting TO jqc_reader;
  GRANT EXECUTE ON FUNCTION reporting.active_gap_seconds() TO jqc_reader;
  GRANT EXECUTE ON FUNCTION reporting.js_round(float8) TO jqc_reader;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'jqc_reader not set up: %', SQLERRM;
END $$;
`;

fs.writeFileSync(OUT, sql);
console.log(`wrote ${path.relative(process.cwd(), OUT)} (${sql.length} bytes)`);
