# Connecting Paragon: the last step

The server pulls Paragon's orders by itself every 15 minutes, as soon as it can reach them. Everything except the
connection is built and tested: the query (`db/paragon/pull.sql`), the importer (`db/import-paragon.js`, as
4D-MPC's), the timer and the log (`db/pulls.js`), and the place the connection goes (`db/paragon/source.js`,
the block marked **THE CONNECTION**). Built 9 Dec 2026 on the `database` branch; nobody had access to Paragon's
data then, so **the BigQuery call has only run against a stand-in, never the real table.**

## How Paragon's data reaches us

Paragon (ParagonERP) is not asked directly. Paragon copies its orders every 15 minutes into one BigQuery table,
`na-production.athleticknit.AK-Orders_Detail_Report_STORED` (one row per order line, the order's details repeated
on each). 4D-MPC already reads it with the service account `sa-4d-paragon` in project `ak-erp-bq-import`.
Jersey QC reads the same table the same way.

The order of preference, on the order screen and in the database: **Paragon first** (customer, due date, rush,
order type, styles, sizes and quantities, decoration, status, notes), **the website second** (the rosters, and any
detail Paragon left empty: colours, decoration departments, ship to).

## The three settings (`.env.local` on the server PC)

| `PARAGON_SOURCE` | What happens | Also needs |
|---|---|---|
| `off` (or not set) | Paragon is not pulled. The website still works. | nothing |
| `file` | At every pull, a dump of `pull.sql`'s rows is read from a file (JSON array or CSV): for a dump another program makes (4D-MPC's scheduler, a Windows task) | `PARAGON_FILE=C:\path\to\paragon.json` |
| `bigquery` | At every pull, `pull.sql` runs on BigQuery for the orders created or changed since the last good pull minus 30 minutes | `PARAGON_BQ_PROJECT`, credentials, the package (below) |

Other settings: `JQC_PULL_MINUTES` (default 15; `0` = only by hand), `PARAGON_BQ_LOCATION` (default `US`).

## Finishing the BigQuery connection

1. **The package.** In the server's folder: `npm install @google-cloud/bigquery`. Commit `package.json` and
   `package-lock.json`. (It is loaded only when `PARAGON_SOURCE=bigquery`, so nothing else needs it.)
2. **Credentials**, one of:
   - **A key file** for a service account that can read the table and run query jobs in the billing project
     (BigQuery Data Viewer on the dataset, BigQuery Job User on the project). Put it **outside the project folder
     and outside OneDrive**, e.g. `C:\JerseyQC-secrets\paragon-bq.json`, and set `PARAGON_BQ_KEYFILE` to it. Never
     commit it.
   - **Google's default credentials**, the way 4D-MPC impersonates `sa-4d-paragon`: install the Google Cloud CLI, then
     `gcloud auth application-default login --impersonate-service-account sa-4d-paragon@ak-erp-bq-import.iam.gserviceaccount.com`
     (check the account's exact address). Leave `PARAGON_BQ_KEYFILE` empty.
3. **`.env.local`** on the server PC:
   ```
   PARAGON_SOURCE=bigquery
   PARAGON_BQ_PROJECT=ak-erp-bq-import
   PARAGON_BQ_KEYFILE=C:\JerseyQC-secrets\paragon-bq.json
   ```
4. **One pull by hand**, in the server's folder: `npm run db -- pull paragon`. It prints how many rows and orders
   came in. A failure prints Google's message and changes nothing.
5. **Check a few orders against Paragon**: `npm run db -- status`, then in pgAdmin:
   `SELECT order_number, customer_name, due_date, rush, order_type, paragon_status FROM orders WHERE source = 'paragon' ORDER BY synced_at DESC LIMIT 20;`
   and the lines: `SELECT * FROM order_item WHERE order_id = (SELECT id FROM orders WHERE order_number = '…');`.
   `pull.sql`'s column names follow 4D-MPC's query but had never run against the table (docs/PARAGON.md): a wrong
   name shows up here as an error or an empty column. Fix it in `pull.sql`, keeping its two 14-day bounds (the
   server replaces them with `@since`; a test checks they are there).
6. **Restart the server.** Its log says `pulls: 15 min · Paragon on (bigquery, BigQuery project …)`. From then on
   every 15 minutes: Paragon, then the website's rosters of the open orders. `GET /api/db/status` (on the server
   PC) shows the last pull of each, and `POST /api/db/pull?source=paragon` pulls now.

## If the connection is made differently

Anything that ends in an array of rows with `pull.sql`'s column names works. Replace the body of `queryBigQuery` in
`db/paragon/source.js` (keep its name and what it returns), or write the rows to a file and use
`PARAGON_SOURCE=file`. The tests in `db/__tests__/pulls.test.js` show what the importer expects.

## What it costs and what it guards

- Each query is capped at 1 GB billed (`maximumBytesBilled`, as 4D-MPC) and labelled `app=jersey-qc`.
- A pull that reaches `pull.sql`'s limit (500,000 rows) is refused: its last order could be cut short.
- An order already started on the floor is never overwritten: Paragon's change becomes a note on it.
- Every pull leaves a row in `sync_log` (source `paragon`): when, from where, how many rows, the window, the error.
