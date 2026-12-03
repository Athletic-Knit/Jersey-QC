// The sample orders every label can be tried on (configurable labels, plan 3 Dec 2026, phase 5): the admin panel's check
// before a save (labelcheck.js), its "Print a sample", and the label tests. The names are made up; the shapes are real:
//   656565   the order of 2 Dec 2026: two teams in Box 1, numbers with and without names, a flag, an extra, sizes Y-L to AG-3XL
//   long     the same order with two very long team names (the worst case for every one-line text)
//   walk     the owner's walk-through order of 25 Nov 2026 (U11 Tigers and U12 Bombers, #19 flagged, #44 missing)
// Pure, like the rest of what the hub runs: it imports no config.js and prints nothing, it only builds label objects.
import { buildBinMap } from "./roster.js";
import {
  packFromRecord, packBoxes, boxListLabels, boxLabelJobs, boxFaceJobs, teamLabelJobs, damagedBoxLabel, notInBoxJobs,
  missingJobs, extrasJobs, damagedListJobs, summaryJobs, signoffJobs, flagJobs,
} from "./printjobs.js";

export const ROWS = [
  ["5", "", "U-20", "A-M"], ["19", "", "U-11", "A-L"], ["60", "", "U-11", "A-M"], ["81", "MARLOWE", "U-20", "A-L", "flag"],
  ["31", "", "U-11", "A-XL"], ["6", "", "U-20", "AG-M"], ["22", "STEVENSON-WHITTAKER", "U-11", "A-L"], ["88", "", "U-20", "Y-L"],
  ["22", "HOLLOWAY", "U-11", "Y-XL"], ["34", "SEMPLE", "U-11", "Y-XL"], ["7", "", "U-20", "Y-XL"], ["4", "EVANOVICH", "U-11", "Y-XL"],
  ["31", "RINEHART", "U-11", "AG-3XL"], ["35", "", "U-20", "A-S"], ["71", "BROWNING", "U-20", "A-M"],
].map(([number, name, team, size, s = "pass"], _id) => ({ _id, number, name, team, size, scanned: s }));

// One of the hub's order records for order 656565, with the two teams named `teams`.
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

const r = (team, size, number, name) => ({ team, size, number, name });
const T1 = [
  r("U11 Tigers", "A-S", "2", "LEACH"), r("U11 Tigers", "A-S", "4", "KOVALENKO"), r("U11 Tigers", "A-S", "9", "JONES"), r("U11 Tigers", "A-S", "15", "BROWN"), r("U11 Tigers", "A-S", "17", "SMITH"),
  r("U11 Tigers", "A-M", "7", "SMITH"), r("U11 Tigers", "A-M", "12", "EVANOVITCH"), r("U11 Tigers", "A-M", "13", "RUBY"), r("U11 Tigers", "A-M", "19", "TAYLOR"),
  r("U11 Tigers", "A-L", "11", "MACDONALD"), r("U11 Tigers", "A-L", "100", "VANDERHOOGENBAND-SMITH"),
];
const T2 = [
  r("U12 Bombers", "A-S", "1", "ABBOTT"),
  r("U12 Bombers", "A-M", "3", "WILSON"), r("U12 Bombers", "A-M", "8", "TAYLOR"), r("U12 Bombers", "A-M", "10", "MOORE"),
  r("U12 Bombers", "A-L", "11", "MACDONALD"), r("U12 Bombers", "A-L", "14", "RUBY"), r("U12 Bombers", "A-L", "23", "CLARK"), r("U12 Bombers", "A-L", "44", "HALL"),
  r("U12 Bombers", "A-XL", "66", "ZIMMERMAN"),
];
export const WALK = {
  u11: { rows: T1, flagged: ["19"], missing: [] },
  u12: { rows: T2, flagged: [], missing: ["44"] },
};
// The garments that are in the box: the team less its flagged and missing ones.
export const walkBox = k => WALK[k].rows.filter(x => !WALK[k].flagged.includes(x.number) && !WALK[k].missing.includes(x.number));

