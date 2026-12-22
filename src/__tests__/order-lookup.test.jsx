// @vitest-environment jsdom
// The order screen fills itself in when the order number is entered (Noam, 2 Dec 2026): the customer, the
// garment type and kind, STOP sign, the due date and decoration in the notes, and the website's roster, used
// by Start order. A socks order with no roster gets Paragon's sizes and quantities. A server without the
// lookup (the floor's today) shows nothing, and a roster file still wins.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup, waitFor } from "@testing-library/react";

vi.mock("../lib/vision.js", async orig => ({ ...(await orig()), readJersey: vi.fn(async () => ({ jersey_present: false, name: "", number: "" })) }));
vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
vi.mock("../lib/persist.js", async orig => ({
  ...(await orig()),
  shrinkDataUrl: async u => u, cropDataUrl: async u => u, frameForUpload: async u => String(u).split(",")[1],
  rotateDataUrl: async u => u, downscaleImage: () => "data:image/jpeg;base64,AAAA",
}));

import { createElement } from "react";
import App from "../App.jsx";
import { saveSignIn } from "../lib/persist.js";
import { lookupNotes } from "../lib/orderlookup.js";

const FOUND = {
  found: true, number: "276745", sources: { paragon: true, website: true }, warnings: [],
  order: { number: "276745", customer: "Hockey Club", due: "2027-01-05", rush: true, type: "Custom and personalized", status: "issued", team: "HAWKS", garmentType: "", garmentKind: "hockey", stopSign: true },
  garments: [{ style: "H845A", size: "A-L", qty: 2, type: "C&S Jer" }, { style: "H845A", size: "A-M", qty: 1, type: "C&S Jer" }],
  decorations: [{ kind: "twill", words: "twill", code: "TTN0402", type: "TT FL", qty: 8 }, { kind: "stop_sign", words: "STOP sign", code: "STOP", qty: 3 }],
  roster: [{ number: "7", name: "SMITH", team: "HAWKS", size: "A-L" }, { number: "9", name: "JONES", team: "HAWKS", size: "A-L" }, { number: "12", name: "", team: "HAWKS", size: "A-M" }],
  notes: "Internal note: black/royal",
};
const SOCKS = { found: true, number: "276761", sources: { paragon: true, website: false }, warnings: [], roster: [], decorations: [], notes: "",
  order: { number: "276761", customer: "All Stars", due: "2026-12-16", rush: false, type: "Custom", garmentKind: "socks" },
  garments: [{ style: "HS925", size: 'M-25"', qty: 15 }, { style: "HS925", size: 'L-30"', qty: 25 }] };

let lookups, answer, delays;
beforeEach(() => {
  localStorage.clear(); lookups = []; answer = { "276745": FOUND, "276761": SOCKS }; delays = {};
  globalThis.fetch = vi.fn(async (url) => {
    const u = String(url);
    if (u.startsWith("/api/orders/lookup")) {
      const n = new URL(u, "http://x").searchParams.get("number"); lookups.push(n);
      if (delays[n]) await new Promise(r => setTimeout(r, delays[n]));
      if (answer === 404) return { ok: false, status: 404, json: async () => ({ error: "not here" }) };
      return { ok: true, status: 200, json: async () => answer[n] || { found: false, number: n, warnings: [] } };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] }) };
  });
  Element.prototype.scrollIntoView = () => {};
  document.documentElement.requestFullscreen = () => Promise.resolve();
});
afterEach(() => cleanup());

async function openForm() {
  saveSignIn({ role: "inspector", name: "Pat" });
  const view = render(createElement(App));
  await screen.findByText(/Set up the order/);
  const order = view.container.querySelector('input[inputmode="numeric"]');
  return { view, order };
}
const typeOrder = async (input, n) => { await act(async () => { fireEvent.change(input, { target: { value: n } }); }); };

