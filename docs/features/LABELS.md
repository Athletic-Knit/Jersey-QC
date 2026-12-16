# Labels and printers: how they work

A newcomer's map of everything Jersey QC prints: which labels exist, when each one prints, which code builds it, how a print travels from a station to the Zebra, how the admin panel changes labels and print rules, and where the label printer stands on 11 Dec 2026.

The long, dated rules are in the root `CLAUDE.md` ("Labels at the station", "The Print menu", "Labels and printers", and the "Configurable labels" notes under "Tests and simulations"). Packing's side of it (what goes in which box, when a box's paperwork prints) is in [PACKING.md](PACKING.md). IT's printer set-up is in `docs/DEPLOY.md` ("Printers"). This guide links to them rather than repeating them.

Words: the code says "bin"; on the floor, on screens and on labels it is a **box**. The code says "jersey"; everything a person reads says **garment**. The scan input is the **button** (it was a pedal).

---

## 1. Status (11 Dec 2026)

| Branch | Commit | What it has of this feature |
|---|---|---|
| production | 28174d1 (8 Dec 2026) | Everything below except the development-only items. Finish order still asks "Print the not-in-box list?" (floor note 26, 8 Dec 2026). |
| testing | 28174d1 (8 Dec 2026) | The same as production. |
| development | d56c464 | Also: Finish order asks nothing more and **Finish later** offers to print the lists instead (078be28, 9 Dec 2026); **STILL TO COME** at Finish of a ship-with order (`shipWaitJobs`); a box carried to a ship-with order is labelled with both orders (09a0ad4, 8dd9935, 5c5bcbd); the done screen names what Finish really printed (`finishPrintWords`, eb21630); **box labels for an order packed outside Jersey QC**, printed from the board (d5e95b8, 10 Dec 2026). |

On both PCs the label printer is in a broken state since 11 Dec 2026: see section 9.

---

## 2. Why

The floor packs garments into boxes and ships them. Labels carry the information the packer, the customer and the office need, without anyone writing by hand:

- a **flag ticket** on every damaged garment, so it is never packed by mistake and the repair knows what is wrong;
- a **packing list** inside each box and two **outside labels** on it, for the customer;
- **line lists** (MISSING, DAMAGED, EXTRAS & DUPLICATES, NOT IN BOX) for the company's order form, never for the customer ("the customer must not learn what was missing or damaged", the owner, 2 Dec 2026).

The owner's two standing rules on printing (2 Dec 2026): box paperwork waits until the order is complete, and "the app should not print twice because of a sequence of buttons, that's just wasting labels; the operator can print again if they need".

---

## 3. How a print travels

```
station (App.jsx)                 hub (hub-plugin.js, on the server PC)                    Windows
builds label OBJECTS  ──POST /api/hub/print──▶  printJob(labels, roll, kind, labelSet)  ──▶  tools/print-raw.ps1  ──▶  queue  ──▶  Zebra ZD411
(printjobs.js, labels.js,          { labels, kind, station,      (labels.js: lays out ZPL)        (raw bytes, no driver
 packlabels.js label builders)       roll, labelsVersion }       picks the queue (whyPrinter)      rendering)
```

Step by step:

