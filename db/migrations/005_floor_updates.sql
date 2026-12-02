-- What the station learnt on 2 Dec 2026 (Shiv and Arshil's work), brought into the database (Noam, 2 Dec 2026):
--   * how an order is made (construction: build, decorations, stock, style) and its own inspection counts;
--   * the count the operator gave at Box done when it differed from the list;
--   * the station's day: working time, breaks, lunch and idle minutes (src/lib/dayclock.js), what 4D-MPC asks for;
--   * the flag catalogue the admins edit: a flag's sub-category, and whether it is off the menu.

-- How the order is made, as the station or the supervisor set it ({ build, deco, stock, style, what }; construction.js).
ALTER TABLE orders ADD COLUMN IF NOT EXISTS construction jsonb;
-- What each run started with: the construction and the inspection counts it ran on ({ full, every, selfCheck }).
ALTER TABLE run ADD COLUMN IF NOT EXISTS construction jsonb;
ALTER TABLE run ADD COLUMN IF NOT EXISTS inspection jsonb;

-- Box done's count when it was not what the list said (the list's count is the box's garments).
ALTER TABLE box ADD COLUMN IF NOT EXISTS counted integer;

-- A station's day, as the station timed it in the background: one row a station and day, the newest report winning.
CREATE TABLE IF NOT EXISTS station_day (
  station_id          text NOT NULL REFERENCES station(id),
  day                 date NOT NULL,
  worked_min          integer NOT NULL DEFAULT 0,
  break_min           integer NOT NULL DEFAULT 0,
  lunch_min           integer NOT NULL DEFAULT 0,
  idle_min            integer NOT NULL DEFAULT 0,
  allowed_break_min   integer,
  allowed_lunch_min   integer,
  updated_at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (station_id, day)
);

-- The flag catalogue: the sub-category a flag sits in, and a flag taken off the menu (kept so old flags report).
ALTER TABLE reason ADD COLUMN IF NOT EXISTS subcategory text NOT NULL DEFAULT '';
ALTER TABLE reason ADD COLUMN IF NOT EXISTS off_menu boolean NOT NULL DEFAULT false;
-- Where the reason's wording comes from: the app's own list, or the admin panel's catalogue.
ALTER TABLE reason ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'app';

-- The station's day for managers, Power BI and 4D-MPC: the time and, beside it, what was done in it (the day
-- sheet's own count, reporting.pace_day_station).
CREATE OR REPLACE VIEW reporting.station_day AS
SELECT d.station_id, d.day, d.worked_min, d.break_min, d.lunch_min, d.idle_min, d.allowed_break_min, d.allowed_lunch_min,
       GREATEST(d.break_min - coalesce(d.allowed_break_min, d.break_min), 0) AS break_over_min,
       GREATEST(d.lunch_min - coalesce(d.allowed_lunch_min, d.lunch_min), 0) AS lunch_over_min,
       coalesce(p.inspected, 0) AS inspected, coalesce(p.passed, 0) AS passed,
       CASE WHEN d.worked_min > 0 THEN round(coalesce(p.inspected, 0) * 60.0 / d.worked_min, 1) END AS garments_per_worked_hour,
       d.updated_at
FROM station_day d
LEFT JOIN reporting.pace_day_station p ON p.station = d.station_id AND p.day = d.day;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jqc_reader') THEN
    GRANT SELECT ON reporting.station_day TO jqc_reader;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'jqc_reader not given station_day: %', SQLERRM;
END $$;