// The whole order as the station holds it at Finish order: every garment scanned, #19 flagged, #44 marked missing.
export function walkRoster() {
  let id = 0;
  return [...WALK.u11.rows.map(x => ({ ...x, k: "u11" })), ...WALK.u12.rows.map(x => ({ ...x, k: "u12" }))].map(x => {
    const w = WALK[x.k], { k: _k, ...row } = x;
    return { ...row, _id: id++, scanned: w.flagged.includes(x.number) ? "flag" : w.missing.includes(x.number) ? "missing" : "pass" };
  });
}
// The walk-through order at Finish order, with its flag (#19) in the log as the station keeps it (the log entry carries `match`, the roster row).
export function walkPack() {
  const roster = walkRoster(), flagged = roster.find(x => x.scanned === "flag");
  return {
    orderNumber: "123456", customer: "Source for Sports", station: "st-station1", roster, binMap: buildBinMap(roster, {}, "team"),
    closedBins: [], carried: [], finished: true,
    flags: [{ id: 1, t: "2026-11-25 11:40:00", rowId: flagged._id, match: flagged, number: flagged.number, name: flagged.name, size: flagged.size, team: flagged.team, reason: "Sublimation error" }],
  };
}

// The sample orders, by name: { pack, meta }.
export const SAMPLE_ORDERS = {
  "656565": { title: "Order 656565", pack: () => packFromRecord(record()), meta: { station: "Station 1", date: "2026-12-02" } },
  long: { title: "Order 656565, long team names", pack: () => packFromRecord(record(["Mississauga Minor Hockey Association U11 AA", "Thunder Bay Lakehead Kings U20 Select"])), meta: { station: "Station 1", date: "2026-12-02" } },
  walk: { title: "The walk-through order", pack: walkPack, meta: { station: "Station 1", date: "2026-11-25" } },
};
export const SAMPLE_IDS = Object.keys(SAMPLE_ORDERS);

// Every kind of label one sample order prints: [{ type, kind, labels }], `type` a label type id of the catalogue (a
// boxFace is drawn as two labels, configured as boxFaceId and boxFaceDetail) and `kind` the print kind it travels under.
// A type the order has no label of (no extras on the walk order) is left out.
export function sampleLabels(id = "656565") {
  const sample = SAMPLE_ORDERS[id] || SAMPLE_ORDERS["656565"], p = sample.pack(), meta = sample.meta;
  const b = packBoxes(p).find(x => x.bin === "1"), tall = boxListLabels(p, b, { tall: true }), short = boxListLabels(p, b);
  return [
    { type: "flagTicket", kind: "flag", labels: flagJobs(p, (p.flags || []).map(x => x.id)) },
    { type: "boxLabel", kind: "binticket", labels: boxLabelJobs(p, "1") },
    { type: "teamSpot", kind: "binticket", labels: teamLabelJobs(p) },
    { type: "damagedBox", kind: "binticket", labels: [damagedBoxLabel(p)] },
    { type: "packList", kind: "binlist", labels: tall.filter(l => l.kind === "packlist") },
    { type: "countLabel", kind: "binlist", labels: tall.filter(l => l.title) },
    { type: "boxFace", kind: "binlist", labels: boxFaceJobs(p, "1") },
    { type: "boxList", kind: "binlist", labels: short.filter(l => !l.title) },
    { type: "notInBox", kind: "binlist", labels: notInBoxJobs(p, "1") },
    { type: "missing", kind: "binlist", labels: missingJobs(p) },
    { type: "extras", kind: "binlist", labels: extrasJobs(p) },
    { type: "passedList", kind: "binlist", labels: summaryJobs(p, { ...meta, withPassed: true }).filter(l => l.type === "passedList") },
    { type: "damagedList", kind: "binlist", labels: damagedListJobs(p) },
    { type: "summary", kind: "binlist", labels: summaryJobs(p, meta).filter(l => l.summary) },
    { type: "signoff", kind: "binlist", labels: signoffJobs(p, { station: meta.station, date: meta.date, time: "12:10", operator: "Person 1" }) },
  ].map(k => ({ ...k, labels: (k.labels || []).filter(Boolean) })).filter(k => k.labels.length);
}
// The sample set that shows label type `type` (a part of a boxFace shows with its boxFace).
export const sampleKindOf = type => (type === "boxFaceId" || type === "boxFaceDetail" ? "boxFace" : type);
