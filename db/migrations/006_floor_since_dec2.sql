-- What the floor's work from 2 to 4 Dec 2026 asks of the database (docs/DATABASE-CHANGES.md, items 1 to 5 and 9;
-- the co-op, 8 Dec 2026, on feature/database):
--   1. planned orders and a station's queue (the supervisor board, 4 Dec);
--   2. garments the supervisor closes on the board's Repairs tab (who, how, when);
--   3. the label set an order started with (configurable labels);
--   4. a weighed box's construction and whether it held socks and the like;
--   5. the box the model would have picked, and when a box was opened;
--   9. the demo orders of the development server, left out of every report.

-- ── 1. Planned orders and the station's queue ──────────────────────────────
-- From the hub's sent roster (state.rosters): kept after the order starts, so the day planned can be set beside the day
-- it ran. `planned` and `waiting` say what the roster is NOW: planned (off the floor, for a day), waiting (sent and not
-- started: planned or in a station's queue). Both go false once the hub no longer holds the roster (started and
-- finished, or removed by the supervisor).
ALTER TABLE orders ADD COLUMN IF NOT EXISTS planned boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS waiting boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS planned_for date;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS assigned_station text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS assigned_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS assigned_by text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS queue_pos integer;
-- 9. A demo order (src/lib/demoorders.js: seven repeated digits, development only).
ALTER TABLE orders ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;

-- ── 2. A garment the supervisor closed on the Repairs tab ──────────────────
-- The hub keeps state.repairsClosed[key] = { how, by, at } for 90 days; here it is kept for good.
-- repair_key: the hub's own (repairs.js repairKey: "order|run|row", or "order|run|x<event id>" for a flag with no row).
CREATE TABLE IF NOT EXISTS repair_close (
  repair_key    text PRIMARY KEY,
  order_number  text NOT NULL DEFAULT '',
  how           text NOT NULL DEFAULT 'other',     -- repairs.js CLOSE_HOW: short, remade, scrapped, other
  closed_by     text NOT NULL DEFAULT '',
  closed_at     timestamptz,
  event_id      bigint REFERENCES garment_event(id) ON DELETE SET NULL   -- the newest flag line it closed
);
CREATE INDEX IF NOT EXISTS repair_close_event ON repair_close (event_id);

-- ── 3. The label set a run started with ────────────────────────────────────
ALTER TABLE run ADD COLUMN IF NOT EXISTS labels_version text;

-- ── 4. A weighed box's construction ────────────────────────────────────────
ALTER TABLE box_weight ADD COLUMN IF NOT EXISTS construction text;            -- stitched, sublimated, unknown (none: a station from before)
ALTER TABLE box_weight ADD COLUMN IF NOT EXISTS other_items boolean NOT NULL DEFAULT false;   -- socks and other garments that are not jerseys in it

-- ── 5. The box the model would have picked ─────────────────────────────────
ALTER TABLE box ADD COLUMN IF NOT EXISTS model_size text;

-- ── 9. Demo orders out of the reports ──────────────────────────────────────
-- The same views as 002, each with `AND NOT o.is_demo` (CREATE OR REPLACE keeps their columns, so outside readers and
-- the views built on them are unchanged). The pace views read event_base, so they follow.
CREATE OR REPLACE VIEW reporting.event_base AS
SELECT e.id AS event_id, e.day, e.at, e.kind, e.reason, e.resolution, e.off_roster, e.dup,
       e.undid_pass, e.undid_manual,
       coalesce(e.station_id, '') AS station_id,
       coalesce(nullif(op.name, ''), '—') AS operator,
       o.order_number,
       coalesce(e.run_id, 0) AS run_id,
       e.garment_id,
       (g.on_roster AND NOT e.off_roster AND NOT e.dup) AS counted,
       CASE WHEN g.on_roster AND NOT e.off_roster AND NOT e.dup
            THEN e.garment_id::text || '|' || coalesce(r.run_stamp, 0)::text
            ELSE 'e' || e.id::text END AS gkey
FROM garment_event e
JOIN garment g ON g.id = e.garment_id
JOIN orders o ON o.id = g.order_id
LEFT JOIN run r ON r.id = e.run_id
LEFT JOIN operator op ON op.id = e.operator_id
WHERE NOT o.is_demo;

