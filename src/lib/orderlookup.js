// The order screen's lookup (db/lookup.js on the server): what it fills in that is words.

// The order's notes from the lookup, for the station's order-notes bar: due date, rush, the decoration, Paragon's notepad.
export function lookupNotes(r) {
  const o = r?.order || {}, parts = [];
  if (o.due) parts.push(`Due ${o.due}${o.rush ? " · RUSH" : ""}`);
  if (r?.decorations?.length) parts.push(`Decoration: ${r.decorations.map(d => `${d.code} (${d.words})`).join(", ")}`);
  if (r?.notes) parts.push(String(r.notes).replace(/\s+/g, " ").trim());
  return parts.join(" · ");
}
