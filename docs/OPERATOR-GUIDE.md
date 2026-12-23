# Operator and Supervisor Guide

This guide is for the people who **train** operators and supervisors on the Jersey QC app. Part 1 is the station, in the order you teach it. Part 2 is the supervisor board. An operator who is stuck does not need this guide: the same steps are in the app, under **❓ Help**.

The app is a first prototype in UAT, with one station. The aim is to have every order go through it.

A few words used throughout:

| Word | Meaning |
|---|---|
| **Roster** | The list of every garment in the order: name, number, team, size |
| **Push button** | The one big button at the station. It scans a garment when no result screen is open, and presses the highlighted button when one is. |
| **Spot** | The place on the table where the garments of one team (or one size) wait until they go in a box |
| **Box** | A packing box. You start one when you are ready to pack, and it gets the next number: Box 1, Box 2, Box 3 … |
| **Flag** | Marking a garment as faulty, so it goes to the supervisor and not in a team's box |
| **Shipment** | Orders that ship together. They share their boxes and one run of box numbers. An order that ships alone is a shipment of one |

The station has the push button and a mouse, and keys come up on the screen whenever something must be typed. The keyboard is kept aside for emergencies: Enter does what the push button does, and **⚙ Settings** lists the other keys.

### Contents

[Part 1: at the station](#part-1-at-the-station) · [Not used yet in UAT](#not-used-yet-in-uat) · [Part 2: the supervisor board](#part-2-the-supervisor-board)

### Help on the screen

Teach this first.

1. Tap **❓ Help** in the header (beside ⚙). Every result screen and dialog also has a **? Help** chip in its top right corner, which opens Help on that screen only. **Show all help** at the foot of the list shows the rest.
2. Tap a topic on the left, or type a word at the top (printer, yellow, missing …).
3. **✕ Close** goes back to exactly where you were. While Help is open the push button does nothing: nothing is scanned, ticked or confirmed behind it.

### Call the supervisor

1. At the foot of any Help topic, press **🙋 Call the supervisor**. The board shows "Station N needs help" and plays a sound.
2. A red **🙋 Supervisor called** pill shows at the top of your screen. It turns green, **🙋 Supervisor is coming**, when the supervisor answers.
3. Stay with the garment. Sorted it yourself? Open Help and press **Sorted it myself — cancel the call**.

When the pill says **Board offline**, or every scan fails, the call cannot get through: go and tell the supervisor.

---

## Part 1: at the station

### Sign in

1. The station PC opens the sign-in screen by itself.
2. Pick your **role**:
   - **Inspector**: checks every garment and packs it.
   - **Sorter**: sorts only. No inspection checklist and no damage photos, and only three flags: No size tag, Duplicate, Not on the roster.
   - **Packer**: packs orders that need no inspection. Not used yet (see [The Packer](#the-packer)).
   - **Supervisor**: opens the board (Part 2). **Admin** is for the developers.
3. Pick the **station** you are at. A station in red is in use on another PC.
4. Pick **your name**. Not on the list? Pick **Other** and type it.
5. Type **your own PIN** and press **Sign in**. A name with no PIN yet, or **Other**, uses the station's PIN. After ten wrong PINs in a row, this PC must wait a minute.

The station goes full screen. If it drops out (after choosing a file, for example), the next tap puts it back; the **⛶** button is the way out.

**Sign out** (top right) ends your shift. The order stays saved for the next person who signs in here.

**An order was still open here.** The screen asks "Resume order N?". Press **▶ Resume**. If the order was started by someone in another role, it says "Order N is a sorting order" (or "an inspection order"): press **⏸ Set it aside**. It goes to Unfinished orders for that role, and you start your own.

### Start an order

The normal way: **the supervisor sends the order** and you pick it up.

1. On **Set up the order**, tap **📥 Assigned orders**.
2. Take the top one, marked **▶ Next**: the supervisor put them in the order they are to be done. One marked "In progress on Station N" is already being worked.
3. Check what the supervisor chose (the table below), and the order notes if there are any.
4. Press **Start order →**.

**The order was not sent?** Type its **Order number**. When Paragon or the website knows it, a green box appears, **✓ Order N found**, with the customer, the due date (and RUSH), the sizes and the decoration. The customer, the garment, the STOP sign, how it is made and the website's roster fill in by themselves.

- A **⚠** line means that Paragon and the website do not agree, or that the order changed. Ask the supervisor.
- What you change by hand stays. A roster file, or the supervisor's roster, wins over the website's.

**Not found?** Tap **Roster file** and pick the CSV or Excel file.

**No roster at all** (socks, blanks)? Tap **✎ No roster - type qty for each size**. A table opens, like the order form:

1. On a row, tap the size range: **A** adult, **Y** youth or **L** ladies. For goalie sizes, use a row of their own and tap **G** too.
2. Tap a size's box and type how many on the keys below. **Next box** moves along the row.
3. Several teams? Type each one under **TEAM**, a row a team. The order is then sorted by team. Team, style and colour can stay empty.
4. A size with no column: **＋ 5XL**, or type it and **＋ Add column**. **OSFA** (one size fits all) needs no range.
5. Tap **✓ Use these sizes**.

**What is on the order screen:**

| Left: the order | |
|---|---|
| **Order number** | While you type, the keypad takes the right side; **Done** brings the garment choices back |
| **Customer** | Printed on the box's outside label. Empty prints the team's name |
| **Ships with** | The other orders of the shipment. Empty when it ships alone |
| **Boxes** | How the order is sorted: **By team**, **By size** or **Not sorted** |

| Right: the garment | |
|---|---|
| **Garment type** | ECHL, ECHL replica, Cut & Sew or Sublimated. It decides which faults the flag menu offers |
| **How it is made** | Cut & Sew, Knitted …, and how it is decorated (Tackle Twill, DTF, Pressed Logos …). It decides the checks. The **📄 Paragon order form (PDF)** button is not used yet |
| **STOP sign** | **🛑 Has a STOP sign** when the garments carry the red STOP patch |
| **Tacking** | **🧵 Has tacking** when there is stitching round the neck. The flag menu then has **Bad or missing tacking** |
| **Hand tag** | **🏷 Hand tag** when each garment gets one. Every garment then has a **Hand tag** tick |
| **Garment** | The outline you tap to show where the damage is |

A red line, "No check is set up for …", means the order cannot start. Tell the supervisor: an admin must add the check.

**Two things you may see on an order:**

- **Sort only — no inspection**: the supervisor sent it only to be sorted (a returned order, for example). Everyone works it by the Sorter's rules.
- **"The supervisor changed this order: …"**, a blue strip while you work: read it and carry on. It already counts. **✕** hides it.

### Set out the spots

The next screen is **Set out N teams** (or sizes, or "The whole order in one place"). No box is opened yet.

1. Press **🖨 Print team labels** (**Print size labels** on an order sorted by size). One label prints for each team or size, with how many garments it is for.
2. Stick each label on the table where that team's or size's garments will wait.
3. Put the **DAMAGED** box to the side.
4. Press **Teams ready — start scanning** (**Sizes ready — start scanning**).

**Team numbers.** On an order sorted by team, the team with the most garments is **Team 1**, the next **Team 2**, and so on. The number is on the labels and on every screen. A team called "Box 1" on the roster shows as Team 1, so nobody takes it for a packing box.

**Something wrong on the order form?** Press **← Back** on this screen, before the first scan. The form comes back as you filled it in.

**A label got lost?** Print it again from **🖨 Print**, or from **📦 Packing → 🖨 Print ▾ → Team labels**.

### Scan a garment

1. Press **Start camera** once, at the start of the order. (Picture the wrong way round? **↻** turns it a quarter turn a tap.)
2. Lay the garment flat under the camera, back up.
3. Press the **push button** (or **⚡ SCAN**).
4. Answer the screen that comes up: green, yellow or red.

**"No garment in view"** or **"No name or number in view"** is a short notice, not an error. Nothing is recorded: lay the garment flat and scan again.

Hands-free scanning (⚙ Settings → Camera) is off and is not used.

### The green screen: one garment fits

The number and name are on the left. On the right:

- On an order **sorted by team**, a big **TEAM** box: the team's name on the left and its number in a big coloured block on the right. Sort by the number. Under it, the **SIZE TAG** box. A **BOX 3** badge shows when a box is open for that team.
- On other orders, the **SIZE**, and the **BOX** when one is open for that size.

A goalie size reads **AG-XL** (youth **YG-M**, ladies **LG-M**).

1. Compare the number, name, team and size tag with the garment.
2. Look at what the screen asks for:
   - **Inspect fully**: tick each check (Decoration, Size tag, Fabric damage, Thread damage). Each press of the push button ticks the next one, or tap it.
   - **Quick look**: look at Decoration and Size tag, shown big. Usually there is nothing to tick.
3. When everything is ticked, press the push button once more (or tap **✓ Confirm**).
4. Put the garment on its team's (or size's) spot on the table. Even with a BOX on the screen, it counts as in that box only when you put it in on [Packing](#packing).

Something is wrong with it? Press **🚩 Flag**, never Confirm.

**When is it Inspect fully?** The first 5 garments of an order, then one full check after every 10 quick looks. After a flag, the check that goes with that fault must be ticked on the next 5 garments. After a flag for **Other** or **Wrong order form**, the next 5 are inspected fully. **🔍 Inspect fully +5** at the top adds 5 more.

**Checking · N** at the top: after you corrected the app, the next garments are read twice. This is normal.

**"Camera could not see the whole number — check it is #N"**, an amber line: read the number on the garment yourself before you confirm.

**STOP sign** (only on an order set up with one). When the camera saw the patch, it is ticked already. When it did not, the screen is dark yellow:

1. Look at the garment and tap the **STOP sign** tick.
2. Answer the question with the mouse: **✓ Yes** ticks it; **No** flags the garment; **← Back** leaves it.

### The yellow screen: pick the garment

The camera was not sure, or more than one garment fits. The number read is at the top, with a **?** when the camera doubted it.

1. Look at the garment's **size tag** and name.
2. Find the row with that size and name. What tells the rows apart is in amber.
3. Tap the row. (The push button takes the highlighted one.)
4. The green screen comes up for that garment: check it and confirm. Wrong row? **← Back to the list**.

Good to know:

- The size you passed last is at the top, so a bundle of one size is quick.
- When many garments carry the same name and number, the list shows at most 2 of each size. Take either one of the right size.
- A 6 and a 9 look alike upside down (so do 18 and 81, 66 and 99): both are listed. Check the size tag.
- Letters marked in amber show where the roster's name differs from the garment's ("roster has an extra E"). If it is that player, pick the row and tell the supervisor the roster is misspelt.
- A row with a **blue bar** is a garment coming back: **🔧 Back from repair**, or **✓ Was marked missing — found**. A garment you flagged on this order is taken by a tap only, never by the push button.

**The garment is not on the list:**

- A bad photo (a fold, a hand in the way)? **↻ Retry scan**.
- Otherwise **🚩 Flag**, then:
  - **No size tag**: the garment has none.
  - **Duplicate**: this garment has already passed once. Pick its size. When the order has no garment of that size, the app flags it as an extra (not on the roster) instead.
  - **Not on the roster**: it is not in this order. Pick its size (tick **Goalie garment** if it is one).

### The red screens

| The screen says | What to do |
|---|---|
| **NOT FOUND** or **COULD NOT READ** | Lay it flat and **↻ Retry scan**. Still red? Type it in with **⌨ By hand**, or **🚩 Flag** it (No size tag, Duplicate, Not on the roster) |
| **SCAN FAILED** | The reading service did not answer. Retry. If every scan fails, tell the supervisor |
| **ALREADY DONE** | This garment has passed before. **✓ Skip**: scanned twice by mistake. **🚩 Duplicate**: there really are two; it is flagged at once, with no size asked. Put it, with its ticket, in the DAMAGED box. **↻ Retry scan**: a bad read |

### Put a screen aside, and Retry

- **⏸ Put aside** (top left) closes a result screen without an answer, so you can look at the roster.
- **↻ Retry scan** takes the picture again. On a green it is a mouse click only.

After both, an amber strip on the camera picture says the garment is **NOT checked**. Tap the strip to bring the screen back, or scan the garment again. **Not confirmed, not in the box.**

### Type a garment by hand

1. Press **⌨ By hand** on the camera screen.
2. Type the number, and the name and team if you can. Save.
   - **One garment fits**: the green screen, as after a scan. Check it and confirm.
   - **Several fit**: pick from the list.
   - **"#88 is not on the roster — check the number"**: **← Back** to fix a typo. If the number is right, press **#88 — not on the roster**, then **🚩 Flag**.

### Not confirmed: read, but never passed or flagged

Every garment the camera reads is remembered until it is passed or flagged. When one is left open (Retry, Skip, a reload, a sign-out), an amber **Not confirmed · N** pill shows at the top. This is how you find a garment that went in a box without a confirm.

1. Tap the pill. Each card shows the photo, what was read, and **the box it would go in**.
2. Find the garment. Look in that box first.
3. Then:
   - **✓ Pass it**: it is fine. Tap again to be sure.
   - **🚩 Flag**: it has a fault.
   - **Not this order**: it does not belong here. Tap again to be sure.
   - **↻ Scanned again — clear it**: you scanned it again since.

These are taps only. A card goes by itself when the garment is passed or flagged later.

### The roster table

The table on the right lists every garment. It opens **by status, to do first**: still to scan, then missing, then flagged, then passed. (This is set in **Admin panel → Station defaults → Roster table order**; without it the table opens by size.)

- **Find a garment**: tap **Number or name** above the table and type. **Filters** narrows it by box, done or to do, size and team. **Show all** clears both.
- **Sort another way**: the menu above the table. **Last scanned** puts the newest scan on top.
- **Mark a garment missing**: open its row's **Mark** menu → **Missing**. If the garment was read before, the screen asks "Wait — is #51 really missing?" and says where it may be. **Look at the card** shows it; **Mark missing anyway** marks it.
- **It turned up**: scan it, or Mark → **✓ Found — pass it**.
- **Passed by mistake**: Mark → **Un-check**, and it goes back to be scanned. For the last garment, **↶ Undo** on the **Last passed** line does the same.

### Flag a garment

1. On the green screen, press **🚩 Flag**. For a garment that already passed: **🚩 Flag it** on the **Last passed** line, **🕘 History** → **🚩 Flag it**, or its row's Mark menu → **🚩 Flag / damage**.
2. Pick the **category**, then the **fault**. Wrong category? **← Back**.
3. For a fault you can point to, the app asks **where the damage is** (below).
4. The **FLAGGED** screen comes up and **two flag tickets** print:
   - stick the **first** on the garment;
   - stick the **second** on the **back of the order form**, for the supervisor to check off.
5. Put the garment in the **DAMAGED** box.
6. A photo is optional: set the damage in the live picture and press **📷 Take photo**, or press **✓ Continue without a photo**. When the screen shows no live picture, press **✓ Continue**.

| Category | Faults |
|---|---|
| **Decoration** | Missing name · Missing number · Names and numbers mismatch · Missing logo · Wrong logo · Bad placing or spacing · Bad artwork · Other decoration. Stitched orders also: Wrong thread · Bad pressing · Missing stitching · Twill peeling. Sublimated orders also: Bad sublimation · Color mismatch |
| **Size tag** | Wrong label · Missing label |
| **Fabric damage** | Spill or dirty · Marker or pen on garment · Holes in garment |
| **Thread damage** | Missing neck top stitch · Missing stitching, bottom hem · Missing stitching, sleeve hem · Bad or missing tacking (only on an order with tacking) · Missing operation · Missing tape · Bad stitching · Loose thread · Other sewing |
| **General** | Wrong order form · Other |

This list may still change. An admin can also rename, move or take off faults, so your station may show other words.

**Where is the damage.** The garment is drawn from the FRONT and the BACK.

1. Tap where the damage is. A red numbered spot appears. Left and right are as you look at that side on the table.
2. Mark up to 5 spots. Wrong place? Tap the spot, or **↶ Undo last mark**.
3. Press **✓ Done · N marked**. Can't point to it? **Skip — no mark**: it is still flagged.

Tapped the wrong fault? **← Back**: nothing is flagged until Done or Skip. With nothing marked, the push button presses Skip.

**Faults you fix at the station.** Spill or dirty and Marker or pen on garment open **CLEAN IT NOW**; Loose thread opens **CUT IT NOW**.

- It worked: **✓ It is clean now** / **✓ It is cut now**. No ticket, no DAMAGED box; the garment carries on. The reports still count it.
- It did not: **🚩 It will not come out** / **🚩 It needs the stitcher**. It is flagged like any other fault.

**The DAMAGED box** stands to the side at every station. It is the same box all day. Its label: **🖨 Print → Damaged box → Its label**.

**Wrong size picked** on a Duplicate or Not on the roster flag? **← Back · wrong size**, throw away the tickets that printed, and pick again.

### The count screen: garments with no name or number

Socks and blanks cannot be read by the camera: they are inspected and **counted**. An order with no names or numbers opens the count screen by itself. On other orders, **✋ Count garments · N** beside Start camera opens it.

1. Tap the size you are working on at the top (or turn the mouse wheel).
2. Look at the big boxes: **Working on** is the size, the count is on the right (**7 / 24**), and under it is what to check. On an order sorted by team, the left box says **THIS ONE GOES TO · TEAM 1 · STORMS**: put the garment on that team's spot.
3. Inspect the garment in your hand. On Inspect fully, tick each check.
4. Press the push button (or **✓ Pass**). One garment a press.
5. Watch for the **green flash**, **✓ PASSED · A-L · 7 of 24**. No flash means nothing passed.

After a pass, the push button waits a few seconds before it passes again (**⏳ Next pass in 4 s**), so a double press passes one garment. The checks can be ticked straight away.

| You need to | Press |
|---|---|
| Take back the last pass | **↶ Undo** beside the count |
| Flag a fault | **🚩 Flag → Damaged**, then the fault |
| Flag one more of this size than the order has | **🚩 Flag → Duplicate** |
| Flag a size the order does not have | **🚩 Flag → Extra**, then its size |
| Say a garment is not there | **❓ Missing → Mark one missing**. It turned up? **↶ Found one** |
| See the order's list or use the camera | **📷 Camera** |

A finished size stays on the screen: tap the next size yourself. On these orders the other screens say "to count" where they usually say "to scan".

### Packing

Tap **📦 Packing / Summary** (bottom left). The push button does nothing on this screen: use the mouse. **Close** goes back to scanning; you can pack at any time, not only at the end.

The strip at the top says what to do **now**, with the button for it. Under it are three lanes, left to right as a garment moves:

- **On the table**: passed, in no box yet.
- **Open**: the boxes being filled.
- **Closed**: the finished boxes, and the DAMAGED box under them.

**A box holds only what you put in it.** A garment that passes later waits on the table until you put it in.

#### Start a box

1. Take a box off the shelf. Tap **▶ Start a box for Team 1** on a card, or **▶ Start Box N** / **▶ Start packing**.
2. **What size box did you take?** Bag, Small box, Medium box or Large box: the one you really took.
3. **What goes in it?** Tap a team or a size: all of it that is on the table goes in. Only a part? **▸ Pick sizes** (or **▸ Pick teams**). Any mix can go in one box.
4. Tap **▶ Start the box · …**. It gets the next number. Nothing prints for it until Box done, so keep track of which box it is.

Each tile also says how many garments are **🚩 flagged** or **❓ missing**, so you know what the box will be short of.

#### Fill an open box

- **＋ Put in**: pick the team or size, type how many (or **All**), and press **Put 5 in**. The screen names which ones: take those. A tap on a name swaps it. The window stays open for the next team; **✓ Done** closes it.
- **− Take out**: the same, back to the table. It takes the last ones put in first.
- **↶ Undo** takes back the last move.
- **▸ Sizes** / **▸ Teams** shows what is in the box as a table; **▼ Jerseys** lists it garment by garment.
- **Medium box ▾**: took another size? Change it here.
- **The bar** shows how full the box is: green, amber from 75%, red when it is full. It never closes the box by itself.
- **⚖ Weigh** weighs the box as it is now. Over the limit (45 lb unless it was changed), it says about how many to take out.
- **✕ Remove this empty box**: started one by mistake and nothing is in it.

**A flagged garment never goes in a box by itself.** To ship it all the same, tap **Put it in anyway** on its card. The ticket stays on it, and the packing list says so.

**Extras and duplicates** have their own card on the table. They can be put in a box by hand; the packing list then names them. On an order with no roster, **Use in place of a damaged one** lets a good duplicate take a damaged garment's place.

#### Box done

1. Tap **Box done** on the box.
2. **What went in Box 3?** Everything is ticked. Tap a tile to leave that team or size out; **▸ Pick sizes** and **Pick jerseys** leave out a part. What you leave out stays on the table. Press **Next: the weight →**.
3. Put the box on the scale, type its **weight** in pounds, and press **Close the box**. Can't weigh it? **No scale right now**: the weight is left blank on the label, to write in.
4. **How full is it?** is optional: Room left, About right or Too full. It teaches the app what a box holds.
5. Take the labels off the printer:
   - the **packing list** goes **inside** the box; then tape it;
   - the two **outside labels** ("Box 3") go on the **outside**;
   - a **NOT IN BOX** list, when one prints, goes with the **order form**, never in the box.

If the weight step shows how many garments the weight stands for and the line is amber, count the box. **✎ Type the count** keeps your number.

#### After a box is closed

- **🖨 Print again** on the closed box prints its packing list again. Its outside labels are under **🖨 Print**.
- **"⚠ Sealed with #12 ROSS: open it and take it out"** (red): a garment in it was un-checked or flagged after the box was closed. Take it out and tap **I took it out**. Then print the list again.
- **A garment is back from repair and its box is closed**: its card says **Put it in Box 3**. Open that box, put the garment in, and swap in the new packing list that prints.

#### Boxes shared by a shipment

This section is for orders that ship together. The **🚚 Shipment** line on Packing shows every order and where it is, for example "✓ 278436 finished · ● 278460 here · ○ 278468 not started". The middle lane is then **Open in the shipment**: every open box of the shipment, whoever started it.

Any order of the shipment can go in any of its boxes. New boxes take the shipment's next number, so two stations never both make Box 4.

| The box says | What you can do |
|---|---|
| **● Here** | It is yours to fill. **⤴ Let it go** leaves it open for the others |
| **At Station 2** | **＋ Put in here** adds your garments; it stays at Station 2 |
| **Let go · nobody has it** | **✋ Take it over** makes it yours |

**Box done** works from any station. The station that presses it weighs the box and prints its packing list, with every order's garments on it.

**Add or take off an order**: **✎ Change** on the Shipment line (**✎ Add a ships-with order** when there is none).

**The other order was packed by hand.** The supervisor types it in on the board. A box it left open shows here as **Let go**: take it over and fill it. If a blue strip asks "Order N left a box open for this order", answer **Take it as a box of this order** or **Not for this order**; Finish order waits for the answer.

**Pack the other order here too.** An order of the shipment that nobody started has a button, **📦 Pack order 278468**:

1. Tap it. Check where its garments come from, or **✎ Type the sizes**. Press **▶ Next**.
2. **Is order 278468 packed yet?**
   - **✓ Yes: say what went in each box**: type each box and save. Did some go in a box that is already open? Use **＋ Into Box N**. You are back on your own order.
   - **Not yet: pack it here**: your order is put aside and this one opens on Packing. When it is finished or put aside, your order opens again by itself.

#### The Summary tab

**📋 Summary** lists every garment that passed, with its box, and every garment in no box: flagged (with the reason), marked missing, not scanned. Extras and duplicates come last.

**🖨 Print ▾ → 🖨 Print open items** prints what the order still waits for: the MISSING, DAMAGED and EXTRAS & DUPLICATES lists. They go with the order form, never in a box.

### What prints, and when

Every label has a letter in its top-right corner: **I** goes **inside** the box, **O** on the **outside**, **AK** stays **with us**.

| When | What prints | Where it goes |
|---|---|---|
| You press Print team labels (set out the spots) | One team or size label each | On the table |
| A garment is flagged | Two flag tickets | One on the garment, one on the back of the order form |
| **Box done** | The packing list | Inside the box |
| | Two outside labels, **Box N** | Outside the box |
| | A NOT IN BOX list, on a team's or size's last box when it lacks garments | Order form |
| A repaired garment is put in a closed box | That box's new packing list | Inside the box, in place of the old one |
| **Finish order**, garments still out | The MISSING, DAMAGED and EXTRAS & DUPLICATES lists that have anything on them | Order form |
| **Finish order**, all passed and boxed | EXTRAS & DUPLICATES, when some are open. The MISSING list, when the order ships short. A packing list only for a box that changed since Box done | Order form; the packing list inside the box |
| **Finish order**, the order ships with others | A STILL TO COME list, when the other orders still owe something | Order form |
| **Every order of the shipment is finished and every box is closed** (an order alone too) | Every box's outside labels, **Box N of Y**, and with two orders or more a SHIPMENT list of where each box is | Over the "Box N" labels; order form |
| **Finish later**, if you say print | The MISSING list | Order form |
| Only when you ask (**🖨 Print**) | The sign-off ticket, the DAMAGED box's label, anything again | |

**The rule for Box N of Y:** it should print only when every garment has passed, or when the supervisor decides to ship short, which is rare. **The app does not hold it back yet.** Today it prints as soon as every order of the shipment is finished and every box is closed, even with garments still out. So: when garments are still out, use **⏸ Finish later**, not Finish order.

Nothing prints twice because of the order you press the buttons in. The lists that go with the order form name what is missing or damaged: never put one in a box.

### Finish the order

After the last scan, a screen counts what is still open: Damaged, Duplicate, Not on roster, No size tag, Missing.

**Is anything still out for repair, missing or not scanned? Use [Finish later](#finish-later-and-unfinished-orders).** Finish order is for an order that is done.

1. On Packing, check that nothing is left **On the table** and that every box is closed.
2. Tap **🏁 Finish order** in the header and read the screen:
   - "Before order N is finished": garments were read and never passed or flagged. **Check them**.
   - **⚠ Still on the table, in no box**: **📦 Pack them first**.
   - **⚠ Before the boxes are sealed**: garments that are in no box. Look for them.
   - A box to close: press **Box done** beside it (**Take it away** for an empty one). **✓ Finish order** waits for it.
   - Another order of the shipment is still to come: the open boxes stay open for it. Nothing to do.
   - The other orders are packed but nobody finished them: **✓ … packed: finish them too**.
3. Tap **✓ Finish order**. This is always a tap: the push button never finishes an order.
4. **🚚 Shipment complete** comes up when this order was the last one, also for an order that ships alone. Every box's **Box N of Y** labels print, and the card lists where each box is. Stick them over the "Box N" labels and tap **OK**. The printer stopped? **🖨 Print them again**.
5. The done screen stays up:

| It says | It means | Do this |
|---|---|---|
| **Order N is done** | Everything passed and is in a box | **New order →** |
| **Order N ships short** | The supervisor let it go without some garments. The MISSING list names what follows | **New order →**, or **⏸ Finish later** first when something comes back later |
| **Order N is waiting** | Garments are still out | **⏸ Finish later** |

Also on this screen: **🖨 Print the lists again** (the lists, not the outside labels), **🖨 Print the rest** (after a printer error), **🖨 Print outside labels** (a shipment of several orders, once every box is closed), **📦 Packing**, **🖨 Print something else**, and **← Back to this order**.

**New order on an order that is waiting takes a second tap**: "Tap again: new order, this one's outside labels never print". Stop there and use **⏸ Finish later**.

If the server does not answer on New order, the order stays. Tell the supervisor. Press **Start a new order anyway** only when they say the order is safe.

### Finish later, and unfinished orders

1. Tap **⏸ Finish later** in the header (or at the bottom of Packing).
2. Read what is still out. If garments are not confirmed, **Check them**.
3. Tap **🖨 Print the missing list and finish later** (the list goes with the order form) or **⏸ Finish later, no print**. For the DAMAGED and EXTRAS lists too, first use **Packing → 🖨 Print ▾ → Print open items**.

The whole order is saved on the server and the station is free. Open boxes are let go: whoever picks the order up takes them over again.

**Pick it up again, at any station:**

1. On the order screen, tap **⏸ Unfinished orders · N** and tap the order.
2. Scan each garment that came back. The green screen says **🔧 Back from repair — check it is fixed** or **✓ Found — it was marked missing**. Check it and confirm.
3. **🔧 Still out · N** (bottom left) lists what the order still waits for. **✓ It's back — pass it** passes one the camera cannot read; the app then asks which box it goes in.
4. Put the garments in a box, press **Box done**, and then **🏁 Finish order**.

**"No box started … the shipment is complete"**: the order was finished before, and its Box N of Y labels have printed. The app gives it no new box after that. Use **Put it in Box N** on the garment's card to add it to a closed box, or call the supervisor.

A garment that will never come back is for the supervisor: see [ship short](#unfinished-orders-and-ship-short).

### The Print menu

**🖨 Print** (in the header, on the order screen and on the done screen) prints any label again. It always prints on this station's printer, and asks first above 30 labels. A print button answers a click only.

- **Team labels** (or **Size labels**): all, or one.
- **The whole order → Packing lists**: every box's packing list and its outside labels.
- **One box**: **Packing list** or **Outside label**.
- **🚚 The shipment**: every box of it. Its **Outside label** says Box N of Y once every box is closed.
- **Damaged box → Its label**, **Missing list**, **Order form → Sign-off ticket**, and the **flag tickets**.
- **Another order**: type the number of an order from the last 90 days.

### Other buttons and pills

| | |
|---|---|
| **🕘 History** | Every garment scanned in this order, newest first, with the team it went to |
| **⚠ Mis · Dup · Flag** | The missing, duplicate and flagged garments |
| **Pass**, **Not confirmed**, **Quick look** … | The pills in the row under the header |
| **⚙ Settings** | The station's setup. Change it only when the supervisor asks |

**Station idle**: after 5 minutes untouched, the screen dims (never while you are packing or finishing). Press the push button or tap, then **✓ Yes** to "Back at work?". If a garment was left on the screen, it is **not** passed: the app asks whether it is in the box.

### When something goes wrong

| What you see | What to do |
|---|---|
| **"No label printer for this station"**, or a printer error | Check that the printer is on, has labels and is not paused. Then **Reprint**, or **🖨 Print**. Still nothing: tell the supervisor. Scanning goes on without labels |
| **Board offline** | The supervisor's board cannot be reached. Keep working. If every scan fails too, the server is down: stop and tell the supervisor |
| **"The hub is not saving anything"** | Stop and tell the supervisor: IT must fix it (see [DEPLOY.md](DEPLOY.md)) |
| **⚠ NOT SAVING — tell the supervisor** | Do **not** reload or close the page. Tell the supervisor. **⏸ Finish later** puts the order on the server |
| **The page reloaded** | **▶ Resume** carries on. A garment that was on the screen is under Not confirmed. **Start a new order** throws the saved order away on this station (what was read and not confirmed goes to the board first): press it only when the supervisor says so |
| **You passed a garment you should not have** | **↶ Undo** or **🚩 Flag it** on the Last passed line. An older one: its row's Mark menu → **Un-check**. Take it out of its box |
| **A garment went in a box without a confirm** | **Not confirmed · N**: its card says which box to look in |
| **The camera shows nothing** | **■**, then **Start camera** again. Then check the cable, and the camera chosen in ⚙ Settings |

### Not used yet in UAT

#### The Packer

For an order with nothing to inspect: stock, blanks, garments inspected before. Nothing is scanned.

1. Sign in as **Packer**, with your name and the Packer's PIN. There is no station to pick.
2. Type the order number. The screen shows its shipment and its garments: from the board's roster, else the website, else Paragon. Nothing found, or not what came? **✎ Type the sizes**.
   - "Order N is on Station 1: pack it there": it is being worked.
   - "Order N was put aside": **⏸ Pick up N**.
3. **▶ Pack N**. Packing opens with every garment on the table.
4. Put a whole size in a box with one tap, **All 8 into Box 4** (a box at another station too), or part of it with **＋ Put in**. A new box: **▶ Start Box N**.
5. **Box done**, the weight, the labels: as at a station. A size that went in one box whole keeps its names on the packing list; a split size prints as "A-L ×8".
6. **🏁 Finish order**. The order is recorded as packed, not inspected.

#### The Stream Deck

A small box with 15 lit keys beside the station. **The keys change with the screen**, and each one does the same as a button on the screen. A dark key does nothing.

- **Scanning**: **SCAN**; on a green **TICK**, then **✓ OK**; on a yellow list **▲ ▼**, then **PICK**. **RETRY**, **FLAG**, **BY HAND**, **PHOTO**, **PUT ASIDE** and **BACK** are the buttons of the same name.
- **Counting**: a size key turns the screen to that size. **It does not pass a garment**: the push button does. **MORE** shows more sizes.
- **Typing**: the keys are the digits, and the bottom right key is the keypad's own button. In **By hand**, **TEAM** turns to the next team.
- **PRINT**: a menu. **Blue opens a list, green prints.** For a box: **BOX LABELS**, the box, then **OUTSIDE** or **INSIDE** (its packing list). The key says **✓ printed**.
- **BACK** goes back one step, and closes Packing, History and Print.
- Finish order and New order are never on it.

To set it up: plug it in, quit the Elgato app, then **⚙ Settings → Stream Deck → Connect**. **"Stream Deck not answering"**: check its cable and carry on with the screen.

---

## Part 2: the supervisor board

Sign in as **Supervisor** with the supervisor's PIN. The board has four tabs:

| Tab | For |
|---|---|
| **Floor** | What each station is doing now |
| **Orders** | Every order, and the planned ones |
| **Repairs** | Every garment out for repair |
| **Reports** | The Excel files |

In the header: **＋ Assign an order**, **❓ Help**, **👥 Operators**, **🖨 Print**, **⏸ Unfinished · N**, **⛶** (full screen) and **Sign out**. The logo goes back to Floor.

**"⚠ The hub stopped answering at …"**, a bar under the header: nothing on the board is live. Press **Try again**. If it stays, call IT.

### A station needs help

A red strip, "Station 2 needs help", shows on every tab, with a sound that repeats every minute.

1. Press **On my way**. The sound stops, and the station shows "Supervisor is coming".
2. Go there. When it is sorted, press **Done**.

This is the only sound the board makes.

### The Floor tab

Across the top: **Garments today**, **Stations live** and **Out for repair**. Under it, a tile for each station: the operator, the order, how many are done of how many, the pace, and one word for what it is doing (Scanning, Order done, Waiting for an order, No one signed in, Signed out, Not reporting, Needs help).

Tap a tile for the station's panel. It opens also when nobody is signed in there, so you can set up its queue before the day starts:

- the order's numbers, with **Open the order** and **See the flags**;
- **📊 Station summary**: every order the station worked on, today or on the days you pick;
- **Up next**: the orders waiting for it. Drag a row by **⠿**, or use **▲ ▼**, to change their order; the station takes them from the top. **↩** sends one back to the planned orders. An urgent order: put it at the top;
- **＋ From planned orders** and **＋ A new order**;
- **Today**: how long it worked and was idle;
- **Set the order number** while it is running an order. **Take off the board** shows when the station is signed out, silent or done.

### Assign an order

1. Press **＋ Assign an order** (or the button on a station's tile or panel, which picks that station for you).
2. Pick a row:
   - **🔎 Pull an order from Paragon and the website**: most orders;
   - **📂 Add an order by hand**: it is in neither;
   - **⏳ Orders waiting for a station**: the planned and the unfinished ones.
3. **The order**:
   - Type the **Order number**. A green box shows what was found, and the website's roster is used. Otherwise **📂 Upload roster** or **✎ Type sizes**.
   - Check the **Customer** and the **Notes for the station**.
   - **Ships with**: the other orders of the shipment. Green: in Jersey QC, or packed by hand. Blue: not sent to a station yet. Amber **no roster found**: a stock order; it can still go.
   - **Also in this order**: laces and the like, by item, length, colour and how many.
4. **The garment**: garment type, garment, STOP sign, tacking, hand tag, and how it is made.
5. **Send to**: any station, one station, or **📋 Plan it for later**.
   - **Boxes**: by team, by size or not sorted.
   - **First in line** shows when that station has orders waiting.
   - **No inspection (sort only)**: for a returned order.
   - **More options**: how many garments are inspected fully on this order.
6. Press the button at the bottom, **Send order N to …**.

A click beside the form does not close it; **Cancel**, **✕** or Esc does.

**✎ Type sizes** is the table the station has: a row a style and colour, tick **A**, **Y** or **L** (and **G** for goalie), then how many of each size. A team in the **TEAM** column sorts the order by team. The arrow keys move between the boxes. **✓ Use these sizes** puts them on the order.

**The orders under Ships with that are not in Jersey QC** each have a row: **📦 Type its Qnty** or **📂 Roster**. Then the form asks whether the order is packed yet. **✓ Yes**: type its boxes ([below](#an-order-packed-outside-jersey-qc)). **Not yet**: it goes to the planned orders, shipping with this one.

### Planned orders

Set orders up ahead, then hand them to the station. When it is quiet, plan every 2 or 3 days. In peak season, plan a week at a time. No station sees a planned order until you assign it.

1. **Orders → Planned → ＋ Plan an order**. Fill it in as above and pick its day. **Plan another** does the next.
2. When it is time, use the order's **Assign to** menu. For several, tick them (or a whole day), pick the station and press **Assign**. They join the station's queue in the order planned.

The list is by day: today first, a day gone by in red. Change a day in its date box. **✎ Edit** changes anything; **Remove** takes the order off.

### The Orders tab

Every order in one table. Search by number or customer; the chips show Waiting, Running, Done or Unfinished; the menu on the right picks the day (90 days are kept).

| The order is | You can |
|---|---|
| Waiting | **✎ Edit**, **↩ To planned**, **Remove** |
| Running | **Open**, **✎ Edit**, **⬇ Sheet** (Excel) |
| Done | **Open**, **⬇ Sheet** |
| Unfinished | **Manage** |

An open order has five tabs: **Summary**, **Roster**, **Problems** (each flag with its photos and marks), **Not confirmed** and **Log**.

Lines you may see:

- **Possible batch problem: Twill peeling ×3 (Navy)**: the same flag on three or more garments. Check the rest of that batch.
- **"278185's box is left open for 278186."**: the station of 278186 has not taken it yet.
- **"Box labels out of date"**: the shipment grew after the labels printed. **🖨 Print them again**.

**🚚 Shipment**, on the Summary tab, shows every order and box of the shipment. Two buttons come up when no station can do it:

- **Box N done here**: every order is finished and a box is still open.
- **🖨 Print every box's Box N of Y**: the shipment is complete and its labels have not printed. They print on the station chosen under the board's **🖨 Print**.

### Edit an order

Press **✎ Edit** beside the order, change it, and **Save changes**.

- **Not started**: everything can change.
- **Running**: only the order number, customer, ships with, notes, STOP sign, tacking, the inspection counts and sort only. The station is told within seconds.

**The garments of a running order cannot change.** Send a corrected order. An admin can release the old one (**Admin panel → Data**).

### An order packed outside Jersey QC

Some orders are still packed by hand and ship with an order done in the app. Typing them in keeps the shipment's box count right. Usually the hand-packed order is packed **first**. The aim is to do every order of a shipment in the app.

**Packed before the order in the app (the usual case):**

1. **Orders → 📦 Packed outside Jersey QC**. Or, while assigning the order in the app, **📦 Type its Qnty** on its row under Ships with.
2. Type its **Order number**. Paragon or the website fills in the customer and the sizes. "No roster found" is a stock order: type its sizes.
3. **Ships with**: the order done in the app.
4. A card a box: the **Team** and **Style** if any, and how many of each size. **＋ Add a box** for the next one.
5. Will the other order's garments go in one of these boxes too? Tick **Left open for …** on it. The station then finds it on Packing and takes it over.
6. Check the line under the boxes (packed, short, over) and press **Save order N**.
7. **🖨 Print its box labels**.

**Packed after it:** the same, but tap **＋ Into Box N** to add garments to a box that is still open.

Good to know:

- The boxes are numbered by the shipment, so they may not start at Box 1.
- **Several teams in one box**: Team → **All teams** or **Several teams…**; each team gets its own row.
- A size cannot go over what the order has. More of it goes under **＋ Extras**.
- To correct it, type the number again: its boxes come back. A box a station has taken shows **🔒** and cannot change here.
- To remove it, take off every box and save.
- Its labels later: **🖨 Box labels** on its row in the Orders tab.

Saved, it counts as a finished order under **Outside Jersey QC**, with its counts only: no scans, no flags.

### The Repairs tab

Every garment flagged and not back yet, from the last 90 days.

- The chips say where garments went and which are **Over 7 days**. The search takes an order, a number or a name.
- One line an order; tap it to see its garments. **📷** shows the photos (kept 14 days).
- A garment leaves the list by itself when it passes at a station, or when you settle it.
- **Close** is only for a garment that will never come back through a station: **Shipped short**, **Remade**, **Thrown out** or **Other**. It cannot be undone.

| Tag | Where it goes |
|---|---|
| **REMAKE** | Made again: holes, bad sublimation, color mismatch, bad artwork |
| **DECORATION** | A pink slip to decoration: the other Decoration faults, and the STOP sign |
| **STITCHER** | The Thread damage faults, wrong or missing label, no size tag |
| **CLEANING** | Dirt or marker that will not come out |
| **CHECK ORDER** | Not on the roster, Duplicate, Wrong order form |
| **SIGN OFF** | A garment that could not be read: sign it off |
| **DECIDE** | Other: your decision |
| **EXTRA** | A garment with no line on the roster |

### Unfinished orders and ship short

**⏸ Unfinished · N** lists every order put aside with Finish later: amber from 2 days, red from 5.

- **👁 View** opens the order.
- **→ Station 1** gives it to that station; tap again to take it back. **Free it** when a station left it open.
- **✓ Settle**: tick the garments still out, then:
  - **✓ Back and good**: they count as passed;
  - **📦 Ship short**: the order goes without them. **This is your decision, and rare: an order should be complete.**

**Shipping short, start to finish:** settle the garments that will not make it. The station then picks the order up, passes and packs the rest, and presses Finish order: "Order N ships short". The boxes' labels count only what ships, and the MISSING list names what follows.

When you settle **everything** that was still out, the order closes and no station can open it any more. Its labels then come from the board's **🖨 Print**.

Settling is refused while a station has the order open.

### Reports

Pick the day or the days on the right, then **⬇ Download**. Over a range, each file covers every day in it.

- **Day sheet**: the day at every station. Garments per hour, time per garment, flag rate, each operator, the defects by category, and every scan. Use it to see how the day went and who did what.
- **Damage report**: every flagged garment with its photos, the reason, where the damage was marked and what became of it. Use it with the repair department.
- **Not confirmed**: garments read and never passed or flagged.
- **Compare days**: day against day, operator against operator.

Photos are kept 14 days, so an older damage report has none.

### Print labels again

1. **🖨 Print** in the header. Type the order number and press **🔎 Find**, then tap the order.
2. **Labels print on**: pick the station whose printer to use.
3. Press what you need: everything the station can print, and also each box's NOT IN BOX list, the EXTRAS & DUPLICATES list and the DAMAGED list.

### Print on Letter paper

For the office printer.

1. Open the order (or find it with 🖨 Print) and press **🖨 Print on Letter**.
2. Tick the parts: **Order summary** (with lines for the operator and the supervisor to sign), **Missing list**, **DAMAGED list**, **Extras & duplicates**, and **Every garment by box** (long on a big order, so not ticked to begin with).
3. Press **🖨 Print** and pick the printer.

### Operators and their PINs

**👥 Operators** in the header holds the names offered at sign-in.

- **Add one**: type the name and **their PIN** (4 to 8 digits), then **＋ Add**.
- **Change a PIN**: type the new one in their PIN box. A PIN is never shown.
- **Rename**: change the name; the PIN stays. **✕** removes the name, **▲ ▼** moves it.
- Type the **Supervisor PIN** and press **Save**.

A name with no PIN yet signs in with the station's PIN until you set one.
