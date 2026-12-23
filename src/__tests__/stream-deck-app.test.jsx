// @vitest-environment jsdom
// The Stream Deck on the whole station (Arshil, 23 Dec 2026, after trying it): By hand has its digits, Enter and the
// list; Packing, History and Finish later have BACK; Print is a menu down to each label. No device: the tests read the
// keys the deck would show and press them.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup } from "@testing-library/react";
import { createElement } from "react";

vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));

import App, { PrintModal, deckKeysNow, deckPressKey } from "../App.jsx";
import { saveSignIn, saveSession } from "../lib/persist.js";

let printed, hold;
beforeEach(() => {
  localStorage.clear(); printed = []; hold = null;
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    if (String(url).startsWith("/api/hub/print") && opts.method === "POST") {
      const b = JSON.parse(opts.body); printed.push(b); if (hold) await hold;
      return { ok: true, status: 200, json: async () => ({ ok: true, printer: "Zebra", count: b.labels.length }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [], flagLabelSize: "2x3" }) };
  });
  Element.prototype.scrollIntoView = () => {};
  document.documentElement.requestFullscreen = () => Promise.resolve();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const roster = [
  { _id: 0, name: "Smith", number: "12", team: "Navy", size: "A-L", scanned: false },
  { _id: 1, name: "Jones", number: "7", team: "Red", size: "A-M", scanned: false },
  { _id: 2, name: "Lee", number: "7", team: "Navy", size: "A-S", scanned: false },
];
const key = label => deckKeysNow().findIndex(k => k?.label === label);
const labels = () => deckKeysNow().filter(Boolean).map(k => k.label);
const tap = async label => { const i = key(label); expect(i, `${label} in ${labels().join(", ")}`).toBeGreaterThanOrEqual(0); await act(async () => { deckPressKey(i); }); };

describe("the station", () => {
  const start = async () => {
    saveSignIn({ role: "inspector", name: "Pat" });
    saveSession({ sessionStarted: true, role: "inspector", roster, rosterFile: "x.csv", orderNumber: "999100", orderRun: 1000, operatorName: "Pat", notes: "", jerseyType: "", log: [], binMap: { "*": "1.1", __by: "all" }, closedBins: [], shipWith: [] });
    render(createElement(App));
    fireEvent.click(await screen.findByRole("button", { name: /resume/i }));
    await screen.findByText("Smith");
    await waitFor(() => expect(key("BY HAND")).toBeGreaterThanOrEqual(0));
  };

  it("By hand: digits, TEAM, BACK and SAVE; the list that follows is picked with the arrows", async () => {
    await start();
    await tap("BY HAND");
    expect(labels()).toEqual(expect.arrayContaining(["0", "1", "7", "⌫", "BACK", "TEAM", "SAVE"]));
    await tap("7");
    expect(screen.getByPlaceholderText("##").value).toBe("7");
    await tap("TEAM");
    expect(screen.getAllByRole("combobox").some(s => s.value === "Navy")).toBe(true);
    await tap("TEAM"); await tap("TEAM");   // round to Any team
    await tap("SAVE");
    await waitFor(() => expect(key("PICK")).toBeGreaterThanOrEqual(0));
    expect(labels()).toEqual(expect.arrayContaining(["▲", "▼", "PICK", "BACK"]));
    await tap("BACK");
    expect(key("SAVE")).toBeGreaterThanOrEqual(0);
    await tap("BACK");
    expect(key("BY HAND")).toBeGreaterThanOrEqual(0);
  });

  it("Packing, History and Finish later: BACK closes them", async () => {
    await start();
    for (const [open, shown] of [["PACKING", /Finish later/], ["HISTORY", /Scanned this order/], ["FINISH", /later\?/]]) {
      await tap(open);
      await waitFor(() => expect(labels()).toEqual(["BACK"]));
      expect(document.body.textContent).toMatch(shown);
      await tap("BACK");
      await waitFor(() => expect(key("BY HAND")).toBeGreaterThanOrEqual(0));
    }
  });
});

describe("Print", () => {
  const pack = { orderNumber: "999100", roster: [{ ...roster[0], scanned: "pass", bin: "1" }, roster[1]], binMap: { team: 1 }, closedBins: [], carried: [],
    flags: [{ id: "f1", match: roster[1], reason: "Stain" }] };
  const open = over => { const onClose = vi.fn(); render(createElement(PrintModal, { current: { ...pack, ...over }, tagOf: () => "STITCHER", onClose })); return onClose; };
  const all = { binMap: { "*": "1", __by: "all" } };

  it("a level at a time: Box labels, a box, outside or inside; it prints; BACK at each", async () => {
    const onClose = open(all);
    expect(labels()).toEqual(expect.arrayContaining(["BOX", "FLAG", "MISSING", "DAMAGED", "SIGN-OFF", "OTHER", "BACK"]));
    await tap("BOX");
    expect(labels()).toEqual(["BOX 1", "ALL", "BACK"]);
    await tap("BOX 1");
    expect(labels()).toEqual(["OUTSIDE", "INSIDE", "BACK"]);
    expect(printed).toHaveLength(0);
    await tap("INSIDE");
    await waitFor(() => expect(deckKeysNow()[key("INSIDE")].sub).toBe("✓ printed"));
    expect(printed).toHaveLength(1);
    expect(printed[0].labels[0].kind).toBe("packlist");
    await tap("INSIDE");   // the same press again: one print
    expect(printed).toHaveLength(1);
    await tap("OUTSIDE");
    await waitFor(() => expect(printed).toHaveLength(2));
    expect(printed[1].labels[0].kind).toBe("boxface");
    await tap("BACK"); expect(key("BOX 1")).toBe(0);
    await tap("BACK"); expect(key("SIGN-OFF")).toBeGreaterThanOrEqual(0);
    expect(onClose).not.toHaveBeenCalled();
    await tap("BACK"); expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("nothing else prints while a print is on its way", async () => {
    let go; hold = new Promise(r => { go = r; });
    open(all);
    await tap("MISSING");
    await tap("SIGN-OFF");
    expect(printed).toHaveLength(1);
    await act(async () => { go(); });
  });

  it("more than 30 labels asks on the deck first", async () => {
    const flags = Array.from({ length: 31 }, (_, i) => ({ id: `f${i}`, match: { ...roster[1], number: String(i + 1) }, reason: "Stain" }));
    open({ ...all, flags });
    await tap("FLAG");
    expect(key("MORE")).toBe(9);
    await tap("ALL");
    expect(printed).toHaveLength(0);
    expect(deckKeysNow()[key("PRINT")].sub).toBe("31 labels");
    await tap("BACK"); expect(key("#1")).toBe(0); expect(printed).toHaveLength(0);
    await tap("ALL"); await tap("PRINT");
    await waitFor(() => expect(printed.length).toBeGreaterThan(0));
    expect(key("#1")).toBe(0);
  });

  it("OTHER ORDER: the digits, FIND, and BACK to the menu", async () => {
    open(all);
    await tap("OTHER");
    expect(labels()).toEqual(expect.arrayContaining(["1", "CLEAR", "FIND", "BACK"]));
    await tap("4");
    expect(screen.getByLabelText("Order number").value).toBe("4");
    await tap("BACK");
    expect(key("SIGN-OFF")).toBeGreaterThanOrEqual(0);
  });
});
