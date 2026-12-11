// The label rolls the app lays labels out for, by id ("W x H" in inches).
//
// The floor has one ticket roll, 2 x 3 in (the co-op, 30 Nov 2026). 2 x 4 in was taken out of the app on
// 2 Dec 2026 (the co-op): a test server and station still set to it laid every label out an inch too long for
// the 2 x 3 in labels in the printer (order 656565 on AK-NB-164's test server: the box label's "U-11 + U-20"
// wrapped and printed "U-20" over "U-11 +", the packing list ran 15 rows a column). A retired roll asked for
// anywhere (a station's saved Settings, the floor's defaults in the admin panel, a print request,
// JERSEY_FLAG_LABEL_SIZE in .env.local) prints on the roll that replaced it.
//
// Imported by the station, the admin panel and the hub alike, so it imports nothing.
// Guide: docs/features/LABELS.md ("Rolls").
export const ROLL_IDS = ["2x3", "2x1", "1x0.5"];
// A retired roll -> the roll that replaced it.
export const RETIRED_ROLLS = { "2x4": "2x3" };
// The roll settings of a station (Settings → Label printer) and of the floor's defaults.
export const ROLL_KEYS = ["flagRoll", "boxRoll"];   // the sticker roll went with the jersey sticker (2 Dec 2026)
const key = spec => String(spec ?? "").trim().toLowerCase().replace(/×/g, "x").replace(/\s+/g, "");
export const isRetiredRoll = spec => Object.prototype.hasOwnProperty.call(RETIRED_ROLLS, key(spec));
// The roll to lay a label out for: a retired one is replaced; anything else is returned as given.
export const currentRoll = spec => (isRetiredRoll(spec) ? RETIRED_ROLLS[key(spec)] : spec);
// Settings with every retired roll replaced (the same object when there is none).
export function withCurrentRolls(s) {
  if (!s || typeof s !== "object") return s;
  let out = s;
  for (const k of ROLL_KEYS) if (isRetiredRoll(s[k])) { if (out === s) out = { ...s }; out[k] = currentRoll(s[k]); }
  return out;
}
