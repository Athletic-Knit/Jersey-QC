// The in-app Help (src/lib/help.js) and the rule that keeps it up to date (src/lib/helpcheck.js).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { HELP_TOPICS, HELP_SCREENS, HELP_GROUPS, HELP_LAUNCH, helpFor, helpTopic, searchHelp, whatsNew, helpParts, helpSteps, helpScreenOfOverlay } from "../help.js";
import { changelogHelpProblems, changelogEntries } from "../helpcheck.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = f => readFileSync(join(root, f), "utf8").replaceAll("\r", "");
const DATE = /^\d{4}-\d{2}-\d{2}$/;

describe("the Help topics", () => {
  it("every topic is complete", () => {
    const groups = new Set(HELP_GROUPS.map(g => g.id));
    for (const t of HELP_TOPICS) {
      expect(t.id, JSON.stringify(t.title)).toMatch(/^[a-z0-9-]+$/);
      expect(t.title.length, t.id).toBeGreaterThan(3);
      expect(t.when.length, t.id).toBeGreaterThan(10);
      expect(t.steps.length, t.id).toBeGreaterThan(0);
      expect(t.steps[0].startsWith("• "), t.id).toBe(false);   // a point needs a numbered step before it
      expect(groups.has(t.group) && t.group !== "new", t.id).toBe(true);
      expect(t.screens.length, t.id).toBeGreaterThan(0);
      for (const s of t.screens) expect(s in HELP_SCREENS, `${t.id}: screen ${s}`).toBe(true);
      expect(t.added, t.id).toMatch(DATE);
      expect(t.updated, t.id).toMatch(DATE);
      expect(t.updated >= t.added, t.id).toBe(true);
      // ** marks come in pairs, or a button is drawn half open
      for (const s of [t.title, t.when, ...t.steps, t.watch || ""]) expect((s.match(/\*\*/g) || []).length % 2, `${t.id}: ${s}`).toBe(0);
    }
  });

  it("ids are unique and every Next link goes somewhere", () => {
    const ids = HELP_TOPICS.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of HELP_TOPICS) for (const n of t.next) {
      expect(helpTopic(n), `${t.id} → ${n}`).toBeTruthy();
      expect(helpTopic(n).board, `${t.id} → ${n}: a station topic links to a board topic or the other way`).toBe(t.board);
    }
  });

  it("every screen Help opens on has topics, and the header's Help has them all", () => {
    for (const s of Object.keys(HELP_SCREENS)) expect(helpFor(s).length, s).toBeGreaterThan(0);
    const main = helpFor("main"), board = helpFor("board");
    expect(main.length + board.length).toBe(HELP_TOPICS.length);
    expect(main.every(t => !t.board)).toBe(true);
    expect(board.every(t => t.board)).toBe(true);
    // a scoped Help shows only its screen's topics
    expect(helpFor("packing").every(t => t.screens.includes("packing"))).toBe(true);
    expect(helpFor("print").map(t => t.id)).toContain("print");
    expect(helpFor("packing").map(t => t.id)).not.toContain("yellow");
  });

  it("every screen the app opens Help on is a known screen", () => {
    const app = read("src/App.jsx");
    const def = app.slice(app.indexOf("const dialogHelpScreen ="), app.indexOf("const dialogHelpScreen =") + 1200).split(";")[0];
    const used = [...def.matchAll(/"([a-z]+)"/g)].map(m => m[1]);
    expect(used.length).toBeGreaterThan(10);
    for (const s of used) expect(s in HELP_SCREENS, s).toBe(true);
    for (const mode of ["confirm", "done", "pick", "close", "flag", "duplicate", "supervisor", "locate", "reasons", "reasonText", "listFlag", "offSize", "clean", "manual"]) {
      expect(helpScreenOfOverlay(mode), mode).not.toBe("main");
    }
    expect(app).toContain('setShowHelp("main")');
    expect(app).toContain('setShowHelp("board")');
  });

  it("finds topics by the words an operator would type", () => {
    const first = q => searchHelp(q, helpFor("main"))[0]?.id;
    expect(first("printer")).toBe("printer");
    expect(first("yellow")).toBe("yellow");
    expect(searchHelp("missing").map(t => t.id)).toContain("missing");
    expect(searchHelp("not confirmed").map(t => t.id)).toContain("notconfirmed");
    expect(searchHelp("zzzz-nothing")).toEqual([]);
    expect(searchHelp("").length).toBe(HELP_TOPICS.length);
    expect(searchHelp("unfinished", helpFor("board")).map(t => t.id)).toContain("board-pile");
  });

  it("draws **buttons** and points", () => {
    expect(helpParts("Press **↻ Retry** now.")).toEqual([{ t: "Press ", button: false }, { t: "↻ Retry", button: true }, { t: " now.", button: false }]);
    const s = helpSteps(["Pick one:", "• A", "• B", "Then go on."]);
    expect(s).toEqual([{ n: 1, text: "Pick one:", points: ["A", "B"] }, { n: 2, text: "Then go on.", points: [] }]);
  });

  it("What's new lists topics changed after the launch, for 14 days", () => {
    // at the launch the whole Help is new: nothing is singled out (the topics as they were then; a topic updated since
    // is meant to show under What's new, 2 Dec 2026)
    expect(whatsNew(HELP_TOPICS.filter(t => t.added === HELP_LAUNCH && t.updated === HELP_LAUNCH), HELP_LAUNCH)).toEqual([]);
    const topics = [
      { id: "a", added: "2026-12-05", updated: "2026-12-05" },
      { id: "b", added: HELP_LAUNCH, updated: "2026-12-10" },
      { id: "c", added: HELP_LAUNCH, updated: HELP_LAUNCH },
    ];
    expect(whatsNew(topics, "2026-12-12").map(n => [n.topic.id, n.tag])).toEqual([["b", "Changed"], ["a", "New"]]);
    expect(whatsNew(topics, "2026-12-30").map(n => n.topic.id)).toEqual([]);
  });
});

