// The order screen's lookup (db/lookup.js on the server): what it fills in that is words.
// The station's Set up the order form (OrderSetupModal in App.jsx) and the board's Assign an order both call
// hub.orderLookup(number) → GET /api/orders/lookup, then use these two helpers to turn the answer into the order notes
// (due date, rush, decoration, colours, Paragon's notepad). Pure: no fetch here.
// Guide: docs/features/ORDER-SOURCES.md; the screens: docs/ORDER-LOOKUP.md.

// The fabrics' colours the website gives (guide v1.1): "Body Royal, Sleeves White".
export const webColours = r => (r?.website?.colours || []).map(c => [c.fabric, c.colour].filter(Boolean).join(" ")).filter(Boolean).join(", ");
// The order's notes from the lookup, for the station's order-notes bar: due date, rush, the decoration, Paragon's notepad.
export function lookupNotes(r) {
  const o = r?.order || {}, parts = [];
  if (o.due) parts.push(`Due ${o.due}${o.rush ? " · RUSH" : ""}`);
  else if (o.rush) parts.push("RUSH");   // a rush order with no due date (the website gives rush alone)
  if (r?.decorations?.length) parts.push(`Decoration: ${r.decorations.map(d => (d.code ? `${d.code} (${d.words})` : d.words)).join(", ")}`);
  else if (r?.website?.departments?.length) parts.push(`Decoration: ${r.website.departments.join(", ")}`);   // the website's departments when Paragon gave none
  const colours = webColours(r);
  if (colours) parts.push(`Colours: ${colours}`);
  if (r?.notes) parts.push(String(r.notes).replace(/\s+/g, " ").trim());
  return parts.join(" · ");
}
