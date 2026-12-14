// A combinations test for the packing paperwork (the owner, 25 Nov 2026): a few hundred random orders go through
// the real chain (printjobs.js builds the label objects, packlabels.js lays them out and records the box of every
// field it prints), on the 2 x 3, 2 x 4 and 2 x 1 in rolls, and the recorded boxes are checked: every field inside
// its page, no two text fields touching, no rule through a text, the WEIGHT box over nothing, every garment on the
// packing list once, the outside label's counts equal to what is in the box, the sign-off's totals adding up. Each
// order's box lists also go the hub's way (printjobs.js boxListJobs → labels.js listChunks → printJob, which
// re-pages them, dispatches each kind to its layout and counts the labels that come out): no chunk splits a packing
// list from its count label and outside label, and the count is the labels in the ZPL (an outside label is two on a
// tall roll), also when a tall roll's lists reach a short roll.
// Seeded, so a failure repeats: the message says the seed, the order and the roll. About 13 s for the 300 orders (AK-NB-165, 25 Nov 2026).
// FUZZ_ORDERS=2000 runs more (the seeds of the first 300 stay the same); below 300 the last test, which checks that
// the orders reached every branch of the layouts, is skipped, and it also needs the whole file run (not one order by -t).
import { describe, it, expect } from "vitest";
import process from "node:process";
import { labelSize, listChunks, printJob, isTallTicket } from "../labels.js";
import { packListLabel, packListLayout, layoutPackList, layoutBoxFace, layoutSignoff } from "../packlabels.js";
import { buildBinMap, closeBin, shortSize } from "../roster.js";
import { packBoxes, boxFaceLabel, boxListJobs, signoffLabel } from "../printjobs.js";
import { LABEL_OPTIONS, cleanLabelType } from "../labeltypes.js";

const ORDERS = Number(process.env.FUZZ_ORDERS) || 300;
const ROLLS = [["2x3", labelSize("2x3")], ["2x4", labelSize("2x4")], ["2x1", labelSize("2x1")]];

// ── a seeded random order ─────────────────────────────────────────────────────
function prng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const RACK = ["Y-XS", "Y-S", "Y-M", "Y-L", "Y-XL", "A-XS", "A-S", "A-M", "A-L", "A-XL", "A-2XL", "A-3XL"], ODD = ["OSFA", "4XL"];
const SPECIAL_TEAMS = ["U11 Tigers", "Mississauga Minor Hockey Association", "A", "WWWWWWWWWWWWWWWWWWWWWWWWWWMMMM", "U15 AA Thunder Bay Kings"];
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
function make(seed) {
  const r = prng(seed), int = (a, b) => a + Math.floor(r() * (b - a + 1)), pick = list => list[Math.floor(r() * list.length)];
  const word = n => Array.from({ length: n }, () => LETTERS[Math.floor(r() * LETTERS.length)]).join("");
  const phrase = n => { let s = ""; while (s.length < n) s += (s ? " " : "") + word(int(1, 9)); return s.slice(0, n).trim(); };
  const big = r() < 0.08, pool = [...RACK, ...ODD, "5XL", "6XL", "XXS", "LT"].sort(() => r() - 0.5), nSizes = big ? int(13, pool.length) : int(1, 12), sizes = pool.slice(0, nSizes);   // up to every size: a second detail label (3 Dec 2026)
  const nTeams = int(1, 9), teams = new Set();
  while (teams.size < nTeams) teams.add(r() < 0.35 ? pick(SPECIAL_TEAMS) : phrase(int(2, 30)));
  const by = r() < 0.25 ? "size" : "team";
  const customer = r() < 0.15 ? "" : phrase(int(1, 45));
  const orderNumber = r() < 0.1 ? String(int(0, 9999)).padEnd(int(10, 18), "7") : String(int(0, 9999));
  const rows = []; let id = 0;
  for (const team of teams) {
    const n = Math.floor(3 + Math.pow(r(), 4) * 297), split = r() < 0.4 ? int(1, n - 1) : n;
    for (let i = 0; i < n; i++) rows.push({ _id: id++, team, size: pick(sizes), number: String(int(0, 9999)), name: r() < 0.1 ? "" : r() < 0.2 ? word(int(20, 30)).toUpperCase() : word(int(2, 14)).toUpperCase(), scanned: i < split ? "pass" : "later", _split: split < n && i === split - 1 });
  }
  // flagged and missing ones, and a few with nothing in the team or size column
  for (const x of rows) { const q = r(); if (q < 0.03) x.scanned = "flag"; else if (q < 0.05) x.scanned = "missing"; if (r() < 0.01) x.team = ""; }
  return { seed, by, customer, orderNumber, rows, teams: [...teams], sizes };
}
// The order as the station holds it at Finish: every box with its garments, a team's first box closed when it was split.
function pack(o) {
  let roster = o.rows.map(x => ({ ...x })), binMap = buildBinMap(roster, {}, o.by), closed = [];
  if (!Object.keys(binMap).filter(k => k !== "__by").length) return null;
  if (o.by === "team") {
    for (const t of o.teams) {
      const mine = roster.filter(x => x.team === t);
      if (mine.some(x => x.scanned === "later")) {
        const bin = Object.entries(binMap).find(([k]) => k.toLowerCase() === t.toLowerCase())?.[1];
        if (bin !== undefined) { const c = closeBin(roster, binMap, closed, String(bin)); binMap = c.binMap; closed = c.closed; }
      }
    }
  }
  roster = roster.map(x => (x.scanned === "later" ? { ...x, scanned: "pass" } : x));
  return { orderNumber: o.orderNumber, customer: o.customer, roster, binMap, closedBins: closed, carried: [], finished: true };
}

