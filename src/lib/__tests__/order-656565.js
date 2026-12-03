// Order 656565 (2 Dec 2026) as the label tests use it, and every label kind it prints (not a test file itself).
// The names are made up; the shape is the real order's: two teams in Box 1, numbers with and without names,
// a flag, an extra, sizes from Y-L to AG-3XL.
import {
  boxLabelJobs, teamLabelJobs, damagedBoxLabel, boxListJobs, notInBoxJobs, missingJobs,
  extrasJobs, damagedListJobs, summaryJobs, signoffJobs, flagJobs,
} from "../printjobs.js";

export { ROWS, record } from "../labelsamples.js";

// Every label kind of a pack: { name: [printJob kind, labels] }.
export function jobsOf(pack) {
  const flagIds = pack.flags.map(f => f.id);
  return {
    "box label": ["binticket", boxLabelJobs(pack, "1")],
    "team labels": ["binticket", teamLabelJobs(pack)],
    "DAMAGED box label": ["binticket", [damagedBoxLabel(pack)]],
    "box list (packing list, count label, outside labels)": ["binlist", boxListJobs(pack, undefined, { tall: true })],
    "NOT IN BOX": ["binlist", notInBoxJobs(pack, "1")],
    "MISSING": ["binlist", missingJobs(pack)],
    "EXTRAS & DUPLICATES": ["binlist", extrasJobs(pack)],
    "DAMAGED list": ["binlist", damagedListJobs(pack)],
    "summary": ["binlist", summaryJobs(pack, { station: "Station 1", date: "2026-12-02" })],
    "sign-off": ["binlist", signoffJobs(pack, { date: "2026-12-02", time: "12:10", station: "Station 1", operator: "Person 1" })],
    "flag tickets": ["flag", flagJobs(pack, flagIds)],
  };
}

