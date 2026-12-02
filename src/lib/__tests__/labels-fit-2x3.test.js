// Every label the app prints, for an order shaped like 656565 (2 Dec 2026), laid out on the floor's one roll,
// 2 x 3 in, and read back from the ZPL the printer gets. On AK-NB-164's test server that order printed on a
// station set to the retired 2 x 4 in roll: the box label's "U-11 + U-20" was laid out an inch too long, the
// printer wrapped it in its one-line ^FB block and printed "U-20" over "U-11 +". This test fails on any text
// that would do that (wider than its one-line ^FB block) and on anything that does not lie inside the label.
// The names are made up; the shape is the real order's: two teams in Box 1, numbers with and without names,
// a flag, sizes from Y-L to AG-3XL.
import { describe, it, expect } from "vitest";
import { printJob, labelSize } from "../labels.js";
import { packFromRecord, packBoxes, boxLabelJobs } from "../printjobs.js";
import { fields } from "./zpl-fields.js";
import { record, jobsOf } from "./order-656565.js";

const roll = labelSize("2x3");

describe("every label of order 656565 fits the 2 x 3 in roll", () => {
  for (const [name, teams] of [["U-11 + U-20", ["U-11", "U-20"]], ["long team names", ["Mississauga Minor Hockey Association U11 AA", "Thunder Bay Lakehead Kings U20 Select"]]]) {
    describe(name, () => {
      const pack = packFromRecord(record(teams));
      it("the order is what the test means: both teams in Box 1, a flag, an extra", () => {
        expect(packBoxes(pack).find(b => b.bin === "1")?.count).toBe(14);
        expect(pack.flags).toHaveLength(2);
      });
      for (const [what, [kind, labels]] of Object.entries(jobsOf(pack))) {
        it(`${what}: every field inside the label, no one-line text wider than its block`, () => {
          const list = (labels || []).filter(Boolean);
          if (!list.length) return;
          const job = printJob(list, roll, kind);
          for (const lab of job.zpl.split("^XA").slice(1)) {
            expect(Number(lab.match(/\^PW(\d+)/)?.[1]), `${what}: the label's width`).toBe(406);
            expect(Number(lab.match(/\^LL(\d+)/)?.[1]), `${what}: the label's length (2 x 3 in, a ticket's lift at most)`).toBeLessThanOrEqual(613);
          }
          const fs = fields(job.zpl);
          expect(fs.length, `${what}: something printed`).toBeGreaterThan(0);
          for (const f of fs) {
            const at = `${what} label ${f.label}: ${f.kind} ${JSON.stringify(f.text ?? "")} at ${f.x},${f.y} ${f.w}x${f.h}`;
            expect(f.x >= 0 && f.y >= 0, `${at} starts off the label`).toBe(true);
            expect(f.x + f.w <= f.PW + 2 && f.y + f.h <= f.LL + 2, `${at} ends off the ${f.PW}x${f.LL} label`).toBe(true);
            // A one-line ^FB text wider than its block is wrapped by the printer and the piece printed over the line.
            // Sized to the last dot is not safe either: "U-11 + U-20" at 573 of 577 dots did it (2 Dec 2026), so a
            // one-line text keeps a tenth of its block spare by the estimate (FB_ROOM in labels.js is 0.88).
            if (f.fb && f.fb.lines === 1) expect(f.full, `${at} takes more than 90% of its one-line block (${f.fb.width}): it may print over itself`).toBeLessThanOrEqual(Math.floor(f.fb.width * 0.9));
          }
        });
      }
      it("the box label says the box and both teams on their own line, the team line in its block", () => {
        const zpl = printJob(boxLabelJobs(pack, "1"), roll, "binticket").zpl;
        expect(zpl).toContain("^LL609");
        const team = fields(zpl).find(f => f.text?.includes(teams[0].slice(0, 6)));
        expect(team, "the teams' line").toBeTruthy();
        expect(team.full).toBeLessThanOrEqual(Math.floor((team.fb?.width ?? Infinity) * 0.9));
      });
      it("the box label of 2 Dec 2026: 'U-11 + U-20' no longer fills its 577 dots (it took 573 and printed over itself)", () => {
        if (teams[0] !== "U-11") return;
        const team = fields(printJob(boxLabelJobs(pack, "1"), roll, "binticket").zpl).find(f => f.text === "U-11 + U-20");
        expect(team.fb.width).toBe(577);
        expect(team.full).toBeLessThanOrEqual(508);   // 88% of 577
      });
    });
  }
});
