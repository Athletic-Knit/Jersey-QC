-- Jersey QC database, core tables (Noam-Testing, 1 Dec 2026).
--
-- Who owns what (Noam, 1 Dec 2026): Paragon owns the order header, due date,
-- style codes, decoration and the customer (Paragon wins over the website);
-- the website owns rosters; Jersey QC owns the packing method and everything
-- that happens on the floor. Rows copied from Paragon or the website are
-- read only here: a sync replaces them, the app never edits them.
--
-- Times: every *_at column is timestamptz. The hub stamps events in the
-- floor's local wall-clock time ("2026-11-24 14:03:11"); the importer reads
-- them as local time on the PC that runs it (as the day sheet does), and the
-- `day` columns keep the floor's own date, so a report by day never shifts.
--
-- Nothing is deleted: un-checks, take-backs and resolutions are new rows or
-- new values. Only photo files expire (photo.purged_at).

CREATE TABLE IF NOT EXISTS station (
  id          text PRIMARY KEY,                 -- the hub's id: "st-station1"
  label       text NOT NULL DEFAULT '',
  settings    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS operator (
  id          bigserial PRIMARY KEY,
  name        text NOT NULL UNIQUE,             -- as signed in (the floor has no operator ids)
  role        text NOT NULL DEFAULT 'inspector',
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customer (
  id            bigserial PRIMARY KEY,
  name          text NOT NULL DEFAULT '',
  account_no    text UNIQUE,                    -- Paragon company_name (the account code), the website's account_no
  web_customer_id text,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Orders that ship together. An order on its own is a group of one, so a box
-- holding several orders is the normal case, not a special one.
CREATE TABLE IF NOT EXISTS ship_group (
  id          bigserial PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id               bigserial PRIMARY KEY,
  order_number     text NOT NULL UNIQUE,        -- as the floor types it (Paragon `number`)
  customer_id      bigint REFERENCES customer(id),
  customer_name    text NOT NULL DEFAULT '',    -- as the station typed it, when no customer row is linked
  ship_group_id    bigint REFERENCES ship_group(id),
  due_date         date,
  rush             boolean NOT NULL DEFAULT false,
  order_type       text NOT NULL DEFAULT '',    -- Paragon attributes_order_type_0
  paragon_status   text NOT NULL DEFAULT '',    -- complete, issued, void, temp, on_hold
  paragon_id       bigint,                      -- Paragon order_id
  web_order_id     text,                        -- the web order number (000505324): Paragon magento_order_no, the website increment_id
  web_order_url    text,
  team_reference   text NOT NULL DEFAULT '',
  garment_type     text NOT NULL DEFAULT '',    -- JERSEY_TYPES id: echl, sublimated …
  garment_kind     text NOT NULL DEFAULT '',    -- garments.js kind: hockey, socks …
  sort_by          text CHECK (sort_by IN ('team', 'size', 'all')),   -- the packing method: Jersey QC's own
  has_stop_sign    boolean,
  source           text NOT NULL DEFAULT 'hub', -- where the header came from first: paragon, website, hub, file
  content_hash     text,                        -- Paragon summary hash (as 4D-MPC: status, type, due, rush, lines)
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  synced_at        timestamptz
);
CREATE INDEX IF NOT EXISTS orders_ship_group ON orders(ship_group_id);
CREATE INDEX IF NOT EXISTS orders_due ON orders(due_date);

-- The order's lines from Paragon (one row per Paragon line): garments and decorations.
CREATE TABLE IF NOT EXISTS order_item (
  id               bigserial PRIMARY KEY,
  order_id         bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  source           text NOT NULL,               -- paragon, website
  source_line_ref  text NOT NULL,               -- Paragon lines_id, website item_id
  sku              text NOT NULL DEFAULT '',
  style_code       text NOT NULL DEFAULT '',
  master_style     text NOT NULL DEFAULT '',
  production_type  text NOT NULL DEFAULT '',
  is_garment       boolean NOT NULL DEFAULT true,
  gender           text NOT NULL DEFAULT '',
  scale            text NOT NULL DEFAULT '',     -- Paragon's size scale: Adult, Youth, Ladies, One Size
  size             text NOT NULL DEFAULT '',
  color            text NOT NULL DEFAULT '',
  qty              numeric NOT NULL DEFAULT 0,
  UNIQUE (order_id, source, source_line_ref)
);

-- A decoration on an order (a Paragon line whose production type is not a garment's).
CREATE TABLE IF NOT EXISTS decoration (
  id             bigserial PRIMARY KEY,
  order_item_id  bigint NOT NULL UNIQUE REFERENCES order_item(id) ON DELETE CASCADE,
  kind           text NOT NULL DEFAULT '',      -- twill, embroidery, screen print, dtf, patch, stop_sign, other
  code           text NOT NULL DEFAULT '',      -- the line style or SKU, e.g. TTN1202
  production_type text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS order_note (
  id          bigserial PRIMARY KEY,
  order_id    bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  source      text NOT NULL,                    -- paragon (notepad), paragon_change, website, station, supervisor
  source_ref  text NOT NULL DEFAULT '',
  body        text NOT NULL,
  author      text NOT NULL DEFAULT '',
  at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, source, source_ref)
);

-- What each sync received, kept as it came (find out later what Paragon or the website said).
CREATE TABLE IF NOT EXISTS source_payload (
  id          bigserial PRIMARY KEY,
  source      text NOT NULL,
  ref         text NOT NULL,
  body_hash   text NOT NULL,
  body        jsonb NOT NULL,
  fetched_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, ref, body_hash)
);

-- Each roster pulled from the website, uploaded, sent by the supervisor or typed.
CREATE TABLE IF NOT EXISTS roster_import (
  id          bigserial PRIMARY KEY,
  order_id    bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  source      text NOT NULL CHECK (source IN ('website', 'file', 'supervisor', 'typed', 'hub')),
  source_ref  text NOT NULL DEFAULT '',         -- website roster id, file name, hub roster id
  line_count  integer NOT NULL DEFAULT 0,
  payload_id  bigint REFERENCES source_payload(id),
  imported_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, source, source_ref)
);

-- One row per garment expected on an order (a roster line with quantity 3 is
-- three rows), and one per extra or duplicate garment flagged with no roster
-- row (on_roster = false), so every garment is counted, flagged and boxed the
-- same way. `status` and `box_id` are the current state; garment_event is the
-- history they come from.
CREATE TABLE IF NOT EXISTS garment (
  id                bigserial PRIMARY KEY,
  order_id          bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  roster_import_id  bigint REFERENCES roster_import(id),
  -- One garment per run of the order, as the hub keeps one record per run and the day sheet keys a garment
  -- by order, run and row (an order started again by mistake must not overwrite the finished one).
  -- row_key: <run stamp>|<the station's row id> for a roster row, x<event key> for an extra,
  -- s<roster id>|<row id> for a roster the supervisor sent that no run has started yet,
  -- w<import>.<line>.<n> for a garment made from a website roster.
  row_key           text NOT NULL,
  run_stamp         bigint NOT NULL DEFAULT 0,  -- the station's orderRun; 0 before a run
  on_roster         boolean NOT NULL DEFAULT true,
  number            text NOT NULL DEFAULT '',
  name              text NOT NULL DEFAULT '',
  team              text NOT NULL DEFAULT '',
  size              text NOT NULL DEFAULT '',
  style             text NOT NULL DEFAULT '',
  extra             jsonb NOT NULL DEFAULT '{}'::jsonb,   -- other roster columns: C/A, sponsor, colour …
  status            text NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open', 'pass', 'manual', 'flag', 'missing', 'short', 'removed')),
  box_id            bigint,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, row_key)
);
CREATE INDEX IF NOT EXISTS garment_status ON garment(order_id, status);

-- One start of an order on a station (the station's orderRun). Picking an
-- order up on another station is another run of the same order.
CREATE TABLE IF NOT EXISTS run (
  id           bigserial PRIMARY KEY,
  run_key      text NOT NULL UNIQUE,            -- station|order|run, as the hub keys it
  order_id     bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  station_id   text REFERENCES station(id),
  operator_id  bigint REFERENCES operator(id),
  run_stamp    bigint NOT NULL DEFAULT 0,       -- the station's orderRun (ms when it started)
  started_at   timestamptz,
  last_seen_at timestamptz,
  finished_at  timestamptz,
  state        text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'parked', 'finished', 'abandoned')),
  roster_file  text NOT NULL DEFAULT '',
  notes        text NOT NULL DEFAULT '',
  counts       jsonb NOT NULL DEFAULT '{}'::jsonb   -- the station's last counts, as it reported them
);
CREATE INDEX IF NOT EXISTS run_order ON run(order_id);

