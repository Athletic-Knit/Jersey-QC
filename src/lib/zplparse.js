// Reads a ZPL job into what it draws (configurable labels, plan §6 and §8 phase 6, 3 Dec 2026).
//
// The reader the label tests have always had (zplfields.js: boxes only, no offsets, no diagonals, no picture decoding)
// grown into one the Labels tab can draw from: ^FO ^FT ^A ^CF ^FB ^FR ^FD ^FH ^FS, the shapes ^GB ^GC ^GD, the picture
// ^GFA (decoded, Zebra's ASCII compression), the label's own ^PW ^LL ^LH ^LT ^PQ ^CI, and the ^FX comments (the
// ^FXMARK each layout writes). zplfields.js stays what checkLabels reads: it answers "where do the texts sit"; this
// answers "what is on the label".
//
// Nothing is dropped silently. A command that changes how the label looks but is not drawn here lands in
// `unsupported` (the preview shows it on the label itself); one with no picture effect at all (^MM, ^PR ...) in
// `settings`. The test walks every command the engine emits and fails on a command in neither list.
//
// Pure: it reads text, imports nothing, least of all config.js (the hub may run it).
// Used by zplpreview.js (the Labels tab's pictures). Guide: docs/features/LABELS.md.

// The commands this reader draws or applies, by the code after the caret (^A0N is "A").
export const KNOWN_COMMANDS = ["XA", "XZ", "FS", "FO", "FT", "FB", "FR", "FD", "FH", "FW", "FX", "A", "CF", "CI", "PW", "LL", "LH", "LT", "PQ", "GB", "GC", "GD", "GF"];
// Commands that exist in ZPL, change nothing a label looks like, and are listed as settings (never as a problem).
export const SETTING_COMMANDS = ["MM", "MT", "MD", "PR", "JM", "LS", "PM", "MN", "JU", "SZ", "FP"];

const num = (v, def = 0) => { const n = Number.parseFloat(String(v ?? "").trim()); return Number.isFinite(n) ? n : def; };
const ORIENT = ["N", "R", "I", "B"];

// ^FH: `_XX` in the field data is one byte in hex; ^CI28 reads the bytes as UTF-8.
function unescapeHex(text, mark = "_") {
  const re = new RegExp(`${mark.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&")}([0-9A-Fa-f]{2})`, "g");
  const bytes = [];
  let last = 0, out = "", ok = false;
  const flush = () => { if (bytes.length) { try { out += new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes)); } catch { out += String.fromCharCode(...bytes); } bytes.length = 0; } };
  for (const m of text.matchAll(re)) {
    if (m.index !== last) { flush(); out += text.slice(last, m.index); }
    bytes.push(parseInt(m[1], 16)); last = m.index + 3; ok = true;
  }
  flush();
  return ok ? out + text.slice(last) : text;
}

// ^GFA data: Zebra's ASCII compression of hex. A count (G-Y = 1-19, g-z = 20 to 400, added together) before a hex digit
// repeats it; "," fills the rest of the row with 0, "!" with 1, ":" repeats the row above. → an array of rows, each a
// string of `bytesPerRow * 2` hex digits (a row that is cut short is padded with 0).
export function decodeGfa(data, bytesPerRow, rowCount = Infinity) {
  const width = Math.max(1, bytesPerRow) * 2, rows = [];
  let row = "", count = 0;
  const push = r => { rows.push(r.padEnd(width, "0").slice(0, width)); row = ""; };
  for (const c of String(data)) {
    if (rows.length >= rowCount) break;
    if (c >= "G" && c <= "Y") count += c.charCodeAt(0) - 0x46;
    else if (c >= "g" && c <= "z") count += (c.charCodeAt(0) - 0x66) * 20;
    else if (/[0-9A-Fa-f]/.test(c)) { row += c.toUpperCase().repeat(Math.max(1, count)); count = 0; if (row.length >= width) push(row); }
    else if (c === ",") { push(row.padEnd(width, "0")); count = 0; }
    else if (c === "!") { push(row.padEnd(width, "F")); count = 0; }
    else if (c === ":") { rows.push(rows.length ? rows[rows.length - 1] : "0".repeat(width)); row = ""; count = 0; }
    // whitespace and anything else carries no data
  }
  if (row && rows.length < rowCount) push(row);
  return rows;
}

