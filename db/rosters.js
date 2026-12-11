// Rosters from the website (docs/Rosters-REST-API-Integration-Guide.pdf): fetched by order
// number, kept as they came (roster_import + roster_line), and turned into garments
// when the order starts.
//
//   fetchOrderRosters({ magId | paragonNumber, token, base, fetch })  → the API's order list
//   rosterLinesOf(apiOrder)          → the roster lines (one per player, in the station's size words)
//   importWebsiteRosters(db, orderNumber, apiOrders, { now })          → { imports, lines, warning }
//   startOrderFromRoster(db, orderNumber)                              → garments made (0 when it has some)
//
// The token is the website's Bearer token (AK_ROSTERS_TOKEN in .env.local on the server, never in git).
// Paragon wins over the website on the customer (Noam, 1 Dec 2026): the website's
// account never replaces one Paragon set. A roster that comes in again for an order
// already started is not merged: the differences go to roster_warning for the supervisor
// (Noam, 1 Dec 2026: after finishing starts it rarely changes).
// Guides: docs/WEBSITE-ROSTERS.md (the API and its sizes), docs/features/ORDER-SOURCES.md.
import crypto from "node:crypto";
import { cleanText, dbJson } from "./clean.js";

export const ROSTERS_BASE = "https://www.athleticknit.com/rest/V1/ak/rosters";
const S = v => (v === null || v === undefined ? "" : cleanText(String(v)).trim());