// ── geometry ──────────────────────────────────────────────────────────────────
const right = b => b.lx + b.w, bottom = b => b.ly + b.h;
const apart = (a, b, gap) => right(a) + gap <= b.lx || right(b) + gap <= a.lx || bottom(a) + gap <= b.ly || bottom(b) + gap <= a.ly;
const inside = (a, f) => a.lx >= f.lx && right(a) <= right(f) && a.ly >= f.ly && bottom(a) <= bottom(f);
const where = (ctx, p, b) => `${ctx} page ${p} box ${JSON.stringify(b)}`;
// `textGap`: the least space between two texts. The landscape pair keeps 6. The portrait packing list and sign-off
// keep the spacing of the labels the owner approved on paper (25 Nov 2026; the header ends 4 dots over the
// "Order N" line), which the byte-for-byte fixtures pin, and the compact 2 x 1 in outside label has 2 dots under
// its ORDER caption: for those three, 0 (no overlap).
function check(pages, ctx, { textGap = 6 } = {}) {
  pages.forEach((pg, p) => {
    const { PAGE_W, PAGE_H, boxes } = pg;
    for (const b of boxes) {
      const bad = b.lx < 0 || b.ly < 0 || right(b) > PAGE_W || bottom(b) > PAGE_H;
      if (bad) throw new Error(`outside the page ${PAGE_W}x${PAGE_H}: ${where(ctx, p, b)}`);
    }
    const texts = boxes.filter(b => b.kind === "text").sort((a, b) => a.lx - b.lx), rules = boxes.filter(b => b.kind === "rule"), fills = boxes.filter(b => b.kind === "fill"), frames = boxes.filter(b => b.kind === "frame");
    // by lx: once a text starts `textGap` past the end of `a`, so do all after it
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length && texts[j].lx < right(texts[i]) + textGap; j++) {
      const a = texts[i], b = texts[j];
      if (a.rev || b.rev) continue;   // white on a black band: checked against its band below
      if (frames.length && frames.some(f => inside(a, f) && inside(b, f))) continue;   // two texts in one frame
      if (!apart(a, b, textGap)) throw new Error(`texts touch: ${where(ctx, p, a)} and ${JSON.stringify(b)}`);
    }
    for (const rl of rules) for (const t of texts) if (!apart(rl, t, 0)) throw new Error(`a rule crosses a text: ${JSON.stringify(rl)} and ${where(ctx, p, t)}`);
    for (const t of texts) {
      if (t.rev) { if (!fills.some(f => inside(t, f))) throw new Error(`white text outside every band: ${where(ctx, p, t)}`); }
      else for (const f of fills) if (!apart(f, t, 0)) throw new Error(`a band and a text: ${JSON.stringify(f)} and ${where(ctx, p, t)}`);
    }
    // A text, a rule or a black fill inside a frame is the frame's own (the X/Y tile of a split team, 4 Dec 2026, is
    // black in its lower half).
    for (const f of frames) {
      for (const o of boxes) { if (o === f || o.kind === "mark") continue; if ((o.kind === "text" || o.kind === "rule" || o.kind === "fill") && inside(o, f)) continue; if (!apart(o, f, 6)) throw new Error(`the frame ${JSON.stringify(f)} touches ${where(ctx, p, o)}`); }
    }
    // The label's mark (I, O, AK; 2 Dec 2026): a tall page has exactly one, and nothing else touches it.
    const marks = boxes.filter(b => b.kind === "mark");
    if (marks.length > 1) throw new Error(`${marks.length} marks: ${where(ctx, p, marks[1])}`);
    for (const m of marks) for (const o of boxes) if (o !== m && !apart(o, m, 2)) throw new Error(`the mark ${JSON.stringify(m)} touches ${where(ctx, p, o)}`);
  });
}
const texts = pg => pg.boxes.filter(b => b.kind === "text");
// The tiles of the outside detail label that read X/Y (the manager, 4 Dec 2026): by team the teams with an order total,
// by size the sizes with one, not sorted none; and the tiles that read a count.
const xyKind = face => (face.by === "size" ? "sizes" : face.by === "all" ? "" : "teams");
const xyTiles = face => (xyKind(face) ? face[xyKind(face)].filter(t => t.total !== undefined) : []);
const countTiles = face => [...face.teams, ...face.sizes].filter(t => !xyTiles(face).includes(t));
const upperOf = x => String(x ?? "").trim().toUpperCase();
// What the random orders reached, so that the test proves it tried every branch of the layouts.
const seen = { oneLineName: 0, twoLineName: 0, cutName: 0, weightBeside: 0, weightBelow: 0, teamsMore: 0, sizesMore: 0, fourColSizes: 0, cutTeam: 0, squeezedOrderNo: 0, bands: 0, listPages2: 0, hubChunks: 0, hubShortRoll: 0 };
function saw(face, pages) {
  const id = pages.at(-1).boxes, big = id.filter(b => b.kind === "text" && (b.h === 100 || b.h === 80));
  if (big.length === 1) seen.oneLineName++;
  if (big.length === 2) seen.twoLineName++;
  if (big.some(b => b.text.endsWith("…"))) seen.cutName++;
  if (id.find(b => b.kind === "frame").ly < 150) seen.weightBeside++; else seen.weightBelow++;
  if (face.teams.length > 8) seen.teamsMore++;
  if (pages.length > 2) seen.sizesMore++;   // a second detail label, "continued" (3 Dec 2026)
  if (face.sizes.length > 9) seen.fourColSizes++;
  if (texts(pages[0]).some(b => b.text.endsWith("…") && b.h < 40)) seen.cutTeam++;
  if (id.some(b => b.kind === "text" && b.h === 110 && b.fw < 92)) seen.squeezedOrderNo++;
}