// → { labels, unsupported, settings }. `labels`: one entry per ^XA ... ^XZ.
//   { index, PW, LL, LH: { x, y }, LT, CI, copies, elements, marks, notes, unsupported, settings }
// An element is one of (x, y are label dots with ^LH and ^LT applied, `fo` the origin as written):
//   { kind: "text", x, y, fo, anchor: "FO"|"FT", orient: "N"|"R"|"I"|"B", font, h, w, fb: { width, lines, spacing, justify, indent } | null, text, reverse }
//   { kind: "box", x, y, w, h, thickness, color: "B"|"W", round, reverse }
//   { kind: "circle", x, y, d, thickness, color, reverse }
//   { kind: "diag", x, y, w, h, thickness, color, orient: "L"|"R", reverse }
//   { kind: "bitmap", x, y, w, h, bytesPerRow, rows: [hex row], reverse }
export function parseZpl(zpl) {
  const labels = [], unsupported = [], settings = [];
  String(zpl ?? "").split("^XA").slice(1).forEach((body, index) => {
    const label = { index, PW: 0, LL: 0, LH: { x: 0, y: 0 }, LT: 0, CI: null, copies: 1, elements: [], marks: [], notes: [], unsupported: [], settings: [] };
    // The field being built, cleared by ^FS.
    let f = null, defFont = { font: "0", h: 9, w: 5 }, fw = "N";
    const fresh = () => ({ fo: null, anchor: "FO", font: null, fb: null, reverse: false, fd: null, hex: null, shape: null });
    const where = fo => ({ x: fo.x + label.LH.x, y: fo.y + label.LH.y + label.LT });
    const close = () => {
      const g = f; f = null;
      if (!g || !g.fo) return;
      const at = where(g.fo), reverse = g.reverse;
      if (g.shape) { label.elements.push({ ...g.shape, ...at, reverse, fo: g.fo }); return; }
      if (g.fd === null) return;
      const ft = g.font || { ...defFont, orient: fw };
      const text = g.hex !== null ? unescapeHex(g.fd, g.hex) : g.fd;
      const top = g.anchor === "FT" ? { x: at.x, y: at.y - Math.round(ft.h * 0.82) } : at;   // ^FT is the baseline
      label.elements.push({ kind: "text", ...top, fo: g.fo, anchor: g.anchor, orient: ft.orient || fw, font: ft.font, h: ft.h, w: ft.w, fb: g.fb, text, reverse });
    };
    const nope = (command, args) => { const u = { label: index, command: `^${command}`, args }; label.unsupported.push(u); unsupported.push(u); };
    const setting = (command, args) => { const s = { label: index, command: `^${command}`, args }; label.settings.push(s); settings.push(s); };
    for (const chunk of body.split("^")) {
      if (chunk === "") continue;
      // The label's end: nothing after ^XZ is part of it.
      if (/^XZ/.test(chunk)) { close(); break; }
      const first = chunk[0];
      let code, args;
      if (first === "A") { code = "A"; args = chunk.slice(1); }
      else if (/^GF[ABC]/i.test(chunk)) { code = "GF"; args = chunk.slice(3); }
      else { code = chunk.slice(0, 2).toUpperCase(); args = chunk.slice(2); }
      const a = args.split(",");
      switch (code) {
        case "FO": case "FT": close(); f = fresh(); f.fo = { x: num(a[0]), y: num(a[1]) }; f.anchor = code; break;
        case "A": { const m = args.match(/^([A-Z0-9@])([NRIB])?,?([^,]*),?([^,]*)/i) || [], h = num(m[3], defFont.h), w = num(m[4], m[3] ? h : defFont.w);
          if (!f) f = fresh(); f.font = { font: m[1] || "0", orient: m[2] ? m[2].toUpperCase() : fw, h, w }; break; }
        case "CF": defFont = { font: (a[0] || "0").slice(0, 1), h: num(a[1], 9), w: num(a[2], num(a[1], 9)) }; break;
        case "FW": fw = ORIENT.includes((a[0] || "N")[0]) ? (a[0] || "N")[0] : "N"; break;
        case "FB": if (!f) f = fresh(); f.fb = { width: num(a[0]), lines: Math.max(1, Math.round(num(a[1], 1))), spacing: num(a[2]), justify: ["L", "C", "R", "J"].includes(a[3]) ? a[3] : "L", indent: num(a[4]) }; break;
        case "FR": if (!f) f = fresh(); f.reverse = true; break;
        case "FH": if (!f) f = fresh(); f.hex = (a[0] || "_")[0] || "_"; break;
        case "FD": if (!f) f = fresh(); f.fd = args; break;
        case "FS": close(); break;
        case "FX": {
          const text = args.replace(/\s+$/, "");
          label.notes.push(text);
          const m = text.match(/^MARK (\S+) (-?\d+),(-?\d+),(\d+),(\d+)/);
          if (m) label.marks.push({ mark: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5] });
          break;
        }
        case "GB": if (!f) f = fresh(); { const w = num(a[0], 1), h = num(a[1], 1), t = Math.max(1, num(a[2], 1));
          f.shape = { kind: "box", w, h, thickness: t, color: (a[3] || "B").toUpperCase() === "W" ? "W" : "B", round: Math.max(0, Math.min(8, Math.round(num(a[4], 0)))) }; } break;
        case "GC": if (!f) f = fresh(); { const d = num(a[0], 3); f.shape = { kind: "circle", d, w: d, h: d, thickness: Math.max(1, num(a[1], 1)), color: (a[2] || "B").toUpperCase() === "W" ? "W" : "B" }; } break;
        case "GD": if (!f) f = fresh(); { const w = num(a[0], 3), h = num(a[1], 3); f.shape = { kind: "diag", w, h, thickness: Math.max(1, num(a[2], 1)), color: (a[3] || "B").toUpperCase() === "W" ? "W" : "B", orient: (a[4] || "R").toUpperCase() === "L" ? "L" : "R" }; } break;
        case "GF": if (!f) f = fresh();
          if (/^GFA/i.test(chunk)) {
            // ^GFA,total,total,bytesPerRow,data (the data holds commas: a row's end)
            const bpr = Math.max(1, Math.round(num(a[3], 1))), total = Math.round(num(a[1])), rowCount = total ? Math.ceil(total / bpr) : Infinity;
            const rows = decodeGfa(a.slice(4).join(",").replace(/\s+/g, ""), bpr, rowCount);
            f.shape = { kind: "bitmap", w: bpr * 8, h: rows.length, bytesPerRow: bpr, rows };
          } else { nope("GF", args); f = null; }
          break;
        case "CI": label.CI = num(a[0], null); break;
        case "PW": label.PW = num(a[0]); break;
        case "LL": label.LL = num(a[0]); break;
        case "LH": label.LH = { x: num(a[0]), y: num(a[1]) }; break;
        case "LT": label.LT = num(a[0]); break;
        case "PQ": label.copies = Math.max(1, Math.round(num(a[0], 1))); break;
        default:
          if (SETTING_COMMANDS.includes(code)) setting(chunk.slice(0, 2), args);
          else if (chunk.trim() !== "") nope(chunk.slice(0, 2), args.trim());
      }
    }
    close();
    labels.push(label);
  });
  return { labels, unsupported, settings };
}

// Every command code a ZPL text uses, in order of first appearance ("A" for ^A0N, "GF" for ^GFA): what the test checks
// against KNOWN_COMMANDS and SETTING_COMMANDS. Field data cannot hold a ^, so a caret always starts a command.
export function commandsOf(zpl) {
  const seen = [];
  for (const m of String(zpl ?? "").matchAll(/\^([A-Z@~][A-Z0-9@]?)/gi)) {
    const c = m[1][0].toUpperCase() === "A" ? "A" : /^GF/i.test(m[1]) ? "GF" : m[1].toUpperCase();
    if (!seen.includes(c)) seen.push(c);
  }
  return seen;
}