// One call. The API answers a JSON array with one element (the guide's "Response format").
// timeoutMs: a website that does not answer is given up after 8 s (review, 2 Dec 2026: the station waited on "Looking up…").
export async function fetchOrderRosters({ magId = "", paragonNumber = "", token = process.env.AK_ROSTERS_TOKEN, base = ROSTERS_BASE, fetch: f = globalThis.fetch, timeoutMs = 8000 } = {}) {
  if (!token) throw new Error("No Rosters API token: set AK_ROSTERS_TOKEN in .env.local on the server");
  if (!S(magId) && !S(paragonNumber)) throw new Error("magId or paragonNumber is required");
  const q = new URLSearchParams(S(magId) ? { magId: S(magId) } : { paragonNumber: S(paragonNumber) });
  let res;
  try { res = await f(`${base}/order?${q}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) }); }
  catch (e) { throw new Error(e?.name === "TimeoutError" || e?.name === "AbortError" ? `the website did not answer in ${Math.round(timeoutMs / 1000)} s` : (e?.message || "the website could not be reached")); }
  const body = await res.json().catch(() => null);
  if (res.status === 404) return [];
  if (!res.ok) {
    // The message carries %1 / %resources placeholders, filled from parameters (the guide's "Errors").
    const params = Array.isArray(body?.parameters) ? body.parameters : Object.values(body?.parameters || {});
    const msg = S(body?.message).replace(/%(\w+)/g, (m, k) => (/^\d+$/.test(k) ? S(params[Number(k) - 1]) : S(body?.parameters?.[k] ?? m)));
    throw new Error(`Rosters API ${res.status}: ${msg || res.statusText}`);
  }
  const data = Array.isArray(body) ? body[0] : body;
  return Array.isArray(data?.orders) ? data.orders : [];
}

// The website's size → the station's words: A-M, Y-L, L-S (Adult, Youth, Ladies), and an adult goalie cut as the
// station types it, "A-4XL Goalie" (the website's group goalie_cut_sizes, "Adult Goalie Cut": seen 2 Dec 2026).
// The groups seen on real orders (2 Dec 2026), more than the API guide lists: adult_sizes, men_sizes (Men),
// youth_sizes, ladies_sizes, goalie_cut_sizes (Adult Goalie Cut), adult_goalie_cut_down_sizes (Adult Goalie Cut-Down
// Sleeves), youth_goalie_cut_sizes (Youth Goalie Cut). The letter comes from the group's words: youth → Y,
// ladies / women / girls → L, adult / men / goalie → A; any goalie group is a goalie size. One size is "OS", as
// Paragon's O/S is.
// Socks (sock_intermediate_sizes, guide v1.1, 24 Nov 2026) keep the website's own size: no Adult / Youth letter (no
// roster with it was seen in 200 recent ones, 8 Dec 2026, so its labels are not known yet).
export function sizeOf(p) {
  const words = `${S(p?.size_group)} ${S(p?.size_group_label)}`.toLowerCase().replace(/_/g, " ");
  if (/\bsocks?\b/.test(words)) { const s = S(p?.size_label || p?.size); return /^(OS|O\/S|ONE SIZE)$/i.test(s) ? "OS" : s; }
  const goalie = /goalie/.test(words);
  const g = /youth|boys?\b|kids?\b/.test(words) ? "Y" : /ladies|women|girls?\b/.test(words) ? "L" : /adult|\bmen\b|mens\b|goalie/.test(words) ? "A" : "";
  const sz = S(p?.size_label || p?.size).toUpperCase();
  if (!sz) return "";
  if (sz === "OS" || sz === "O/S" || /^ONE SIZE$/.test(sz)) return "OS";
  const size = g && !/^[AYL]-/.test(sz) ? `${g}-${sz}` : sz;
  return goalie ? `${size} Goalie` : size;
}
// The items of an API order that are this Paragon order's. A web order is often split into several Paragon orders
// (jerseys, socks, twill: "276745,276746,276747"), each item naming its own (item.paragon_number); asked by the
// Magento number the API returns every sibling's items (seen 2 Dec 2026). No order number: every item.
export const itemsOf = (apiOrder, orderNumber = "") => (apiOrder?.items || []).filter(i => !S(orderNumber) || !S(i?.paragon_number)
  || S(i.paragon_number).split(",").map(x => x.trim()).includes(S(orderNumber)));
// One API order → its roster lines, item by item (only this Paragon order's items when it is given). An item with
// no roster (socks, a stock line) has none.
export function rosterLinesOf(apiOrder, orderNumber = "") {
  const out = [];
  for (const item of itemsOf(apiOrder, orderNumber)) {
    const roster = item?.roster;
    if (!roster) continue;
    for (const p of roster.players || []) {
      out.push({ roster_id: S(roster.id), roster_name: S(roster.name), source_ref: S(p.id), number: S(p.number), name: S(p.name),
        team: S(p._team_name) || S(roster.name), size: sizeOf(p), style: S(item.sku), qty: 1,
        extra: Object.fromEntries(Object.entries({ ca: p.ca, sponsor: p.sponsor_name, color: p.color, notes: p.notes, size_code: p.size, size_group: p.size_group,
          item_id: item.item_id, sport: roster.sport, sort_by: roster.sort_by }).filter(([, v]) => v !== null && v !== undefined && v !== "")) });
    }
  }
  return out;
}
// The order's own details on the website (guide v1.1, 27 Nov 2026), for the order screen when Paragon has none: the
// customer (the order's account, else a roster's), the order form's due date, rush, the decoration departments,
// the fabrics' colours, ship to, buyer, sales rep, a repeat, the main style. From this Paragon order's items and
// their rosters only. Null when the website has nothing for it.
export function websiteOrderOf(apiOrders, orderNumber = "") {
  for (const ao of apiOrders || []) {
    const items = itemsOf(ao, orderNumber);
    if (!items.length) continue;
    const rosters = items.map(i => i?.roster).filter(Boolean);
    const first = k => rosters.map(r => r?.[k]).find(v => v !== null && v !== undefined && S(v) !== "");
    const acct = S(ao.account_no) || S(ao.account_name) ? ao : rosters.find(r => S(r?.account_no) || S(r?.account_name)) || {};
    const departments = [...new Set(rosters.flatMap(r => (Array.isArray(r?.decoration_departments) ? r.decoration_departments : []).map(S).filter(Boolean)))];
    const colours = [];
    for (const r of rosters) for (const pi of Array.isArray(r?.product_info) ? r.product_info : []) for (const f of Array.isArray(pi?.fabrics) ? pi.fabrics : []) {
      const c = { fabric: S(f?.fabric), colour: S(f?.colour_name), code: /^#[0-9a-f]{3,8}$/i.test(S(f?.colour_code)) ? S(f.colour_code) : "" };
      if (c.colour && !colours.some(x => x.fabric === c.fabric && x.colour === c.colour)) colours.push(c);
    }
    const qty = new Map();
    for (const i of items) if (S(i?.sku)) qty.set(S(i.sku), (qty.get(S(i.sku)) || 0) + (Number(i.qty_ordered) || 0));
    const rep = S(first("sales_rep_name")), ext = S(first("sales_rep_ext")), due = S(first("order_form_due_date")), rep2 = S(first("repeat_similar")), repNo = S(first("repeat_similar_no"));
    return { customer: S(acct.account_name), account: S(acct.account_no), due: /^\d{4}-\d{2}-\d{2}/.test(due) ? due.slice(0, 10) : "",
      rush: rosters.some(r => Number(r?.rush) === 1), departments, colours, shipTo: S(first("ship_to")), buyer: S(first("buyer_name")),
      salesRep: rep ? `${rep}${ext ? ` (ext ${ext})` : ""}` : "", repeat: rep2 ? `${rep2}${repNo ? ` of ${repNo}` : ""}` : "",
      team: S(ao.team_name_reference) || S(rosters[0]?.name), webOrder: S(ao.increment_id), style: [...qty].sort((a, b) => b[1] - a[1])[0]?.[0] || "" };
  }
  return null;
}
// A line as it is compared: case does not count; the item (style) does, so a roster used by two items is two lines a player.
const lineSig = l => `${S(l.number)}|${S(l.name).toUpperCase()}|${S(l.team).toUpperCase()}|${S(l.size)}|${S(l.style)}`;
// What a roster gained and lost, counted line by line (two identical lines are two).
function changes(was, is) {
  const left = was.map(l => ({ l, k: lineSig(l) }));
  const added = [];
  for (const l of is) { const i = left.findIndex(x => x.k === lineSig(l)); if (i >= 0) left.splice(i, 1); else added.push(l); }
  return { added, removed: left.map(x => x.l) };
}

// The website's own order details kept on the order (migration 008, 9 Dec 2026): `website` whole, and the due date,
// rush and team in the order's own columns only while Paragon has not reached the order (no content_hash) and the
// column is empty. Paragon is the first choice; its first pull writes its own values over these.
async function keepWebsiteDetails(t, orderId, w, now) {
  if (!w) return;
  await t.query(`UPDATE orders SET website = $2, website_at = $3,
      due_date = CASE WHEN content_hash IS NULL AND due_date IS NULL THEN $4::date ELSE due_date END,
      rush = CASE WHEN content_hash IS NULL AND $5 THEN true ELSE rush END,
      team_reference = CASE WHEN content_hash IS NULL AND coalesce(team_reference, '') = '' THEN $6 ELSE team_reference END
    WHERE id = $1`, [orderId, dbJson(w), now.toISOString(), w.due || null, !!w.rush, S(w.team)]);
}

export async function importWebsiteRosters(db, orderNumber, apiOrders, { now = new Date() } = {}) {
  const num = S(orderNumber);
  if (!num) throw new Error("an order number is required");
  const website = websiteOrderOf(apiOrders, num);
  // Nothing to keep (the website has no roster for it, or no such order): no row is made (review, 2 Dec 2026: every
  // number typed made an order, typos too). An order already in the database (Paragon's, a socks order with no
  // roster) still keeps the website's details.
  if (!(apiOrders || []).some(ao => rosterLinesOf(ao, num).length)) {
    const have = website ? (await db.query("SELECT id FROM orders WHERE order_number = $1", [num])).rows[0] : null;
    if (have) await keepWebsiteDetails(db, Number(have.id), website, now);
    return { imports: 0, lines: 0, warning: null, started: false, details: !!have };
  }
  return db.tx(async t => {
    const o = (await t.query(`INSERT INTO orders (order_number, source) VALUES ($1, 'website')
      ON CONFLICT (order_number) DO UPDATE SET updated_at = now() RETURNING id, customer_id`, [num])).rows[0];
    const orderId = Number(o.id);
    await keepWebsiteDetails(t, orderId, website, now);
    const started = (await t.query("SELECT EXISTS (SELECT 1 FROM run WHERE order_id = $1) OR EXISTS (SELECT 1 FROM garment WHERE order_id = $1 AND on_roster) AS s", [orderId])).rows[0].s;
    let imports = 0, lines = 0, warning = null;
    for (const ao of apiOrders || []) {
      // The web order number (the increment id, leading zeros kept) and the Paragon number tie the two together.
      await t.query(`UPDATE orders SET web_order_id = coalesce(web_order_id, $2), paragon_id = coalesce(paragon_id, $3), synced_at = $4 WHERE id = $1`,
        [orderId, S(ao.increment_id) || null, Number(ao.paragon_id) || null, now.toISOString()]);
      // The customer from the website only when Paragon has not given one (Paragon wins): the order's account, else a roster's.
      const acct = S(ao.account_no) ? ao : itemsOf(ao, num).map(i => i?.roster).find(r => S(r?.account_no));
      if (acct && !o.customer_id) {
        const c = (await t.query(`INSERT INTO customer (account_no, name) VALUES ($1, $2)
          ON CONFLICT (account_no) DO UPDATE SET name = CASE WHEN customer.name = '' THEN EXCLUDED.name ELSE customer.name END RETURNING id`, [S(acct.account_no), S(acct.account_name)])).rows[0];
        await t.query("UPDATE orders SET customer_id = $2 WHERE id = $1 AND customer_id IS NULL", [orderId, c.id]);
        o.customer_id = c.id;
      }
      const ls = rosterLinesOf(ao, num);
      const rosters = [...new Set(ls.map(l => l.roster_id))];
      for (const rid of rosters) {
        const mine = ls.filter(l => l.roster_id === rid);
        const body = { order: ao.increment_id, roster: rid, players: mine };
        const hash = crypto.createHash("sha256").update(dbJson(body)).digest("hex");
        const pay = (await t.query(`INSERT INTO source_payload (source, ref, body_hash, body, fetched_at) VALUES ('website', $1, $2, $3, $4)
          ON CONFLICT (source, ref, body_hash) DO UPDATE SET fetched_at = EXCLUDED.fetched_at RETURNING id`, [`${num}|${rid}`, hash, dbJson(body), now.toISOString()])).rows[0];
        const before = (await t.query(`SELECT ri.id, ri.payload_id, rl.number, rl.name, rl.team, rl.size, rl.style FROM roster_import ri
          LEFT JOIN roster_line rl ON rl.roster_import_id = ri.id WHERE ri.order_id = $1 AND ri.source = 'website' AND ri.source_ref = $2`, [orderId, rid])).rows;
        if (before.length && Number(before[0].payload_id) === Number(pay.id)) continue;   // the same roster as last time
        if (before.length && started) {
          // The order has started from the roster it has: that roster stays as it is (its garments point at its
          // lines). The new one is only compared, and the supervisor warned once per new version.
          const was = before.filter(r => r.number !== null);
          const { added, removed } = changes(was, mine);
          if (added.length || removed.length) {
            const words = xs => xs.slice(0, 12).map(l => `#${l.number}${l.name ? " " + l.name : ""} ${l.size}`.trim()).join(", ");
            warning = { added: added.length, removed: removed.length, detail: [added.length ? `added: ${words(added)}` : "", removed.length ? `removed: ${words(removed)}` : ""].filter(Boolean).join("; ") };
            await t.query(`INSERT INTO roster_warning (order_id, roster_import_id, payload_id, added, removed, detail, at) VALUES ($1, $2, $3, $4, $5, $6, $7)
              ON CONFLICT (order_id, payload_id) DO NOTHING`, [orderId, before[0].id, pay.id, warning.added, warning.removed, warning.detail, now.toISOString()]);
          }
          continue;
        }
        const imp = (await t.query(`INSERT INTO roster_import (order_id, source, source_ref, line_count, payload_id, imported_at) VALUES ($1, 'website', $2, $3, $4, $5)
          ON CONFLICT (order_id, source, source_ref) DO UPDATE SET line_count = EXCLUDED.line_count, payload_id = EXCLUDED.payload_id, imported_at = EXCLUDED.imported_at
          RETURNING id`, [orderId, rid, mine.length, pay.id, now.toISOString()])).rows[0];
        await t.query("DELETE FROM roster_line WHERE roster_import_id = $1", [imp.id]);
        await t.query(`INSERT INTO roster_line (roster_import_id, line_no, source_ref, number, name, team, size, style, qty, extra)
          SELECT $1, line_no, source_ref, number, name, team, size, style, qty, extra FROM jsonb_to_recordset($2::jsonb)
            AS x(line_no int, source_ref text, number text, name text, team text, size text, style text, qty int, extra jsonb)`,
          [imp.id, dbJson(mine.map((l, i) => ({ ...l, line_no: i + 1 })))]);
        imports++; lines += mine.length;
      }
    }
    return { imports, lines, warning, started, details: !!website };
  });
}