// The packing list of `rows` (upright on the tall rolls, 1 Dec 2026): every garment once, a name inside its column,
// pages 1..N printed last first.
function listChecks(rows, bin, label, orderNumber, by, size, ctx) {
  // The packing list prints upright (1 Dec 2026): up to three columns across the roll's width (fewer when the names
  // fit on as few labels, 3 Dec 2026), numbers 32 high, names 22.
  const lab = packListLabel(rows, { bin, label, orderNumber, by }), cols = packListLayout(lab, size).cols;
  const pl = layoutPackList(lab, size);
  for (const pg of pl.pages) expect([pg.PAGE_W, pg.PAGE_H], `${ctx} box ${bin} an upright page`).toEqual([size.w, size.h]);
  const pitch = Math.floor((size.w - 24) / cols), colW = pitch - 4;
  check(pl.pages, `${ctx} box ${bin} list`, { textGap: 0 });
  const numbers = pl.pages.flatMap(pg => texts(pg).filter(t => t.h === 32 && t.ly >= 92)).map(t => t.text).sort();
  expect(numbers, `${ctx} box ${bin} every garment once`).toEqual(rows.map(x => String(x.number ?? "").trim() || "-").sort());
  const past = pl.pages.flatMap(pg => texts(pg).filter(t => t.h === 22 && t.ly >= 92 && !t.rev && !t.team && right(t) > 20 + Math.floor((t.lx - 20) / pitch) * pitch + colW - 8));
  expect(past.map(t => t.text), `${ctx} box ${bin} names that end past their column`).toEqual([]);
  // "14 pcs" on a one-label list, "34 pcs · page 1/2" on a longer one (no "1/1": 2 Dec 2026)
  const n = pl.pages.length, heads = pl.pages.map(pg => texts(pg).find(t => t.ly === 52 && /\d+ pcs\b/.test(t.text))?.text || "");
  expect(heads.every(Boolean), `${ctx} page header`).toBe(true);
  expect(pl.pages.every(pg => pg.boxes.filter(b => b.kind === "mark" && b.mark === "I").length === 1), `${ctx} one I mark a label`).toBe(true);
  if (n === 1) expect(heads[0], `${ctx} one page: no page number`).toMatch(/^\d+ pcs$/);
  else {
    const nos = heads.map(t => t.match(/ · page (\d+)\/(\d+)$/));
    expect(nos.every(Boolean), `${ctx} page header`).toBe(true);
    expect(nos.map(m => Number(m[1])), `${ctx} pages last first`).toEqual(Array.from({ length: n }, (_, i) => n - i));
    expect(nos.every(m => Number(m[2]) === n)).toBe(true);
  }
  if (n > 1) seen.listPages2++;
  if (pl.pages.some(pg => pg.boxes.some(x => x.team))) seen.bands++;   // a team line (no black band since 3 Dec 2026)
}


