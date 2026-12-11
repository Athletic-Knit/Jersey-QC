// Reads a ZPL job back the way the printer lays it out (the label tests, and checkLabels at the admin panel's save). Pure: it only reads text.
// fields(zpl): every printed field as { label, PW, LL, x, y, w, h, kind, text, fb, full, rev } in the printer's dots,
//   kind "text" (^A0 with ^FD), "box" (^GB, ^GC) or "bitmap" (^GFA). A multi-line ^FB block is as tall (turned: as wide)
//   as its lines. `full` is the safe estimate of a text's length (textUnits), `w`/`h` what font 0 prints (0.85 of it).
// marks(zpl): the mark of every label (I, O, AK; 2 Dec 2026), from the ^FXMARK comment each layout writes:
//   [{ label, mark, x, y, w, h }].
// Not a full ZPL reader (zplparse.js is, for the admin panel's previews): it answers "where do the texts sit".
// Guide: docs/features/LABELS.md.
import { textUnits } from "./labels.js";

export function fields(zpl) {
  const out = [];
  String(zpl).split("^XA").slice(1).forEach((lab, li) => {
    const PW = Number(lab.match(/\^PW(\d+)/)?.[1]), LL = Number(lab.match(/\^LL(\d+)/)?.[1]);
    for (const seg of lab.split("^FS")) {
      const fo = seg.match(/\^FO(-?\d+),(-?\d+)/); if (!fo) continue;
      const x = Number(fo[1]), y = Number(fo[2]);
      const gb = seg.match(/\^GB(\d+),(\d+)/), gc = seg.match(/\^GC(\d+)/), gf = seg.match(/\^GFA,(\d+),\d+,(\d+),/);
      const fd = seg.match(/\^FD([\s\S]*)$/), font = seg.match(/\^A0([NR]),(\d+),(\d+)/), fb = seg.match(/\^FB(\d+),(\d+)/);
      if (fd && font) {
        const text = fd[1], [, o, h, fw] = font, fh = Number(h), f = Number(fw);
        const full = Math.ceil(textUnits(text) * f), printed = Math.ceil(full * 0.85);   // the safe estimate; what font 0 prints
        const along = fb ? Number(fb[1]) : printed, deep = fh * (fb ? Math.max(1, Number(fb[2])) : 1);
        const box = o === "R" ? { w: deep, h: along } : { w: along, h: deep };
        out.push({ label: li, PW, LL, x, y, ...box, text, kind: "text", rev: /\^FR/.test(seg), fb: fb ? { width: Number(fb[1]), lines: Number(fb[2]) } : null, full });
      } else if (gb) out.push({ label: li, PW, LL, x, y, w: Number(gb[1]), h: Number(gb[2]), kind: "box" });
      else if (gc) out.push({ label: li, PW, LL, x, y, w: Number(gc[1]), h: Number(gc[1]), kind: "box", circle: true });
      else if (gf) out.push({ label: li, PW, LL, x, y, w: Number(gf[2]) * 8, h: Number(gf[1]) / Number(gf[2]), kind: "bitmap" });
    }
  });
  return out;
}

export function marks(zpl) {
  const out = [];
  String(zpl).split("^XA").slice(1).forEach((lab, li) => {
    for (const m of lab.matchAll(/\^FXMARK (\S+) (-?\d+),(-?\d+),(\d+),(\d+)/g)) out.push({ label: li, mark: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5] });
  });
  return out;
}

// Two boxes share a dot.
export const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
// `a` lies inside `b`.
export const within = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
