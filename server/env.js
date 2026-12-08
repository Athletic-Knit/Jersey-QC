// .env and .env.local, as Vite's loadEnv(mode, root, "") reads them for the server: every variable, not only
// VITE_ ones, and a variable already set in the process wins. No variable expansion (none is used).
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

export function parseEnv(text) {
  const out = {};
  for (const raw of String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([\w.-]+)\s*=\s*(.*)?\s*$/.exec(raw);
    if (!m) continue;
    let v = (m[2] || "").trim();
    const q = v[0];
    if ((q === '"' || q === "'" || q === "`") && v.endsWith(q) && v.length >= 2) {
      v = v.slice(1, -1);
      if (q === '"') v = v.replace(/\\n/g, "\n").replace(/\\r/g, "\r");
    } else v = v.replace(/\s+#.*$/, "");
    out[m[1]] = v;
  }
  return out;
}

export function loadEnv(root, { mode = "development", processEnv = process.env } = {}) {
  const files = [".env", ".env.local", `.env.${mode}`, `.env.${mode}.local`];
  const env = {};
  for (const f of files) {
    try { Object.assign(env, parseEnv(fs.readFileSync(path.join(root, f), "utf8"))); } catch { /* no such file */ }
  }
  for (const [k, v] of Object.entries(processEnv || {})) if (v !== undefined) env[k] = v;
  return env;
}
