// Paragon orders into the database, the way 4D-MPC takes them (AK-MPC
// BQ_Pull_Orders / BQ_Order_Upsert, 1 Dec 2026):
//
//   - the source is `na-production.athleticknit.AK-Orders_Detail_Report_STORED`, one row per order
//     LINE with the header repeated on every row (db/paragon/pull.sql is the query; its columns are
//     4D-MPC's names: number, order_status, otype, customer, customer_name, due, rush, magento_id,
//     notepad, team, csr, lines_id, item_name, style, ms, pt, gender, scale, size, qty …);
//   - a new order is taken unless it is void; temp and on_hold are kept with their status (not shown
//     as ready);
//   - a known order is compared by a hash of status, type, due date, rush and its sorted "SKU x qty"
//     lines. Same hash: only the information fields are refreshed (customer, notepad, team, web link).
//     Different hash: the order is updated, UNLESS Jersey QC has started it (a run exists); then
//     nothing on it changes and a note says what Paragon changed (4D-MPC does the same once an order
//     is pushed);
//   - Paragon wins over the website on the customer (Noam, 1 Dec 2026);
//   - garment type, garment kind and STOP sign are filled from Paragon only while Jersey QC has none
//     (Paragon is right for most things, not all: the operator's choice is never overwritten), and
//     `orders.prefilled` says which ones came from Paragon.
//
//   importParagonRows(db, rows, { now }) → { orders, added, updated, unchanged, held, skipped, changedAfterStart }
import crypto from "node:crypto";
import { styleKind } from "../src/lib/garments.js";

// The production types that are garments (4D-MPC BQ_Convert_Order.4dm:35). Anything else is a
// decoration (TT Names/Num, EMB FL/SL, SP Logo, DTF, PT …), except Misc or blank: "other".
export const GARMENT_TYPES = new Set(["Sub Jer", "Sub Socks", "C&S Jer", "C&S Socks", "Sub PS", "Knit Socks", "Sub Pants", "Sub Shorts", "C&S Pants", "C&S Shorts", "Knit Toque", "Stock"]);
const S = v => (v === null || v === undefined ? "" : String(v).trim());

export function decorationKind(pt, code = "") {
  const p = `${S(pt)} ${S(code)}`.toUpperCase();
  if (/\bSTOP\b/.test(p)) return "stop_sign";
  if (/^TT|\bTWILL\b|\bTT\b/.test(p)) return "twill";
  if (/EMB/.test(p)) return "embroidery";
  if (/DTF/.test(p)) return "dtf";
  if (/^SP\b|SCREEN/.test(p)) return "screen_print";
  if (/^PT|PATCH/.test(p)) return "patch";
  return "other";
}
const lineKind = pt => (GARMENT_TYPES.has(S(pt)) ? "garment" : !S(pt) || /^misc$/i.test(S(pt)) ? "other" : "decoration");
// Paragon's order type → the station's garment type, only where it is sure.
const garmentTypeOf = otype => (/^Sublimation/i.test(S(otype)) ? "sublimated" : "");
export const webOrderUrl = id => (S(id) ? `https://www.athleticknit.com/clients/sales/adminprint/order_id/${S(id)}/` : null);
const dateOf = v => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(S(v)); return m ? m[1] : null; };
const bool = v => v === true || /^(true|1|yes)$/i.test(S(v));

// The 4D-MPC summary hash: status, type, due date, rush and the sorted "SKU x qty" of every line.
export function contentHash(o) {
  const lines = o.lines.map(l => `${S(l.item_name)} x ${Number(l.qty) || 0}`).sort();
  return crypto.createHash("md5").update(JSON.stringify([S(o.order_status), S(o.otype), dateOf(o.due), bool(o.rush), lines])).digest("hex");
}

// The dump's rows → one object per order number.
export function groupOrders(rows) {
  const by = new Map();
  for (const r of rows || []) {
    const n = S(r.number); if (!n) continue;
    const o = by.get(n) || { ...r, number: n, lines: [] };
    if (!isNaN(Number(r.lines_id)) || S(r.item_name)) o.lines.push(r);
    by.set(n, o);
  }
  return [...by.values()];
}