// The box lists of the whole order built for a tall roll (`jobs`: boxListJobs), cut into requests by `listChunks`
// (at most `max` labels) and printed by `printJob` on `size`, as the station sends them and the hub prints them.
function hubChecks(jobs, size, ctx, max) {
  const chunks = listChunks(jobs, max), tall = isTallTicket(size);
  expect(chunks.flat(), `${ctx} the chunks are the labels, in order`).toEqual(jobs);
  for (const c of chunks) {
    expect(c.length, `${ctx} a chunk`).toBeLessThanOrEqual(max);
    // a packing list goes with its box's outside label
    c.forEach((l, i) => { if (l?.kind === "packlist") expect(c.findIndex((x, j) => j > i && x?.kind === "boxface" && x.bin === l.bin), `${ctx} box ${l.bin}: its outside label in its chunk`).toBeGreaterThan(i); });
    const job = printJob(c, size, "binlist"), faces = c.filter(l => l?.kind === "boxface").length;
    expect(job.count, `${ctx} the hub's count is the labels in the ZPL`).toBe((job.zpl.match(/\^XA/g) || []).length);
    expect((job.zpl.match(/\^FDWEIGHT\^FS/g) || []).length, `${ctx} an ID label for every outside label`).toBe(tall ? faces : 0);
    if (!tall) expect(job.zpl, `${ctx} no packing list table on a short roll`).not.toMatch(/ · BOX /);
  }
  if (chunks.length > 1) seen.hubChunks++;
  if (!tall) seen.hubShortRoll++;
}

