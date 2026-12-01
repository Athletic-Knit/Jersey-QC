-- Paragon orders for Jersey QC: the dump `npm run db -- paragon <file>` reads.
--
-- The same source, columns and rules as 4D-MPC's import (AK-MPC
-- Project/Sources/Methods/BQ_Pull_Orders.4dm and docs/designs/bq-order-staging.md):
--   - one table, `AK-Orders_Detail_Report_STORED` (Paragon refreshes it every 15 minutes; not the view,
--     not the base tables, not the stale AK_Orders_… table with an underscore);
--   - one row per order LINE, the order header repeated on every row; no joins;
--   - dates in America/New_York; the due date is a NY date;
--   - the window: since the last good pull minus 30 minutes (Paragon's 15-minute refresh), by
--     created_on OR modified_on. A daily dump can use the last 14 days;
--   - the order types that reach production (Stock orders do not come to QC; add 'Stock' if they do).
-- Save the result as JSON (an array of rows) or CSV with these column names.
-- Run it as 4D-MPC does (service account sa-4d-paragon in project ak-erp-bq-import, impersonated
-- with gcloud; maximumBytesBilled 1 GB; label app=jersey-qc), or with AK-BigQuery/scripts/bq.ps1.
SELECT
  number,
  order_id,
  order_status,
  attributes_order_type_0 AS otype,
  company_name AS customer,
  company_attributes_description_0 AS customer_name,
  FORMAT_TIMESTAMP('%Y-%m-%d', created_on, 'America/New_York') AS created,
  FORMAT_TIMESTAMP('%Y-%m-%d', attributes_due_date_0, 'America/New_York') AS due,
  IFNULL(attributes_rush_order_0, FALSE) AS rush,
  FORMAT_TIMESTAMP('%Y-%m-%d %H:%M', modified_on, 'America/New_York') AS modified,
  REGEXP_EXTRACT(attributes_magento_internal_notes_0, r'Magento Catalog Order Id:[[:space:]]*([0-9]+)') AS magento_id,   -- Magento's entity id: the admin print link
  attributes_magento_order_no_of_0 AS magento_order_no,   -- the web order number (000505324): the website API's increment_id / magId
  attributes_team_name_reference_0 AS team,
  attributes_notepad_0 AS notepad,
  attributes_salesrep_verified_0 AS salesrep,
  attributes_entered_by1_0 AS csr,
  lines_id,
  item_name,
  lines_attributes_style_0 AS style,
  lines_attributes_color_0 AS color,
  item_attribute_cst_master_style AS ms,
  item_attributes_production_type_0 AS pt,
  item_attributes_gender_0 AS gender,
  item_attributes_scale_0 AS scale,
  item_attributes_size_0 AS size,
  lines_quantity AS qty
FROM `na-production.athleticknit.AK-Orders_Detail_Report_STORED`
WHERE (created_on >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 14 DAY)
    OR modified_on >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 14 DAY))
  AND attributes_order_type_0 IN ('Sublimation', 'Sublimation and personalized', 'Custom', 'Custom and personalized')
ORDER BY number, lines_id
LIMIT 500000   -- a pull that reaches this is refused: the last order could be cut short (4D-MPC)
