// Golden ZPL of every 2 x 3 in label kind (plan §8 phase 1, 3 Dec 2026). The packing list, the outside labels and the
// sign-off ticket have fixtures of their own in packlabels.test.js; this file holds the rest, one fixture a kind, for
// order 656565 (order-656565.js) and for the owner's walk-through order (walk-order.js). Each fixture is exactly what
// printJob sends the printer on the floor's roll today, so a change to the label engine that moves one dot, adds a
// field or changes a word fails here first. A deliberate layout change rewrites them: WRITE_FIXTURES=1 npx vitest run
// labels-golden-2x3 (and the diff is the review). Nothing here prints: printJob only builds the text.
import { describe, it, expect } from "vitest";
import process from "node:process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { printJob, labelSize } from "../labels.js";
import { buildBinMap } from "../roster.js";
import {
  packFromRecord, teamLabelJobs, damagedBoxLabel, notInBoxJobs,
  missingJobs, extrasJobs, damagedListJobs, flagJobs,
} from "../printjobs.js";
import { record } from "./order-656565.js";
import { walkRoster } from "./walk-order.js";

const fx = name => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const same = (name, zpl) => {
  if (process.env.WRITE_FIXTURES) writeFileSync(fx(name), zpl);
  else if (!existsSync(fx(name))) throw new Error(`fixture ${name} is missing: restore it, or WRITE_FIXTURES=1 to create it deliberately`);
  expect(zpl).toBe(readFileSync(fx(name), "utf8").split(String.fromCharCode(13)).join(""));   // git may check the fixture out with CRLF
};
const roll = labelSize("2x3");

// The walk-through order at Finish order, with its flag (#19) in the log as the station keeps it (the log entry carries `match`, the roster row).
const walkPack = () => {
  const roster = walkRoster(), flagged = roster.find(r => r.scanned === "flag");
  return {
    orderNumber: "123456", customer: "Source for Sports", station: "st-station1", roster, binMap: buildBinMap(roster, {}, "team"),
    closedBins: [], carried: [], finished: true,
    flags: [{ id: 1, t: "2026-11-25 11:40:00", rowId: flagged._id, match: flagged, number: flagged.number, name: flagged.name, size: flagged.size, team: flagged.team, reason: "Sublimation error" }],
  };
};

// The kinds this file pins, from a pack: { name: [printJob kind, labels] }. The packing list and outside labels are
// pinned in packlabels.test.js. (The box label, the count label and the order summary were retired on 3 Dec 2026.)
function kindsOf(pack, bin) {
  return {
    "flag-ticket": ["flag", flagJobs(pack, (pack.flags || []).map(f => f.id))],
    "team-spot": ["binticket", teamLabelJobs(pack)],
    "damaged-box": ["binticket", [damagedBoxLabel(pack)]],
    "not-in-box": ["binlist", notInBoxJobs(pack, bin)],
    "missing": ["binlist", missingJobs(pack)],
    "extras": ["binlist", extrasJobs(pack)],
    "damaged-list": ["binlist", damagedListJobs(pack)],
  };
}

const ORDERS = {
  "656565": { pack: () => packFromRecord(record()), bin: "1" },
  "walk": { pack: walkPack, bin: "1", none: ["extras"] },   // no extras or duplicates on the walk order
};

describe("golden ZPL of every 2 x 3 in label kind", () => {
  for (const [order, { pack, bin, none = [] }] of Object.entries(ORDERS)) {
    const p = pack(), kinds = kindsOf(p, bin);
    for (const [name, [kind, labels]] of Object.entries(kinds)) {
      if (none.includes(name)) continue;
      it(`${order} ${name}: byte for byte the ZPL the printer gets`, () => {
        const list = (labels || []).filter(Boolean);
        expect(list.length, `${order} ${name} built no label`).toBeGreaterThan(0);
        const job = printJob(list, roll, kind);
        expect(job.zpl).toContain("^PW406");
        same(`golden-${order}-${name}.zpl`, job.zpl);
        // building twice gives the same text (no clock, no random in a label)
        expect(printJob(list, roll, kind).zpl).toBe(job.zpl);
        expect(printJob(list, roll, kind).count).toBe(job.count);
      });
    }
  }
  it("the flag ticket carries the garment drawing (a ^GFA picture a side) on the 2 x 3 roll", () => {
    const p = packFromRecord(record()), z = printJob(flagJobs(p, [1]), roll, "flag").zpl;
    expect((z.match(/\^GFA/g) || []).length).toBeGreaterThanOrEqual(2);
  });
});
