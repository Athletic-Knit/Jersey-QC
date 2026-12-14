// The build swap (14 Dec 2026): Windows can refuse a rename for a moment (antivirus, the indexer) and a restart of
// AK-NB-164's development server stopped on "EPERM ... rename dist\development.new -> dist\development" with no build left
// to serve. swapIn tries again, and puts the last good build back when the new one cannot go in.
import { describe, it, expect } from "vitest";
import { swapIn, retryBusy } from "../build.js";

// A tiny file system: a set of folder names; renames refused `busy[from]` times with `code`.
const fakeFs = (have, busy = {}, code = "EPERM") => {
  const dirs = new Set(have), left = { ...busy };
  const err = c => Object.assign(new Error(c), { code: c });
  return {
    dirs,
    existsSync: p => dirs.has(p),
    rmSync: p => { if (left[`rm:${p}`] > 0) { left[`rm:${p}`]--; throw err(code); } dirs.delete(p); },
    renameSync: (a, b) => { if (left[a] > 0) { left[a]--; throw err(code); } if (!dirs.has(a)) throw err("ENOENT"); dirs.delete(a); dirs.add(b); },
  };
};
const sleep = async () => {};
const logs = [];
const log = m => logs.push(m);

describe("swapping a new build in", () => {
  it("a rename refused a few times goes through on a later try", async () => {
    const f = fakeFs(["dist", "dist.new"], { "dist.new": 3 });
    await swapIn({ next: "dist.new", dist: "dist", old: "dist.old", fsx: f, sleep, log });
    expect([...f.dirs]).toEqual(["dist"]);
  });
  it("refused for good: the last good build is put back, and the error is thrown", async () => {
    const f = fakeFs(["dist", "dist.new"], { "dist.new": 999 });
    await expect(swapIn({ next: "dist.new", dist: "dist", old: "dist.old", fsx: f, sleep, log })).rejects.toMatchObject({ code: "EPERM" });
    expect(f.dirs.has("dist")).toBe(true);                       // the server still has a build to serve
    expect(f.dirs.has("dist.new")).toBe(true);
    expect(logs.at(-1)).toMatch(/last good build is back/);
  });
  it("the first build ever (no dist yet) goes in", async () => {
    const f = fakeFs(["dist.new"]);
    await swapIn({ next: "dist.new", dist: "dist", old: "dist.old", fsx: f, sleep, log });
    expect([...f.dirs]).toEqual(["dist"]);
  });
  it("a leftover dist.old Windows will not let go: the live build is not touched", async () => {
    const f = fakeFs(["dist", "dist.new", "dist.old"], { "rm:dist.old": 999 });
    await expect(swapIn({ next: "dist.new", dist: "dist", old: "dist.old", fsx: f, sleep, log })).rejects.toThrow(/cannot be removed/);
    expect(f.dirs.has("dist")).toBe(true);
  });
  it("an old folder that cannot be removed after the swap is left for the next start", async () => {
    const f = fakeFs(["dist", "dist.new"], { "rm:dist.old": 999 });
    let tries = 0;
    const f2 = { ...f, rmSync: p => { if (p === "dist.old" && f.dirs.has("dist.old")) { tries++; throw Object.assign(new Error("busy"), { code: "EBUSY" }); } f.dirs.delete(p); } };
    await swapIn({ next: "dist.new", dist: "dist", old: "dist.old", fsx: f2, sleep, log });
    expect(f.dirs.has("dist")).toBe(true);
    expect(tries).toBeGreaterThan(0);
    expect(logs.at(-1)).toMatch(/removed at the next start/);
  });
  it("retryBusy gives up at once on an error that is not Windows being busy", async () => {
    let n = 0;
    await expect(retryBusy(() => { n++; throw Object.assign(new Error("gone"), { code: "ENOENT" }); }, { sleep })).rejects.toThrow("gone");
    expect(n).toBe(1);
  });
});
