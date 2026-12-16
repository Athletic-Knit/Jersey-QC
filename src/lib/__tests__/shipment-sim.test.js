// Shipment simulation (Arshil, 16 Dec 2026, step 1 of "shipments and a Packer role"). Random shipments of 2–6 orders,
// shaped like the floor's real ones, are worked through the hub's /api/hub/shipments routes by simulated stations, a
// Packer and the board: every path (inspected, counted, packed only, packed outside and typed in later), every timing
// (one first, the other first, both at once on two stations, one days later), links from one side only, free-text
// Ships with, sorts that do not match, mixed garments, Let it go, Box done from either screen, requests that race.
// No API calls, no screens: the hub's own code on a temporary file.
//
//   SIM_SHIPMENTS=2000 npx vitest run shipment-sim
//   SIM_SEED=7 SIM_TRACE=1 npx vitest run shipment-sim     (prints each shipment's story)
//
// It fails on: two boxes with one number, a garment in no box or in two, "of Y" handed out before the shipment is
// complete (or twice), Y wrong at the end, a shipment completed while an order it knows is still to come or a box is
// still open, a box started and then lost.
/* global process */
import { describe, it, expect } from "vitest";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import { openDb } from "../../../db/client.js";
import { migrate } from "../../../db/migrate.js";
import { importHub } from "../../../db/import-hub.js";
import { reference } from "../../../db/reference.js";
import { compareHubWithDb } from "../../../db/compare.js";

const SHIPMENTS = Number(process.env.SIM_SHIPMENTS) || 250;
const SEED = Number(process.env.SIM_SEED) || 20261216;
const TRACE = !!process.env.SIM_TRACE;
const DB_EVERY = process.env.SIM_DB === "0" ? 0 : Number(process.env.SIM_DB_EVERY) || 250;   // the database copy compared with the hub every N shipments and at the end

