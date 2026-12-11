// What the station's order screen fills in when an order number is entered (Noam, 2 Dec 2026: "when an
// order number is entered the details are filled automatically: roster, deco items, qtys and sizes,
// customer name, due date"). One answer from two sources:
//   - Paragon, as the daily pull left it in the database (db/import-paragon.js): customer, due date, rush,
//     order type, garment type and kind, STOP sign, the garment lines (sizes and quantities), the decoration
//     lines and the notepad;
//   - the website, asked NOW by the order number (its paragonNumber) for the order's rosters, kept in the
//     database too (db/rosters.js) when there is one.
// Either may be missing: no database (Paragon unknown), no token (no roster), or an order the website does not
// have (a socks order). → { found, order, garments, decorations, roster, notes, sources, warnings }.
// Called by db-plugin.js for GET /api/orders/lookup (the station's setup form, the board's Assign an order, the
// Ships with check and the outside-order form). Paragon's part is empty until Paragon is connected (PARAGON_SOURCE).
// Guides: docs/ORDER-LOOKUP.md, docs/features/ORDER-SOURCES.md.
import { fetchOrderRosters, importWebsiteRosters, rosterLinesOf, websiteOrderOf } from "./rosters.js";

const S = v => (v === null || v === undefined ? "" : String(v).trim());