1. **The station builds label objects**, not ZPL: plain data such as `{ kind: "packlist", bin, team, groups: [...] }`. The builders are in `src/lib/printjobs.js` (`flagJobs`, `teamLabelJobs`, `boxListLabels`, `boxFaceJobs`, `missingJobs`, …), which call `flagLabel` / `listLabels` / `damagedListLabels` (labels.js) and `packListLabel` (packlabels.js). Every object carries a stable `type` (`labeltypes.js`).
2. **The station decides whether it prints by itself.** Automatic prints are gated twice: the station's own switch in Settings → Label printer (`flagTickets`, `binLists`, `boxAutoPrint`) and the print rules (`printsOn` / `labelsFor` in `printrules.js`, read through `stationPrintRules()` in hub.js). Requests (the Print menu, Print again, Print open items) always print.
3. **The station posts it**: `hub.printLabels` → `POST /api/hub/print { labels, kind, station, roll, labelsVersion }`. `kind` is one of `flag`, `binlist` (lists, packing list, outside labels, sign-off), `binticket` (team spot and DAMAGED box labels), `jersey` (the retired sticker; still answered). Long prints are sent in chunks of whole lists (`listChunks`, at most 100 labels a request).
4. **The hub lays out the ZPL** with `printJob` (labels.js), for the roll the station sent (`roll`, turned into the current roll by `currentRoll` in rolls.js), with the label set the order started with (`labelsVersion`; a set that fails is logged and the app's own labels print). On a tall roll lists are re-paged (`repageLists`). Labels of a retired type are dropped (`dropped`, one `[labels]` line in the log).
5. **The hub picks the queue** (`whyPrinter` in hub-plugin.js): a 1 × ½ in label goes to the station's sticker printer, every other roll to its ticket printer. Order: the admin panel's Printers (this station, then every station), then `.env.local` (`JERSEY_PRINTER_STATIONn` / `JERSEY_FLAG_PRINTER_STATIONn`, then `JERSEY_PRINTER` / `JERSEY_FLAG_PRINTER`, then the first Zebra queue on the server PC). A Zebra plugged into the server PC beats a `JERSEY_PRINTER` that names a share on ANOTHER PC (`hubPrinter`, the owner, 20 Nov 2026: "the printer should report to the production server, not to a particular PC"); a station's own variable and a queue named in the admin panel are never overridden. Since 14 Dec 2026 a Zebra queue on the server PC that Windows has marked offline (its printer unplugged, a new one plugged in that got its own "(Copy 1)" queue) gives way to a Zebra queue on that PC that is connected (`localOf`, `connectedZebra` in hub-plugin.js; `WorkOffline` from `print-raw.ps1 -List`). To pick a printer by hand, choose its queue in the admin panel's Printers page.
6. **The hub sends it raw** through `tools/print-raw.ps1` (winspool `WritePrinter`). A script still waiting after 30 s is stopped and the station is told in plain words which printer did not answer (`ps1Problem`). Development and testing servers print only with `JQC_STAGE_PRINT=1` in `.env.local` (`vite.config.stage.js`); a replay never prints (`holdPrints`).
7. **The hub answers** `{ ok, printer, count }`: `count` is the labels that really came out (after re-paging and copies), and the station shows that number.

Print buttons answer a click or a tap only (`data-click-only`, 2 Dec 2026: Enter held on a focused Print button kept the Zebra printing). A new button that prints gets `data-click-only`.

---

## 4. Every label

The floor's roll is **2 × 3 in** (406 × 609 dots at 203 dpi). Every label carries one corner mark, top right as read: **I** (inside the box), **O** (outside the box), **AK** (stays with the company). Types and marks: `LABEL_OPTIONS` in `labeltypes.js`.

### Labels printed today

| Label (type id) | Mark | Roll | When it prints by itself (app's own rule) | Built by (station) | Laid out by (hub) | Rule / switch |
|---|---|---|---|---|---|---|
| Flag ticket (`flagTicket`), two copies a flag | AK | 2 × 3 (top inch = the 2 × 1 ticket, garment front/back with spots under it) | Every flag, once per log entry; a flag on "Where is the damage" prints when Done or Skip clears it | `flagLabel` (labels.js), `flagJobs` (printjobs.js) for reprints | `flagLabelZPL`, `flagPanels`, `garmentBitmap` | event `flag`, **locked on**; switch `flagTickets` |
| Unrostered flag ticket (same type) | AK | as above | as above; a garment with no name and no number prints its SIZE where the number goes and the item ("SOCKS") under it (floor note 4, 8 Dec 2026) | `flagLabel` | `flagLabelZPL` | as above |
| Team (or size) spot label (`teamSpot`) | AK | 2 × 3, turned | Set-out screen at order start, once an order (`teamLabelsDone`) | `teamLabelJobs` | `binLabelZPL` → `binLabelTurnedZPL` | event `setOut`; switch `boxAutoPrint` (off by default: only the button prints) |
| DAMAGED box label (`damagedBox`) | AK | 2 × 3, turned | Only on request (Print menu); a rule can make it print with the order's first flag | `damagedBoxLabel` | `binLabelZPL` | event `flag`, off by default; switch `binLists` |
| Packing list (`packList`) | I | 2 × 3, upright grid; on 2 × 1 pages of rows | Box done (the inside labels); again at Finish only when the box's contents changed or it was never closed; also when a repaired garment is put in a closed box | `boxListLabels` → `packListLabel` | `packListZPL` / `layoutPackList` (packlabels.js); `binListLabels` on 2 × 1 | event `boxDone`, **locked on**; switch `binLists` |
| Outside labels, a pair (`boxFace` = `boxFaceDetail` + `boxFaceId`) | O | 2 × 3, sideways | At its Box done as "Box N", and every box's again at Finish order (complete or not) as "Box X of Y" counted across the shipment (UAT, 15 Dec 2026) | `boxFaceLabel` (in `boxListLabels`), `boxFaceJobs` for the menu | `boxFaceZPL` / `layoutBoxFace` (detail labels first, ID last) | events `boxDone`, `finishComplete`, `finishIncomplete`; switch `binLists` |
| NOT IN BOX list (`notInBox`) | AK | 2 × 3, sideways line list | Box done on a team's LAST box that still lacks garments | `notInBoxJobs`, `teamsNotInBoxJobs` | `binListZPL` → `listSideways` | event `boxDone`; switch `binLists` |
| MISSING list (`missing`) | AK | line list | Finish order on an order that is not complete (and on a complete one that ships short); Print open items; Finish later's "Print the lists" (development) | `missingJobs` / `missingItems` | `listSideways` | events `finishIncomplete`, `finishComplete`; switch `binLists` |
| DAMAGED list (`damagedList`) | AK | line list | Finish order on an order that is not complete; Print open items | `damagedListJobs` / `damagedItems` | `damagedListLabels` → `listSideways` | event `finishIncomplete`; switch `binLists` |
| EXTRAS & DUPLICATES list (`extras`) | AK | line list | Finish order (on a complete order only while extras are open); Print open items | `extrasJobs` / `extraItems` | `listLabels` → `listSideways` | events `finishIncomplete`, `finishComplete`; switch `binLists` |
| STILL TO COME list (type `missing`) | AK | line list | Finish of a ship-with order: what the shipment still waits for (development only, 9 Dec 2026) | `shipWaitJobs` (shipwith.js) | `listSideways` | as MISSING |
| Sign-off ticket (`signoff`) | AK | 2 × 3, upright | Last at every Finish order; Print menu under "Order form" | `signoffLabel` / `signoffJobs` | `signoffZPL` / `layoutSignoff` | events `finishComplete`, `finishIncomplete`; switch `binLists`. **Retirement pending**, see section 10 |
| Letter pages (board) | – | US Letter paper, office printer | Board's order view → 🖨 Print on Letter: summary with two signature lines, MISSING, DAMAGED, EXTRAS & DUPLICATES, every garment by box | `a4Sections` (a4.js) | `a4Html` (a4.js), printed by `printA4Page` in App.jsx | none (always on request) |

Box paperwork of an order packed outside Jersey QC (development only, 10 Dec 2026): the board's Orders tab → 🖨 Box labels opens the Print menu on that order (`outsidePack` in shipwith.js, `PrintModal` `initialPack`) and prints the same packing list and outside labels any box gets, each style under its own line.

### "Box k" and "Box X of Y"

**Since 16 Dec 2026 (shipments, step 3):** for every order started in shipment mode the outside labels' "Box X of Y" print once, for every box of the shipment, at the station that completes the shipment (`shipmentFaces` in `src/lib/shipfaces.js`), with a SHIPMENT list label of where each box is; Finish order of such an order prints no outside labels. Box done still prints "Box N". See SHIP-WITH.md. What follows is how it worked before.

From 4 to 8 Dec 2026 Box done printed each box's outside pair at once, as "Box k" with no "of N" (cabef53). Since 8 Dec 2026 (floor note 30, 1c36530) the outside pair prints once, when every box is closed, as "Box X of Y": X is the box's place by box number (`boxSequence`), Y counts the boxes of the orders it ships with (`shipPlace` in shipwith.js; orders of a shipment are numbered in the order they finish). The numbers are kept (`printed.ship`) so a reprint says the same. Known limit: an order of the shipment still running counts only the boxes it has so far, so Y can come out short.

### Labels retired

| Label | Retired | By | What is left in the code |
|---|---|---|---|
| Jersey sticker (1 × ½ in, `jerseySticker`) on every pass | 2 Dec 2026 ("We don't need jersey tickets, remove that option completely") | the owner | `jerseyLabelZPL`; the hub still answers `kind: "jersey"` for an old station page. Saved settings for it are dropped (`RETIRED_DEFAULTS` in adminstore.js). |
| BOX label inside a box (`boxLabel`) | 3 Dec 2026 | the owner | `RETIRED_TYPES`; `printJob` drops one an old page sends |
| Count label (`countLabel`) | 3 Dec 2026 | the owner | as above; `sigWithoutCount` reads old print records without it |
| Box list of the 2 × 1 in roll as a type of its own | 3 Dec 2026 | the owner | its rows are now the 2 × 1 in packing list (`binListLabels`) |
| PASSED list (`passedList`) | 3 Dec 2026 | the owner | `RETIRED_TYPES` |
| Order summary label (`summary`) | 3 Dec 2026 (not printed since 30 Nov) | the owner | `orderSummary` stays: the screens and Letter pages use it |
| Sign-off ticket | being retired by the "Packing labels admin configuration" chat (4 Dec 2026) | the co-op | still in the code and printing by default; see section 10. Do not change its code. |

The events "Start packing" and "A team is added to an open box" went with the BOX label (3 Dec 2026).

---

## 5. Rolls

- `src/lib/rolls.js`: `ROLL_IDS` = 2 × 3, 2 × 1, 1 × ½ in. **2 × 4 in is retired** (2 Dec 2026): anywhere it is asked for (a station's Settings, the floor defaults, a print request, `JERSEY_FLAG_LABEL_SIZE`) it is laid out as 2 × 3 (`currentRoll`, `withCurrentRolls`), with a line in the server log. Order 656565 printed with a 2 × 4 setting on 2 × 3 labels and "U-11 + U-20" printed over itself.
- A station's rolls: Settings → Label printer, `flagRoll` and `boxRoll`, both 2 × 3 by default (the owner, 26 Nov 2026: "we'll be using 2 by 3 rolls for everything"). The floor uses only 2 × 3 (30 Nov 2026).
- The layouts still work on 2 × 1 and 1 × ½ in; the 2 × 1 in output is pinned byte for byte by `fixtures/labels-2x1.json`. The admin panel's label options change the 2 × 3 layouts only (copies and on/off apply on every roll).
- Every label starts 2 mm below the top edge and, on the 2 in wide rolls, 2 mm in from the left (the ZD411 cuts that much). One-line `^FB` text keeps 12% spare (`FB_ROOM` = 0.88): never size a text to fill its block exactly.

---

## 6. The admin panel: label configuration and print rules

Admin panel (`?view=admin`) → **Labels** (`src/admin/LabelsEditor.jsx`), built 3 Dec 2026 in nine phases on `feature/configurable-labels`. Details in `CLAUDE.md` ("The label engine takes a label set" to "Configurable labels, the rules the audit added").

- **The list**: every label in four groups (Inside the box, Outside, Stays with us, Flag and sign-off; `ENTRIES` in labelpreview.js), each with a preview drawn offline from its own ZPL (`zplparse.js` → `zplpreview.js`; marked "Approximate: font 0 is a stand-in."; Labelary is never used, so no customer name leaves the site) on the sample orders of `labelsamples.js` (656565, the same with very long team names, the walk-through order).
- **What can be changed**: on/off (not for `ALWAYS_ON`: flag ticket and packing list), standing copies (1–3), the corner mark, wording, and which fields show and in what order (`hide`, `order`). Locked fields cannot be hidden. Not changeable on purpose: layouts themselves.
- **The check before a save**: `checkLabels` (labelcheck.js) prints the draft to memory on 2 × 3 against the sample orders and reads it back (`zplfields.js`): a text off the label, over another text or the mark, over 88% of a one-line block, under 12 dots, or cut to nothing is refused with the field named. It is an estimate: a customer's label still wants a paper sample.
- **Versions**: the set is stored as deltas in the admin file (`settings.labels`, `settings.labelSets`); every order keeps the set it started with (`labelsVersion`), so a change never alters an order in progress or a reprint of a past order.
- **Print rules** sub-tab (`src/admin/PrintRulesEditor.jsx`, `printrules.js`): a grid of labels × events (`flag`, `setOut`, `boxDone`, `finishComplete`, `finishIncomplete`). `PRINT_RULES[type].on` is the app's own behaviour; `locked` events (flag ticket on `flag`, packing list on `boxDone`) can never be taken off (`rulesFor` puts them back). Leaving a label with no automatic trigger needs a confirm (`needsConfirm`). An order keeps the rules it started with.
- A saved rule lives on **that server only** (in its admin file, not in git): unticking something on one server does not change the others.

---

## 7. The Print menus

- **Station** (`PrintModal` in App.jsx, "🖨 Print" in the header, on the order-setup screen and the done screen): team spot labels (all or one), every box's packing list and outside labels or one box's, the DAMAGED box label, the MISSING list, the sign-off ticket ("Order form"), a flag's ticket or all. "Another order" finds a past order in the hub's ledger (`GET /api/hub/orders?q=`, 90 days) and prints from its record (`packFromRecord`, with that order's own label set, `labelSetOf`). Everything printed from the menu always prints; outside labels printed here are recorded (`recordMenuPrint`) so Finish does not reprint the same text.
- **Board** (`PrintModal` with `board`, 4 Dec 2026: "search up orders by order number and then print anything related to that order"): opens on the search, prints everything the station's menu can plus NOT IN BOX lists, EXTRAS & DUPLICATES, the DAMAGED list and the outside ID or detail label alone (`face: "id" | "detail"`), on the printer of the station picked under **Labels print on**; and **🖨 Print on Letter**.
- **Other print buttons** at the station: Packing → 🖨 Print ▾ (team labels, **Print open items**), a closed box's **🖨 Print again** (only once its paperwork has printed), the done screen's **Print the lists again** / **Print the rest**, the flagged screen's **Reprint**.

What printed automatically is kept with the order (`printed: { paper, inside, open, signoff, ship }` in the saved session, `NO_PRINTED` / `printedOf` in App.jsx, compared by `labelSig`), so a second Finish, a reload or Finish after Print open items prints only what changed.

---

## 8. Data and routes

| Route | What |
|---|---|
| `POST /api/hub/print { labels, kind, station, roll, labelsVersion }` | Lays out and prints; `{ ok, printer, count }`, 503 no printer, 502 print failed, `count: 0` when every label was switched off or retired |
| `GET /api/hub/print?station=st-station1` | `{ printer, printers, labelSize, flagPrinter, flagLabelSize }`: the queue and roll that station really uses. The first thing to check when labels go missing |
| `GET /api/hub/orders?q=` | Past orders for the Print menu's "Another order" |
| `GET /api/admin/printers`, `PUT /api/admin/settings/printers`, `POST /api/admin/printers/test` | The admin panel's printer page (queues on the server PC, why each station uses its queue, the last print, a test label) |
| `GET /api/admin/settings/labels`, `PUT /api/admin/settings/labels[/<label>]`, `POST /api/admin/labels/restore`, `GET /labels/export`, `POST /labels/import`, `POST /labels/sample` | The label set |
| `PUT /api/admin/settings/printRules` | The print rules |
| `GET /api/admin/config?labels=<id>` | What a station reads: floor defaults, the label set (current or the one named), the print rules |

`.env.local` (server side): `JERSEY_PRINTER`, `JERSEY_PRINTER_STATIONn`, `JERSEY_FLAG_PRINTER`, `JERSEY_FLAG_PRINTER_STATIONn`, `JERSEY_LABEL_SIZE`, `JERSEY_FLAG_LABEL_SIZE`, `JERSEY_FLAG_LABEL_SIZE_STATIONn`, `JQC_STAGE_PRINT`. Saving `.env.local` restarts the server and every station shows Resume: on production, only on a break with the owner's yes.

---

## 9. The printer today, and its tools

**Where the Zebra is (11 Dec 2026, chat cb4c14d5).** One Zebra ZD411 serves everything. Until 11 Dec it was plugged into Arshil's PC (AK-NB-164) by USB and shared as `\\AK-NB-164\Zebra`; every `.env.local` names that share (set on the server PC on 6 Nov 2026, chat ef14f7b3). On 11 Dec 2026 it was moved to **Shiv's PC (AK-NB-165)** by USB. There its queue is "ZDesigner ZD411-203dpi ZPL", **not shared**.

- The development server on Shiv's PC (5174, `C:\Users\coop\JerseyQC-dev`) prints to it: its `.env.local` was changed that day to `JERSEY_PRINTER=ZDesigner ZD411-203dpi ZPL` and `JQC_STAGE_PRINT=1`.
- Every server on Arshil's PC cannot print: `\\AK-NB-164\Zebra` has no printer behind it, and labels wait in its queue (they will all print if the cable goes back: clear the queue first).
- The floor server (`C:\JerseyQC`, 5173, on Shiv's PC) was reported as unable to print. That was not checked on 5173 itself: by the 20 Nov rule (`hubPrinter`) a plain `JERSEY_PRINTER=\\AK-NB-164\Zebra` gives way to a Zebra plugged into the server PC, unless a `JERSEY_PRINTER_STATIONn` line or the admin panel's Printers names the share. Check on Shiv's PC with `https://localhost:5173/api/hub/print?station=st-station1` or the admin panel's Printers page before changing anything.
- The owner: "leave it, this is a serious issue to fix later" (11 Dec 2026). Do not change printer set-up unasked.

**The options** when the owner decides:

1. Plug the Zebra back into Arshil's PC (AK-NB-164). `\\AK-NB-164\Zebra` works again for every server. Clear that PC's stuck queue first (`clear-prints.bat` there).
2. Keep it on Shiv's PC (AK-NB-165): share it (as `Zebra`; the firewall must let printer sharing in on the domain network), and point the other servers at `\\AK-NB-165\Zebra` (`JERSEY_PRINTER`, or `JERSEY_PRINTER_STATIONn` for some stations only), or name the queue in each server's admin panel → Printers (no restart needed).
3. Keep it on the server PC and rely on the local-Zebra rule for the floor; servers on other PCs then cannot print (fine for development, where printing is off by default).

**Tools** (all on the PC named):

- `tools/printer-check.ps1` (run on the server PC): the path a label takes in four timed steps (the sharing PC's name and address, ports 445 and 135, opening the printer, one test label). `-Printer "<queue>"`, `-NoPrint`. Seen 12 Nov 2026: the sharing PC moved from wire to Wi-Fi and every label took ~28 s; the cure was on the network side.
- `clear-prints.bat` → `tools/clear-print-queue.ps1` (run on the PC the Zebra plugs into): throws away every queued label ("Cleared: N / Left: 0"); `-Printer` for one queue. A job stuck on "Deleting" needs the Print Spooler restarted (administrator). Labels already inside the printer are not in any queue (2 Dec 2026, chat e36e8c3e): switch the Zebra off and on, or Pause then hold Cancel about 2 s, or send it `~JA`.
- `tools/print-raw.ps1 -List`: the queues on this PC as JSON (what the hub reads).
- The admin panel's Printers page: which queue each station uses and why, and a test label.
- Changing rolls on a printer: calibrate it (hold PAUSE and CANCEL 2 s); see `docs/DEPLOY.md` "Switching a station to the tall roll".

---

## 10. Decisions (owner's and co-op's, with dates)

- 6 Nov 2026: the server PC prints to the Zebra shared from AK-NB-164 (`JERSEY_PRINTER=\\AK-NB-164\Zebra`).
- 17 Nov 2026: flag ticket layout (jersey white on a black column, reason right, order number big, no time); two tickets a flag (`FLAG_COPIES`, the manager).
- 20 Nov 2026: "the printer should report to the production server, not to a particular PC" (`hubPrinter`).
- 23–26 Nov 2026: the tall roll; the flag ticket shows the garment with the damage spots; the packing list as a table; the outside label as a pair (ID with order, customer, weight box; detail with teams and sizes), settled on paper samples; "we'll be using 2 by 3 rolls for everything" (26 Nov).
- 25 Nov / 2 Dec 2026: "print 4 of this" meant four test prints, not four copies of every packing list; set back to one copy (`LIST_COPIES`, 714a0ba). Ask "once now or always?" before changing copies or defaults.
- 30 Nov 2026: line lists get a black header band with white text; one MISSING list replaces FAILED / UNSCANNED / MISSING; the supervisor prints the order summary and lists on paper.
- 1 Dec 2026: packing list upright (portrait); 30 Nov: every other packing label sideways.
- 2 Dec 2026: sticker removed; 2 × 4 removed; box paperwork only on a complete order; nothing prints twice by a sequence of buttons; I / O / AK marks (3 Dec: one look, a circle, top right).
- 3 Dec 2026: five labels retired (BOX, count, box list, PASSED, summary); labels configurable in the admin panel; packing list team lines without a black band; outside detail teams as X/Y tiles.
- 4 Dec 2026 (the manager's rule, mock-up approved by the owner): "X of Y pcs" in the detail header; X/Y tiles only for what the order is packed by; a split tile has a black lower half. No admin setting for it ("wait for more UAT"). The board's Print menu prints every label.
- 4 Dec 2026: the co-op unticked the sign-off's print rule on Arshil's development server and said the sign-off ticket is being retired by the "Packing labels admin configuration" chat: keep its code in GitHub, do not wire new work to it, do not edit it from other sessions.
- 8 Dec 2026 (floor notes 4, 26, 30): unrostered flag ticket prints the size big; outside labels print once, as "Box X of Y" across the shipment; Finish asks "Print the not-in-box list?".
- 9 Dec 2026: "Finish order assumes the order is done and everything is good": the question moved to Finish later (development).
- 11 Dec 2026: the Zebra moved to Shiv's PC; fix deferred by the owner.

---

## 11. Open items

- **The Zebra** (11 Dec 2026, chat cb4c14d5): servers on Arshil's PC cannot print; the floor server's state is unverified (section 9). The owner deferred the fix.
- **Sign-off ticket retirement** (4 Dec 2026, chats d010aac7 / f8bb5026): not done in code. `PRINT_RULES.signoff.on` still prints it at both Finish events, Finish still builds it (`finishGroupsOf`), the Print menu still offers it. Only Arshil's development server has the rule unticked; testing and production print it. Decide with the co-op whether to retire it in code or untick it on each server.
- **Finish later's print and STILL TO COME** are on development only (9 Dec 2026); production still asks at Finish.
- **Box X of Y** can be short while a ship-with order is still running (8 Dec 2026).
- **List reason words by id**: the NOT IN BOX and MISSING reason words are swapped on the hub in the station's default wording (`listView`), not by id.
- **Standing copies** repeat inside each print request only (at most 100 labels), not across a job split over several requests.
- **`tools/promote.ps1`**: production's copy (28174d1) says from a file list whether the server reloads; its list leaves out `admin-plugin.js` and other files the hub imports (`labeltypes.js`, `rolls.js` …; `labels.js` is on it). The list only decides the on-screen message: the server is stopped only when `package(-lock).json` changes; development's copy has no list and restarts the server on every promotion. The first promotion from development fixes this (see [SERVERS.md](SERVERS.md)).
- **The label check is an estimate** (`textUnits`): a customer-facing label change still wants a paper sample.

---

## 12. Files

| File | What it does |
|---|---|
| `src/lib/labels.js` | The ZPL engine the hub runs: `printJob` / `printJobSafe`, the flag ticket (`flagLabel`, `flagLabelZPL`, garment pictures), team spot and DAMAGED labels (`binLabelZPL`), line lists (`listLabels`, `damagedListLabels`, `binListZPL`, `listSideways`), 2 × 1 in rows (`binListLabels`), re-paging (`repageLists`, `listChunks`), text measuring (`textUnits`, `FB_ROOM`) |
| `src/lib/packlabels.js` | The box paperwork on the tall roll: packing list grid (`packListLabel`, `packListLayout`, `packListZPL`), outside pair (`layoutBoxFace`, `boxFaceZPL`), sign-off (`signoffZPL`), the I / O / AK marks (`markZPL`), the measuring page helpers (`landscapePage`, `portraitPage`, `dotsOf`, `cutTo`) |
| `src/lib/printjobs.js` | Everything an order can print, as label objects from a "pack" (the order on the station or a hub record): `flagJobs`, `teamLabelJobs`, `boxListLabels`, `boxFaceLabel`, `boxFaceJobs`, `notInBoxJobs`, `missingJobs`, `extrasJobs`, `damagedListJobs`, `signoffJobs`, `openItemsParts`, `finishGroupsOf`, `orderSummary`, `labelSig`, `packFromRecord`, `boxSequence` |
| `src/lib/labeltypes.js` | Stable type ids (`LABEL_TYPES`, `RETIRED_TYPES`, `labelTypeOf`), the option catalogue (`LABEL_OPTIONS`, `ALWAYS_ON`) and the readers the layouts use (`opt`, `word`, `shows`, `markOf`, `copiesOf`, `fieldOrder`), `cleanLabels` |
| `src/lib/printrules.js` | Which label prints by itself on which event: `PRINT_EVENTS`, `PRINT_RULES`, `rulesFor`, `printsOn`, `labelsFor`, `checkRuleChange` |
| `src/lib/rolls.js` | The rolls and the retired 2 × 4 in roll (`currentRoll`, `withCurrentRolls`) |
| `src/lib/labelcheck.js` | `checkLabels`: a label set laid out on the sample orders and refused when a field does not fit |
| `src/lib/labelsamples.js` | The sample orders every label is tried on (admin previews, the check, the tests) |
| `src/lib/labelpreview.js` | The Labels tab's list (`ENTRIES`, `WHEN`) and `previewType` |
| `src/lib/zplfields.js` | Reads ZPL back as text fields and marks (`fields`, `marks`, `overlap`): the tests and `checkLabels` |
| `src/lib/zplparse.js`, `src/lib/zplpreview.js` | Reads ZPL into drawable elements and draws them as SVG, offline |
| `src/lib/a4.js` | The supervisor's Letter pages (`a4Sections`, `a4Html`, `jerseysByBox`) |
| `src/lib/orderpdf.js` | Not a label: reads the Paragon order-form PDF in the browser (pdf.js from the CDN) for `parseOrderForm`, which sets the construction type (`constructionFromForm`); see "Construction types" in `CLAUDE.md` |
| `src/lib/shipwith.js` | `shipPlace` (Box X of Y across a shipment), `shipWaitJobs` (STILL TO COME), `outsidePack` |
| `hub-plugin.js` | `POST/GET /api/hub/print`, queue choice (`whyPrinter`, `hubPrinter`), `ps1Problem`, the admin test print |
| `admin-plugin.js`, `src/lib/adminstore.js` | Label set, print rules and printers stored in `data/<hub>-admin.json` and served to stations |
| `src/admin/LabelsEditor.jsx`, `src/admin/PrintRulesEditor.jsx` | The Labels tab and its Print rules sub-tab |
| `src/App.jsx` | When the station prints (`printOnFlag`, `binFull`, `finishGroupsOf`, `printGroups`, `parkPrintGroups`, `printOpenItems`, `reprintBinList`), the Print menu (`PrintModal`), Settings → Label printer, `A4PrintDialog` |
| `src/lib/hub.js` | `printLabels`, `setPrintRolls`, `rollFor`, `stationPrintRules`, `stationLabelSet`, `setOrderLabels` |
| `tools/print-raw.ps1`, `tools/printer-check.ps1`, `tools/clear-print-queue.ps1`, `clear-prints.bat` | Sending, checking and clearing |

---

## 13. How to test (no API tokens: nothing here calls the model)

- **Unit tests**, in the development folder: `npx vitest run src/lib/__tests__/label src/lib/__tests__/packl src/lib/__tests__/print src/lib/__tests__/zpl src/lib/__tests__/a4 src/lib/__tests__/floor-notes-labels-1208` and the screen tests `src/__tests__/labels-editor.test.jsx`, `print-rules-editor.test.jsx`, `board-print.test.jsx`, `a4-print.test.jsx`. Then the whole run (`npx vitest run`) and `npx eslint src hub-plugin.js admin-plugin.js`.
- **The guards that must stay green**: `labels-golden-2x3.test.js` and `packlabels.test.js` (byte-for-byte ZPL of today's labels; `WRITE_FIXTURES=1` rewrites them only for a deliberate change), `fixtures/labels-2x1.json` (the 2 × 1 in output), `labels-fit-2x3.test.js` (every kind fits 2 × 3), `label-marks.test.js` (one mark, top right), `packlist-grid.test.js`, `packlabels-fuzz.test.js` (300 random orders; `FUZZ_ORDERS=2000` for more), `labels-config-fit.test.js` (random option sets; `LABEL_FUZZ=200`), `labels-honour.test.js`, `printrules.test.js`, `zplpreview.test.js` (every ZPL command the engine emits is drawn or listed).
- **Look at a label without printing**: the admin panel's Labels tab draws every label on the sample orders. On the development test server (Arshil's PC, 5174) printing is off unless `JQC_STAGE_PRINT=1` (on Shiv's PC the development `.env.local` has had `JQC_STAGE_PRINT=1` and the real Zebra queue since 11 Dec 2026, so test prints there come out of the floor's printer); the labels test server `jersey-qc-labels` in `.claude/launch.json` (5175, `data/hub-labels-test.json`, printing refused) is for label work; 5175 is also the testing server's port on Shiv's PC, so run one at a time.
- **A real print** needs a server whose queue reaches the Zebra (section 9). Print one label of each kind from the Print menu and look at it; queued labels from a test can be thrown away with `clear-prints.bat`. Never print from a replay (it is held anyway).

---

## 14. When you change it

- A layout change: run the golden and fit tests, rewrite fixtures only on purpose, and print a paper sample on the 2 × 3 in roll before it reaches the floor. Mock up for 2 × 3 only, and show the owner a picture (today beside proposed) before building.
- A new label: give it a type in `LABEL_TYPES` and `LABEL_OPTIONS`, a mark, a sample in `labelsamples.js`, a `WHEN` line in labelpreview.js, a print rule in `PRINT_RULES` if it prints by itself (and `ALWAYS_ON` plus `locked` if the floor or customer depends on it; a test compares the two), and add its recording to `packlabels-fuzz.test.js`.
- A new print button: `data-click-only`, and record what it printed if Finish must not print it again.
- Keep `labels.js`, `labeltypes.js`, `printrules.js`, `rolls.js` and the other hub-side modules free of `config.js` imports: the hub runs them.
- On the station, count labels with `printJobSafe`, never `printJob`.
- Update with every change: `CLAUDE.md` ("Labels at the station", "The Print menu", "Labels and printers"), this guide, [PACKING.md](PACKING.md) when box paperwork changes, `README.md`, `docs/OPERATOR-GUIDE.md`, `CHANGELOG.md` (with a Help line) and the Help topics in `src/lib/help.js` (`boxlabels`, `print`, `printer`, `flagged`, `finish`, `boxdone`, `packing`, `board-print`, `change-label`).
- Promotion: printing changes reach the floor only through development → testing → production, when the owner says so. Saving `hub-plugin.js` or a module it imports restarts that server.

## UAT of 14 Dec 2026

- The sign-off ticket prints by itself on no event (`PRINT_RULES.signoff.on = []`): Finish prints the outside labels on a complete order; the Print menu's Order form prints the sign-off. The admin panel's Print rules can turn it back on.
- Outside ID label: a box shared with ship-with orders prints "278186 + 278185" on one line, every number the same size, as big as fits beside the WEIGHT box.
- Goalie sizes print as AG-XL / YG-M (`shortSize`).