// The floor's real shipments (website ship_with + the floor hub), as shapes: how many orders, and what each is.
// j = jerseys (inspected), s = stock or blanks (counted or packed only), p = pant shells, o = packed outside.
const SHAPES = [
  ["266025 Jonco", "jj"], ["262598 Trudy", "jj"], ["278307", "jjs"], ["269167", "jjs"], ["272762", "ojo"],
  ["262181 blanks", "ss"], ["278436 Rapid City", "jjj"], ["267076 Cookes", "jjjs"], ["264616 Time Out", "jjjjjj"],
  ["262586", "jjp"], ["104317 Front Row", "jj"],
];
const SIZES = ["Y-M", "Y-L", "A-S", "A-M", "A-L", "A-XL", "A-2XL", "L-M"];
const TEAMS = ["Hawks", "Wolves", "U-11", "U-13", "Red", "Navy"];

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function makeHub() {
  let t = 1_765_900_000_000;
  const file = path.join(os.tmpdir(), `hub-shipsim-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
  const hub = createHub({ file, now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
  return { call, hub, file, tick: ms => { t += ms; } };
}

// One simulated shipment: its orders, who names whom, when each arrives, and how each is done.
function planShipment(r, k, base) {
  const [, shape] = SHAPES[Math.floor(r() * SHAPES.length)];
  let kinds = shape.split("");
  if (r() < 0.3) { const n = 2 + Math.floor(r() * 5); kinds = Array.from({ length: n }, () => "jjsop"[Math.floor(r() * 5)]); }   // a random mix, 2–6 orders
  const orders = kinds.map((kind, i) => {
    const order = String(base + i);
    const path = kind === "o" ? "outside" : kind === "s" ? (r() < 0.5 ? "counted" : "packed") : kind === "p" ? (r() < 0.5 ? "inspected" : "packed") : (r() < 0.85 ? "inspected" : "packed");
    const by = ["team", "size", "all"][Math.floor(r() * 3)];   // sorts that do not match one another
    const n = path === "outside" ? 5 + Math.floor(r() * 40) : 3 + Math.floor(r() * (kind === "j" ? 70 : 50));
    const teams = TEAMS.slice(0, 1 + Math.floor(r() * 3));
    const item = kind === "s" ? "Hockey socks" : kind === "p" ? "Pant shell" : "";
    const garments = Array.from({ length: n }, (_, g) => ({ order, id: `g${g + 1}`, size: SIZES[Math.floor(r() * SIZES.length)], team: teams[Math.floor(r() * teams.length)], ...(item ? { item } : {}) }));
    return { order, kind, path, by, garments, names: new Set(), station: path === "packed" ? "packer" : path === "outside" ? "outside" : `st-station${1 + (i % 3)}` };
  });
  // Who names whom: a chain that joins them all (each link from one side, picked at random), plus extra links.
  const idx = orders.map((_, i) => i).sort(() => r() - 0.5);
  for (let i = 1; i < idx.length; i++) {
    const a = orders[idx[i]], b = orders[idx[Math.floor(r() * i)]];
    if (r() < 0.5) a.names.add(b.order); else b.names.add(a.order);
    if (r() < 0.35) { a.names.add(b.order); b.names.add(a.order); }   // both sides know (the website's ship_with on both)
  }
  // Timing: one by one in either order, all at once, or one coming days later.
  const timing = ["first-first", "all-at-once", "days-later", "mixed"][Math.floor(r() * 4)];
  const order = [...orders].sort(() => r() - 0.5);
  order.forEach((o, i) => {
    o.after = timing === "first-first" && i ? order[i - 1] : timing === "days-later" && i === order.length - 1 ? order[i - 1] : timing === "mixed" && i && r() < 0.5 ? order[Math.floor(r() * i)] : null;
    o.daysLater = timing === "days-later" && i === order.length - 1;
  });
  return { k, orders, timing };
}

// Ships with as each source writes it: a list, the website's free text, or both orders run together.
function shipWithText(r, names) {
  const list = [...names];
  const pick = r();
  if (pick < 0.4) return list;
  if (pick < 0.7) return list.map((n, i) => (i ? "STOCK " : "CUSTOM ") + n).join(" + ");
  if (pick < 0.85) return list.join("/");
  return `Ship w/ #${list.join(" & ")}`;
}

const items = list => list.map(g => ({ order: g.order, id: g.id, size: g.size, team: g.team, ...(g.item ? { item: g.item } : {}) }));

async function runShipment(sim, plan, r, totals) {
  const { call, tick } = sim;
  const story = [];
  const say = s => { if (TRACE) story.push(s); };
  const fail = msg => { throw new Error(`shipment ${plan.k} (${plan.orders.map(o => `${o.order}:${o.path}`).join(" ")}, ${plan.timing}): ${msg}\n${story.join("\n")}`); };
  const cardOf = async order => (await call("GET", `/shipments?order=${order}`)).body.card;
  const completions = [];   // { id, labels, by }
  const labelTries = [];
  let refs = 0;
  const live = new Set();   // box refs started and not removed

  const workers = plan.orders.map(o => ({ o, arrived: false, finished: false, table: [...o.garments], packed: new Set(), late: false }));
  const byOrder = new Map(workers.map(w => [w.o.order, w]));

  const handleCompleted = async (body, w) => {
    if (!body?.completed) return;
    if (completions.some(c => c.id === body.card.id && c.printed) && !body.labels.boxes.every(b => b.reprint)) fail(`${body.card.id} opened again after its labels printed, but the new labels do not say reprint`);
    const done = { id: body.card.id, labels: body.labels, by: w.o.station, printed: false };
    completions.push(done);
    say(`  ✓ shipment ${body.card.id} complete at ${w.o.station}: ${body.labels.y} boxes`);
    // Everything it knows must be finished and every box closed.
    if (body.card.waiting.length) fail(`completed with order ${body.card.waiting.join(", ")} still to come`);
    if (body.card.boxes.some(b => b.state !== "closed")) fail("completed with a box still open");
    for (const ord of body.card.orders) { const ww = byOrder.get(ord.order); if (ww && !ww.finished) fail(`completed while order ${ord.order} had not finished (sim's own record)`); }
    const p = await call("POST", `/shipments/${body.card.id}/labels`, { station: w.o.station });
    if (p.status !== 200) {
      // Opened again in between (another order of the shipment linked while this station was printing): refused, right.
      const now = (await call("GET", `/shipments/${body.card.id}`)).body.card;
      if (now && !now.complete) { totals.reopenedBeforePrint++; return; }
      fail(`the station that completed it could not print the labels: ${p.body.error}`);
    }
    done.printed = true; totals.labels++;
    // Another station trying again prints nothing.
    if (r() < 0.3) { const again = await call("POST", `/shipments/${body.card.id}/labels`, { station: "st-station9" }); if (again.status !== 409) fail("the labels printed twice"); }
  };

  // A shipment an order typed in on the board completed has no station to print it: the board's Shipment card does.
  const boardPrints = async order => {
    let card = (await call("GET", `/shipments?order=${order}`)).body.card;
    // Every order finished, boxes still open (the last order was typed in on the board): the supervisor closes them from
    // the Shipment card ("Box done here").
    if (!card.complete && card.mustClose?.length) {
      for (const n of card.mustClose) {
        const b = card.boxes.find(x => x.n === n);
        if (!b.count) { const d = await call("DELETE", `/shipments/${card.id}/boxes/${n}`); if (d.status === 200 && b.ref) live.delete(b.ref); continue; }
        const c = await call("POST", `/shipments/${card.id}/boxes/${n}/close`, { station: "board", weight: 10 });
        if (c.status !== 200 && !c.body.closed) fail(`the board could not close Box ${n}: ${c.body.error}`);
        totals.boardClosed++;
      }
      card = (await call("GET", `/shipments?order=${order}`)).body.card;
    }
    if (!card?.complete || card.labelsPrinted) return;
    if (card.waiting.length || card.boxes.some(b => b.state !== "closed")) fail("the board saw a complete shipment with an order to come or a box open");
    const done = { id: card.id, labels: card.labels, by: "board", printed: false };
    if (completions.some(c => c.id === card.id && c.printed) && !card.labels.boxes.every(b => b.reprint)) fail(`${card.id} opened again after its labels printed, but the new labels do not say reprint`);
    completions.push(done);
    const p = await call("POST", `/shipments/${card.id}/labels`, { station: "board" });
    if (p.status === 409 && p.body.printedBy) { completions.splice(completions.indexOf(done), 1); totals.printedElsewhere++; return; }   // two boards at once: the other printed
    if (p.status !== 200) fail(`the board could not print the labels: ${p.body.error}`);
    done.printed = true; totals.labels++; totals.boardPrints++;
  };
  // The board saves an outside order again, unchanged: the same numbers, nothing lost; refused only when a station has
  // taken over one of its boxes or put garments in it.
  const saveAgain = async w => {
    w.saveAgain = false;
    const before = (await call("GET", `/shipments?order=${w.o.order}`)).body.card;
    const mine = before.boxes.filter(b => b.orders.includes(w.o.order)).map(b => b.n).sort((a, b) => a - b);
    const res = await call("POST", "/outside", w.outsideBody);
    if (res.status === 409 && res.body.locked) { totals.saveAgainLocked++; return; }
    if (res.status !== 200) fail(`save again ${w.o.order}: ${res.body.error}`);
    const after = (await call("GET", `/shipments?order=${w.o.order}`)).body.card;
    const now = after.boxes.filter(b => b.orders.includes(w.o.order)).map(b => b.n).sort((a, b) => a - b);
    if (now.join() !== mine.join()) fail(`saved again, ${w.o.order}'s boxes moved: ${mine.join()} → ${now.join()}`);
    totals.savedAgain++;
    await boardPrints(w.o.order);
  };

  const closeBox = async (w, id, b) => {
    const res = await call("POST", `/shipments/${id}/boxes/${b.n}/close`, { station: w.o.station, order: w.o.order, weight: 5 + r() * 40 });
    if (res.status === 200) { say(`  ${w.o.station} closed Box ${b.n}`); totals.closed++; await handleCompleted(res.body, w); }
    else if (res.body.closed || res.body.merged || /no Box/.test(res.body.error)) totals.raceClosed++;
    else if (/empty/.test(res.body.error)) { const d = await call("DELETE", `/shipments/${id}/boxes/${b.n}`); if (d.status === 200) { live.delete(b.ref); await handleCompleted(d.body, w); } }
    else fail(`close Box ${b.n}: ${res.body.error}`);
  };

  const arrive = async w => {
    const { o } = w;
    if (o.daysLater) tick(3 * 86400000);
    if (o.path === "outside") {
      // Typed in afterwards on the board's form (POST /api/hub/outside, the real route): each box with how many of each
      // team and size went in it; some left open for an order to come. Sometimes saved again later, unchanged.
      const boxes = []; let rest = [...o.garments];
      while (rest.length) {
        const n = 1 + Math.floor(r() * 15), part = rest.slice(0, n); rest = rest.slice(n);
        const by = new Map(); for (const g of part) { const k = `${g.team}|${g.size}`; by.set(k, (by.get(k) || 0) + 1); }
        boxes.push({ team: "", sizes: [...by].map(([k, qty]) => ({ team: k.split("|")[0], size: k.split("|")[1], qty })), open: r() < 0.25 });
      }
      w.outsideBody = { order: o.order, shipWith: [...o.names], by: "Board", boxes };
      const res = await call("POST", "/outside", w.outsideBody);
      if (res.status !== 200) fail(`outside ${o.order}: ${res.body.error}`);
      say(`  ${o.order} typed in on the board: ${res.body.boxes} boxes`);
      w.arrived = w.finished = true; w.table = []; w.outsideCount = o.garments.length; totals.outside++;
      await boardPrints(o.order);
      if (r() < 0.3) w.saveAgain = true;
      return;
    }
    const res = await call("POST", "/shipments/order", { order: o.order, state: "running", station: o.station, path: o.path, shipWith: shipWithText(r, o.names) });
    if (res.status !== 200) fail(`arrive ${o.order}: ${res.body.error}`);
    if (res.body.reopened?.length) totals.lateLinks++;
    if (res.body.refused?.length) { totals.refused++; w.late = true; say(`  ${o.order} links refused: ${res.body.refused.map(x => x.why).join("; ")}`); }
    w.arrived = true; say(`  ${o.order} (${o.path}) arrives at ${o.station}, shipment ${res.body.card.id}`);
  };

  // Every box still open is closed (or taken away when empty) by the station that finished last.
  const closeLeft = async (w, card) => {
    for (const b of card.boxes.filter(x => x.state === "open")) await closeBox(w, card.id, b);
  };

  const step = async w => {
    const { o } = w;
    if (!w.arrived) return arrive(w);
    if (w.finished) return;
    const card = await cardOf(o.order);
    const open = card.boxes.filter(b => b.state === "open");
    const mine = open.filter(b => b.holder === o.station);
    const free = open.filter(b => !b.holder);
    const x = r();
    if (!w.table.length) {
      // Everything packed: finish. Boxes with room stay open while orders are to come; some are let go.
      for (const b of mine) if (r() < 0.4) await call("POST", `/shipments/${card.id}/boxes/${b.n}/letgo`, { station: o.station });
      const f = await call("POST", "/shipments/order", { order: o.order, state: "finished", station: o.station, path: o.path });
      if (f.status !== 200) fail(`finish ${o.order}: ${f.body.error}`);
      w.finished = true; say(`  ${o.order} finished`);
      await handleCompleted(f.body, w);
      if (f.body.mustClose) await closeLeft(w, f.body.card);
      return;
    }
    if (x < 0.04 && free.length) { const b = free[0]; const t = await call("POST", `/shipments/${card.id}/boxes/${b.n}/takeover`, { station: o.station }); if (t.status === 200) { totals.takeovers++; say(`  ${o.station} took over Box ${b.n}`); } return; }
    if (x < 0.07 && mine.length) { await call("POST", `/shipments/${card.id}/boxes/${mine[0].n}/letgo`, { station: o.station }); totals.letGo++; return; }
    if (x < 0.11 && open.some(b => b.count)) { const b = open.filter(y => y.count)[Math.floor(r() * open.filter(y => y.count).length)]; totals.closeAnywhere++; return closeBox(w, card.id, b); }
    if (x < 0.13 && w.packed.size) {
      // Some garments come back out onto the table.
      const back = [...w.packed].slice(0, 1 + Math.floor(r() * 3));
      const inBox = open.find(b => b.orders.includes(o.order));
      if (inBox) {
        const res = await call("POST", `/shipments/${card.id}/boxes/${inBox.n}/out`, { keys: back.map(id => `${o.order}|${id}`) });
        if (res.status === 200 && res.body.removed) {
          const st = sim.hub.state().shipments; const sh = Object.values(st.shipments).find(s => s.id === card.id);
          const still = new Set(Object.values(sh.boxes).flatMap(b => b.items.filter(it => it.order === o.order).map(it => it.id)));
          for (const id of back) if (!still.has(id)) { w.packed.delete(id); w.table.push(o.garments.find(g => g.id === id)); }
        }
      }
      return;
    }
    let target = mine[Math.floor(r() * mine.length)] || (r() < 0.5 ? free[0] : null) || (r() < 0.2 ? open[Math.floor(r() * open.length)] : null);
    if (!target || x > 0.93) {
      const ref = `${o.order}-${++refs}`;
      const s = await call("POST", "/shipments/boxes", { order: o.order, station: o.station, ref });
      if (s.status !== 200) fail(`start a box for ${o.order}: ${s.body.error}`);
      if (r() < 0.05) { const again = await call("POST", "/shipments/boxes", { order: o.order, station: o.station, ref }); if (again.body.n !== s.body.n) fail("a press sent twice made two boxes"); }
      live.add(ref); totals.started++;
      say(`  ${o.station} starts Box ${s.body.n} for ${o.order}`);
      target = { n: s.body.n, ref }; card.id = s.body.id;
    }
    // What goes in: a whole size at once (packed only), a handful (counted), or one to three garments (inspected).
    let pick;
    if (o.path === "packed") { const size = w.table[0].size; pick = w.table.filter(g => g.size === size); if (pick.length > 12 && r() < 0.5) pick = pick.slice(0, 1 + Math.floor(r() * pick.length)); }
    else pick = w.table.slice(0, o.path === "counted" ? 1 + Math.floor(r() * 5) : 1 + Math.floor(r() * 3));
    const res = await call("POST", `/shipments/${card.id}/boxes/${target.n}/put`, { items: items(pick), station: o.station });
    if (res.status === 200) {
      for (const g of pick) w.packed.add(g.id);
      const ids = new Set(pick.map(g => g.id)); w.table = w.table.filter(g => !ids.has(g.id));
      if (res.body.count >= 20 + Math.floor(r() * 30)) await closeBox(w, card.id, { n: target.n, ref: target.ref });   // full
    } else if (res.body.closed || res.body.merged || /no Box/.test(res.body.error)) totals.racePut++;   // closed (or renumbered by a merge) under us: read again
    else fail(`put in Box ${target.n}: ${res.body.error}`);
  };

  let guard = 0;
  while (workers.some(w => !w.finished)) {
    if (++guard > 20000) fail("did not end");
    const ready = workers.filter(w => !w.finished && (!w.o.after || byOrder.get(w.o.after.order).finished));
    if (!ready.length) fail("no order can go on");
    // Now and then two stations act at the same moment (both start a box, both press Box done …).
    if (ready.length > 1 && r() < 0.25) {
      const a = ready[Math.floor(r() * ready.length)], b = ready.filter(x => x !== a)[Math.floor(r() * (ready.length - 1))];
      await Promise.all([step(a), step(b)]); totals.together++;
    } else await step(ready[Math.floor(r() * ready.length)]);
    { const again = workers.filter(w => w.saveAgain); if (again.length && r() < 0.2) await saveAgain(again[0]); }
    // "of Y" never handed out early: a station trying the labels of a shipment not yet complete is refused.
    if (r() < 0.02) {
      const any = workers.find(w => w.arrived);
      const card = any && await cardOf(any.o.order);
      if (card && !card.complete) { labelTries.push(card.id); const t = await call("POST", `/shipments/${card.id}/labels`, { station: "st-station1" }); if (t.status !== 409) fail('"Box N of Y" handed out before the shipment was complete'); if (card.y !== null || card.labels !== null) fail("Y shown before the shipment was complete"); }
    }
    tick(1000 + Math.floor(r() * 60000));
  }

  // The end: every shipment these orders ended in.
  const store = sim.hub.state().shipments;
  const ids = new Set(plan.orders.map(o => (Object.values(store.shipments).find(s => !s.mergedInto && s.orders[o.order]) || {}).id));
  for (const id of ids) {
    const sh = store.shipments[id];
    if (!sh) fail("an order is in no shipment");
    const boxes = Object.entries(sh.boxes);
    for (const [key, b] of boxes) if (Number(key) !== b.n) fail(`Box ${b.n} kept under ${key}`);
    const ns = boxes.map(([, b]) => b.n);
    if (new Set(ns).size !== ns.length) fail("two boxes with one number");
    // Every garment of every order of the shipment in exactly one box.
    const seen = new Map();
    for (const [, b] of boxes) for (const it of b.items) { const k = `${it.order}|${it.id}`; if (seen.has(k)) fail(`${k} in Box ${seen.get(k)} and Box ${b.n}`); seen.set(k, b.n); }
    for (const ord of Object.keys(sh.orders)) {
      const w = byOrder.get(ord); if (!w) fail(`order ${ord} from nowhere`);
      if (w.o.path === "outside") { const n = [...seen.keys()].filter(k => k.startsWith(`${ord}|`)).length; if (n !== w.outsideCount) fail(`${ord}: ${n} garments in boxes, it typed ${w.outsideCount}`); continue; }
      for (const g of w.o.garments) if (!seen.has(`${ord}|${g.id}`) && !w.late) fail(`${ord}|${g.id} in no box`);
    }
    if (!sh.completedAt) {
      const left = Object.values(sh.orders).filter(o => o.state !== "finished");
      fail(`the shipment never completed: ${left.length ? `waiting for ${left.map(o => o.order).join(", ")}` : "boxes still open"}`);
    }
    const resolve = x => { let i = x, hops = 0; while (store.shipments[i]?.mergedInto && hops++ < 50) i = store.shipments[i].mergedInto; return i; };
    const done = completions.filter(c => resolve(c.id) === id);
    if (!done.length) fail("never completed");
    // Completed more than once: a late link opened it again; every later plan reprints with the new Y.
    totals.reopened += done.length - 1;
    const { labels } = done[done.length - 1];
    if (!done[done.length - 1].printed) fail("its last completion never printed");
    const closed = boxes.filter(([, b]) => b.state === "closed").length;
    if (labels.y !== closed || labels.boxes.length !== closed) fail(`Y is ${labels.y}, the shipment has ${closed} boxes`);
    const xs = labels.boxes.map(b => b.x).sort((a, b) => a - b);
    if (xs.some((x, i) => x !== i + 1)) fail(`X is not 1..${closed}`);
    if (!sh.labels.printedAt) fail("the labels never printed");
    totals.moved += labels.boxes.filter(b => b.moved).length;
    totals.relabel += labels.boxes.filter(b => b.relabel).length;
    totals.boxes += closed;
  }
  // No box started and lost (every ref still live is in the final shipments).
  const refsNow = new Set(Object.values(store.shipments).flatMap(s => Object.values(s.boxes).map(b => b.ref)));
  for (const ref of live) if (!refsNow.has(ref)) fail(`box ${ref} started and lost`);
  totals.shipments += ids.size;
  if (ids.size > 1) totals.split++;
  if (TRACE) console.log(`shipment ${plan.k} ${plan.timing}: ${plan.orders.map(o => `${o.order}:${o.path}/${o.by} names ${[...o.names].join(",") || "-"}`).join(" · ")}\n${story.join("\n")}`);
}

describe("shipment simulation", () => {
  it(`${SHIPMENTS} random shipments, every path and timing`, async () => {
    const sim = makeHub();
    const r = rng(SEED);
    const totals = { shipments: 0, boxes: 0, started: 0, closed: 0, labels: 0, together: 0, takeovers: 0, letGo: 0, closeAnywhere: 0, raceClosed: 0, racePut: 0, lateLinks: 0, refused: 0, reopened: 0, reopenedBeforePrint: 0, outside: 0, boardPrints: 0, boardClosed: 0, printedElsewhere: 0, dbCompared: 0, dbValues: 0, savedAgain: 0, saveAgainLocked: 0, split: 0, moved: 0, relabel: 0 };
    const db = DB_EVERY ? await openDb({ pglite: true, url: "" }) : null;
    if (db) await migrate(db);
    const compareDb = async k => {
      const state = JSON.parse(JSON.stringify(sim.hub.state()));
      await importHub(db, state, { reference: reference() });
      const cmp = await compareHubWithDb(db, state);
      totals.dbCompared++; totals.dbValues += cmp.checked;
      if (!cmp.ok) throw new Error(`after shipment ${k}: the database differs from the hub: ${JSON.stringify(cmp.differences.slice(0, 5))}`);
    };
    try {
      for (let k = 0; k < SHIPMENTS; k++) {
        await runShipment(sim, planShipment(r, k, 3000000 + k * 10), r, totals);
        if (db && ((k + 1) % DB_EVERY === 0 || k === SHIPMENTS - 1)) await compareDb(k);
      }
    } finally {
      await db?.close?.();
      sim.hub.close(); try { fs.unlinkSync(sim.file); } catch { /* never written */ }
    }
    console.log(`SIM SUMMARY shipments=${SHIPMENTS} hub-shipments=${totals.shipments} boxes=${totals.boxes} started=${totals.started} labels=${totals.labels} two-at-once=${totals.together} takeovers=${totals.takeovers} let-go=${totals.letGo} box-done-elsewhere=${totals.closeAnywhere} closed-under-us=${totals.raceClosed + totals.racePut} late-links-reopened=${totals.lateLinks} refused=${totals.refused} completed-again=${totals.reopened} reopened-while-printing=${totals.reopenedBeforePrint} outside-typed=${totals.outside} board-printed=${totals.boardPrints} board-closed=${totals.boardClosed} printed-by-the-other=${totals.printedElsewhere} db-compared=${totals.dbCompared}x/${totals.dbValues}-values saved-again=${totals.savedAgain} save-again-refused=${totals.saveAgainLocked} split=${totals.split} renumbered-after-merge=${totals.relabel} x-not-n=${totals.moved}`);
    expect(totals.labels).toBeGreaterThanOrEqual(totals.shipments);
  }, 600000);
});