-- Every camera read that reached a screen (the scan journal), and how it ended.
CREATE TABLE IF NOT EXISTS scan_read (
  id           bigserial PRIMARY KEY,
  source_key   text NOT NULL UNIQUE,
  run_id       bigint REFERENCES run(id) ON DELETE CASCADE,
  station_id   text REFERENCES station(id),
  operator_id  bigint REFERENCES operator(id),
  garment_id   bigint REFERENCES garment(id),   -- the garment it became, when it became one
  day          date NOT NULL,
  at           timestamptz,                     -- null only when the station sent a stamp that does not parse
  decided_at   timestamptz,
  camera_read  text NOT NULL DEFAULT '',        -- "#93? BOZZ [not flat]"
  screen       text NOT NULL DEFAULT '',        -- green, list, red, duplicate …
  title        text NOT NULL DEFAULT '',
  ended        text,                            -- passed, flagged, retry, left … (null: still on screen)
  became       text NOT NULL DEFAULT '',
  settled      text,
  settled_at   timestamptz,
  settled_by   text NOT NULL DEFAULT '',
  box          text,
  candidates   text NOT NULL DEFAULT '',
  auto         boolean NOT NULL DEFAULT false,
  unsettled    boolean NOT NULL DEFAULT false  -- scanjournal isUnsettled at import; the view adds reads left open over 30 min
);
CREATE INDEX IF NOT EXISTS scan_read_day ON scan_read(day, station_id);
CREATE INDEX IF NOT EXISTS scan_read_run ON scan_read(run_id);

