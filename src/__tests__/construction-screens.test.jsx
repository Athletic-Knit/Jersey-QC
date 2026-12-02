// @vitest-environment jsdom
// Construction and checks on screen (2 Dec 2026): the order screen's picker filled from the Paragon
// order form PDF, and stopped when a type has no check; the admin panel's Construction and checks.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, within, waitFor } from "@testing-library/react";
import { createElement, useState } from "react";

vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
// The PDF reader stands in with the sample order form's text pieces (pdf.js is not loaded in the tests).
vi.mock("../lib/orderpdf.js", async () => {
  const { parseOrderForm } = await import("../lib/orderform.js");
  const fs = await import("node:fs");
  const fixture = JSON.parse(fs.readFileSync("src/lib/__tests__/fixtures/orderform-204063.json", "utf8"));
  return { readOrderPdf: async () => parseOrderForm(fixture.pages), loadPdfJs: async () => null };
});
import { ConstructionPicker } from "../App.jsx";
import { QcEditor } from "../admin/AdminPanel.jsx";
import { defaultQc, cleanQc } from "../lib/construction.js";
import { APP_CATALOGUE } from "../config.js";

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function Picker({ onForm }) {
  const [v, setV] = useState(null);
  return createElement("div", null, createElement(ConstructionPicker, { value: v, onChange: setV, onForm }), createElement("pre", { "data-testid": "value" }, JSON.stringify(v)));
}

describe("the order screen's construction", () => {
  it("the order form PDF fills it: Cut & Sew from the style, Tackle Twill and DTF, from stock; the order number and customer go up", async () => {
    const onForm = vi.fn();
    render(createElement(Picker, { onForm }));
    fireEvent.change(screen.getByTestId("order-pdf"), { target: { files: [new File(["%PDF"], "order_id_204063.pdf", { type: "application/pdf" })] } });
    await screen.findByText(/Read order 204063/);
    const v = JSON.parse(screen.getByTestId("value").textContent);
    expect(v).toMatchObject({ build: ["cut_sew"], stock: true, style: "A3000", what: "Hoodie" });
    expect(v.deco.sort()).toEqual(["dtf", "tackle_twill"]);
    expect(onForm.mock.calls[0][0]).toMatchObject({ order: "204063", customer: "SAMPLE CUSTOMER" });
    expect(screen.getByRole("button", { name: /Tackle Twill/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByTestId("construction-stop")).toBeNull();
  });
  it("a tap changes it, and a type with no check says the order cannot start", () => {
    const qc = defaultQc(APP_CATALOGUE);
    Object.assign(qc.checks.find(c => c.id === "thread"), { full: ["cut_sew"], look: ["cut_sew"] });   // Knitted is on no check now
    localStorage.setItem("jerseyqc.floorconfig", JSON.stringify({ configVersion: 1, qc }));
    render(createElement(Picker));
    fireEvent.click(screen.getByRole("button", { name: /Knitted/ }));
    expect(JSON.parse(screen.getByTestId("value").textContent).build).toEqual(["knitted"]);
    expect(screen.getByTestId("construction-stop").textContent).toMatch(/No check is set up for Knitted/);
  });
});

function drawEditor(cfg = {}) {
  const puts = [];
  vi.stubGlobal("fetch", vi.fn(async (url, opts = {}) => {
    if (opts.method === "PUT") puts.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ configVersion: 1 }) };
  }));
  render(createElement(QcEditor, { cfg: { configVersion: 0, writable: true, checks: [], flags: null, qc: null, ...cfg }, onSaved: async () => {}, setMsg: vi.fn() }));
  return { puts };
}
const checkRow = label => screen.getAllByTestId("qc-check").find(tr => tr.querySelector("input").value === label);

describe("Construction and checks in the admin panel", () => {
  it("shows the app's own: the types, the checks with what they are on, the damages, the styles", () => {
    drawEditor();
    expect(screen.getByText("Construction and checks")).toBeTruthy();
    expect(screen.getByDisplayValue("Tackle Twill")).toBeTruthy();
    expect(screen.getAllByTestId("qc-check").map(tr => tr.querySelector("input").value)).toEqual(["Decoration", "Size tag", "Fabric damage", "Thread damage"]);
    // Each check: a red row (full inspection) and a blue row (quick look), apart (2 Dec 2026).
    for (const row of ["qc-full", "qc-look"]) {
      expect(within(within(checkRow("Size tag")).getByTestId(row)).getByRole("button", { name: "Every garment" }).getAttribute("aria-pressed")).toBe("true");
      expect(within(within(checkRow("Thread damage")).getByTestId(row)).getByRole("button", { name: "Cut & Sew" }).getAttribute("aria-pressed")).toBe("true");
    }
    expect(screen.getAllByTestId("qc-prefix").map(tr => tr.querySelector("strong").textContent)).toEqual(["H", "HS", "Z", "ZH", "ZHS", "BA", "B"]);
    expect(screen.getAllByTestId("qc-style").length).toBe(40);   // the first 40 of 100; Find narrows
    fireEvent.change(screen.getByLabelText("Find a style"), { target: { value: "A3000" } });
    expect(screen.getAllByTestId("qc-style").map(tr => tr.querySelector("strong").textContent)).toEqual(["A3000"]);
  });
  it("taking Knitted off Thread damage warns that a Knitted order cannot start; a check off the quick look; a damage on two checks; Save sends it", async () => {
    const { puts } = drawEditor();
    const knitted = row => within(within(checkRow("Thread damage")).getByTestId(row)).getByRole("button", { name: "Knitted" });
    fireEvent.click(knitted("qc-full")); fireEvent.click(knitted("qc-look"));
    expect(screen.getByTestId("qc-loose").textContent).toMatch(/No check is on Knitted/);
    fireEvent.click(knitted("qc-full"));   // back on a full inspection only: covered
    expect(screen.queryByTestId("qc-loose")).toBeNull();
    fireEvent.click(within(within(checkRow("Fabric damage")).getByTestId("qc-look")).getByRole("button", { name: "Every garment" }));   // off the quick look
    const twill = screen.getAllByTestId("qc-caught").find(tr => tr.textContent.startsWith("Twill peeling"));
    fireEvent.click(within(twill).getByRole("button", { name: "Thread damage" }));
    fireEvent.click(screen.getByText("Save construction and checks"));
    await waitFor(() => expect(puts).toHaveLength(1));
    const sent = puts[0].body.qc;
    expect(cleanQc(sent).error).toBe("");
    expect(sent.checks.find(c => c.id === "fabric")).toMatchObject({ full: ["*"], look: [] });
    expect(sent.checks.find(c => c.id === "thread")).toMatchObject({ full: ["cut_sew", "sublimation", "knitted"], look: ["cut_sew", "sublimation"] });
    expect(sent.caught.twill).toEqual(["decoration", "thread"]);
  });
});