describe("every change on development updates the Help (the owner, 1 Dec 2026)", () => {
  it("the CHANGELOG's entries since the Help launch each have a Help line, naming real, updated topics", () => {
    expect(changelogHelpProblems(read("CHANGELOG.md"), HELP_TOPICS)).toEqual([]);
  });

  const topics = [{ id: "packing", updated: "2026-12-03" }, { id: "print", updated: HELP_LAUNCH }];
  const log = (...entries) => ["# Changelog", "## 2026-11-30 · Before the rule", "- **Changed:** x", "## 2026-12-01 · In-app Help", "- **Help:** none — the Help itself", ...entries].join("\n");
  it("catches a feature without its Help", () => {
    expect(changelogHelpProblems(log("## 2026-12-03 · Packing changed", "- **Changed:** y"), topics)[0]).toMatch(/no "- \*\*Help:\*\*" line/);
  });
  it("catches an unknown topic and a topic not marked updated", () => {
    expect(changelogHelpProblems(log("## 2026-12-03 · X", "- **Help:** nosuch"), topics)[0]).toMatch(/not in src\/lib\/help.js/);
    expect(changelogHelpProblems(log("## 2026-12-03 · X", "- **Help:** print"), topics)[0]).toMatch(/older than this entry/);
  });
  it("accepts named topics, and none with a reason", () => {
    expect(changelogHelpProblems(log("## 2026-12-03 · X", "- **Help:** packing"), topics)).toEqual([]);
    expect(changelogHelpProblems(log("## 2026-12-03 · X", "- **Help:** none — a test only"), topics)).toEqual([]);
    expect(changelogHelpProblems(log("## 2026-12-03 · X", "- **Help:** none"), topics)[0]).toMatch(/needs a reason/);
  });
  it("entries before the launch are left alone", () => {
    expect(changelogEntries(log()).length).toBe(2);
    expect(changelogHelpProblems(log(), topics)).toEqual([]);
  });
});
