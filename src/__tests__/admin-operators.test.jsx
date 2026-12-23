// @vitest-environment jsdom
// The admin panel's Operators tab (Arshil, 23 Dec 2026): Rename sends which name it was, so the server keeps the PIN.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { Operators } from "../admin/AdminPanel.jsx";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Operators in the admin panel", () => {
  it("a name renamed twice is sent with the name it was saved under; a name already on the list is refused", async () => {
    const puts = [];
    vi.stubGlobal("fetch", vi.fn(async (url, opts = {}) => {
      const body = opts.body ? JSON.parse(opts.body) : null;
      if (opts.method === "PUT") puts.push(body);
      return { ok: true, json: async () => ({ configVersion: 1, writable: true, fallbackOperators: ["Person 1"], operators: body?.operators || ["Jon", "Bea"] }) };
    }));
    render(createElement(Operators));
    const rename = (from, to) => {
      fireEvent.click(screen.getByRole("button", { name: `Rename ${from}` }));
      fireEvent.change(screen.getByLabelText(`New name for ${from}`), { target: { value: to } });
      fireEvent.click(screen.getByRole("button", { name: "OK" }));
    };
    await screen.findByText("Jon");
    rename("Jon", "bea");
    screen.getByText("bea is on the list already.");
    fireEvent.change(screen.getByLabelText("New name for Jon"), { target: { value: "Johnny" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    rename("Johnny", "John");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toMatchObject({ operators: ["John", "Bea"], renames: { John: "Jon" } });
  });
});