// A Paragon garment line's size in the station's words: Adult L → A-L, Youth M → Y-M, Ladies S → L-S,
// an adult goalie cut (H845AG-4XLG, size 4XLG) → A-4XL Goalie, one size (O/S) → OS. Socks keep their
// own sizes (M-25", 30"): the station takes any size.
export function paragonSize({ scale = "", size = "", sku = "" } = {}) {
  let sz = S(size).toUpperCase();
  if (!sz) return "";
  if (sz === "O/S" || sz === "OS" || /^one size$/i.test(sz)) return "OS";
  const sc = S(scale).toLowerCase();
  // The letter in the item code before the size: H845A-L adult, ZBA72Y-L youth, H845AG-4XLG adult goalie,
  // ZH131YG-LG youth goalie, ZVC22L-S ladies, A1800M-004-S men's (adult). The scale's words win when they say an
  // age (Adult, Youth, Ladies); "Goalie Cuts", "Hockey" and blank say none, and the code decides.
  const code = /^[A-Z]+\d+[A-Z]*?([AYLM])(G?)-/.exec(S(sku).toUpperCase());
  const goalie = code?.[2] === "G" || /goalie/.test(sc) || (/G$/.test(sz) && /^\d?X*[SML]G$|^\d?XLG$/.test(sz));
  if (goalie && /^\d?X*[SML]G$|^\d?XLG$/.test(sz)) sz = sz.slice(0, -1);
  const fromCode = code ? (code[1] === "M" ? "A" : code[1]) : "";
  const letter = /youth/.test(sc) ? "Y" : /ladies|women/.test(sc) ? "L" : /adult|\bmen/.test(sc) ? "A" : fromCode || (goalie ? "A" : "");
  if (!letter || /["']/.test(sz)) return goalie ? `${sz} Goalie` : sz;
  return `${letter}-${sz}${goalie ? " Goalie" : ""}`;
}

const DECO_WORDS = { twill: "twill", embroidery: "embroidery", screen_print: "screen print", dtf: "DTF", patch: "patch", stop_sign: "STOP sign", other: "other" };

export async function lookupOrder({ db = null, number, token = process.env.AK_ROSTERS_TOKEN, fetch: f = globalThis.fetch, now = new Date() } = {}) {
  const num = S(number);
  if (!/^\d{4,}$/.test(num)) return { found: false, number: num, reason: "an order number is digits" };
  const warnings = [], sources = { paragon: false, website: false };
  let roster = [];

  // The website, now. A failure is said, never thrown: the operator can still load a file.
  let api = null;
  if (token) {
    try { api = await fetchOrderRosters({ paragonNumber: num, token, fetch: f }); }
    catch (e) { warnings.push(`The website could not be asked for the roster: ${e.message}`); }
  }
  let kept = false;
  if (api && db) {
    try {
      const imp = await importWebsiteRosters(db, num, api, { now });
      if (imp.warning) warnings.push(`The website's roster changed after this order started (${imp.warning.detail}); the order keeps the roster it started with.`);
      // With a database, the roster it keeps is the answer: for an order already started that is the roster it started
      // with, not the website's newer one (review, 2 Dec 2026).
      kept = imp.lines > 0 || imp.started || !!imp.warning;
    } catch (e) { warnings.push(`The roster could not be kept in the database: ${e.message}`); }
  }
  if (api && !kept) {
    roster = api.flatMap(o => rosterLinesOf(o, num)).map(l => ({ number: l.number, name: l.name, team: l.team, size: l.size, style: l.style, ...(l.extra?.ca ? { ca: l.extra.ca } : {}) }));
    if (roster.length) sources.website = true;
  }

  // Paragon, from the database.
  let order = null, garments = [], decorations = [], notes = "";
  if (db) {
    const o = (await db.query(`SELECT o.*, c.name AS customer_full, c.account_no FROM orders o LEFT JOIN customer c ON c.id = o.customer_id WHERE o.order_number = $1`, [num])).rows[0];
    if (o && o.content_hash) {
      sources.paragon = true;
      order = { number: num, customer: S(o.customer_full) || S(o.customer_name), account: S(o.account_no), due: o.due_date ? String(o.due_date).slice(0, 10) : "", rush: !!o.rush,
        type: S(o.order_type), status: S(o.paragon_status), team: S(o.team_reference), garmentType: S(o.garment_type), garmentKind: S(o.garment_kind), stopSign: o.has_stop_sign === true,
        webOrder: S(o.web_order_id), prefilled: o.prefilled || {} };
      const items = (await db.query(`SELECT i.sku, i.style_code, i.scale, i.size, i.qty, i.is_garment, i.production_type, d.kind, d.code
        FROM order_item i LEFT JOIN decoration d ON d.order_item_id = i.id WHERE i.order_id = $1 AND i.source = 'paragon' ORDER BY i.id`, [o.id])).rows;
      const sized = new Map();
      for (const i of items.filter(i => i.is_garment)) {
        const size = paragonSize({ scale: i.scale, size: i.size, sku: i.sku });
        const k = `${S(i.style_code) || S(i.sku)}|${size}`;
        sized.set(k, { style: S(i.style_code), size, qty: (sized.get(k)?.qty || 0) + (Number(i.qty) || 0), type: S(i.production_type) });
      }
      garments = [...sized.values()];
      decorations = items.filter(i => i.kind).map(i => ({ kind: i.kind, words: DECO_WORDS[i.kind] || i.kind, code: S(i.code), type: S(i.production_type), qty: Number(i.qty) || 0 }));
      notes = S((await db.query(`SELECT body FROM order_note WHERE order_id = $1 AND source = 'paragon' AND source_ref = 'notepad'`, [o.id])).rows[0]?.body);
      if (/^internal note:?$/i.test(notes)) notes = "";   // the notepad's empty label alone (real orders, 2 Dec 2026) says nothing
      const changed = (await db.query(`SELECT body FROM order_note WHERE order_id = $1 AND source = 'paragon_change' ORDER BY at DESC LIMIT 1`, [o.id])).rows[0];
      if (changed) warnings.push(changed.body);
    }
    // The roster the database keeps: the one just stored, the one the order started with, or (no token, the website
    // did not answer) the one from an earlier fetch.
    if (!roster.length) {
      const kept = (await db.query(`SELECT rl.number, rl.name, rl.team, rl.size, rl.style, rl.qty, rl.extra FROM roster_line rl JOIN roster_import ri ON ri.id = rl.roster_import_id
        JOIN orders o ON o.id = ri.order_id WHERE o.order_number = $1 AND ri.source = 'website' ORDER BY ri.id, rl.line_no`, [num])).rows;
      roster = kept.flatMap(l => Array.from({ length: Math.max(1, Number(l.qty) || 1) }, () => ({ number: S(l.number), name: S(l.name), team: S(l.team), size: S(l.size), style: S(l.style), ...(l.extra?.ca ? { ca: l.extra.ca } : {}) })));
      if (roster.length) sources.website = true;
    }
  }
  // The website's own order details (guide v1.1): what Paragon has not given (no database, an order Paragon's pull has
  // not reached, an empty field). Paragon wins wherever it has a value (Noam, 1 Dec 2026).
  const website = api ? websiteOrderOf(api, num) : null;
  if (website) {
    if (!order) {
      order = { number: num, customer: website.customer, account: website.account, due: website.due, rush: website.rush, type: "", status: "", team: website.team,
        garmentType: "", garmentKind: "", stopSign: false, webOrder: website.webOrder, prefilled: {}, fromWebsite: true };
      if (website.customer || website.due || website.departments.length) sources.website = true;
    } else {
      if (!order.customer && website.customer) { order.customer = website.customer; order.account = order.account || website.account; }
      if (!order.due && website.due) order.due = website.due;
      if (!order.team && website.team) order.team = website.team;
      if (!order.webOrder && website.webOrder) order.webOrder = website.webOrder;
    }
    // Sublimation alone is a sublimated order (as Paragon's order type "Sublimation…" says it, import-paragon.js).
    if (!order.garmentType && website.departments.length && website.departments.every(d => /^sublimation$/i.test(d))) order.garmentType = "sublimated";
  }
  // A roster and Paragon's garments that disagree on the count are worth a look before the order starts.
  const paragonCount = garments.reduce((t, g) => t + g.qty, 0);
  if (roster.length && paragonCount && roster.length !== paragonCount) warnings.push(`The website's roster has ${roster.length} garments; Paragon's order has ${paragonCount}.`);
  const found = sources.paragon || sources.website;
  return { found, number: num, order, garments, decorations, roster, notes, sources, warnings, website };
}
