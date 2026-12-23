# Labels and printers: how they work

*For developers, and for whoever looks after the label printer.*

This is the one place that says what prints and when, what each label looks like, and which printer it goes to. What goes in a box is in [PACKING.md](PACKING.md). What makes a shipment complete is in [SHIP-WITH.md](SHIP-WITH.md). What IT sets up on the PCs is in [DEPLOY.md](../DEPLOY.md).

**State:** in UAT. The labels are **2 × 3 in**. The printer is a Zebra ZD411 (203 dots an inch).

Words: the code says "bin", people say **box**. The code says "jersey", labels say **garment**.

## 1. Why

- A **flag ticket** on every flagged garment, so it is never packed by mistake and the repair knows what is wrong. Two print: one goes on the garment, the second on the back of the order form for the supervisor to check off.
- A **packing list** inside each box and two **outside labels** on it, for the customer.
- **Line lists** (MISSING, DAMAGED, EXTRAS & DUPLICATES, NOT IN BOX) for the company's order form. They never go in or on a box: the customer must not learn what was missing or damaged (the owner, 2 Dec 2026).

## 2. What prints, and when

### The owner's two rules (2 Dec 2026)

1. "No labels of the packing list, box detail summary and box number with order (customer and weight) should be printed until the order is 100% complete with all the damages and missing sorted out. It must print what's damaged, missing, duplicate and extra so we know what to do."
2. "the app should not print twice because of a sequence of buttons, that's just wasting labels; the operator can print again if they need."

How rule 1 stands now:

- The **packing list** prints at Box done, because it goes in before the box is taped (3 Dec 2026). The outside labels print at Box done too, saying only **"Box N"** (UAT, 15 Dec 2026).
- **"Box N of Y" still waits for rule 1**, unless the supervisor decides to ship short (Arshil, 23 Dec 2026). Both sets are stuck on the box.
- **The app does not hold "Box N of Y" back yet.** It prints them when every order of the shipment is *finished* and every box is *closed*. Finish order marks an order finished whether or not garments are missing. So an order that ships alone, with garments damaged or missing and its boxes closed, prints "Box N of Y" at Finish. Until that is changed, use **Finish later** for an order that is waiting.

### What prints by itself

| When | What prints | Where it goes |
|---|---|---|
| A new order's set-out screen opens | A spot label for each team or size, **only** if the station's setting for it is ticked (off by default). Otherwise a button prints them | On the table |
| A garment is flagged | Two flag tickets. Not for a flag fixed at the station. A flag that asks where the damage is prints once the spots are marked or skipped | Garment, order form |
| **Box done** | The box's packing list, then its two outside labels as "Box N" | In the box, on the box |
| Box done on a group's last box that still lacks garments | NOT IN BOX, after the box's own labels | Order form |
| **Put it in Box N** (a repaired garment into a closed box) | That box's packing list again | In the box |
| **Finish order**, order complete | The packing list of a box whose garments changed since Box done. EXTRAS & DUPLICATES if any are open. MISSING if the order ships short | In the box, order form |
| **Finish order**, order not complete | EXTRAS & DUPLICATES, DAMAGED, MISSING: those with anything on them | Order form |
| Finish order, ships with other orders | STILL TO COME: what the other orders still owe | Order form |
| **The shipment is complete** (every order finished, every box closed) | Every box's two outside labels as "Box N of Y", once, at the station that completed it. With more than one order also **SHIPMENT n BOXES**: where each box is | On the boxes, order form |
| **Finish later** → **🖨 Print the missing list and finish later** | MISSING | Order form |

An order alone is a shipment of one, so its "Box N of Y" also comes from "The shipment is complete", not from Finish order.

Never by itself: the **sign-off ticket** and the **DAMAGED box label** (print rules can turn both on), and anything on **Letter** paper.

Two things to know:

- **"Order complete"** means every garment passed and is in a box; one marked **Ship short** does not hold it. MISSING leaves out garments a NOT IN BOX list already named.
- **Older orders:** an order started before 16 Dec 2026, or one the hub gave no shipment for, prints its own "Box N of Y" at Finish order instead.

Where it is in the code: `printOnFlag`, `binFull` (Box done), `putInClosedBox`, `finishGroupsOf` (Finish order), `completeShipment`, `parkPrintGroups` in `src/App.jsx`; the print rules in `src/lib/printrules.js`; when a shipment is complete in `shipmentState` (`src/lib/shipments.js`); its labels in `src/lib/shipfaces.js`.

