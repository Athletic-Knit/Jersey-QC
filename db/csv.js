// A plain CSV reader for a Paragon dump: quoted cells, doubled quotes, line breaks inside quotes. Its own file so the
// server (db/pulls.js) can read a dump without loading db/cli.js, which needs Vite for src/config.js.
export function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  const raw = String(text), s = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;   // a byte-order mark from Excel
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter(r => r.some(x => x !== ""));
  return (body || []).map(r => Object.fromEntries((head || []).map((h, i) => [h.trim(), r[i] === undefined ? "" : r[i]])));
}