CREATE OR REPLACE VIEW reporting.productivity_run AS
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
WHERE r.state <> 'abandoned' AND NOT o.is_demo;

CREATE OR REPLACE VIEW reporting.productivity_garment AS
SELECT e.id AS event_id, e.day, e.at, e.kind, o.order_number, g.number, g.name, g.team, g.size, g.on_roster,
       e.station_id AS station, op.name AS operator, e.run_id,
       extract(epoch FROM e.at - lag(e.at) OVER (PARTITION BY e.run_id ORDER BY e.at, e.id))::numeric AS seconds_since_previous,
       extract(epoch FROM sr.decided_at - sr.at)::numeric AS seconds_read_to_decision,
       sr.screen AS first_screen, e.reason
FROM garment_event e
JOIN garment g ON g.id = e.garment_id
JOIN orders o ON o.id = g.order_id
LEFT JOIN operator op ON op.id = e.operator_id
LEFT JOIN scan_read sr ON sr.id = e.read_id
WHERE NOT o.is_demo;

-- A box: opened to closed, what went in; and (new, at the end) the size the box model would have picked.
CREATE OR REPLACE VIEW reporting.productivity_box AS
SELECT b.id AS box_id, o.order_number, b.box_no, b.group_key, b.label, b.size, b.weight_lb,
       b.opened_at, b.closed_at,
       extract(epoch FROM b.closed_at - b.opened_at)::numeric / 60 AS minutes_open,
       (SELECT count(*) FROM box_item bi WHERE bi.box_id = b.id AND bi.out_at IS NULL) AS garments,
       b.model_size
FROM box b LEFT JOIN orders o ON o.id = b.order_id
WHERE NOT coalesce(o.is_demo, false);

CREATE OR REPLACE VIEW reporting.order_summary AS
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
WHERE NOT o.is_demo
GROUP BY o.id, c.name;

CREATE OR REPLACE VIEW reporting.defects AS
SELECT e.day, e.station_id AS station, o.order_number,
       CASE WHEN e.off_roster THEN 'Order' ELSE coalesce(f.category, 'Other') END AS category,
       CASE WHEN e.off_roster THEN 'Not on the roster'
            ELSE regexp_replace(coalesce(nullif(e.reason, ''), '—'), ' — found after it passed$', '') END AS reason,
       f.route, e.resolution, e.at
FROM garment_event e
JOIN garment g ON g.id = e.garment_id
JOIN orders o ON o.id = g.order_id
LEFT JOIN flag f ON f.event_id = e.id
WHERE e.kind = 'flagged' AND NOT o.is_demo;

CREATE OR REPLACE VIEW reporting.not_confirmed AS
SELECT sr.id AS read_id, sr.day, sr.at, sr.station_id AS station, op.name AS operator, o.order_number,
       sr.camera_read, sr.screen, sr.ended, sr.became, sr.candidates, sr.box
FROM scan_read sr
LEFT JOIN run r ON r.id = sr.run_id
LEFT JOIN orders o ON o.id = r.order_id
LEFT JOIN operator op ON op.id = sr.operator_id
WHERE ((sr.ended IS NOT NULL AND sr.ended NOT IN ('passed', 'flagged') AND coalesce(sr.settled, '') = '')
   OR (sr.ended IS NULL AND coalesce(sr.settled, '') = '' AND sr.at < now() - interval '30 minutes'))
  AND NOT coalesce(o.is_demo, false);

-- ── New views ──────────────────────────────────────────────────────────────

