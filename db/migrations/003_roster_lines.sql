-- The roster as it came in (the website's players, a file's rows), kept apart
-- from `garment`. Garments are made from a roster when the order STARTS
-- (db/rosters.js startOrderFromRoster): until the stations work from the
-- database, the hub import makes them from what the station ran, and a roster
-- fetched ahead of time must not count the same jerseys twice.
CREATE TABLE IF NOT EXISTS roster_line (
  roster_import_id  bigint NOT NULL REFERENCES roster_import(id) ON DELETE CASCADE,
  line_no           integer NOT NULL,
  source_ref        text NOT NULL DEFAULT '',     -- the website's player id
  number            text NOT NULL DEFAULT '',
  name              text NOT NULL DEFAULT '',
  team              text NOT NULL DEFAULT '',
  size              text NOT NULL DEFAULT '',     -- the station's form: A-M, Y-L, L-S
  style             text NOT NULL DEFAULT '',     -- the item's SKU
  qty               integer NOT NULL DEFAULT 1 CHECK (qty BETWEEN 1 AND 500),
  extra             jsonb NOT NULL DEFAULT '{}'::jsonb,   -- C/A, sponsor, the website's size code
  PRIMARY KEY (roster_import_id, line_no)
);

-- What a roster changed when it came in again for an order already started
-- (Noam, 1 Dec 2026: after finishing starts a roster rarely changes, so a
-- change is a warning for the supervisor, never merged into the garments; the roster the order
-- started from stays as it was). One warning per new version.
CREATE TABLE IF NOT EXISTS roster_warning (
  id                bigserial PRIMARY KEY,
  order_id          bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  roster_import_id  bigint REFERENCES roster_import(id) ON DELETE CASCADE,   -- the roster the order runs on
  payload_id        bigint REFERENCES source_payload(id),                     -- the new version that differs
  at                timestamptz NOT NULL DEFAULT now(),
  added             integer NOT NULL DEFAULT 0,
  removed           integer NOT NULL DEFAULT 0,
  detail            text NOT NULL DEFAULT '',
  seen_by           text NOT NULL DEFAULT '',
  seen_at           timestamptz
);
CREATE INDEX IF NOT EXISTS roster_warning_open ON roster_warning(order_id) WHERE seen_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS roster_warning_once ON roster_warning(order_id, payload_id);

-- A Paragon pull's derived fields are guesses where Paragon is imperfect (Noam,
-- 1 Dec 2026): which ones were filled from Paragon, so the station can show
-- them as "from Paragon, check it" and the operator's choice always wins.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS prefilled jsonb NOT NULL DEFAULT '{}'::jsonb;
