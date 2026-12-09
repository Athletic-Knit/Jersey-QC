-- What development added on 7-8 Dec 2026 (the floor notes), kept in the database as the hub keeps it, so nothing
-- the hub holds is lost while the database runs beside it (the co-op, 9 Dec 2026):
--   - No inspection, sort only (note 23): the roster's and the run's noInspection;
--   - Ships with on the station (note 25): the order record's shipWith, as the station reports it;
--   - Also in this order (note 27): the roster's extra lines (laces …), and the lengths and colours the hub learnt;
--   - Edit an assigned order (note 22): each change the supervisor made, with its words and fields;
--   - Weight-led boxes: a weighing's own id (a correction replaces it), whether the box was still open, the packer's
--     count, the weight's estimate, the weight before a correction; a closed box's count by weight and whether the
--     packer's count was off; whether the learnt weights are switched on;
--   - Extras and duplicates in a box (note 11): they are box items like any garment (box_item, no new column).

ALTER TABLE orders ADD COLUMN IF NOT EXISTS no_inspection boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS ship_with text[] NOT NULL DEFAULT '{}';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS also_lines jsonb;   -- [{ item, length, colour, qty }] as the supervisor typed them

ALTER TABLE run ADD COLUMN IF NOT EXISTS no_inspection boolean NOT NULL DEFAULT false;
ALTER TABLE run ADD COLUMN IF NOT EXISTS ship_with text[] NOT NULL DEFAULT '{}';

-- One row per change the supervisor made to an assigned order (the hub keeps only the newest on the roster).
CREATE TABLE IF NOT EXISTS order_edit (
  id          bigserial PRIMARY KEY,
  order_id    bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  at          timestamptz NOT NULL,
  changed_by  text NOT NULL DEFAULT '',
  words       text NOT NULL DEFAULT '',
  changes     jsonb NOT NULL DEFAULT '[]',   -- the fields changed
  fields      jsonb,                         -- their new values, when a station had the order (only those may change then)
  taken       boolean NOT NULL DEFAULT false,
  UNIQUE (order_id, at)
);

ALTER TABLE box ADD COLUMN IF NOT EXISTS count_off boolean;      -- the packer's count (counted) differed from the box's list
ALTER TABLE box ADD COLUMN IF NOT EXISTS by_weight integer;      -- garments the weight said were in it, at Box done

ALTER TABLE box_weight ADD COLUMN IF NOT EXISTS weighing_id text;
ALTER TABLE box_weight ADD COLUMN IF NOT EXISTS station_id text;
ALTER TABLE box_weight ADD COLUMN IF NOT EXISTS order_number text;
ALTER TABLE box_weight ADD COLUMN IF NOT EXISTS box_no text;
ALTER TABLE box_weight ADD COLUMN IF NOT EXISTS open boolean NOT NULL DEFAULT false;
ALTER TABLE box_weight ADD COLUMN IF NOT EXISTS packer_count integer;
ALTER TABLE box_weight ADD COLUMN IF NOT EXISTS estimate integer;
ALTER TABLE box_weight ADD COLUMN IF NOT EXISTS weight_was numeric;
ALTER TABLE box_weight ADD COLUMN IF NOT EXISTS edited_at timestamptz;

-- The weighed boxes, now with what the floor added (new columns at the end: the view keeps its first columns).
CREATE OR REPLACE VIEW reporting.box_weights AS
SELECT w.source_key, w.size, w.weight_lb, w.counts, w.construction, w.other_items, w.at,
       (coalesce(w.construction, '') <> 'unknown' AND NOT w.other_items) AS used_by_model,
       w.open, w.packer_count, w.estimate, w.weight_was, w.order_number, w.box_no, w.station_id
FROM box_weight w;

-- The supervisor's changes to assigned orders.
CREATE OR REPLACE VIEW reporting.order_edits AS
SELECT o.order_number, e.at, e.changed_by, e.words, e.changes, e.taken
FROM order_edit e JOIN orders o ON o.id = e.order_id
WHERE NOT o.is_demo;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jqc_reader') THEN
    GRANT SELECT ON reporting.box_weights, reporting.order_edits TO jqc_reader;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'jqc_reader not given the views of 008: %', SQLERRM;
END $$;