-- 1. What is planned or waiting for a station and not started: "what is planned for tomorrow".
-- pieces: the garments its roster brings (the sent roster's rows, waiting as garments of no run).
CREATE OR REPLACE VIEW reporting.planned_orders AS
SELECT o.order_number, coalesce(c.name, o.customer_name) AS customer, o.planned, o.planned_for,
       nullif(o.assigned_station, '') AS station, o.queue_pos, o.assigned_at, o.assigned_by,
       o.due_date, o.rush, o.garment_type, o.garment_kind, o.sort_by, o.has_stop_sign,
       (SELECT count(*) FROM garment g WHERE g.order_id = o.id AND g.run_stamp = 0) AS pieces
FROM orders o
LEFT JOIN customer c ON c.id = o.customer_id
WHERE o.waiting AND NOT o.is_demo
  AND NOT EXISTS (SELECT 1 FROM run r WHERE r.order_id = o.id AND r.state <> 'abandoned');

-- 2. Every flag and how it ended: back (passed after the flag), closed by the supervisor (shipped short, remade,
-- thrown out, other), fixed at the station (Spill or dirty, Loose thread), resolved on the board (a flag with no
-- roster row), or still out. days_out: from the flag to its end, or to now while out.
CREATE OR REPLACE VIEW reporting.repairs AS
WITH fl AS (
  SELECT e.id AS event_id, e.garment_id, e.at AS flagged_at, e.day, e.station_id, e.reason, e.resolution, e.off_roster, e.dup,
         g.on_roster, g.number, g.name, g.team, g.size, g.status AS garment_status, o.order_number, f.route, f.category, op.name AS flagged_by,
         (SELECT min(b.at) FROM garment_event b WHERE b.garment_id = e.garment_id AND b.kind IN ('pass', 'manual') AND b.at > e.at) AS back_at,
         rc.how AS closed_how, rc.closed_at, rc.closed_by
  FROM garment_event e
  JOIN garment g ON g.id = e.garment_id
  JOIN orders o ON o.id = g.order_id
  LEFT JOIN flag f ON f.event_id = e.id
  LEFT JOIN operator op ON op.id = e.operator_id
  LEFT JOIN repair_close rc ON rc.event_id = e.id
  WHERE e.kind = 'flagged' AND NOT o.is_demo
)
SELECT event_id, order_number, number, name, team, size, NOT (on_roster AND NOT off_roster AND NOT dup) AS extra,
       reason, route, category, station_id AS station, flagged_by, flagged_at, day,
       CASE WHEN resolution = 'Fixed at the station' THEN 'fixed_at_station'
            WHEN back_at IS NOT NULL THEN 'back'
            WHEN closed_how IS NOT NULL THEN closed_how
            WHEN garment_status = 'short' THEN 'short'
            WHEN NOT (on_roster AND NOT off_roster AND NOT dup) AND resolution <> '' THEN 'resolved'
            ELSE 'out' END AS ended,
       CASE WHEN resolution = 'Fixed at the station' THEN flagged_at ELSE coalesce(back_at, closed_at) END AS ended_at,
       closed_by, resolution,
       round(extract(epoch FROM (CASE WHEN resolution = 'Fixed at the station' THEN flagged_at
                                      ELSE coalesce(back_at, closed_at, now()) END) - flagged_at)::numeric / 86400, 1) AS days_out
FROM fl;

-- 4. The weighed boxes the hub's weight model learns from: the hub's own filter (hub-plugin.js weightFit: a known
-- construction and no other items), so the numbers are the ones the admin panel shows.
CREATE OR REPLACE VIEW reporting.box_weights AS
SELECT w.source_key, w.size, w.weight_lb, w.counts, w.construction, w.other_items, w.at,
       (coalesce(w.construction, '') <> 'unknown' AND NOT w.other_items) AS used_by_model
FROM box_weight w;

-- 5. The box model against the operator, by week: the box the operator took (size) beside the one the model would
-- have picked (model_size), for boxes where both are known.
CREATE OR REPLACE VIEW reporting.box_model_accuracy AS
SELECT date_trunc('week', coalesce(b.closed_at, b.opened_at))::date AS week,
       count(*) AS boxes,
       count(*) FILTER (WHERE lower(b.model_size) IN (lower(b.size), lower(b.size) || ' box')) AS model_agreed,
       round(100.0 * count(*) FILTER (WHERE lower(b.model_size) IN (lower(b.size), lower(b.size) || ' box')) / nullif(count(*), 0), 1) AS agreed_pct
FROM box b
LEFT JOIN orders o ON o.id = b.order_id
WHERE b.size IS NOT NULL AND coalesce(b.model_size, '') <> '' AND coalesce(b.closed_at, b.opened_at) IS NOT NULL
  AND NOT coalesce(o.is_demo, false)
GROUP BY 1;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jqc_reader') THEN
    GRANT SELECT ON reporting.planned_orders, reporting.repairs, reporting.box_weights, reporting.box_model_accuracy TO jqc_reader;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'jqc_reader not given the views of 006: %', SQLERRM;
END $$;