### Nothing prints twice by itself

What printed is kept with the order, in `printed` (saved with the session, Finish later and pick-up included):

| Field | Holds |
|---|---|
| `inside` | Per box, the garments its packing list named |
| `paper` | Per box, what its outside labels said, when Finish order or the Print menu printed them |
| `open` | Per list, what it said |
| `signoff`, `ship`, `shipped` | The sign-off; the numbers "Box N of Y" printed with on an older order; the garments that went when an order shipped short |

`labelSig` turns labels into one string; the same string means the same labels. So a second Finish, or a reload, prints only what changed. Prints a person asks for always print.

The "Box N of Y" of a shipment is claimed on the hub first (`POST /api/hub/shipments/:sid/labels`), so two stations never both print it. A shipment that a late order opens again prints new labels, and the card says to stick them over the old ones.

The team labels that print by themselves do so once an order ("why is it printing twice? It should only print at the start", the owner, 2 Dec 2026).

### Shipping short

"ship only what is getting shipped" (the owner, 3 Dec 2026). The supervisor marks garments **Ship short** on the board. The order is then complete without them, and Finish prints MISSING for the order form. The boxes that went are meant to be final: a garment that follows later gets paperwork of its own (`lateRows`), and the shipped boxes do not print again. See Open items for a gap in this.

### Printing on request

| Where | What it offers |
|---|---|
| **🖨 Print** in the station's header, on the order screen and the done screen (`PrintModal`) | Team or size labels, one or all. Every box's packing list and outside labels, or one box's. **🚚 The shipment**: every box of it, whichever order packed it, and Where each box is. The DAMAGED box label. The MISSING list. The sign-off ticket (Order form). Flag tickets. **Another order** finds a past order by number (90 days) |
| **🖨 Print** on the board | The same for any order, plus NOT IN BOX, EXTRAS & DUPLICATES, the DAMAGED list, one outside label alone, and Letter paper. **Labels print on** picks the station's printer |
| Packing → **🖨 Print ▾** | Team labels, **Print open items** |
| A closed box on Packing | **Print / Print again**: its packing list, and its outside labels once those have a record |
| The done screen | **Print outside labels** (a shipment of several orders, once every box is closed), **Print the lists again**, **Print the rest** after a printer error |
| Set-out screen, flagged screen, "Shipment complete" card | Print the labels; **Reprint** the ticket; **Print them again** |
| The board's Shipment card | Every box's "Box N of Y", when no station printed them |

Outside labels for a shipment print on request as soon as every box is closed, also when an order is not finished; Y is then the boxes closed at that moment, and the screen says so.

**Every print button carries `data-click-only`.** Enter held on a focused Print button once kept the Zebra printing, so these buttons answer a click or a tap only, never a key or the push button. A new print button needs it too. A question before a print uses `askConfirm`, never the browser's own box, which takes the station out of full screen. More than 30 labels asks first.

## 3. The labels

Each label has a stable type id (`LABEL_TYPES` in `src/lib/labeltypes.js`) and one corner mark, top right as you read it, black letters in a circle: **I** goes inside the box, **O** outside, **AK** stays with us (the owner, 2-3 Dec 2026).

| Label (type) | Mark | Reads | Built by | Laid out by |
|---|---|---|---|---|
| Flag ticket (`flagTicket`) | AK | upright | `flagLabel` | `flagLabelZPL` |
| Team or size spot label (`teamSpot`) | AK | sideways | `teamLabelJobs` | `binLabelTurnedZPL` |
| DAMAGED box label (`damagedBox`) | AK | sideways | `damagedBoxLabel` | `binLabelTurnedZPL` |
| Packing list (`packList`) | I | upright | `boxListLabels` → `packListLabel` | `packListZPL` |
| Outside labels (`boxFace` = `boxFaceId` + `boxFaceDetail`) | O | sideways | `boxFaceLabel`; for a shipment `shipmentFaces` | `layoutBoxFace` |
| NOT IN BOX, MISSING, EXTRAS & DUPLICATES, DAMAGED (`notInBox`, `missing`, `extras`, `damagedList`) | AK | sideways | `notInBoxJobs`, `missingJobs`, `extrasJobs`, `damagedListJobs` | `listSideways` |
| STILL TO COME, SHIPMENT n BOXES (type `missing`) | AK | sideways | `shipWaitJobs`, `shipmentWhereJobs` | `listSideways` |
| Sign-off ticket (`signoff`) | AK | upright | `signoffJobs` | `signoffZPL` |
| Letter pages | none | paper | `a4Sections` | `a4Html` ([BOARD.md](BOARD.md)) |

