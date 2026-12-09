-- What Noam's review of the 8 Dec features asks of the database (docs/DATABASE-CHANGES.md on node-server, items 12-18;
-- built on feature/database by the co-op, 9 Dec 2026, without that branch):
--   - item 17: a garment from an "Also in this order" line (laces …) is marked, so reports by size can leave it out
--     or group it by its item: its size is the line's length and colour ("84\" White"), not a garment size;
--   - item 14: a weighing's counts as the weight model fits them (boxmodel.js countsFor: scaled to the packer's count
--     when there is one), so the report and the admin panel agree.
-- Items 12, 15 and 18 need no column (db/import-hub.js).

ALTER TABLE garment ADD COLUMN IF NOT EXISTS also boolean NOT NULL DEFAULT false;
ALTER TABLE garment ADD COLUMN IF NOT EXISTS item text NOT NULL DEFAULT '';   -- what it is when it is not a jersey: "Laces", "Hockey socks"

ALTER TABLE box_weight ADD COLUMN IF NOT EXISTS fit_counts jsonb;

-- One row a garment event, now with whether the garment is an Also line and its item (new columns at the end).
CREATE OR REPLACE VIEW reporting.productivity_garment AS
SELECT e.id AS event_id, e.day, e.at, e.kind, o.order_number, g.number, g.name, g.team, g.size, g.on_roster,
       e.station_id AS station, op.name AS operator, e.run_id,
       extract(epoch FROM e.at - lag(e.at) OVER (PARTITION BY e.run_id ORDER BY e.at, e.id))::numeric AS seconds_since_previous,
       extract(epoch FROM sr.decided_at - sr.at)::numeric AS seconds_read_to_decision,
       sr.screen AS first_screen, e.reason,
       g.also, g.item
FROM garment_event e
JOIN garment g ON g.id = e.garment_id
JOIN orders o ON o.id = g.order_id
LEFT JOIN operator op ON op.id = e.operator_id
LEFT JOIN scan_read sr ON sr.id = e.read_id
WHERE NOT o.is_demo;

-- The weighed boxes, now with the counts the weight model fits (new column at the end).
CREATE OR REPLACE VIEW reporting.box_weights AS
SELECT w.source_key, w.size, w.weight_lb, w.counts, w.construction, w.other_items, w.at,
       (coalesce(w.construction, '') <> 'unknown' AND NOT w.other_items) AS used_by_model,
       w.open, w.packer_count, w.estimate, w.weight_was, w.order_number, w.box_no, w.station_id,
       coalesce(w.fit_counts, w.counts) AS fit_counts
FROM box_weight w;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jqc_reader') THEN
    GRANT SELECT ON reporting.productivity_garment, reporting.box_weights TO jqc_reader;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'jqc_reader not given the views of 010: %', SQLERRM;
END $$;
