// The built app (dist\<stage>\, `vite build`), and nothing else. Only names the build makes are served: the page,
// assets\…, and what public\ held (favicon.svg, icons.svg, sim\…). A path is refused before the disk is looked at
// when it has "..", a ":" or "~1"-style short name, a segment ending in "." or a space, or a dot file
// (guard-plugin.js's rules, for the same Windows tricks). data\ and .env.local are never under dist, so they
// cannot be reached at all.
import fs from "node:fs";
import path from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".txt": "text/plain; charset=utf-8",
  ".map": "application/json", ".csv": "text/csv; charset=utf-8", ".pdf": "application/pdf", ".mp4": "video/mp4", ".webm": "video/webm",
};
const BAD_SEGMENT = /[:\0\\]|~\d|[. ]$|^\./;

// The file a request asks for, or null (refused, or not there).
export function staticFile(dist, url) {
  const raw = String(url || "/"), cut = raw.search(/[?#]/);
  let p;
  try { p = decodeURIComponent(cut < 0 ? raw : raw.slice(0, cut)); } catch { return null; }
  if (/[?#]/.test(p)) return null;
  const segs = p.split("/").filter(Boolean);
  if (segs.some(s => s === ".." || s === "." || BAD_SEGMENT.test(s))) return null;
  if (!segs.length) segs.push("index.html");
  const file = path.join(dist, ...segs);
  const rel = path.relative(dist, file);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  try { if (!fs.statSync(file).isFile()) return null; } catch { return null; }
  return file;
}

export function serveStatic(dist, req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") { res.statusCode = 405; res.setHeader("Allow", "GET, HEAD"); return res.end(); }
  const file = staticFile(dist, req.url);
  if (!file) { res.statusCode = 404; res.setHeader("Content-Type", "text/plain"); res.setHeader("Cache-Control", "no-store"); return res.end("Not found"); }
  const ext = path.extname(file).toLowerCase();
  res.statusCode = 200;
  res.setHeader("Content-Type", TYPES[ext] || "application/octet-stream");
  res.setHeader("X-Content-Type-Options", "nosniff");
  // The build names its assets by their content: they never change, so a station keeps them. The page is asked
  // again every time, so a promotion reaches every station at its next load.
  const asset = path.relative(dist, file).split(path.sep)[0] === "assets";
  res.setHeader("Cache-Control", asset ? "public, max-age=31536000, immutable" : "no-cache");
  const size = fs.statSync(file).size;
  res.setHeader("Content-Length", size);
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(file).on("error", () => { try { res.destroy(); } catch { /* gone */ } }).pipe(res);
}