describe("the order screen looks the order up", () => {
  it("fills the customer, STOP sign, notes and roster, and Start uses the website's roster", async () => {
    const { view, order } = await openForm();
    await typeOrder(order, "276745");
    const card = await screen.findByText(/Order 276745 found in Paragon and on the website/, {}, { timeout: 5000 });
    expect(card).toBeTruthy();
    const text = screen.getByTestId("order-lookup").textContent;
    expect(text).toMatch(/Customer: Hockey Club/);
    expect(text).toMatch(/Due 2027-01-05 · RUSH/);
    expect(text).toMatch(/Roster: 3 players — A-L × 2 · A-M × 1/);
    expect(text).toMatch(/Decoration: twill, STOP sign/);
    expect([...view.container.querySelectorAll("input")].some(i => i.value === "Hockey Club")).toBe(true);
    expect(screen.getByText(/Using the website's roster \(3 garments\)/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Has a STOP sign/ }).getAttribute("aria-pressed")).toBe("true");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Start order/ })); });
    await screen.findByText(/Set out/);
    expect(lookups).toEqual(["276745"]);   // asked once
  });

  it("ticks how the order is made from Paragon's lines, and a chip changed by hand stays (2 Dec 2026)", async () => {
    const { order } = await openForm();
    await typeOrder(order, "276745");
    await screen.findByText(/Order 276745 found/, {}, { timeout: 5000 });
    const picker = screen.getByTestId("construction-picker");
    const chip = re => [...picker.querySelectorAll("button")].find(b => re.test(b.textContent.trim()));
    expect(chip(/^✓ Cut & Sew$/)).toBeTruthy();
    expect(chip(/^✓ Tackle Twill$/)).toBeTruthy();
    expect(chip(/^Embroidery$/).getAttribute("aria-pressed")).toBe("false");
    await act(async () => { fireEvent.click(chip(/^Embroidery$/)); });
    await typeOrder(order, "276761");
    await screen.findByText(/Order 276761 found/, {}, { timeout: 5000 });
    expect(chip(/^✓ Embroidery$/)).toBeTruthy();   // the operator's choice is kept
  });

  it("a socks order with no roster: the sizes and quantities filled in from Paragon", async () => {
    const { order } = await openForm();
    await typeOrder(order, "276761");
    await screen.findByText(/No roster on the website: the sizes and quantities are filled in from Paragon/, {}, { timeout: 5000 });
    expect(screen.getByTestId("typed-sizes").textContent).toMatch(/M-25" × 15 · L-30" × 25\s+—\s+40 pcs/);
    // Opened in the table (22 Dec 2026), which has no box for them: shown under it and kept, not lost.
    fireEvent.click(screen.getByTestId("typed-sizes"));
    expect((await screen.findByTestId("size-grid-kept")).textContent).toMatch(/M-25" × 15.*L-30" × 25/);
    expect(screen.getByTestId("size-grid-total").textContent).toBe("Total units: 40");
    fireEvent.click(screen.getByTestId("size-grid-done"));
    expect(screen.getByTestId("typed-sizes").textContent).toMatch(/M-25" × 15 · L-30" × 25\s+—\s+40 pcs/);
  });

  it("says when the order is not found, and asks nothing for a short number", async () => {
    const { order } = await openForm();
    await typeOrder(order, "2767");
    await new Promise(r => setTimeout(r, 700));
    expect(lookups).toEqual([]);
    await typeOrder(order, "999999");
    await screen.findByText(/Order 999999 is not in Paragon or on the website/, {}, { timeout: 5000 });
  });

  it("a server without the lookup shows nothing", async () => {
    answer = 404;
    const { order } = await openForm();
    await typeOrder(order, "276745");
    await waitFor(() => expect(lookups).toEqual(["276745"]), { timeout: 5000 });
    await new Promise(r => setTimeout(r, 100));
    expect(screen.queryByTestId("order-lookup")).toBeNull();
  });

  it("another order number replaces what the lookup filled, keeps what the operator typed, and clears it when not found", async () => {
    const { view, order } = await openForm();
    const customerBox = () => [...view.container.querySelectorAll("input")].find(i => i.placeholder === "Tap to type it");
    await typeOrder(order, "276761");
    await screen.findByText(/Order 276761 found/, {}, { timeout: 5000 });
    expect(customerBox().value).toBe("All Stars");
    expect(screen.getByTestId("typed-sizes")).toBeTruthy();
    await typeOrder(order, "276745");
    await screen.findByText(/Order 276745 found/, {}, { timeout: 5000 });
    expect(customerBox().value).toBe("Hockey Club");                       // the socks order's customer replaced
    expect(screen.queryByTestId("typed-sizes")).toBeNull();                 // back to the roster
    expect(screen.getByText(/Using the website's roster \(3 garments\)/)).toBeTruthy();
    await typeOrder(order, "999999");
    await screen.findByText(/Order 999999 is not in Paragon or on the website/, {}, { timeout: 5000 });
    expect(customerBox().value).toBe("");                                   // nothing of 276745 left behind
    await act(async () => { fireEvent.change(customerBox(), { target: { value: "Typed By Hand" } }); });
    await typeOrder(order, "276745");
    await screen.findByText(/Order 276745 found/, {}, { timeout: 5000 });
    expect(customerBox().value).toBe("Typed By Hand");                      // the operator's own stays
  });

  it("a roster file chosen first is kept when the number turns out to be a Paragon-only order (review)", async () => {
    const { view, order } = await openForm();
    const input = view.container.querySelector('input[type="file"]');
    if (!File.prototype.text) File.prototype.text = function () { return new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsText(this); }); };
    await act(async () => { fireEvent.change(input, { target: { files: [new File(["name,number,team,size\nSmith,12,Navy,A-L\n"], "roster.csv", { type: "text/csv" })] } }); });
    await screen.findByText("roster.csv");
    // By size is the default since 7 Dec 2026: pick By team by hand, so the lookup leaving it alone is seen.
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /By team/ })); });
    await typeOrder(order, "276761");
    await screen.findByText(/Order 276761 found/, {}, { timeout: 5000 });
    expect(screen.getByText("roster.csv")).toBeTruthy();                 // the file is still the roster
    expect(screen.queryByTestId("typed-sizes")).toBeNull();
    expect(screen.getByRole("button", { name: /By team/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("an answer that comes back after the number changed is thrown away (review)", async () => {
    delays["276761"] = 1200;
    const { view, order } = await openForm();
    const customerBox = () => [...view.container.querySelectorAll("input")].find(i => i.placeholder === "Tap to type it");
    await typeOrder(order, "276761");
    await new Promise(r => setTimeout(r, 600));                         // asked, the answer is slow
    await typeOrder(order, "276745");
    await screen.findByText(/Order 276745 found/, {}, { timeout: 5000 });
    await new Promise(r => setTimeout(r, 1200));                        // the slow answer arrives now
    expect(customerBox().value).toBe("Hockey Club");
    expect(screen.queryByTestId("typed-sizes")).toBeNull();
  });

  it("No roster chosen by the operator stays, even when the website has a roster (review)", async () => {
    const { order } = await openForm();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /No roster - type qty/ })); });
    await screen.findByTestId("size-grid");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancel" })); });
    await typeOrder(order, "276745");
    await screen.findByText(/Order 276745 found/, {}, { timeout: 5000 });
    expect(screen.getByTestId("typed-sizes")).toBeTruthy();
  });

  it("the notes say the due date, rush, decoration and Paragon's notepad", () => {
    expect(lookupNotes(FOUND)).toBe("Due 2027-01-05 · RUSH · Decoration: TTN0402 (twill), STOP (STOP sign) · Internal note: black/royal");
    expect(lookupNotes({ order: {}, decorations: [], notes: "" })).toBe("");
  });
});
