// Text Postgres refuses, made safe before it reaches the database (test round 2, 2 Dec 2026): a NUL character
// ("\u0000") is not allowed in text or jsonb at all, and half of a surrogate pair (a broken emoji, cut in two by a
// station that shortened a string) is refused in jsonb. One such character in one name made the whole hub import
// fail, so the shadow copy would have stopped for good. NUL is dropped; a lone half becomes U+FFFD (the "?" box).
const LONE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

const NUL = String.fromCharCode(0), BOX = String.fromCharCode(0xfffd);
export const cleanText = s => (typeof s === "string" ? s.split(NUL).join("").replace(LONE, BOX) : s);

// JSON.stringify with every string cleaned: for the jsonb parameters the importers send.
export const dbJson = v => JSON.stringify(v, (_k, x) => (typeof x === "string" ? cleanText(x) : x));
