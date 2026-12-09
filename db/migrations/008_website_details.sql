-- The website's own order details, kept (the co-op, 9 Dec 2026). The server pulls two sources for an order: Paragon
-- (first choice: the order header, styles, sizes and quantities, decoration, status) and the website (the rosters, and
-- the details Paragon may lack). Until now the website's details (guide v1.1: due date, rush, team, decoration
-- departments, colours, ship to, buyer, sales rep, repeat) were shown on the order screen and then lost.
--
-- orders.website: the newest details the website gave for the order (websiteOrderOf in db/rosters.js), whole.
-- orders.website_at: when they were fetched. The order's own columns (due_date, rush, team_reference) take the
-- website's value only while Paragon has not reached the order (content_hash IS NULL) and the column is empty;
-- Paragon's first pull then writes its own (import-paragon.js, "first sight").
ALTER TABLE orders ADD COLUMN IF NOT EXISTS website jsonb;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS website_at timestamptz;