describe("packing labels: random orders", () => {
  const meta = { date: "2026-11-25", time: "14:32", station: "Station 1", operator: "Person 1" };
  for (let k = 0; k < ORDERS; k++) {
    const seed = 1000 + k * 7919;
    it(`order ${k} (seed ${seed})`, () => {
      const o = make(seed), pk = pack(o);
      if (!pk) return;
      const packed = packBoxes(pk), boxes = packed.filter(b => b.count > 0), by = o.by;
      expect(boxes.length).toBeGreaterThan(0);
      // The sign-off's totals add up.
      // Every fourth order's boxes also hold a ship-with order's garments (9 Dec 2026): the ID label names one or two more orders.
      const also = k % 4 === 1 ? [String(900000 + k), ...(k % 8 === 1 ? [String(800000 + k)] : [])] : null;
      const so = signoffLabel(pk, meta), faces = boxes.map(b => boxFaceLabel(pk, b, packed)).map(f => (also ? { ...f, withOrders: also } : f));
      const hubJobs = k % 10 === 0 ? boxListJobs(pk, undefined, { tall: true }) : null;
      expect(so.bySize.reduce((n, s) => n + s.passed, 0), `seed ${seed} sign-off per size`).toBe(so.passed);
      expect(so.passed + so.flagged + so.missing, `seed ${seed} sign-off totals`).toBe(so.total);
      for (const [rollName, size] of ROLLS) {
        const tall = rollName !== "2x1", ctx = `seed ${seed} roll ${rollName}`;
        // ── the sign-off ticket
        const lay = layoutSignoff(so, size);
        check(lay.pages, `${ctx} signoff`, { textGap: 0 });
        const all = lay.pages.flatMap(texts).map(b => b.text);
        if (tall) { expect(all, `${ctx} passed shown`).toContain(String(so.passed)); for (const s of so.bySize) expect(all.some(t => t === String(s.passed)), `${ctx} size ${s.size} count`).toBe(true); }
        else expect(all, `${ctx} passed shown`).toContain(`PASSED ${so.passed}`);
        expect(all, `${ctx} totals line`).toContain(`Flagged ${so.flagged} - Missing ${so.missing} - of ${so.total} - Boxes ${so.boxes}`);
        boxes.forEach((b, bi) => {
          // ── the outside label
          const face = faces[bi], fl = layoutBoxFace(face, size);
          if (tall) expect(fl.pages.length, `${ctx} pages of the outside label`).toBeGreaterThanOrEqual(2); else expect(fl.pages.length, `${ctx} pages of the outside label`).toBe(1);
          expect((fl.zpl.match(/\^XA/g) || []).length).toBe(fl.pages.length);
          check(fl.pages, `${ctx} box ${b.bin} outside`, { textGap: tall ? 6 : 0 });
          // what the label is built from equals what is in the box
          const teamOf = x => String(x.team ?? "").trim() || String(b.label || ""), sizeOf = x => shortSize(String(x.size ?? "").trim());
          const tally = (list, f) => { const m = new Map(); list.forEach(x => { const key = f(x).toLowerCase(); m.set(key, (m.get(key) || 0) + 1); }); return m; };
          const tm = tally(b.rows, teamOf), sm = tally(b.rows, sizeOf);
          expect(face.teams.reduce((n, t) => n + t.inBox, 0), `${ctx} teams in box`).toBe(b.rows.length);
          expect(face.sizes.reduce((n, t) => n + t.inBox, 0), `${ctx} sizes in box`).toBe(b.rows.length);
          for (const t of face.teams) expect(t.inBox, `${ctx} team ${t.team}`).toBe(tm.get(t.team.toLowerCase()));
          for (const t of face.sizes) expect(t.inBox, `${ctx} size ${t.size}`).toBe(sm.get(t.size.toLowerCase()));
          if (tall) {
            // ... and what is printed is that, every team and size whole (3 Dec 2026: no "+N more"; what does not fit goes on
            // another detail label, "continued"); the ID label last.
            const dpages = fl.pages.slice(0, -1), idPage = fl.pages.at(-1);
            const detail = dpages.flatMap(pg => texts(pg).map(x => x.text)), id = texts(idPage).map(x => x.text);
            expect(id, `${ctx} ID label says the box`).toContain(`Box ${face.boxNo} of ${face.boxes}`);
            expect(id).toContain("WEIGHT");
            for (const pg of dpages) expect(texts(pg).some(x => x.text.startsWith("BOX ")), `${ctx} every detail label says the box`).toBe(true);
            // The order and the customer are on the ID label only (3 Dec 2026).
            expect(detail.some(t => /^ORDER\b/.test(t)), `${ctx} no order on the detail label`).toBe(false);
            if (face.customer && !face.teams.some(t => upperOf(t.team) === upperOf(face.customer))) expect(detail.includes(String(face.customer).toUpperCase().trim()), `${ctx} no customer on the detail label`).toBe(false);
            // The tiles of what the order is packed by as X/Y, in this box of the order (the owner, 3 Dec 2026; the manager's
            // rule of 4 Dec 2026: by team the teams, by size the sizes); the others a count of this box alone.
            const xy = xyTiles(face).map(t => `${t.inBox}/${t.total}`).sort();
            expect(detail.filter(t => /\b\d+\/\d+\b/.test(t)).sort(), `${ctx} box ${b.bin} every ${by} as X/Y`).toEqual(xy);
            // a split one (X under Y) white on its black lower half, a whole one black on white
            const rev = dpages.flatMap(pg => texts(pg).filter(x => x.rev).map(x => x.text)).sort();
            expect(rev, `${ctx} box ${b.bin} the split tiles reversed`).toEqual(xyTiles(face).filter(t => t.inBox < t.total).map(t => `${t.inBox}/${t.total}`).sort());
            // the header: "X of Y pcs" on every detail label, this order's garments in the box of the order's
            for (const pg of dpages) expect(texts(pg).some(x => x.text === `${face.pcs} of ${face.pcsTotal} pcs`), `${ctx} box ${b.bin} the pieces in the header`).toBe(true);
            for (const t of face.teams) {
              const named = pk.roster.filter(r => String(r.team ?? "").trim().toLowerCase() === t.team.toLowerCase()).length;
              if (t.total !== undefined) expect(t.total, `${ctx} team ${t.team} of the order`).toBeGreaterThanOrEqual(Math.max(t.inBox, named));
            }
            expect(detail.filter(t => /^\+\d+ more$/.test(t)), `${ctx} nothing left out`).toEqual([]);
            for (const pg of fl.pages) expect(pg.boxes.filter(x => x.kind === "mark").map(x => x.mark), `${ctx} one O mark`).toEqual(["O"]);
            const cnt = detail.filter(t => /^\d+$/.test(t)).map(Number).sort((x, y) => x - y);
            const counts = countTiles(face).map(t => t.inBox).sort((x, y) => x - y);
            expect(cnt, `${ctx} box ${b.bin} every size's count (and a team's with no order total), once`).toEqual(counts);
            // each size in its own cell: the size and, apart from it, the count
            for (const z of face.sizes) expect(detail.includes(String(z.size).trim()) || detail.some(t => t.endsWith("…")), `${ctx} box ${b.bin} size ${z.size}`).toBe(true);
            // the ID label: the order number (squeezed, cut only when absurd), the customer in capitals (a cut keeps its start), on one or two lines
            // with ship-with orders, one line of numbers all the same size (UAT, 14 Dec 2026)
            const numbers = face.withOrders ? `${face.orderNumber} + ${face.withOrders.join(" + ")}` : String(face.orderNumber);
            expect(id.some(t => t === numbers || (t.endsWith("…") && numbers.startsWith(t.slice(0, -1)))), `${ctx} order number`).toBe(true);
            const nm = idPage.boxes.filter(t => t.kind === "text" && (t.h === 100 || t.h === 80) && !t.text.startsWith(String(face.orderNumber))).map(t => t.text), want = String(face.customer).toUpperCase().replace(/\s+/g, "");
            if (want) { const got = nm.join("").replace(/\s+/g, ""); expect(got === want || (got.endsWith("…") && want.startsWith(got.slice(0, -1))), `${ctx} customer ${got}`).toBe(true); }
            saw(face, fl.pages);
          }
          // ── the packing list (tall rolls only: the short roll prints rows), on one tall roll an order, 2 x 3 and
          // 2 x 4 in by turns (it is most of the test's time)
          const listRoll = tall && rollName === (k % 2 ? "2x4" : "2x3");
          if (listRoll) listChecks(b.rows, b.bin, b.label, pk.orderNumber, by, size, ctx);
          // a box of several teams (the app cannot make one yet, the layout can): a band a team
          if (listRoll && bi === 0 && boxes.length > 1) listChecks(boxes.slice(0, 4).flatMap(x => x.rows.slice(0, 30)), "9.9", "Mixed", pk.orderNumber, "team", size, ctx);
        });
        // ── the hub's way, every tenth order (it lays everything out again); a seeded chunk size, so the cuts
        // between lists move; on the 2 x 1 in roll the lists built for a tall roll, as when the station's box
        // roll and the hub's roll disagree
        if (hubJobs) hubChecks(hubJobs, size, ctx, 3 + (seed % 9));
      }
    });
  }
  it.runIf(ORDERS >= 300)("the random orders reached every layout branch", () => {
    for (const [name, n] of Object.entries(seen)) expect(n, name).toBeGreaterThan(0);
  });
});