// The garments of an order that starts from its rosters: one per line and quantity (a line of qty 3 is three
// garments, row keys w<import>.<line>.<n>). An order that already has garments is left alone (→ 0).
export async function startOrderFromRoster(db, orderNumber) {
  return db.tx(async t => {
    const o = (await t.query("SELECT id FROM orders WHERE order_number = $1", [S(orderNumber)])).rows[0];
    if (!o) throw new Error(`order ${orderNumber} is not in the database`);
    if ((await t.query("SELECT 1 FROM garment WHERE order_id = $1 AND on_roster LIMIT 1", [o.id])).rows.length) return 0;
    const r = await t.query(`INSERT INTO garment (order_id, roster_import_id, row_key, on_roster, number, name, team, size, style, extra, status)
      SELECT ri.order_id, ri.id, 'w' || ri.id || '.' || rl.line_no || '.' || n, true, rl.number, rl.name, rl.team, rl.size, rl.style, rl.extra, 'open'
      FROM roster_import ri JOIN roster_line rl ON rl.roster_import_id = ri.id CROSS JOIN LATERAL generate_series(1, rl.qty) AS n
      WHERE ri.order_id = $1 ON CONFLICT (order_id, row_key) DO NOTHING RETURNING id`, [o.id]);
    return r.rows.length;
  });
}
