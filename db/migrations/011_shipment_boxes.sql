-- Shipments on the hub (src/lib/shipments.js; Arshil, 16 Dec 2026): the orders that go to the customer together, one box
-- counter for all of them, boxes any of their orders fills, and "Box N of Y" once the shipment is complete. The hub keeps
-- them in state.shipments; db/import-hub.js copies them here whole at every copy (the hub is the record).
-- Not the same as reporting.shipments (007), which is about orders that shipped short.

CREATE TABLE IF NOT EXISTS shipment (
  id                 text PRIMARY KEY,                 -- the hub's id, "S12"
  created_at         timestamptz,
  completed_at       timestamptz,                      -- every order finished, every box closed
  completed_by       text NOT NULL DEFAULT '',         -- the station that did the last of it (it prints Box N of Y)
  y                  integer,                          -- the boxes, once complete
  labels_printed_at  timestamptz,
  labels_printed_by  text NOT NULL DEFAULT '',
  stale_y            integer,                          -- opened again by a late order: what Y its labels said
  copied_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shipment_order (
  shipment_id   text NOT NULL REFERENCES shipment(id) ON DELETE CASCADE,
  order_number  text NOT NULL,
  path          text NOT NULL DEFAULT '',              -- inspected, counted, packed (the Packer), outside (typed in on the board)
  state         text NOT NULL DEFAULT 'named',         -- named, running, finished
  station_id    text NOT NULL DEFAULT '',
  finished_at   timestamptz,
  added_at      timestamptz,
  PRIMARY KEY (shipment_id, order_number)
);
CREATE INDEX IF NOT EXISTS shipment_order_number ON shipment_order(order_number);

CREATE TABLE IF NOT EXISTS shipment_box (
  shipment_id      text NOT NULL REFERENCES shipment(id) ON DELETE CASCADE,
  n                integer NOT NULL,                   -- the box's number in the shipment
  state            text NOT NULL,                      -- open, closed
  holder           text NOT NULL DEFAULT '',           -- the station whose Packing screen has it ('' = let go)
  place            text NOT NULL DEFAULT '',           -- where it was last
  started_order    text NOT NULL DEFAULT '',
  started_station  text NOT NULL DEFAULT '',
  started_at       timestamptz,
  closed_at        timestamptz,
  closed_station   text NOT NULL DEFAULT '',
  closed_order     text NOT NULL DEFAULT '',
  weight_lb        numeric(6,1),
  size             text NOT NULL DEFAULT '',
  was              jsonb,                              -- renumbered when two shipments joined: { shipment, n }
  relabel          boolean NOT NULL DEFAULT false,
  PRIMARY KEY (shipment_id, n)
);

CREATE TABLE IF NOT EXISTS shipment_box_item (
  shipment_id   text NOT NULL,
  n             integer NOT NULL,
  order_number  text NOT NULL,
  item_id       text NOT NULL,                         -- the roster row's id in its order (or the form's own id)
  number        text NOT NULL DEFAULT '',
  name          text NOT NULL DEFAULT '',
  size          text NOT NULL DEFAULT '',
  team          text NOT NULL DEFAULT '',
  item          text NOT NULL DEFAULT '',
  style         text NOT NULL DEFAULT '',
  outside       boolean NOT NULL DEFAULT false,       -- packed by hand (an order typed in on the board)
  put_in_at     timestamptz,
  PRIMARY KEY (shipment_id, order_number, item_id),   -- a garment is in one box of its shipment
  FOREIGN KEY (shipment_id, n) REFERENCES shipment_box(shipment_id, n) ON DELETE CASCADE
);

-- One row a box of a shipment: its orders, where it is, what is in it, and Box N of Y once known.
CREATE OR REPLACE VIEW reporting.shipment_boxes AS
SELECT s.id AS shipment_id, b.n, s.y, (s.completed_at IS NOT NULL) AS complete, b.state, b.holder, b.place,
       b.closed_station, b.closed_at, b.weight_lb, b.size,
       count(i.item_id) AS garments,
       coalesce(string_agg(DISTINCT i.order_number, ' + '), '') AS orders,
       count(i.item_id) FILTER (WHERE i.outside) AS packed_by_hand
FROM shipment s
JOIN shipment_box b ON b.shipment_id = s.id
LEFT JOIN shipment_box_item i ON i.shipment_id = b.shipment_id AND i.n = b.n
GROUP BY s.id, b.n, s.y, s.completed_at, b.state, b.holder, b.place, b.closed_station, b.closed_at, b.weight_lb, b.size;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jqc_reader') THEN
    GRANT SELECT ON reporting.shipment_boxes TO jqc_reader;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'jqc_reader not given shipment_boxes: %', SQLERRM;
END $$;
