// The deck's drawing loop (streamdeck.js; Arshil, 21 Dec 2026: the deck trailed the screen by seconds). A key that
// changes while the deck is busy is sent once, as it is now; the key in hand goes first; the JPEG step is ours.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const sent = [];
let fake;
vi.mock("@elgato-stream-deck/webhid", () => ({
  getStreamDecks: async opts => { fake.opts = opts; return [fake]; },
  requestStreamDecks: async () => [],
}));

const ctx = new Proxy({ measureText: () => ({ width: 10 }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
afterEach(() => { vi.unstubAllGlobals(); });
beforeEach(() => {
  sent.length = 0;
  vi.stubGlobal("navigator", { hid: { addEventListener() {}, removeEventListener() {} } });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
  fake = {
    CONTROLS: [{ type: "button", feedbackType: "lcd", pixelSize: { width: 72 } }],
    on() {}, removeAllListeners() {}, close: async () => {},
    clearPanel: async () => {}, setBrightness: async () => {},
    clearKey: async i => { sent.push([i, null]); },
    // a slow deck: each key takes a while, so changes pile up behind it
    fillKeyCanvas: async i => { await new Promise(r => setTimeout(r, 5)); sent.push([i, fake.drawing]); },
  };
});

const key = (label, sel) => ({ label, tone: "grey", sel });
const layout = (over = {}) => Array.from({ length: 15 }, (_, i) => over[i] ?? null);
const idle = () => new Promise(r => setTimeout(r, 120));

describe("Stream Deck drawing loop", () => {
  it("opens the deck with its own synchronous JPEG step", async () => {
    const { createDeckDevice, encodeJpegNow } = await import("../streamdeck.js");
    const d = createDeckDevice();
    await d.reconnect();
    expect(fake.opts.encodeJPEG).toBe(encodeJpegNow);
  });

  it("sends only the newest picture of a key, and the key in hand first", async () => {
    const { createDeckDevice } = await import("../streamdeck.js");
    const d = createDeckDevice();
    const labels = [];
    fake.fillKeyCanvas = async i => { await new Promise(r => setTimeout(r, 5)); labels.push(i); };
    await d.reconnect();
    d.show(layout({ 0: key("A-S"), 1: key("A-M"), 2: key("A-L") }));
    // while the first key is on its way, the size in hand moves to A-L three times over
    d.show(layout({ 0: key("A-S"), 1: key("A-M", true), 2: key("A-L") }));
    d.show(layout({ 0: key("A-S"), 1: key("A-M"), 2: key("A-L", true) }));
    await idle();
    // key 0 had started; then the key in hand (2), then 1 as it is now; no key twice for the states in between
    expect(labels).toEqual([0, 2, 1]);
    labels.length = 0;
    d.show(layout({ 0: key("A-S"), 1: key("A-M"), 2: key("A-L", true) }));   // nothing changed: nothing sent
    await idle();
    expect(labels).toEqual([]);
  });
});
