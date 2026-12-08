-- Partial shipments (docs/DATABASE-CHANGES.md item 8; Noam, 8 Dec 2026: "that info will be needed", the reports to be
-- Jersey QC's own, not 4D-MPC's). An order ships short when the supervisor's Ship short leaves garments behind (out
-- for repair, missing): what is ready goes now, the rest follows. The station keeps what has gone (printed.shipped)
-- and, since 8 Dec 2026, sends it to the hub, which stamps each garment when it went (hub-plugin.js shipmentOf).

-- The run's first shipment: when it went and how many garments went in it.
ALTER TABLE run ADD COLUMN IF NOT EXISTS shipped_short_at timestamptz;
ALTER TABLE run ADD COLUMN IF NOT EXISTS shipped_first_count integer;
-- When the garment left: in the first shipment (= run.shipped_short_at), or later. None on an order that did not ship
-- short (it went when the run finished).
ALTER TABLE garment ADD COLUMN IF NOT EXISTS shipped_at timestamptz;

-- One row per run that shipped short: the first shipment, what followed, what has still to go.
CREATE OR REPLACE VIEW reporting.shipments AS
SELECT r.id AS run_id, o.order_number, coalesce(c.name, o.customer_name) AS customer, r.station_id AS station,
       r.shipped_short_at, r.shipped_first_count,
       count(g.id) FILTER (WHERE g.shipped_at IS NOT NULL AND g.shipped_at > r.shipped_short_at) AS followed,
       max(g.shipped_at) AS last_shipped_at,
       count(g.id) FILTER (WHERE g.on_roster AND g.shipped_at IS NULL AND g.status <> 'removed') AS still_to_ship,
       round(extract(epoch FROM max(g.shipped_at) - r.shipped_short_at)::numeric / 86400, 1) AS days_to_complete
FROM run r
JOIN orders o ON o.id = r.order_id
LEFT JOIN customer c ON c.id = o.customer_id
LEFT JOIN garment g ON g.order_id = r.order_id AND g.run_stamp = r.run_stamp
WHERE r.shipped_short_at IS NOT NULL AND NOT o.is_demo
GROUP BY r.id, o.order_number, c.name, o.customer_name;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jqc_reader') THEN
    GRANT SELECT ON reporting.shipments TO jqc_reader;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'jqc_reader not given shipments: %', SQLERRM;
END $$;
