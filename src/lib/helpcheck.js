// helpcheck.js: keeps the in-app Help in step with the app (the owner, 1 Dec 2026: "each time a change is
// made or merged onto development, and it is a new feature, update the Help tab as well").
//
// Every CHANGELOG.md entry from the Help launch on ends with a Help line:
//   - **Help:** packing, boxdone           the topics in src/lib/help.js this change added or changed
//   - **Help:** none — a test only          nothing an operator or the supervisor sees changed (say why)
// changelogHelpProblems() lists what is wrong; help.test.js runs it on the real CHANGELOG, so a feature
// merged without its Help fails the tests. Not imported by the app.
// The Help screen itself is HelpModal in App.jsx, its topics src/lib/help.js (CLAUDE.md, "The in-app
// Help"; map of the station's screens in docs/features/STATION-UI.md).

export const HELP_START_HEADING = "In-app Help";   // the first entry the rule applies to (its heading contains this)

// The entries of a CHANGELOG: [{ date, heading, body }], in file order.
export function changelogEntries(text) {
  const out = [];
  const parts = String(text || "").replaceAll("\r", "").split(/^## /m).slice(1);
  for (const p of parts) {
    const nl = p.indexOf("\n");
    const heading = (nl < 0 ? p : p.slice(0, nl)).trim();
    const m = heading.match(/^(\d{4}-\d{2}-\d{2})/);
    out.push({ date: m ? m[1] : "", heading, body: nl < 0 ? "" : p.slice(nl + 1) });
  }
  return out;
}

// What is wrong with the Help lines, one sentence each (empty: all good).
export function changelogHelpProblems(text, topics) {
  const entries = changelogEntries(text);
  const start = entries.findIndex(e => e.heading.includes(HELP_START_HEADING));
  if (start < 0) return [`no CHANGELOG entry with "${HELP_START_HEADING}" in its heading: the Help rule has no starting point`];
  const byId = new Map(topics.map(t => [t.id, t]));
  const problems = [];
  for (const e of entries.slice(start)) {
    const lines = [...e.body.matchAll(/^- \*\*Help:\*\*\s*(.*)$/gm)].map(m => m[1].trim());
    if (!lines.length) { problems.push(`"${e.heading}": no "- **Help:**" line (name the Help topics it changed, or "none — why")`); continue; }
    if (lines.length > 1) { problems.push(`"${e.heading}": more than one Help line`); continue; }
    const v = lines[0];
    if (/^none\b/i.test(v)) {
      if (v.replace(/^none\s*[—–-]?\s*/i, "").length < 4) problems.push(`"${e.heading}": "Help: none" needs a reason (none — why)`);
      continue;
    }
    const ids = v.split(/[,\s]+/).map(s => s.replace(/[`.]/g, "")).filter(Boolean);
    if (!ids.length) problems.push(`"${e.heading}": the Help line names no topic`);
    for (const id of ids) {
      const t = byId.get(id);
      if (!t) problems.push(`"${e.heading}": Help topic "${id}" is not in src/lib/help.js`);
      else if (e.date && t.updated < e.date) problems.push(`"${e.heading}": Help topic "${id}" says updated ${t.updated}, older than this entry (${e.date}): set its updated date`);
    }
  }
  return problems;
}
