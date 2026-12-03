// @vitest-environment jsdom
// The Labels tab's "Print rules" sub-tab (configurable labels, plan §8 phase 9, 3 Dec 2026): the grid of labels by events, the
// locked triggers, the confirm for "only on request", Save and Back to the app's own, and read only on a server that does not allow changes.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import LabelsEditor from "../admin/LabelsEditor.jsx";
import { RULE_TYPES, PRINT_EVENTS } from "../lib/printrules.js";
import { rulesFor, checkRuleChange } from "../lib/printrules.js";

afterEach(cleanup);
const st = { input: {}, h2: {}, card: {}, btn: {}, pri: {} };
const Pill = ({ children }) => createElement("span", null, children);
const view = (over = {}) => ({ writable: true, configVersion: 4, stage: "development", id: "none", version: 0, hash: "", types: {}, sets: [], samples: [], printRules: null, error: "", ...over });

function draw(start = {}) {
  const calls = [];
  let v = view(start);
  const api = vi.fn(async (path, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ path, method: opts.method || "GET", body });
    if (path === "/settings/labels") return v;
    if (path === "/printers") return { stations: [] };
    if (path === "/settings/printRules" && opts.method === "PUT") {
      if (body.rules === null) { v = { ...v, printRules: null, configVersion: v.configVersion + 1 }; return v; }
      const r = checkRuleChange(v.printRules, body.rules, body.confirm);
      if (r.needsConfirm.length) throw new Error(`${r.needsConfirm.join(", ")} would print only on request`);
      v = { ...v, printRules: Object.keys(r.rules).length ? r.rules : null, configVersion: v.configVersion + 1 };
      return v;
    }
    throw new Error(`unexpected ${path}`);
  });
  render(createElement(LabelsEditor, { api, st, Pill }));
  return { api, calls };
}
const openRules = async () => { await waitFor(() => screen.getByRole("tab", { name: "Print rules" })); fireEvent.click(screen.getByRole("tab", { name: "Print rules" })); };
const box = (label, event) => screen.getByLabelText(`${label} prints on ${PRINT_EVENTS.find(e => e.id === event).name}`);

describe("the Print rules sub-tab", () => {
  it("has a row for every label with a rule, ticked as the app's own rules say, and locks the three that must print", async () => {
    draw();
    await openRules();
    const rows = screen.getAllByTestId("rule-row");
    expect(rows.map(r => r.dataset.type)).toEqual(RULE_TYPES);
    const own = rulesFor(null);
    for (const t of RULE_TYPES) for (const e of PRINT_EVENTS) {
      const found = screen.queryAllByRole("checkbox").filter(c => c.getAttribute("aria-label")?.endsWith(`prints on ${e.name}`) && within(rows.find(r => r.dataset.type === t)).queryAllByRole("checkbox").includes(c));
      if (found.length) expect(found[0].checked, `${t} ${e.id}`).toBe(own[t].includes(e.id));
    }
    expect(box("Flag ticket", "flag").disabled).toBe(true);
    expect(box("Packing list", "boxDone").disabled).toBe(true);   // the inside labels at Box done since the packing audit (3 Dec 2026)
    expect(box("Count label", "boxDone").disabled).toBe(true);
    expect(box("Box label", "addToBox").checked).toBe(true);
    expect(box("Team spot label", "setOut").disabled).toBe(false);
    expect(screen.getByText(/Nothing saved: every label prints when it always has/)).toBeTruthy();
  });
  it("saves a change that keeps a trigger, with the change log's words shown first", async () => {
    const { calls } = draw();
    await openRules();
    fireEvent.click(box("MISSING list", "finishComplete"));
    expect(screen.getByTestId("rules-audit").textContent).toMatch(/missing: prints on finishIncomplete \(was finishIncomplete, finishComplete\)/);
    fireEvent.click(screen.getByRole("button", { name: "Save the print rules" }));
    await waitFor(() => expect(screen.getByTestId("rules-message").textContent).toMatch(/Saved/));
    const put = calls.find(c => c.method === "PUT");
    expect(put.path).toBe("/settings/printRules");
    expect(put.body).toEqual({ configVersion: 4, rules: { missing: { on: ["finishIncomplete"] } }, confirm: [] });
    expect(screen.getByText(/1 label prints differently from the app's own/)).toBeTruthy();
  });
  it("asks to confirm a label left with no automatic trigger, and saves it only after Yes", async () => {
    const { calls } = draw();
    await openRules();
    fireEvent.click(box("Team spot label", "setOut"));
    const ask = screen.getByTestId("rules-confirm");
    expect(ask.textContent).toMatch(/Team spot label would print only on request/);
    expect(screen.getByRole("button", { name: "Save the print rules" }).disabled).toBe(true);
    expect(calls.some(c => c.method === "PUT")).toBe(false);
    fireEvent.click(within(ask).getByRole("button", { name: "Yes, only on request" }));
    await waitFor(() => expect(screen.getByTestId("rules-message").textContent).toMatch(/Saved/));
    expect(calls.find(c => c.method === "PUT").body).toEqual({ configVersion: 4, rules: { teamSpot: { on: [] } }, confirm: ["teamSpot"] });
    expect(screen.getAllByTestId("rule-request").some(td => td.textContent === "only")).toBe(true);
  });
  it("a draft can be discarded, and every rule can be put back to the app's own", async () => {
    const { calls } = draw({ printRules: { teamSpot: { on: [] } } });
    await openRules();
    expect(box("Team spot label", "setOut").checked).toBe(false);
    fireEvent.click(box("DAMAGED box label", "flag"));
    expect(box("DAMAGED box label", "flag").checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Discard the changes" }));
    expect(box("DAMAGED box label", "flag").checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Back to the app's own" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, all rules" }));
    await waitFor(() => expect(screen.getByTestId("rules-message").textContent).toMatch(/back to the app's own/));
    expect(calls.find(c => c.method === "PUT").body).toEqual({ configVersion: 4, rules: null });
    expect(box("Team spot label", "setOut").checked).toBe(true);
  });
  it("is read only on a server that does not allow changes: the ticks show and cannot be changed", async () => {
    draw({ writable: false, printRules: { teamSpot: { on: [] } } });
    await openRules();
    expect(box("Team spot label", "setOut").checked).toBe(false);
    expect(box("Team spot label", "setOut").disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Save the print rules" })).toBeNull();
  });
  it("goes back to the labels", async () => {
    draw();
    await openRules();
    fireEvent.click(screen.getByRole("tab", { name: "Labels" }));
    expect(screen.getAllByTestId("label-entry").length).toBeGreaterThan(5);
  });
});