-- The history of every garment, only ever added to: pass, manual (by hand),
-- flagged, missing, short, undo (un-check / take back) …
CREATE TABLE IF NOT EXISTS garment_event (
  id           bigserial PRIMARY KEY,
  source_key   text NOT NULL UNIQUE,            -- the hub's event key: the same scan sent twice is one row
  garment_id   bigint NOT NULL REFERENCES garment(id) ON DELETE CASCADE,
  run_id       bigint REFERENCES run(id) ON DELETE CASCADE,
  read_id      bigint REFERENCES scan_read(id),
  station_id   text REFERENCES station(id),
  operator_id  bigint REFERENCES operator(id),
  kind         text NOT NULL,                   -- the station's status word
  day          date NOT NULL,                   -- the floor's date of the stamp
  at           timestamptz,                     -- null only when the station sent a stamp that does not parse
  reason       text NOT NULL DEFAULT '',
  resolution   text NOT NULL DEFAULT '',
  camera_read  text NOT NULL DEFAULT '',
  typed        text NOT NULL DEFAULT '',
  off_roster   boolean NOT NULL DEFAULT false,
  dup          boolean NOT NULL DEFAULT false,
  -- Worked out by the importer with the day sheet's own rules (export.js undidPass), so the
  -- views count exactly what the Excel day sheet counts.
  undid_pass   boolean NOT NULL DEFAULT false,
  undid_manual boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS garment_event_day ON garment_event(day, station_id);
CREATE INDEX IF NOT EXISTS garment_event_garment ON garment_event(garment_id);
CREATE INDEX IF NOT EXISTS garment_event_run ON garment_event(run_id);

-- The reasons menu as data. Old wordings stay as retired rows, so old flags keep their meaning.
CREATE TABLE IF NOT EXISTS reason (
  id         text PRIMARY KEY,
  label      text NOT NULL UNIQUE,
  area       text NOT NULL DEFAULT '',
  category   text NOT NULL DEFAULT 'Other',
  route      text NOT NULL DEFAULT '',
  only_for   text,                              -- stitched, sublimated
  fix_in_place boolean NOT NULL DEFAULT false,
  asks_where boolean NOT NULL DEFAULT false,
  retired    boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS flag (
  event_id     bigint PRIMARY KEY REFERENCES garment_event(id) ON DELETE CASCADE,
  reason_id    text REFERENCES reason(id),
  reason_text  text NOT NULL DEFAULT '',        -- as flagged ("… — found after it passed" kept)
  category     text NOT NULL DEFAULT 'Other',
  route        text NOT NULL DEFAULT '',
  resolution   text NOT NULL DEFAULT '',
  garment_kind text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS flag_spot (
  flag_event_id bigint NOT NULL REFERENCES flag(event_id) ON DELETE CASCADE,
  n             integer NOT NULL,
  side          text NOT NULL DEFAULT '',
  x             real,
  y             real,
  area          text NOT NULL DEFAULT '',
  PRIMARY KEY (flag_event_id, n)
);

-- A picture on disk; the database keeps its path. The file goes after
-- setting photo_retention_days (30 by default); the row stays, marked purged.
CREATE TABLE IF NOT EXISTS photo (
  id            bigserial PRIMARY KEY,
  sha256        text NOT NULL UNIQUE,
  kind          text NOT NULL,                  -- scan, damage, read
  path          text NOT NULL,
  bytes         integer NOT NULL DEFAULT 0,
  mime          text NOT NULL DEFAULT 'image/jpeg',
  taken_at      timestamptz,
  purged_at     timestamptz
);
CREATE TABLE IF NOT EXISTS photo_link (
  photo_id   bigint NOT NULL REFERENCES photo(id) ON DELETE CASCADE,
  event_id   bigint REFERENCES garment_event(id) ON DELETE CASCADE,
  read_id    bigint REFERENCES scan_read(id) ON DELETE CASCADE,
  n          integer NOT NULL DEFAULT 0,
  CHECK ((event_id IS NULL) <> (read_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS photo_link_event ON photo_link(event_id, photo_id) WHERE event_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS photo_link_read ON photo_link(read_id, photo_id) WHERE read_id IS NOT NULL;

-- Boxes belong to a ship group, so orders that ship together can share one.
CREATE TABLE IF NOT EXISTS box (
  id             bigserial PRIMARY KEY,
  source_key     text NOT NULL UNIQUE,          -- order|run stamp|box name
  ship_group_id  bigint REFERENCES ship_group(id),
  order_id       bigint REFERENCES orders(id),  -- the order it was opened for
  run_id         bigint REFERENCES run(id) ON DELETE SET NULL,
  box_no         text NOT NULL,                 -- "3", or "5.1" on an older order
  group_key      text NOT NULL DEFAULT '',      -- the team or size it is for (the bin map's key)
  label          text NOT NULL DEFAULT '',
  size           text,                          -- small, medium, large, bag
  weight_lb      numeric,
  opened_at      timestamptz,
  closed_at      timestamptz
);
ALTER TABLE garment DROP CONSTRAINT IF EXISTS garment_box_fk;
ALTER TABLE garment ADD CONSTRAINT garment_box_fk FOREIGN KEY (box_id) REFERENCES box(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS box_item (
  box_id      bigint NOT NULL REFERENCES box(id) ON DELETE CASCADE,
  garment_id  bigint NOT NULL REFERENCES garment(id) ON DELETE CASCADE,
  in_at       timestamptz,
  out_at      timestamptz,
  PRIMARY KEY (box_id, garment_id)
);

-- Settings and what the floor teaches.
CREATE TABLE IF NOT EXISTS inspection_check (
  id     text PRIMARY KEY,
  label  text NOT NULL,
  sort   integer NOT NULL DEFAULT 0,
  quick  boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS setting (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  changed_by  text NOT NULL DEFAULT '',
  changed_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO setting(key, value, changed_by) VALUES
  ('photo_retention_days', '30'::jsonb, 'default (Noam, 1 Dec 2026)'),
  ('active_gap_minutes', '10'::jsonb, 'default (the day sheet)')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS box_answer (
  source_key  text PRIMARY KEY,
  box_id      bigint REFERENCES box(id) ON DELETE SET NULL,
  counts      jsonb NOT NULL DEFAULT '{}'::jsonb,
  size        text NOT NULL DEFAULT '',
  stitched    boolean,
  at          timestamptz
);
CREATE TABLE IF NOT EXISTS box_weight (
  source_key  text PRIMARY KEY,
  box_id      bigint REFERENCES box(id) ON DELETE SET NULL,
  counts      jsonb NOT NULL DEFAULT '{}'::jsonb,
  size        text NOT NULL DEFAULT '',
  weight_lb   numeric,
  at          timestamptz
);

-- Logs.
CREATE TABLE IF NOT EXISTS attention_spell (
  run_id      bigint NOT NULL REFERENCES run(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('idle', 'away')),
  started_at  timestamptz NOT NULL,
  seconds     numeric NOT NULL DEFAULT 0,
  PRIMARY KEY (run_id, kind, started_at)
);
CREATE TABLE IF NOT EXISTS help_call (
  source_key   text PRIMARY KEY,
  station_id   text REFERENCES station(id),
  operator     text NOT NULL DEFAULT '',
  screen       text NOT NULL DEFAULT '',
  topic        text NOT NULL DEFAULT '',
  order_number text NOT NULL DEFAULT '',
  called_at    timestamptz,
  answered_at  timestamptz,                    -- the supervisor tapped On my way
  answered_by  text NOT NULL DEFAULT '',
  done_at      timestamptz                     -- gone from the hub (Done or cancelled); seen at the next import
);
CREATE TABLE IF NOT EXISTS print_job (
  id          bigserial PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  station_id  text REFERENCES station(id),
  kind        text NOT NULL,
  printer     text NOT NULL DEFAULT '',
  roll        text NOT NULL DEFAULT '',
  labels      integer NOT NULL DEFAULT 0,
  ok          boolean NOT NULL DEFAULT true,
  error       text NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS ai_usage (
  day          date NOT NULL,
  station_id   text NOT NULL DEFAULT '',
  model        text NOT NULL DEFAULT '',
  reads        integer NOT NULL DEFAULT 0,
  ms           bigint NOT NULL DEFAULT 0,
  tokens_in    bigint NOT NULL DEFAULT 0,
  tokens_out   bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (day, station_id, model)
);
CREATE TABLE IF NOT EXISTS audit_log (
  id      bigserial PRIMARY KEY,
  at      timestamptz NOT NULL DEFAULT now(),
  who     text NOT NULL DEFAULT '',
  action  text NOT NULL,
  target  text NOT NULL DEFAULT '',
  before  jsonb,
  after   jsonb
);
-- Each sync's last run: the importers move their window only after a good run (as 4D-MPC's BQ_Pull_Log).
CREATE TABLE IF NOT EXISTS sync_log (
  id          bigserial PRIMARY KEY,
  source      text NOT NULL,                    -- hub, paragon, website
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  ok          boolean,
  rows_in     integer NOT NULL DEFAULT 0,
  message     text NOT NULL DEFAULT '',
  window_from timestamptz
);
CREATE INDEX IF NOT EXISTS sync_log_source ON sync_log(source, started_at DESC);