### Flag ticket

The top inch: a black column on the left with the garment in white (number as big as it fits, name, team · size). On the right the reason on up to three lines, the station, and the order number big at the bottom. No time, no box.

Under it the garment is drawn front and back, with the numbered spots where the damage is. With no spots it says "Not marked". A garment with no name and no number shows its **size** where the number goes, and what it is under it ("SOCKS").

The black runs off the top and left edges on purpose. The ticket is lifted 4 dots (`FLAG_LIFT`) to get it there. Not more: every dot of lift is lost at the bottom. The printer remembers the lift, so every other label sets `^LT0`.

### Team or size spot label

The team's or size's name as big as it fits, "Order N by team", and how many garments it has ("40 pcs"). On an order sorted by team, "TEAM 1" above the name. No box number: a spot is not a box. The DAMAGED box label is the same layout.

### Packing list

- **Header:** the team and the box ("QUINTE RED DEVILS · BOX 5"; "2 TEAMS · BOX 5" for several), the order, the pieces, the page.
- **A grid** (the owner's sketch, 2 Dec 2026): each size is a column with a heading, and row 5 of every column is on the same line. One to three columns: the fewest that need no more labels than three would, so that names have room. A name too long is cut with "…", never made smaller.
- A size that fits on one label is never split over two. Several labels print last page first, so the strip reads 1, 2, 3.
- A box of several teams has a line for each team. A team that is in more than one box says where the rest is: "4 more in Box 2". Flagged and missing garments are never counted there.
- Garments with no name or number are one line, "×33". A list of only such lines prints each size and count two lines high.
- A garment put in although flagged says "(FLAGGED, TICKET STAYS ON)"; an extra says EXTRA or DUPLICATE.
- One copy prints. "Print 4 of this" once meant four test prints and became four copies of every list for a week. Ask "once, or always?" before changing copies.

### Outside labels, a pair

**ID label**, read from across the room: ORDER and the number, the WEIGHT box, the customer in capitals on one or two lines, and "Box 1" or "Box 1 of 2". The weight from Box done is printed in its box, or left blank to write in. A box that also holds another order's garments shows every order number, the same size: "278186 + 278185". With no customer it shows the teams.

**Detail label:** "BOX 1 of 2" on the left, "10 of 20 pcs" on the right, then the teams and the sizes in tiles, four to a row. No order number and no customer. What does not fit goes on another detail label, never cut to "+3 more".

The manager's rule (4 Dec 2026, mock-up approved by the owner):

- The tiles of **what the order is packed by** read X/Y: in this box / of the team in the whole order (sorted by size: of the size). The other tiles show a count. An order that is not sorted has no X/Y tile.
- X under Y means the rest is in another box, or in none. That tile's lower half is black with white figures.
- "10 of 20 pcs" counts this order's garments only, not the other orders' in the same box.
- No setting changes this rule.

Nothing on the outside says what is flagged or missing. Team numbers never print on the customer's labels; a team named "Box 1" prints as "Team 1".

### Line lists

A black band with the title and order in white, the count and the page, then a line a garment: "#7 SMITH Wolves A-L: flagged — Twill peeling". Ten lines a label, all at one size. A line too long is cut in the garment's name; the **reason stays whole**, because it is what the list is for.

- MISSING: every roster garment in no box, and why: flagged, marked missing, not scanned, "passed, in no box", "shipped short, follows later". It says "missing", not "failed" ("instead of failed, say missing", the owner, 30 Nov 2026).
- DAMAGED: the flagged roster garments only.
- EXTRAS & DUPLICATES: every open flag with no line on the roster.
- NOT IN BOX: what the group of that box still lacks.
- Garments with no name or number are one line a kind and size: "Hockey socks A-L: 3 not scanned".

### Sign-off ticket

The order, customer, teams, when, where and who; passed garments a size; the totals; two lines to sign, Operator and Supervisor. It prints only from the Print menu.

### Fitting text on a label

- Text starts 2 mm from the top and left edges: the ZD411 cuts that much off.
- Keep 12% of a text's block spare (`FB_ROOM`). A text sized to fill its block exactly wrapped on the real printer and printed over itself.
- Width is an estimate (`textUnits`, `dotsOf`), so a change to a customer's label needs a paper sample.
- `packlabels.js` records where every field lands, and the tests fail on a field off the label, over another one or under the mark.

### Labels that are gone

| Label | Gone since |
|---|---|
| Garment sticker on every pass ("We don't need jersey tickets, remove that option completely", the owner) | 2 Dec 2026 |
| BOX label inside a box, count label, PASSED list, order summary label (the owner) | 3 Dec 2026 |

`RETIRED_TYPES` lets the hub recognise one from an old station page and leave it out. Do not bring them back.

## 4. How a print travels

```
station (App.jsx)              hub (hub-plugin.js, the server PC)              Windows
label objects ─ POST /api/hub/print ─▶ printJob → ZPL ─▶ tools/print-raw.ps1 ─▶ queue ─▶ Zebra
```

1. **The station builds label objects**, plain data, not ZPL (`src/lib/printjobs.js`).
2. **It decides whether they print.** Two gates for anything automatic: the station's own switches (Settings → Label printer: `flagTickets`, `binLists`, `boxAutoPrint`), then the print rules. Turning `binLists` off stops everything about boxes.
3. **It sends them**: `{ labels, kind, station, roll, labelsVersion }`, at most 100 a request. A list is never cut in two (`listChunks`).
4. **The hub lays them out** (`printJob` in `src/lib/labels.js`) with the label set the order started with. If that set is broken it logs it and prints the app's own labels.
5. **The hub picks the queue** (section 5) and sends the ZPL raw, with no driver.
6. **It answers** `{ ok, printer, count }`. `count` is what really came out, and that is the number the station shows. 503 = no printer, 502 = the print failed, `count: 0` = the label is switched off or gone.

A print script that hangs is stopped after 30 seconds, and the station says in plain words which printer did not answer.

**Development and testing servers do not print** unless their `.env.local` has `JQC_STAGE_PRINT=1`. A replay never prints.

## 5. Which printer

`whyPrinter` in `hub-plugin.js` goes down this list and takes the first that is set. For the 2 × 3 in labels:

1. **Admin panel → Printers**, for this station.
2. Admin panel → Printers, for every station.
3. `.env.local`: `JERSEY_FLAG_PRINTER_STATIONn`.
4. `.env.local`: `JERSEY_FLAG_PRINTER`.
5. `.env.local`: `JERSEY_PRINTER_STATIONn`.
6. `.env.local`: `JERSEY_PRINTER`.
7. The first Zebra queue on the server PC.

Two rules bend steps 4, 6 and 7 (never a station's own line, never the admin panel):

- **A Zebra on the server PC wins** over a name that points at another PC: "make it answer to the servers, not the PCs" (the owner, 20 Nov 2026).
- **An offline queue gives way to a connected one** (14 Dec 2026). When a new Zebra is plugged in, Windows gives it a queue of its own, "… (Copy 1)", and marks the old one offline; every label then waits in the old one. If the named queue is on the server PC, is a Zebra and is offline, the hub uses a Zebra queue there that is not.

A queue chosen in the admin panel is used exactly as written. That is how to pick a printer by hand, and it needs no restart. A change in `.env.local` works only after the server is stopped and started again. The variables are in the table in [README.md](../../README.md).

### Where the printer is

The Zebra is on the **station PC**, and its Windows queue there is a "Copy 1" queue. The server runs on another PC, so it prints through the station PC's shared printer. That needs three things:

- the station PC is on, awake and on the company network;
- the printer is shared there, and its firewall lets printer sharing in;
- the server names that share: `\\<station PC>\<share name>`.

The two bending rules look only at queues on the **server** PC, so the "Copy 1" rule cannot help a shared printer. If Windows makes a new queue on the station PC, share the new one and choose it in Admin → Printers. The PC names are in the table in [DEPLOY.md](../DEPLOY.md).

**Do not change the printer set-up unasked.** To see what a station really uses, open Admin panel → Printers (it says which queue and why, shows the last print, and prints a test label), or `GET /api/hub/print?station=st-station1`.

### When labels do not come out

| Tool | Where to run it | What it does |
|---|---|---|
| Admin panel → Printers | any PC | The queue of each station and why; a test label |
| `tools/printer-check.ps1 -Printer "<queue>"` | the server PC | Four timed steps: the sharing PC's address, its ports, opening the printer, one test label (`-NoPrint` skips that). Give `-Printer`: its built-in default is an old printer name |
| `clear-prints.bat` | the PC the Zebra plugs into | Throws away every waiting label |
| `tools/print-raw.ps1 -List` | the server PC | The queues the hub sees |

- Slow labels (about 28 seconds each) once meant the sharing PC had moved from cable to Wi-Fi. The cure was on the network side.
- With the Zebra unplugged, labels wait in the queue and **all print when it comes back**. Clear the queue first.
- A job stuck on "Deleting" needs the Print Spooler restarted.
- Labels already inside the printer are in no queue: switch it off and on.
- The hub keeps its list of queues for a minute.

### Rolls

2 × 3 in is the only roll. Leave both rolls in Settings → Label printer on it. The code still knows the older, shorter rolls (`ROLL_IDS` in `src/lib/rolls.js`), keeps their layouts, and falls back to one when a print names no roll. That is why a test may show a layout nobody uses. A retired longer roll asked for anywhere is laid out as 2 × 3 in, with a line in the server log.

## 6. Changing a label in the admin panel

**Admin panel → Labels** (`src/admin/LabelsEditor.jsx`). It lists every label in four groups, each drawn from its own ZPL in the browser. Nothing is sent outside, so no customer name leaves the building. Positions are exact; the letters are a stand-in.

**What can be changed:**

| Option | Notes |
|---|---|
| Prints at all | Not for the flag ticket and the packing list (`ALWAYS_ON`): no setting may leave a flagged garment without a ticket or a box without a list |
| Copies | 1 to 3, every time it prints. For the flag ticket this is the tickets a flag (2) |
| Corner mark | I, O, AK or none. The corner stays free |
| Wording | A length limit each, no `^` or `~` |
| Fields | Show, hide, and on most labels move. Locked fields cannot be hidden |
| Others | Lines of a reason, the garment drawing, columns and long names of the packing list, lines a list. Shown, but not editable on the page yet |

The two outside labels share one on/off and one copies setting. The layouts themselves are code, on purpose.

Which fields can be hidden or moved (the rest always show, with a padlock):

| Label | Can be hidden | Can change places |
|---|---|---|
| Flag ticket | Station, name, team and size | Name, team and size |
| Team spot label | The line at the foot | The name, the foot |
| DAMAGED box label | The line under the big word, the order number | All three lines |
| Packing list | Team or box (not both), order, pieces, page, where the rest is | Pieces, page |
| Outside, ID | Weight box, customer | |
| Outside, detail | Teams, sizes, the pieces of the order | Teams, sizes |
| Line lists | Name, team, kind of garment, size (DAMAGED: name and team only) | The same |
| Sign-off ticket | Passed, flagged, missing, extras, boxes | The totals line |

**How a change goes live:**

1. The draft is drawn beside what prints now.
2. The **check** (`checkLabels`) lays it out on three sample orders, one with very long team names. A text off the label, over another text or the mark, too tight, or cut to nothing blocks the save and names the field.
3. **Print a sample** sends one real label to a station's printer. Do this before saving a customer's label.
4. **Save** applies to every order started after it. Nothing restarts. The change log gets a line.
5. **An open order keeps the labels it started with**, and so does a reprint of a past order.

**History** lists earlier sets with who saved them; **Restore** makes one the floor's set again, as a new set. **Export** and **Import** carry a set to another server. **Back to the app's own** undoes one label or all of them.

The set is kept in the admin file (`settings.labels`, `settings.labelSets`): every set an open or parked order uses, and the newest ten. It belongs to **that server only**: it is not in git and a promotion does not carry it. On production the panel is read only unless `JQC_ADMIN_WRITE=1`.

### Print rules

The second tab decides which label prints by itself on which event. The app's own rules (`PRINT_RULES`):

| Label | Flag | Set out | Box done | Finish, complete | Finish, not complete |
|---|---|---|---|---|---|
| Flag ticket | 🔒 yes | | | | |
| DAMAGED box label | can be on (first flag of the order) | | | | |
| Team spot label | | yes, if the station's switch is ticked | | | |
| Packing list | | | 🔒 yes | | |
| Outside labels | | | yes ("Box N") | yes | yes |
| NOT IN BOX | | | yes | | |
| MISSING | | | | yes, if it ships short | yes |
| EXTRAS & DUPLICATES | | | | yes, if any are open | yes |
| DAMAGED | | | | | yes |
| Sign-off ticket | | | | can be on | can be on |

- 🔒 cannot be taken off. A label left with no event needs a confirm; it still prints on request.
- For the outside labels, "Finish, complete" is also the switch for the shipment's "Box N of Y". "Finish, not complete" only matters for older orders.
- STILL TO COME and SHIPMENT n BOXES have no rule. A packing list printed again at Finish follows Box done.
- An open order keeps the rules it started with.

### Routes

| Route | What |
|---|---|
| `GET /api/admin/settings/labels` | The saved set, the history, the rules, the roll each station last used |
| `PUT /api/admin/settings/labels`, `…/labels/<type>` | Save one or several labels; `null` puts one back |
| `POST /api/admin/labels/restore`, `GET …/labels/export`, `POST …/labels/import`, `POST …/labels/sample` | History, files, a sample print |
| `PUT /api/admin/settings/printRules` | The rules |
| `GET /api/admin/config?labels=<id>` | What a station reads |
| `GET /api/admin/printers`, `PUT …/settings/printers`, `POST …/printers/test` | The printers |

A save on top of someone else's newer save is refused (409).

## 7. Rules for the code

1. **A new label** needs a type in `LABEL_TYPES` and `LABEL_OPTIONS`, a mark, a sample in `labelsamples.js`, its moment in `WHEN` (`labelpreview.js`), a print rule if it prints by itself, and a place in `packlabels-fuzz.test.js`. If the floor or the customer depends on it, put it in `ALWAYS_ON` and lock its event.
2. **A new print button** needs `data-click-only`. If Finish order must not print the same thing again, record it in `printed`.
3. On the station, count labels with `printJobSafe`, never `printJob`: a broken set then falls back to the app's own labels, as the hub does, and the two counts agree.
4. A setting is read with a default that prints what printed before. With nothing saved, a label must come out byte for byte the same.
5. A saved set keeps its id. Orders point at it (`labelsVersion`).
6. `labelSig` leaves out what does not change the paper (the type, the order's totals). If you add a field to a label, decide whether it belongs in there: if not, every open order prints its boxes again after an update.
7. The files the hub runs (`labels.js`, `packlabels.js`, `printjobs.js`, `labeltypes.js`, `printrules.js`, `rolls.js` and the label check) never import `config.js`. The server picks up a change to them only when it is started again.
8. Mock up for 2 × 3 in, and show a picture (today beside the change) before building.

## 8. Files

| File | What it does |
|---|---|
| `src/lib/printjobs.js` | Everything an order can print, as label objects, from the order on the station or from the hub's record (`packFromRecord`) |
| `src/lib/labels.js` | The engine: `printJob`, flag ticket, spot labels, line lists, `listChunks`, measuring text |
| `src/lib/packlabels.js` | Packing list, outside labels, sign-off, the corner marks |
| `src/lib/shipfaces.js` | A whole shipment's outside labels and the list of where each box is |
| `src/lib/shipwith.js` | STILL TO COME (`shipWaitJobs`); numbering of older orders |
| `src/lib/labeltypes.js` | The types, the options of each, and the readers the layouts use |
| `src/lib/printrules.js` | The events and the rules |
| `src/lib/rolls.js` | The rolls |
| `src/lib/labelcheck.js`, `labelsamples.js`, `zplfields.js` | The check before a save |
| `src/lib/labelpreview.js`, `zplparse.js`, `zplpreview.js` | The pictures in the Labels tab |
| `src/lib/a4.js` | The Letter pages |
| `src/lib/hub.js` | `printLabels`, the open order's label set and rules, the rolls |
| `hub-plugin.js` | `/api/hub/print`, the choice of queue |
| `admin-plugin.js`, `src/lib/adminstore.js` | Sets, rules and printers, saved |
| `src/admin/LabelsEditor.jsx`, `src/admin/PrintRulesEditor.jsx` | The Labels tab |
| `tools/print-raw.ps1`, `tools/printer-check.ps1`, `tools/clear-print-queue.ps1` | Send, check, clear |

## 9. Tests

None of these print or call the model.

| Test | What it guards |
|---|---|
| `labels-golden-2x3`, `packlabels` | The exact ZPL of today's labels. A failure means a label has changed. `WRITE_FIXTURES=1` rewrites the files; do that only on purpose |
| `labels`, and `labels-tall` with `fixtures/labels-2x1.json` | The older layouts, unchanged |
| `labels-fit-2x3`, `label-marks`, `lists-1130` | Every label fits, one mark in the right corner, the list look |
| `packlist-grid`, `packlabels-fuzz` | The packing list's grid; 300 random orders checked field by field (`FUZZ_ORDERS=2000` for more) |
| `printjobs`, `shipfaces`, `shipment-print`, `damaged` | What each job holds |
| `printrules`, `labels-printrules`, `print-rules-editor` | The rules, their route, their tab |
| `labeltypes`, `labels-config`, `labels-config-fit`, `labels-honour`, `labels-audit` | The options: each one works, each one fits, none can switch off a label the floor needs |
| `labels-store`, `labels-admin`, `labels-station`, `labels-editor`, `labelpreview`, `zplpreview` | Saving, the routes, an order keeping its set, the tab, the pictures |
| `hub-plugin`, `print-problem`, `label-rolls` | The choice of queue, the words for a failed print, the rolls |
| `app-smoke`, `box-auto-print`, `board-print`, `a4-print` | The screens |

**To look at a label without printing,** use the Labels tab.

**Before you try packing on a development server, check that it does not print.** Box done prints real labels. The `jersey-qc-test` and `jersey-qc-labels` entries in `.claude/launch.json` run `vite.config.diag.js`, which has **no print guard**: it prints to whatever `JERSEY_PRINTER` names. The development server (`server/index.js --stage development`) prints only with `JQC_STAGE_PRINT=1`.

## 10. Open items

- **"Box N of Y" prints while garments are missing** (section 2). Wanted: only when the order is complete, or when the supervisor ships short. Not built.
- **Words on screen that say something else:** the Packing strip, the done screen and the Labels tab's "when it prints" still describe the older moments for the outside labels, the sign-off and the DAMAGED box label.
- **Shipping short leaves no record in a shipment.** The record of what went (`printed.shipped`) is written when a box's labels print at Finish order. In a shipment Finish order usually has no box labels to print, so nothing is written, and the hub never hears of it. Found by reading the code; not tried.
- **Is the sign-off ticket still wanted?** It prints only on request. Nobody has decided whether to take it out.
- The reasons on NOT IN BOX and MISSING are swapped by their words, not by an id, when a set changes them.
- Copies repeat within one print request (100 labels), not over a job split in several.

## 11. Decisions

| Date | Decision | By |
|---|---|---|
| 17 Nov 2026 | The flag ticket: garment left, damage right, order number big, no time. Two tickets a flag | the owner; the manager |
| 19 Nov 2026 | The DAMAGED box label does not print by itself: it is the same box all day | the owner |
| 25 Nov 2026 | The packing list as a table; the outside label as a pair, after paper samples | the owner |
| 26 Nov 2026 | "we'll be using 2 by 3 rolls for everything" | the owner |
| 30 Nov 2026 | "change all the labels to sideways, except the ones that need to be portrait"; the packing list upright since 1 Dec | the co-op |
| 2 Dec 2026 | The two rules of section 2; the marks | the owner |
| 3 Dec 2026 | Packing list at Box done; labels can be changed in the admin panel; a team's line on the packing list has no black band | the co-op; the owner |
| 4 Dec 2026 | X/Y tiles and "10 of 20 pcs" | the manager |
| 9 Dec 2026 | "finish order assumes the order is done and everything is good": it asks nothing. The list question is at Finish later | the owner |
| 14 Dec 2026 | No sign-off ticket at Finish; every order number on a shared box the same size; Finish later prints the MISSING list only | Arshil |
| 15 Dec 2026 | Outside labels twice: "Box N" at Box done, "Box N of Y" at the end | Arshil |
| 16 Dec 2026 | "Box N of Y" once, when the shipment is complete | Arshil |
| 23 Dec 2026 | Both outside sets are stuck on. "Box N of Y" only at 100%, or when the supervisor ships short | Arshil |

## When you change it

Update this guide, [PACKING.md](PACKING.md) if a packing step changes, [OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md), `CHANGELOG.md` with its Help line, and the Help topics (`boxlabels`, `print`, `printer`, `flagged`, `finish`, `boxdone`, `board-print`, `change-label`). Print a paper sample before a changed label is promoted.