// The same random orders with random option sets (configurable labels, phase 8): for the packing list, both outside labels and
// the sign-off, a seeded set of the catalogue's structural options (fields shown or hidden, their order, columns, how a long
// name is cut, the corner mark, wording of the app's own length) goes into the layouts, and the same geometry checks run on the
// 2 x 3 in roll: nothing off the page, no two texts touching, no rule through a text, one mark, every garment once on the
// list, every team's and size's count once on the outside label. LABEL_FUZZ_ORDERS sets how many orders (60 by default).
describe("packing labels: random orders with random option sets", () => {
  const meta = { date: "2026-11-25", time: "14:32", station: "Station 1", operator: "Person 1" }, size = labelSize("2x3");
  const N = Number(process.env.LABEL_FUZZ_ORDERS) || 60;
  const random = (type, r) => {
    const out = {};
    for (const o of LABEL_OPTIONS[type].options) {
      if (o.id === "on" || o.id === "copies") continue;
      if (o.kind === "number" && r() < 0.6) out[o.id] = o.min + Math.floor(r() * (o.max - o.min + 1));
      else if (o.kind === "choice" && r() < 0.6) out[o.id] = o.choices[Math.floor(r() * o.choices.length)];
      else if (o.kind === "fields") out[o.id] = o.fields.map(f => f.id).filter(f => !LABEL_OPTIONS[type].locked.includes(f) && r() < 0.4);
      else if (o.kind === "order") out[o.id] = o.fields.map(f => f.id).sort(() => r() - 0.5);
    }
    return cleanLabelType(type, out).value || {};
  };
  for (let k = 0; k < N; k++) {
    const seed = 5000 + k * 104729;
    it(`order ${k} (seed ${seed}) with random option sets`, () => {
      const o = make(seed), pk = pack(o);
      if (!pk) return;
      const r = prng(seed), cfg = { types: Object.fromEntries(["packList", "boxFaceId", "boxFaceDetail", "signoff"].map(t => [t, random(t, r)])) };
      const packed = packBoxes(pk), boxes = packed.filter(b => b.count > 0), ctx = `seed ${seed} ${JSON.stringify(cfg.types)}`;
      const so = signoffLabel(pk, meta);
      check(layoutSignoff(so, size, cfg).pages, `${ctx} signoff`, { textGap: 0 });
      boxes.slice(0, 6).forEach((b, bi) => {
        const face = boxFaceLabel(pk, b, packed), fl = layoutBoxFace(face, size, cfg);
        check(fl.pages, `${ctx} box ${b.bin} outside`, { textGap: 6 });
        const detail = fl.pages.slice(0, -1).flatMap(pg => texts(pg).map(x => x.text));
        // a team with an order total shows X/Y (3 Dec 2026), not a count alone
        const hid = cfg.types.boxFaceDetail.hide || [];
        const counts = countTiles(face).filter(t => !hid.includes(t.team !== undefined ? "teams" : "sizes")).map(t => t.inBox).sort((x, y) => x - y);
        if (!hid.includes("pcs")) expect(detail.filter(t => t === `${face.pcs} of ${face.pcsTotal} pcs`).length, `${ctx} box ${b.bin} the pieces on every detail label`).toBe(fl.pages.length - 1);
        else expect(detail.some(t => / pcs$/.test(t)), `${ctx} box ${b.bin} the pieces hidden`).toBe(false);
        expect(detail.filter(t => /^\d+$/.test(t)).map(Number).sort((x, y) => x - y), `${ctx} box ${b.bin} every shown count, once`).toEqual(counts);
        if (bi < 2) {
          const pl = layoutPackList(packListLabel(b.rows, { bin: b.bin, label: b.label, orderNumber: pk.orderNumber, by: o.by }), size, cfg);
          check(pl.pages, `${ctx} box ${b.bin} list`, { textGap: 0 });
          const numbers = pl.pages.flatMap(pg => texts(pg).filter(t => t.h === 32 && t.ly >= 92)).map(t => t.text).sort();
          expect(numbers, `${ctx} box ${b.bin} every garment once`).toEqual(b.rows.map(x => String(x.number ?? "").trim() || "-").sort());
        }
      });
    });
  }
});