export async function importParagonRows(db, rows, { now = new Date() } = {}) {
  const orders = groupOrders(rows);
  const out = { orders: orders.length, added: 0, updated: 0, unchanged: 0, held: 0, skipped: 0, changedAfterStart: 0 };
  return db.tx(async t => {
    const log = (await t.query("INSERT INTO sync_log (source, started_at) VALUES ('paragon', $1) RETURNING id", [now.toISOString()])).rows[0].id;
    for (const o of orders) {
      const status = S(o.order_status).toLowerCase();
      const hash = contentHash(o);
      const have = (await t.query(`SELECT o.id, o.content_hash, o.garment_type, o.garment_kind, o.has_stop_sign, o.prefilled,
          EXISTS (SELECT 1 FROM run r WHERE r.order_id = o.id) AS started FROM orders o WHERE order_number = $1`, [o.number])).rows[0];
      if (!have && status === "void") { out.skipped++; continue; }
      if (status === "temp" || status === "on_hold") out.held++;

      // The customer: Paragon's account code and name.
      let customerId = null;
      if (S(o.customer)) {
        customerId = Number((await t.query(`INSERT INTO customer (account_no, name) VALUES ($1, $2)
          ON CONFLICT (account_no) DO UPDATE SET name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE customer.name END, updated_at = now()
          RETURNING id`, [S(o.customer), S(o.customer_name)])).rows[0].id);
      }
      const payload = { number: o.number, rows: o.lines.length ? o.lines : [o] };
      const bodyHash = crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
      await t.query(`INSERT INTO source_payload (source, ref, body_hash, body, fetched_at) VALUES ('paragon', $1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [o.number, bodyHash, JSON.stringify(payload), now.toISOString()]);

      const garments = o.lines.filter(l => lineKind(l.pt) === "garment");
      const decos = o.lines.filter(l => lineKind(l.pt) === "decoration");
      // The garment kind of the style with the most pieces (4D-MPC takes the master style with the most pieces).
      const pieces = new Map();
      for (const l of garments) { const k = styleKind(S(l.ms) || S(l.style) || S(l.item_name)); if (k) pieces.set(k, (pieces.get(k) || 0) + (Number(l.qty) || 0)); }
      const kind = [...pieces].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
      const stop = decos.some(l => decorationKind(l.pt, S(l.style) || S(l.item_name)) === "stop_sign");
      const gtype = garmentTypeOf(o.otype);
      const info = [customerId, S(o.customer_name), S(o.team), webOrderUrl(o.magento_id), S(o.magento_id) || null, Number(o.order_id) || null, status, now.toISOString()];

      let orderId;
      if (!have) {
        const prefilled = { ...(gtype ? { garment_type: true } : {}), ...(kind ? { garment_kind: true } : {}), ...(stop ? { has_stop_sign: true } : {}) };
        orderId = Number((await t.query(`INSERT INTO orders (order_number, customer_id, customer_name, team_reference, web_order_url, web_order_id, paragon_id, paragon_status, synced_at,
            due_date, rush, order_type, garment_type, garment_kind, has_stop_sign, content_hash, source, prefilled)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'paragon', $17) RETURNING id`,
          [o.number, ...info, dateOf(o.due), bool(o.rush), S(o.otype), gtype, kind, stop || null, hash, JSON.stringify(prefilled)])).rows[0].id);
        out.added++;
      } else {
        orderId = Number(have.id);
        // Information fields always follow Paragon.
        await t.query(`UPDATE orders SET customer_id = coalesce($2, customer_id), customer_name = CASE WHEN $3 <> '' THEN $3 ELSE customer_name END,
            team_reference = $4, web_order_url = coalesce($5, web_order_url), web_order_id = coalesce($6, web_order_id), paragon_id = coalesce($7, paragon_id),
            paragon_status = $8, synced_at = $9, updated_at = now() WHERE id = $1`, [orderId, ...info]);
        if (have.content_hash === hash) { out.unchanged++; }
        else if (have.started) {
          // Jersey QC is working on it: change nothing, say what Paragon changed.
          out.changedAfterStart++;
          const was = (await t.query(`SELECT due_date, rush, order_type FROM orders WHERE id = $1`, [orderId])).rows[0];
          const diff = [
            dateOf(o.due) !== (was.due_date ? String(was.due_date).slice(0, 10) : null) ? `due ${was.due_date ? String(was.due_date).slice(0, 10) : "none"} → ${dateOf(o.due) || "none"}` : "",
            bool(o.rush) !== was.rush ? `rush ${was.rush ? "yes" : "no"} → ${bool(o.rush) ? "yes" : "no"}` : "",
            S(o.otype) !== was.order_type ? `type ${was.order_type || "none"} → ${S(o.otype)}` : "",
            status === "void" ? "VOID in Paragon" : "",
          ].filter(Boolean);
          await t.query(`INSERT INTO order_note (order_id, source, source_ref, body, at) VALUES ($1, 'paragon_change', $2, $3, $4) ON CONFLICT DO NOTHING`,
            [orderId, hash, `Changed in Paragon after Jersey QC started it: ${diff.length ? diff.join("; ") : "the lines (styles or quantities)"}. Nothing was changed here.`, now.toISOString()]);
          continue;
        } else {
          const pre = have.prefilled || {};
          const keep = (col, mine, theirs) => (theirs && (!mine || pre[col]) ? { v: theirs, pre: true } : { v: mine, pre: !!pre[col] && mine === theirs });
          const ty = keep("garment_type", have.garment_type, gtype), ki = keep("garment_kind", have.garment_kind, kind);
          const st = have.has_stop_sign === null || pre.has_stop_sign ? { v: stop || null, pre: stop } : { v: have.has_stop_sign, pre: false };
          const prefilled = { ...(ty.pre ? { garment_type: true } : {}), ...(ki.pre ? { garment_kind: true } : {}), ...(st.pre ? { has_stop_sign: true } : {}) };
          await t.query(`UPDATE orders SET due_date = $2, rush = $3, order_type = $4, garment_type = $5, garment_kind = $6, has_stop_sign = $7, content_hash = $8, prefilled = $9 WHERE id = $1`,
            [orderId, dateOf(o.due), bool(o.rush), S(o.otype), ty.v || "", ki.v || "", st.v, hash, JSON.stringify(prefilled)]);
          await t.query(`DELETE FROM order_item WHERE order_id = $1 AND source = 'paragon'`, [orderId]);
          out.updated++;
        }
      }
      // The lines (only for an order not started: see above).
      if (!have || have.content_hash !== hash) {
        for (const l of o.lines) {
          const ref = S(l.lines_id) || `${S(l.item_name)}#${o.lines.indexOf(l)}`;
          const item = (await t.query(`INSERT INTO order_item (order_id, source, source_line_ref, sku, style_code, master_style, production_type, is_garment, gender, size, color, qty)
            VALUES ($1, 'paragon', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
            ON CONFLICT (order_id, source, source_line_ref) DO UPDATE SET sku = EXCLUDED.sku, style_code = EXCLUDED.style_code, master_style = EXCLUDED.master_style,
              production_type = EXCLUDED.production_type, is_garment = EXCLUDED.is_garment, gender = EXCLUDED.gender, size = EXCLUDED.size, color = EXCLUDED.color, qty = EXCLUDED.qty
            RETURNING id`, [orderId, ref, S(l.item_name), S(l.style), S(l.ms), S(l.pt), lineKind(l.pt) === "garment", S(l.gender), S(l.size), S(l.color), Number(l.qty) || 0])).rows[0];
          if (lineKind(l.pt) === "decoration") {
            await t.query(`INSERT INTO decoration (order_item_id, kind, code, production_type) VALUES ($1, $2, $3, $4)
              ON CONFLICT (order_item_id) DO UPDATE SET kind = EXCLUDED.kind, code = EXCLUDED.code, production_type = EXCLUDED.production_type`,
              [item.id, decorationKind(l.pt, S(l.style) || S(l.item_name)), S(l.style) || S(l.item_name), S(l.pt)]);
          }
        }
      }
      // The order's notepad (customer service writes here; there is no separate field: 4D-MPC).
      if (S(o.notepad)) {
        await t.query(`INSERT INTO order_note (order_id, source, source_ref, body, author, at) VALUES ($1, 'paragon', 'notepad', $2, $3, $4)
          ON CONFLICT (order_id, source, source_ref) DO UPDATE SET body = EXCLUDED.body, author = EXCLUDED.author, at = CASE WHEN order_note.body = EXCLUDED.body THEN order_note.at ELSE EXCLUDED.at END`,
          [orderId, S(o.notepad), S(o.csr), now.toISOString()]);
      }
    }
    await t.query("UPDATE sync_log SET finished_at = now(), ok = true, rows_in = $2, message = $3 WHERE id = $1",
      [log, (rows || []).length, JSON.stringify(out)]);
    return out;
  });
}
