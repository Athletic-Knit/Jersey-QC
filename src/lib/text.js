// ── Text normalisation shared by parsing and matching ────────────────────────

// Strip accents (Côté → Cote) without dropping the letters themselves:
// decompose, then drop the combining marks (Unicode category M).
export function stripAccents(s) {
  return String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "");
}

// Lower-case, accent-free, alphanumerics only. For names and generic fields.
export function norm(s) {
  return stripAccents(s).toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Jersey numbers: the digits exactly as printed. Spaces, "#" and anything else
// that is not a digit are dropped; leading zeros are KEPT.
// Rule (Noam, code review of 23 Nov 2026, N2): 07 and 7 are different jerseys,
// just as 00 and 0 always were. Before that rule this function dropped leading
// zeros, so #07 and #7 counted as the same jersey.
// The owner's decision of 23 Nov 2026: when #7 and #07 are both on the roster,
// the camera's read is trusted (a clean "7" is #7); there is no extra question.
export function normNum(s) {
  return String(s ?? "").replace(/\D/g, "");
}

// Words of a name, normalised: "Jordan Blake" → ["jordan", "blake"]
export function nameWords(s) {
  return stripAccents(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

// True when the name read is the WHOLE roster name.
// Rule (Noam, code review of 23 Nov 2026, N4): the roster holds exactly the
// name printed on the jersey, and a green needs the whole name. Only capitals,
// accents and apostrophes may differ (O'NEIL = ONEIL, CÔTÉ = COTE), and spaces
// and hyphens are ignored (DE LA CRUZ = DELACRUZ = DE-LA-CRUZ; confirmed by the
// owner on 23 Nov 2026). All of that is what norm() does, so this is norm()
// equality. Missing letters (SMITH for SMITHE), one word of a longer name
// (DYK for VAN DYK, BLAKE for Jordan Blake) or extra words do NOT match: the
// matcher then shows a yellow list instead of a green.
// Before this rule any one word of the roster name matched.
// (Letters that do not decompose, such as ø, ł, ß, are dropped by norm() on
// both sides; the floor does not use them, so this is left as it is.)
export function nameMatches(read, roster) {
  const a = norm(read), b = norm(roster);
  return !!a && a === b;
}

// Levenshtein distance; strings here are short (names, numbers).
export function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

// ── What differs between the name read and a roster name, letter by letter ──
// The pick list shows it on the tile (the co-op, 2 Dec 2026: the roster said
// STEPHEENSON, the garment STEPHENSON, and the yellow list gave no hint of what
// was wrong). The ROSTER name is returned as it is written, in parts:
//   same      the letter is what was read (spaces, hyphens, apostrophes too)
//   extra     a letter the roster has and the read does not
//   changed   a letter the roster has where the read has another (`was`)
//   missing   a letter the read has and the roster does not (`t` is the read's)
// Letters compare as norm() does (capitals and accents aside). null when there
// is nothing to show: equal names, an empty side, or names so far apart that
// they are not the same name misspelt (more than 2 edits and more than 40% of
// the longer name), where letter marks would only be noise.
const letterKey = ch => norm(ch);
export function letterDiff(seen, onRoster) {
  const shown = [...String(onRoster ?? "")];
  const rPos = [], rKeys = [];
  shown.forEach((ch, i) => { const k = letterKey(ch); if (k) { rPos.push(i); rKeys.push(k); } });
  const sChars = [...stripAccents(seen)].filter(ch => letterKey(ch));
  const sKeys = sChars.map(letterKey);
  const m = sKeys.length, n = rKeys.length;
  if (!m || !n) return null;
  if (sKeys.join("") === rKeys.join("")) return null;
  // The whole table, for the way back through it (names are short).
  const d = Array.from({ length: m + 1 }, (_, i) => { const row = new Array(n + 1).fill(0); row[0] = i; return row; });
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (sKeys[i - 1] === rKeys[j - 1] ? 0 : 1));
  }
  const distance = d[m][n];
  if (distance > Math.max(2, Math.round(0.4 * Math.max(m, n)))) return null;
  // Back from the end: a step per roster letter (same, changed or extra) or per read letter the roster lacks.
  const kindAt = new Array(n).fill("same"), wasAt = new Array(n).fill(""), missingBefore = Array.from({ length: n + 1 }, () => []);
  let i = m, j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (sKeys[i - 1] === rKeys[j - 1] ? 0 : 1)) {
      if (sKeys[i - 1] !== rKeys[j - 1]) { kindAt[j - 1] = "changed"; wasAt[j - 1] = sChars[i - 1].toUpperCase(); }
      i--; j--;
    } else if (j > 0 && d[i][j] === d[i][j - 1] + 1) { kindAt[j - 1] = "extra"; j--; }
    else { missingBefore[j].unshift(sChars[i - 1].toUpperCase()); i--; }
  }
  const parts = [];
  const push = (t, kind, was) => {
    const last = parts[parts.length - 1];
    if (kind === "same" && last?.kind === "same") last.t += t;
    else parts.push(was ? { t, kind, was } : { t, kind });
  };
  let li = 0;   // the roster letter we are at
  shown.forEach((ch, idx) => {
    if (rPos[li] !== idx) { push(ch, "same"); return; }   // a space, hyphen or apostrophe
    missingBefore[li].forEach(t => push(t, "missing"));
    push(ch, kindAt[li], wasAt[li]);
    li++;
  });
  missingBefore[n].forEach(t => push(t, "missing"));
  return { parts, distance };
}

// The tile's line under the name: one difference in words, more as a count.
// `by` is who read the name: "camera" or "typed".
const an = t => (/^[AEFHILMNORSX8]$/.test(t) ? "an" : "a");
export function diffWords(diff, by = "camera") {
  if (!diff) return "";
  const odd = diff.parts.filter(p => p.kind !== "same");
  const saw = by === "typed" ? "you typed" : "the camera saw";
  if (odd.length !== 1) return `${odd.length} letters differ from what ${saw}`;
  const p = odd[0], t = p.t.toUpperCase();
  if (p.kind === "extra") return `roster has an extra ${t}`;
  if (p.kind === "changed") return `roster has ${an(t)} ${t} where ${saw} ${an(p.was)} ${p.was}`;
  return `${saw} ${an(t)} ${t} the roster does not have`;
}
