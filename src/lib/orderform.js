// ── The Paragon order form, read (the owner, 2 Dec 2026) ───────────────────────────────────────
// The order form printed from athleticknit.com (…/clients/sales/adminprint/order_id/NNNNNN/) is a PDF
// with real text. Each item's order copy has a grid of construction boxes, an X beside the ticked
// ones; its cresting pages carry decoration codes (DTFFRONT 40). This reads, from the text pieces
// of its pages ({ str, x, y } as pdf.js gives them; any orientation), the order number (the 6-digit
// one: the form's ORDER # box, else the order_id in the address printed at the foot of each page),
// the style (A3000-000 → A3000), the customer, the boxes ticked and the decoration codes.
// Pure: no PDF library here (src/lib/orderpdf.js loads pdf.js in the browser).
// Used by ConstructionPicker's "order form" button (App.jsx, `onForm`), on the station's setup form and the board's
// Assign an order: it fills "how it is made" and, where empty, the order number, customer and style. It is the way in
// for an order the database does not have. Guide: docs/features/ORDER-SOURCES.md ("A roster file").
export const GRID_LABELS = ["SUB ON TWILL", "TACKLE TWILL", "SUBLIMATION", "PERMA TWILL", "HEAT TRANSFER", "STOCK", "SUB PERMA TW", "SCREEN PRINT", "EMBROIDERED"];

const ROW = 4;   // pieces whose y is this close are on one line of the grid
// The grid labels with an X after them on the same line, nearest label to the X's left.
export function tickedBoxes(items) {
  const labels = items.filter(i => GRID_LABELS.includes(i.str.trim().toUpperCase()));
  const marks = items.filter(i => i.str.trim().toUpperCase() === "X");
  const out = new Set();
  for (const m of marks) {
    const left = labels.filter(l => Math.abs(l.y - m.y) < ROW && l.x < m.x).sort((a, b) => b.x - a.x)[0];
    if (left) out.add(left.str.trim().toUpperCase());
  }
  return [...out];
}

// { order, style, customer, boxes, codes, pages } from the pages' text pieces.
export function parseOrderForm(pages) {
  const boxes = new Set(), codes = new Set();
  let order = "", style = "", customer = "";
  for (const items of pages || []) {
    const lines = items.map(i => String(i.str || "")).filter(s => s.trim());
    const text = lines.join("\n");
    if (!order) {
      const own = text.match(/ORDER\s*#\s*:\s*\n?\s*(\d{6})\b/);
      const addr = text.match(/order_id\/(\d{6})\b/);
      order = own?.[1] || addr?.[1] || "";
    }
    if (!style) style = text.match(/\b([A-Z]{1,3}\d{2,5}[A-Z]?)-\d{3}\b/)?.[1] || "";
    if (!customer) {
      const i = lines.findIndex(l => /^CUSTOMER\s*:?\s*$/.test(l.trim()));
      let j = i + 1;
      while (i >= 0 && j < lines.length && /^\s*:\s*$/.test(lines[j])) j++;   // the colon may be a piece of its own
      if (i >= 0 && lines[j] && !/:\s*$/.test(lines[j])) customer = lines[j].trim().slice(0, 80);
    }
    for (const b of tickedBoxes(items)) boxes.add(b);
    // The decoration codes: on a cresting page, a code and its quantity ("DTFFRONT 40").
    if (/DECORATION\s*:/.test(text)) for (const m of text.matchAll(/\b([A-Z][A-Z0-9]{2,15})\s+(\d{1,5})\b/g)) if (!/^(QTY|CODE|EXT)$/.test(m[1])) codes.add(m[1]);
  }
  return { order, style, customer, boxes: [...boxes], codes: [...codes], pages: (pages || []).length };
}
