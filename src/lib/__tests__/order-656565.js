// Order 656565 (2 Dec 2026) as the label tests use it, and every label kind it prints (not a test file itself).
// The names are made up; the shape is the real order's: two teams in Box 1, numbers with and without names,
// a flag, an extra, sizes from Y-L to AG-3XL.
import {
  boxLabelJobs, teamLabelJobs, damagedBoxLabel, boxListJobs, notInBoxJobs, missingJobs,
  extrasJobs, damagedListJobs, summaryJobs, signoffJobs, flagJobs, stickerJobs,
} from "../printjobs.js";

export const ROWS = [
  ["5", "", "U-20", "A-M"], ["19", "", "U-11", "A-L"], ["60", "", "U-11", "A-M"], ["81", "MARLOWE", "U-20", "A-L", "flag"],
  ["31", "", "U-11", "A-XL"], ["6", "", "U-20", "AG-M"], ["22", "STEVENSON-WHITTAKER", "U-11", "A-L"], ["88", "", "U-20", "Y-L"],
  ["22", "HOLLOWAY", "U-11", "Y-XL"], ["34", "SEMPLE", "U-11", "Y-XL"], ["7", "", "U-20", "Y-XL"], ["4", "EVANOVICH", "U-11", "Y-XL"],
  ["31", "RINEHART", "U-11", "AG-3XL"], ["35", "", "U-20", "A-S"], ["71", "BROWNING", "U-20", "A-M"],
].map(([number, name, team, size, s = "pass"], _id) => ({ _id, number, name, team, size, scanned: s }));
export const record = (teams = ["U-11", "U-20"]) => {
  const rename = t => (t === "U-11" ? teams[0] : teams[1]);
  const rows = ROWS.map(r => ({ ...r, team: rename(r.team) }));
  return {
    order: "656565", station: "st-station1", date: "2026-12-02", operator: "Person 1", garment: "hockey", customer: "",
    rows, bins: { [teams[0].toLowerCase()]: "1", [teams[1].toLowerCase()]: "1" }, closedBins: [],
    flags: [{ id: 1, t: "2026-12-02 11:40:00", rowId: 3, number: "81", name: "MARLOWE", size: "A-L", team: teams[1], reason: "Sublimation error" },
      { id: 2, t: "2026-12-02 11:41:00", number: "29", name: "", size: "A-M", team: "", reason: "Not on the roster — #29 A-M" }],
  };
};

// Every label kind of a pack: { name: [printJob kind, labels] }.
export function jobsOf(pack) {
  const flagIds = pack.flags.map(f => f.id), stickerIds = pack.roster.filter(r => r.scanned === "pass").map(r => r._id);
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
    "stickers": ["jersey", stickerJobs(pack, stickerIds)],
  };
}

