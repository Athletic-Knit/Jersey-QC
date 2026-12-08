// The roll each kind of label prints on, chosen at the station (Settings →
// Label printer; the owner, 25 Nov 2026): 2 x 3, 2 x 1 or 1 x 0.5 for
// stickers, flag tickets and box labels and lists, 2 x 3 by default (2 x 4 was
// taken out on 2 Dec 2026: asked for anywhere, it is 2 x 3; rolls.js). The station
// sends it with every print; the hub lays the label out for it and sends a
// 1 x 0.5 one to the sticker printer, the others to the ticket printer.
import { describe, it, expect, afterEach } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub, LABEL_ROLLS as HUB_ROLLS } from "../../../hub-plugin.js";
import { setPrintRolls, rollFor } from "../hub.js";
import { DEFAULT_SETTINGS, LABEL_ROLLS } from "../../config.js";
import { currentRoll, withCurrentRolls } from "../rolls.js";
import { effectiveSettings } from "../floorsettings.js";
import { cleanDefaults } from "../adminstore.js";

function makeHub(opts = {}) {
  const hub = createHub({ file: path.join(os.tmpdir(), `hub-rolls-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`), ...opts });
  return (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
}
const fakes = () => {
  const printed = [];
  return { printed, opts: { printer: "Sticker Zebra", flagPrinter: "Ticket Zebra", listPrinters: async () => [], print: async (printer, zpl) => { printed.push({ printer, zpl }); } } };
};
const TICKET = [{ number: "7", name: "SMITH", reason: "Holes", team: "Navy", size: "A-L", orderNumber: "264247", garment: "hockey", spots: [{ side: "front", x: 0.4, y: 0.5 }] }];
const STICKER = [{ bin: "1.1", by: "team", value: "Navy", orderNumber: "264247" }];

afterEach(() => setPrintRolls({}));

describe("the rolls", () => {
  it("three rolls, the same at the station and the hub; 2 x 3 for every kind by default (the owner, 26 Nov 2026); no 2 x 4 (2 Dec 2026)", () => {
    expect([...LABEL_ROLLS.map(r => r.id)].sort()).toEqual([...HUB_ROLLS].sort());
    expect(LABEL_ROLLS[0].id).toBe("2x3");                         // the floor's roll first in Settings
    expect(HUB_ROLLS).toEqual(["2x3", "2x1", "1x0.5"]);
    expect([DEFAULT_SETTINGS.flagRoll, DEFAULT_SETTINGS.boxRoll]).toEqual(["2x3", "2x3"]);
    expect(DEFAULT_SETTINGS).not.toHaveProperty("stickerRoll");   // no sticker on a pass (2 Dec 2026)
  });
  it("2 x 4 is retired: a station's saved setting, the floor's default and every print say 2 x 3 (order 656565, 2 Dec 2026)", () => {
    expect(currentRoll("2x4")).toBe("2x3"); expect(currentRoll(" 2 × 4 ")).toBe("2x3");
    expect(currentRoll("2x1")).toBe("2x1"); expect(currentRoll("3x5")).toBe("3x5");   // anything else as given
    expect(withCurrentRolls({ boxRoll: "2x4", flagRoll: "2x4", theme: "dark" })).toEqual({ boxRoll: "2x3", flagRoll: "2x3", theme: "dark" });
    const s = { boxRoll: "2x3" }; expect(withCurrentRolls(s)).toBe(s);   // nothing to change: the same object
    // the station's settings as they are built: saved on this PC, or the floor's defaults
    expect(effectiveSettings({ ...DEFAULT_SETTINGS, boxRoll: "2x4" }, {}, DEFAULT_SETTINGS).boxRoll).toBe("2x3");
    expect(effectiveSettings(DEFAULT_SETTINGS, { flagRoll: "2x4" }, DEFAULT_SETTINGS).flagRoll).toBe("2x3");
    setPrintRolls({ flagRoll: "2x4", boxRoll: "2x4" });
    expect(rollFor("flag")).toBe("2x3"); expect(rollFor("binlist")).toBe("2x3");
    // the admin panel: a floor default kept as 2 x 4 is 2 x 3
    expect(cleanDefaults({ boxRoll: "2x4" })).toEqual({ map: { boxRoll: "2x3" }, error: "" });
  });
  it("each kind of print takes its own setting", () => {
    setPrintRolls({ flagRoll: "2x3", boxRoll: "2x1" });
    expect(rollFor("jersey")).toBeUndefined();   // no sticker roll since 2 Dec 2026: an old page's sticker takes the hub's
    expect(rollFor("flag")).toBe("2x3");
    expect(rollFor("binlist")).toBe("2x1");
    expect(rollFor("binticket")).toBe("2x1");
    expect(rollFor("bin")).toBeUndefined();
  });
});

describe("POST /print with the station's roll", () => {
  it("lays the label out for that roll", async () => {
    const f = fakes(), call = makeHub(f.opts);
    await call("POST", "/print", { kind: "flag", station: "st-station1", roll: "2x3", labels: TICKET });
    await call("POST", "/print", { kind: "flag", station: "st-station1", roll: "2x1", labels: TICKET });
    expect(f.printed[0].zpl).toContain("^LL613");          // 3 in, with the ticket's lift
    expect(f.printed[0].zpl).toMatch(/\^GC/);               // the spot, under the band
    expect(f.printed[1].zpl).toContain("^LL207");
    expect(f.printed[1].zpl).not.toMatch(/\^GC/);
  });
  it("a station still asking for 2 x 4 gets labels laid out for 2 x 3: the team label of order 656565 is 609 dots long, not 812", async () => {
    const f = fakes(), call = makeHub(f.opts);
    const box = [{ bin: "", title: "U-11", label: "", by: "team", count: 0, orderNumber: "656565" }];
    expect((await call("POST", "/print", { kind: "binticket", station: "st-station1", roll: "2x4", labels: box })).status).toBe(200);
    expect(f.printed[0].printer).toBe("Ticket Zebra");
    expect(f.printed[0].zpl).toContain("^LL609"); expect(f.printed[0].zpl).not.toContain("^LL812");
  });
  it("a 2 x 4 in .env.local (JERSEY_FLAG_LABEL_SIZE, per station too) is 2 x 3", async () => {
    const f = fakes(), call = makeHub({ ...f.opts, flagLabelSize: "2x4", flagLabelSizes: { "st-station2": "2x4" } });
    expect((await call("GET", "/print?station=st-station1")).body.flagLabelSize).toBe("2x3");
    expect((await call("GET", "/print?station=st-station2")).body.flagLabelSize).toBe("2x3");
    await call("POST", "/print", { kind: "binticket", station: "st-station2", labels: [{ bin: "", title: "Navy", label: "", by: "team", count: 0, orderNumber: "1" }] });
    expect(f.printed[0].zpl).toContain("^LL609");
  });
  it("a 1 x 0.5 label goes to the sticker printer, every other roll to the ticket printer", async () => {
    const f = fakes(), call = makeHub(f.opts);
    await call("POST", "/print", { kind: "jersey", station: "st-station1", roll: "2x4", labels: STICKER });
    await call("POST", "/print", { kind: "flag", station: "st-station1", roll: "1x0.5", labels: TICKET });
    expect(f.printed.map(p => p.printer)).toEqual(["Ticket Zebra", "Sticker Zebra"]);
    expect(f.printed[0].zpl).toContain("^PW406");
    expect(f.printed[1].zpl).toContain("^PW203");
  });
  it("no roll, or one it does not know: as before (sizes and printers from .env.local)", async () => {
    const f = fakes(), call = makeHub({ ...f.opts, flagLabelSize: "2x1" });
    await call("POST", "/print", { kind: "flag", station: "st-station1", labels: TICKET });
    await call("POST", "/print", { kind: "jersey", station: "st-station1", roll: "3x5", labels: STICKER });
    expect(f.printed.map(p => p.printer)).toEqual(["Ticket Zebra", "Sticker Zebra"]);
    expect(f.printed[0].zpl).toContain("^LL207");
    expect(f.printed[1].zpl).toContain("^PW203");
  });
});
