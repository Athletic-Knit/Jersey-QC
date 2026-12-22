# Operator and Supervisor Guide

How to use the Jersey QC Scanner, task by task. The first part is for the operator at a station; the second part is for the supervisor's board.

A few words used throughout:

- **Roster**: the list of every garment in the order (name, number, team, size).
- **Pedal**: the foot pedal at the station. It sends the Enter key. One press scans a garment when no screen is open, and picks the highlighted button when a screen is open.
- **Spot**: the place on the table where the garments of one team (or one size) wait until they go in a box. Each spot has a label with the team or size name.
- **Box**: a packing box. No box is opened when an order starts: you start a box on the Packing screen when you are ready to pack, and it gets the next number of the order (Box 1, Box 2, Box 3 …). One box can hold several teams or sizes, and a big team can fill several boxes. (An order started before 30 November 2026 keeps its old box names, such as `5.2`.)
- **Flag**: marking a garment as faulty so it goes to the supervisor instead of into a box.

Every screen shows the Athletic Knit logo and "Jersey QC".

**Help on the screen.** Stuck? Tap **❓ Help** in the header (beside ⚙): what every screen means and what to do next, step by step, with a small drawing of the screen. Topics are listed down the left (On my screen now, How do I…, Something is wrong, What does this mean); tap one to read it. **Type a word** at the top (printer, yellow, missing…) to search, with the keys on the screen. Every result screen and every dialog (Packing, Print, Finish order, sign-in …) has a **? Help** chip in its top right corner: it opens Help on that screen's topics only ("Help · Packing"); **Show all help** at the foot of the list shows the rest. **✕ Close** or Esc goes back to exactly where you were. While Help is open the pedal does nothing: nothing is scanned, ticked or confirmed behind it. The supervisor board has its own **❓ Help** with the board's topics. Topics changed in the last two weeks are at the top under **What's new**.

**Call the supervisor.** Still stuck after reading Help? At the foot of every Help topic, press **🙋 Call the supervisor**. The supervisor's board shows a red strip, "Station N needs help", with the screen you were on, and plays a sound (again every minute until someone answers). Your header shows a red **🙋 Supervisor called · N min** pill; it turns green, **🙋 Supervisor is coming**, when the supervisor taps On my way, and goes away when they tap Done. Stay with the garment. If you sort it out yourself, open Help and press **Sorted it myself — cancel the call**. When the board is offline or every scan fails, the call cannot reach the board: go and tell the supervisor.

---

## Part 1: at the station

### What changed on 18 Dec 2026 (UAT of order 274167)

- **Team numbers**: on an order sorted by team, the team with the most garments is **Team 1**, the next Team 2, and so on. The green screen's TEAM box says **TEAM 1** over the team; the roster table, the yellow list and the set-out screen read **1 · Storms**; **Last passed** and **🕘 History** name the team each garment went to (**Team 1 · Storms**).
- **A team called "Box 1"** on the roster shows and prints as **Team 1**, so it is never taken for a packing box.
- **Team and size labels** on the table: the team's number above the name (**TEAM 1**) and how many garments it is for (**40 pcs**, small, bottom right). The packing list and the outside labels go to the customer and do not carry the team numbers (a "Box 1" team reads "Team 1" there too).
- **A roster file with Number and Name columns but nothing in them** (an order of blank garments sorted by team) now loads; before it said "No valid rows found".
- **The roster table's sort** has **Last scanned**: the newest scan on top, then the one before; **⇅ Newest first / Oldest first** turns it round; garments not scanned yet are at the bottom.
- **Typing an order with no roster at the station** (22 Dec 2026): **✎ No roster - type qty for each size** opens the same table as the supervisor's **Type sizes**. On a row, tap the size range (**A**, **Y** or **L**, and **G** too for goalie), tap a size's box and type how many on the keys below; **Next box** moves along. Several teams: type each under **TEAM**, a row a team, and the order is sorted by team. Then **✓ Use these sizes**. Sizes from Paragon with no box in the table (M-25") are listed under it and stay in the order.
- **An order with no roster, sorted by team** (socks for several teams): the count screen has one tab a size. The big box on the left says **THIS ONE GOES TO · TEAM 1 · STORMS · needs 5 more A-M**: put the garment you pass on that team's spot. When a team has all of that size the box turns to the next team, in another colour. The size you are working on is on the left of the count row, the count on the right; **✓ Pass A-M → Team 1 · Storms**. The supervisor types such an order on the board with the new **Team** column of **✎ Type sizes** (Boxes then turns to by team), or sends a file with Team, Size and Qty columns.

### What changed on 15 Dec 2026 (UAT)

- **Set up the order**: **Hand tag**: tap **🏷 Hand tag** when each garment gets one; every green screen then has a **Hand tag** tick, on a quick look too: tick it once the tag is on. **Pressed Logos** is a new way to decorate under how it is made.
- **Where is the damage**: up to **5** spots (an admin can change the number).
- **Box done** prints the box's packing list **and** its outside labels (**Box 3**); **Finish order** prints every box's outside labels again (**Box 3 of 5**), also when the order is not complete.
- The **idle screen** waits 5 minutes, and never comes up while Packing, Still out, Finish order or another working screen is open.
- **Sign in with your own PIN**: the supervisor sets a PIN for each operator (board → 👥 Operators). Pick your name and type **your** PIN. A name with no PIN yet, or Other, still uses the station's PIN.
- **Full screen**: if the station drops out of full screen (after a print or choosing a file), the next tap puts it back. The ⛶ button is the way out.

### What changed on 14 Dec 2026 (UAT)

- **Set up the order**: Garment type has **Cut & Sew** (inspected as ECHL). **Tacking**: tap **🧵 Has tacking** when the garments have the stitching round the neck; the flag menu then has **Bad or missing tacking** under Thread damage.
- **Ships with**: an order that is in neither Paragon nor the website (a stock order) shows amber **no roster found** and can still be sent. Under Ships with, each order has a row with **📦 Type its Qnty** and **📂 Roster** (15 Dec 2026). **📦 Type its Qnty**: the same grid as **Type sizes** (a row a style and colour, its size range A, Y, L or G, how many of each size), then **✓ Use these sizes**. Or **📂 Roster**: pick its roster file. Either way the form asks **Is it boxed or packed yet?** **✓ Yes** and you say what went in each box (each size can only go up to the quantities); **Not yet** and it goes to the supervisor's planned orders, shipping with this one. On a running order, **📦 Packing → 🚚 Ships with → ✎ Change** (or **✎ Add a ships-with order**) adds or takes off a number.
- **Goalie sizes** read **AG-XL** (youth **YG-M**) on every screen and label.
- **Green screen**: no order notes (they are in the header) and no style. **Yellow list**: on an order sorted by size, no team or style on the rows; any row of that number and size will do.
- **Start a box** says, for each team and size, how many garments are **🚩 flagged** or **❓ missing**.
- **Finish order** prints the outside box labels (complete order), no sign-off ticket. **Finish later** prints only the MISSING list.
- A box shared by two orders: both order numbers print the same size on the outside label.
- **Supervisor board**: **👁 View** on an unfinished order; **📊 Station summary** in a station's panel; **👥 Operators** in the header to rename, add or remove the sign-in names (with the supervisor PIN).

### Sign in

1. Open the station (on the floor, the station PC opens it by itself in full screen).
2. Pick your **role**:
   - **Inspector**: checks every garment and packs it.
   - **Sorter**: sorts only. No inspection checklist, no damage photos. A sorter can only flag "No size tag", "Duplicate" and "Not on the roster".
   - **Packer** (16 Dec 2026): packs orders that need no inspection. See "The Packer" at the end of Part 1.
   - **Supervisor** opens the supervisor board (Part 2).
   - **Admin** is the developers' admin panel, not a floor role.
3. Pick the **station** you are at (Station 1, 2 or 3). A station already in use on another PC is shown in red with the name of the person using it.
4. Pick **your name** from the list. If your name is not there, pick **Other** and type it on the keys on the screen.
5. Type the **station's PIN** on the keypad and press **Sign in**. (Your supervisor gives you the PIN.)

The station goes full screen. **Sign out** (top right) ends your shift at this station. The order stays saved.

### Start an order

The "Set up the order" screen uses the whole width: the buttons for the order at the top, then two columns, **the order** on the left and **the garment** on the right, and **Start order →** across the bottom.

1. **On a server with the order lookup** (the testing server today): type the **Order number**. A green box appears under it within a second, "✓ Order N found in Paragon and on the website". It shows the customer, team, due date (and RUSH), the order type, Paragon's garments by size, the website's roster by size, and the decoration.
   - **Filled in for you:** the customer, the garment, the STOP sign and the roster ("Using the website's roster"). The order notes get the due date, the decoration and Paragon's notepad. When Paragon has nothing for the order, the website gives the customer, the due date and RUSH, the decoration and the colours ("Colours: Body Royal, Sleeves White"). A socks order with no roster gets its sizes and quantities from Paragon.
   - **Check it:** a ⚠ line in the box means Paragon and the website disagree (for example, a different number of garments), or that the order changed in Paragon after it started.
   - **Your changes win:** anything you change by hand stays, and a roster file or the supervisor's roster always wins over the website's.
   - **Not found:** "Order N is not in Paragon or on the website" means you load the roster file as before.
2. Otherwise, at the top, either:
   - tap **📥 Assigned orders** and pick an order the supervisor sent (they are listed in the order the supervisor wants them done: take the top one; it then shows in that button's place as a green line, "✓ Order N · …", with **Change** to pick another), or
   - in the left column, tap **Roster file** and pick a CSV or Excel file.

   (**⏸ Unfinished orders** beside it opens the orders put aside with Finish later: see "Finish later, and unfinished orders".)
3. Left column, the order:
   - **Order number**: usually filled in from the roster. Tap the box to type it. While you type, the keypad takes the place of the garment choices in the right column; **Done** brings them back. (The customer and Ships with boxes work the same way.)
   - **Customer**: printed on the box's outside label. Leave it empty to print the team name instead. The supervisor may have filled it in.
   - **Ships with**: if this order ships together with other orders, type their numbers (the comma goes in by itself after every six digits; **Next number** ends a shorter one). Each number shows as a chip: tap its **✕** to take it out. Leave it empty if it ships alone. One of them packed by hand or from stock: the **Packer** packs it (16 Dec 2026: the station's **📦 type its boxes** button is gone); one packed already is typed in on the board.
   - **Boxes, how the order is sorted**: **By team**, **By size**, or **Not sorted** (the whole order together). If the supervisor already chose, it says "set by the supervisor".
4. Right column, the garment:
   - The supervisor may set this order's **inspection counts** (Inspect fully first N, spot check every N, double-check after a mistake) when sending the roster; empty means the floor's.
   - **How it is made** (since 2 Dec 2026): tap **📄 Paragon order form (PDF)** and pick the order's PDF (printed from athleticknit.com). The app reads it and ticks:
     - **How it is made**: Cut & Sew or Knitted, from the style on the form (the 2026 catalogue: every style is Cut & Sew but the HS630 knitted sock);
     - **Decorated with**: the boxes ticked on the form (Tackle Twill, Sublimation, Embroidery, …) and DTF when the form has a DTF code (DTFFRONT);
     - **Comes from**: **Stock** when the form's Stock box is ticked.

     It also fills the order number (the 6-digit one) and the customer when they are empty, and picks the garment from the style. Tap any line to change it. What is ticked decides the checks on the green screen (see "The green screen"). A red line, "No check is set up for …", means an admin has not set a check for that way of making or decorating: the order cannot start until they do (admin panel, Floor rules → Construction and checks).
   - **Garment type**: ECHL, ECHL replica (stitched) or Sublimated (printed). This decides which flag reasons you are offered (the Sublimation area only on a sublimated order; Twill peeling and the other stitched-only faults only on a stitched one). Left unset, you are offered every reason except the Sublimation ones: those come only on an order set to Sublimated.
   - **STOP sign**: choose **🛑 Has a STOP sign** when the order's garments carry the red STOP patch. The camera then looks for it on every garment (see "The green screen").
   - **Garment**: what the order is. The kinds are in four rows: Hockey (Hockey jersey, Hockey pant shell, Hockey socks), Basketball (jersey, pants), Baseball (jersey, pants) and Apparel (Hoodie, Jacket, Long-sleeve shirt, Pants, Shorts, Garment bag). This is the outline you tap when you flag a garment to show where the damage is. **Hockey jersey** is chosen to begin with. When the roster file has a Style column, the app picks the garment from it by itself; change it if it is wrong. A garment whose style the app knows always gets its own outline (socks on a hockey order are drawn as socks).
5. Press **Start order →**.

An order the supervisor sent can only be open on one station at a time. If another station has it, it shows "In progress on Station N".

**Sort only — no inspection** (8 Dec 2026) beside an assigned order: the supervisor sent it only to be sorted (a returned order, for one). Whoever signs in works it the way a sorter does: no inspection checklist, no full inspections, no double-check, no damage photo, and only three flags (No size tag, Duplicate, Not on the roster). The header pill says **Sort only — no inspection**.

**The supervisor changed this order** (8 Dec 2026): a blue strip at the top says what the supervisor changed on the board while you work (the order number, the customer, ships with, the notes, the STOP sign, the inspection, sort only). It takes effect at once; carry on. **✕** hides the strip. The garments of a running order never change.

**Also in this order** lines (laces and the like) come as garments with no name and no number: count them on the count screen (**Blanks**) like socks, and box them by quantity. Their box list reads "24x Laces 84" White".

### Set out the spots

No box is opened when the order starts. The first screen, **Set out N teams** (**Set out N sizes** on an order sorted by size, **The whole order in one place** when it is not sorted), lists each team or size and how many of its garments are to go. Each one gets a **spot**: a place on the table where its garments wait until you put them in a box.

1. Press **🖨 Print team labels** (**Print size labels** on an order sorted by size). One label prints for each team or size: the team or size name big and the order number, with no box number. (They print by themselves only on a station whose Settings → Label printer has "Print the team labels by themselves when an order starts" ticked; the button then reads **Print them again**. They print by themselves once an order: **← Back** and starting the same order again do not print them a second time. **Print them again** always prints.)
2. Stick each label on the table where that team's (or size's) garments will wait.
3. Press **Teams ready — start scanning** (**Sizes ready — start scanning** on an order sorted by size).

Each row shows the team's name big (a long name in smaller letters), or the size (for example "A-M") on an order sorted by size: the same name as on its label. The screen also reminds you of the **DAMAGED** box (see "Flag a garment").

**Something wrong on the order form?** Press **← Back** (or Esc) on this screen, before you scan anything: the order is not started, and the order form comes back as you filled it in (the order number, the sorting, the roster file or the order the supervisor sent). Change what you need and press **Start order** again. Once a garment is scanned or marked, Back is gone.

If this order ships with another one that left a box open, that box shows on the screen with its number: "Already open: N from order X in it. Use that box, no new label." From then on this order ships with order X, even if nobody typed X in **Ships with** (9 Dec 2026): the 🚚 Ships with strip on the Packing screen names it, and the outside labels count its boxes ("Box 2 of 2", not "Box 1 of 1").

**A box from an order packed by hand** (10 Dec 2026): an order packed on paper, outside Jersey QC, can leave a box open for this order too (the supervisor types it in on the board: **📦 Packed outside Jersey QC**, with **Left open for …** ticked). It shows here like any box left open: "Already open: 14 from order 278185 in it". On the Packing screen its card says **Also in it from order 278185 (packed by hand)** with each style and its sizes ("7190-H A-M ×4 · A-L ×8"), and its packing list has a line for each of that order's styles ("7190-H · 278185 BY HAND") with how many of each size.

**A box that shows up after the order started** (10 Dec 2026): a blue strip says **"📦 Order 278185 left a box open for this order: Hawks, 20 pcs, packed by hand. Do this order's jerseys go into that same box?"** If they do, press **Take it as a box of this order**: it becomes one of this order's open boxes (with a free box number if this order already has that one), and a green line says which. **Not for this order** hides it at this station. **Finish order** waits for each such box: its dialog names it first, with **Take it** and **Not for this order**, and ✓ Finish order can't be pressed until it is answered.

A label lost or torn: **🖨 Team labels** (or **Size labels**) on the Packing screen opens this screen again for the teams or sizes that have no box yet, and the **🖨 Print** menu's **Team labels** section prints the label of any team, one with a box too.

### Scan a garment

1. Press **Start camera** once at the start of the order.
2. Lay the garment flat under the camera, back up.
3. Press the **pedal** (or the **⚡ SCAN** button).
4. The app reads the garment and shows a green, yellow or red screen (below).

**Turn the camera.** The **↻** button beside ■ turns the picture a quarter turn each tap. This PC keeps it; no need to go into Settings.

**Hands-free** is off unless you switch it on in **⚙ Settings** → Camera → **Hands-free**. When it is on, after the first garment you confirm, the app scans by itself: when you take one garment away and the next lies still under the camera, it scans. After each confirm it waits 3 seconds (Settings, "Wait after a confirm") so you can put the garment away. With it on, a **⏸ Pause scan** / **▶ Hands-free** button beside SCAN pauses it and starts it again; the pedal always works.

**Measuring jerseys (a trial, 11 Dec 2026; off unless an admin turns it on).** An admin first turns it on for the whole floor: **Admin panel → Box weights → Jersey measures → Turn on** (off until then; **Turn off** stops it at every station at once, whatever each station's own Settings say). Then, at a station, **⚙ Settings → Measuring jerseys**: tick **Draw measuring lines over the camera**. Then, with the camera on: clear the table and tap **1. Learn the empty table**; lay a letter sheet (8.5 × 11 in) in the middle of the table and tap **2. Calibrate with a letter sheet**; take the sheet away and **Save**. From then on a green outline, a blue line across and an orange line down the garment show its size in inches, with **📏 Measuring** in the corner. The lines stop while a scan reads and while a result is up; they never change what a scan does. When a garment passes, its measure goes to the server with its size, to learn how much room each size takes. Moved the camera? Calibrate again.

After a **flag**, hands-free waits: the flagged garment is usually still under the camera. Press the pedal to scan the next garment and hands-free comes back.

**"No garment in view"** or **"No name or number in view"** is a short yellow notice, not an error. The camera saw an empty table or no lettering. Nothing is recorded. Lay the garment flat and scan again.

**Retry.** The **R** key, or **↻ Retry scan** on a screen, takes the picture again. The garment is **not** passed. On the green screen, Retry is a mouse click only, so a stray key press can never pass a garment. After a retry, an amber strip says "#N is NOT checked — kept under Not confirmed" until the next scan. **Not confirmed, not in the box.**

### Not confirmed: garments read but never passed or flagged

Every garment the camera reads is remembered until it is **passed** or **flagged**. A read stays open when you:

- press Retry and walk away;
- Skip an ALREADY DONE screen;
- reload the page, sign out or finish later with a result on screen.

The header then shows an amber **Not confirmed · N** pill. If a garment went into a box without a confirm, this is how you find it.

**The roster table** opens sorted by **Status, to do first**: garments still to scan on top, then missing, then flagged, then passed. The menu over the table sorts it another way for the moment (Size, Name, Number, Team, Box), and **⇅ To do first / Done first** turns it round. ⚙ Settings → Roster table sets the order it opens on (the admin panel sets it for every station).

**Before you mark a garment Missing.** If the garment was read (for example it showed green, went in a box, and you pressed Retry instead of Confirm), the Mark menu's **Missing** first asks "Wait — is #51 really missing?" and says when it was read and which box it may be in. **Look at the card** opens Not confirmed; **Mark missing anyway** marks it; **Back** marks nothing. Use taps: the pedal does nothing there. At Finish order, a card whose garment is still not scanned says "#51 SMITH Y-M is not missing: it was read at 10:42 and is most likely in Box 3.1. Find it and tap Pass it."

Tap the pill. Each card shows the photo, what the camera read, the size, **the box it would go in**, the time, and how the screen ended. Find the garment, then:

- **✓ Pass it**: it is fine. Tap again on "Yes, pass #N … → Box …". It is passed as if you had confirmed it: it goes in its box.
- **🚩 Flag**: it has a fault. The reasons menu opens as usual.
- **Not this order**: it does not belong here. Tap again to be sure.
- **Scanned again — clear it** (red reads only): you already scanned it again and passed it.

A card clears by itself when that garment is passed or flagged later. The pedal never passes, flags or clears a card: these are taps only.

### The green screen: one garment fits

The screen shows the number, name and team on the left, and the **SIZE** and **BOX** on the right. **BOX** shows only when the garment's team (or size) is already in an open box. Until then there is no box number: the garment goes on its team's spot on the table.

On an order **sorted by team**, the right side is a big **TEAM** box with the team's name, and under it a big **SIZE TAG** box. Check both against the garment. When the team already has an open box, a blue **BOX 3** badge sits in the corner of the team box.

1. Check the garment. The pill in the header says which look you are on:
   - **Inspect fully** (the first 5 garments of an order, the 5 after a flag for "Other" or "Wrong order form", and a spot check after every 10): every check is a button you tick: Decoration, Size tag, Fabric damage, Holes, Thread damage.
   - **Quick look** (the rest): nothing to tick. "Look at: Decoration · Size tag" shows big, the other three small. After a flag, the check that goes with it (a Decoration or Sublimation fault → Decoration, Wrong label and Missing label → Size tag, Holes in garment → Holes, a Sewing fault → Thread damage, Spill or dirty or Marker or pen → Fabric damage …) is a tick button on the next 5 garments.
2. Press the pedal once per tick button: it ticks the next one (yellow outline). Or tap any check.
3. When every tick button is ticked (on a quick look there is usually none), **✓ Confirm** unlocks. Press the pedal (or tap Confirm).
4. Put the garment in the box shown, or on its spot on the table when no box is shown.

If the garment is not right, press **🚩 Flag** (see "Flag a garment").

**STOP sign** (only on an order set up with "Has a STOP sign"). The green screen has one more tick button, **STOP sign**.

- When the camera saw the patch, it is ticked already.
- When it did not, the screen is dark yellow with a line: "🛑 No STOP sign seen" (or "🛑 STOP sign is not in the right place", or "🛑 STOP sign looks turned"). Look at the garment and tap the STOP sign tick. A question fills the screen ("Is there a STOP sign?", or whether it is in the right place or the right way up): **✓ Yes** ticks it; **No** flags the garment (Missing STOP sign, wrong place, or turned); **← Back** leaves it. These three are a tap or a click only: the pedal does nothing while the question is up.

After you correct the app (you type over a green, the right garment was not on a list, and so on), the next 5 garments are read twice and must agree before a green. The header shows **Checking · N**. This is normal.

### The yellow screen: pick the garment

When many garments of the order carry the same name and number (one name and number on every row), the list shows at most **2 of each size**, not every row: pick either one of the size on the tag.

The camera was unsure, or more than one garment fits (for example two #23s on different teams). The number read is at the top ("#23 · NAME"; a **?** means the camera doubted it). The list is sorted by size, but the size of the garment you passed last comes first (then the sizes of the same kind), so a bundle of one size is one press of Enter each; a grey line under the number says so. On an order sorted by size the size is the biggest thing on each row. Every row is one line: the number big on the left, the name and team in the middle (the one that tells the rows apart is in amber), and the size big on the right.

A 6 and a 9 look alike from the other side (so do 18 and 81, 66 and 99). When the camera reads one of them and the other is still open on the roster, both are listed, the number read first, under a grey line such as "6 or 9? both are listed · #6 first". Check the garment's size tag and pick.

When a row's name is almost the name read, the letters that differ are **marked in amber** and a line under the name says what differs. For example, the roster says STEPHEENSON and the garment says STEPHENSON: the extra **E** is marked and the line reads "roster has an extra E". A letter the camera saw that the roster does not have is a small amber bar between two letters. Check the garment. If it is that player, pick the row, and tell the supervisor the roster is misspelt.

1. Find the row that matches the garment's **size tag** and name.
2. Tap it, or move the highlight with **A** / **↑** and press the pedal.
3. You go to the green screen for that garment. If you picked the wrong row, press **← Back to the list**.

If the garment is not on the list:

- **↻ Retry scan**: if the photo was bad (a fold, a hand in the way).
- **🚩 Flag**, then:
  - **No size tag**: the garment has no size tag.
  - **Duplicate**: this garment has already passed once. Pick its size.
  - **Not on the roster**: the number, name or size is not in this order. Pick its size (tick "Goalie garment" if it is one).

A row with a **blue bar** on its left side is a garment coming back: "🔧 Back from repair" or "✓ Was marked missing — found".

### The red screens

- **NOT FOUND** or **COULD NOT READ**: press **↻ Retry scan**. If it still fails, press **🚩 Flag** (No size tag, Duplicate, Not on the roster) or type the garment in with **By hand**.
- **SCAN FAILED**: the model did not answer (the network or the server). Retry. If it keeps failing, see "When something goes wrong".
- **ALREADY DONE**: this garment has been scanned before.
  - If it **passed** before: **Skip** (it was scanned twice by mistake), **Retry**, or **Duplicate** (there really are two of this garment: it is flagged).
  - If it was **flagged** before: **Skip** is first, so the pedal skips. If it really is back from repair, tap **🔧 Back from repair — pass it** with the mouse. The pedal never passes a flagged garment.

### Type a garment by hand

Use this when the camera cannot read a garment.

1. Press **⌨ By hand** (or the **W** key).
2. Type the number, and the name and team if you can, on the keys on the screen.
3. Save.
   - **One roster row fits**: you get the same green screen as a scan, with "← Back" to the form. Confirm records it as a pass, "Entered by hand".
   - **Several rows fit**: a list, as on the yellow screen.
   - **No row has that number**: "#88 is not on the roster — check the number". **← Back** (the pedal) returns to the form to fix a typo. If the number is right, press "#88 — not on the roster", then **🚩 Flag**.

### Blank garments and non-rostered orders (the count screen)

Garments with no name and no number (socks, blanks) cannot be read by the camera: they are counted. A non-rostered order opens the count screen by itself; on another order, the green **✋ Count garments · N** button beside Start camera opens it. The green pill at the top says how many of the whole order passed, of how many: **1/72 Pass** (9 Dec 2026; the title no longer says "71 still to pass").

1. Tap the size you are working on in the row at the top, or turn the **mouse wheel** anywhere on the screen: one notch down is the next size, up the one before (it stops at the first and last size). The screen is three boxes: the size in hand big on the left (**Working on**), the count top right (**7 / 24**, with Passed, On the table, In boxes and To count), and what to check on this garment bottom right.
2. Inspect the garment in your hand. On Inspect fully, tick every check; on a quick look, just look at what it lists.
3. Press **✓ Pass** (or the pedal: it ticks the next check first, then passes). One garment a press.
4. **Every pass shows**: the right side of the screen turns solid green for about a second with **✓ PASSED** and the size with its place, **A-L · 7 of 24**, and the big count goes up by one. No green flash means nothing passed.
5. **After a pass the pedal waits** (5 seconds unless the admin panel says otherwise) before it passes again. The checks do not wait: if the next garment has checks to tick (for example the check a flag asked for), the pedal ticks them straight away. Once they are ticked, **✓ Pass** shows **⏳ Next pass in 4 s**, and a press in that time passes nothing: you hear two flat blips and see **"Already passed: take the next garment"**, so a pedal pressed twice passes one garment, not two. Tapping another size ends the wait.
6. The line at the bottom left says what you did last: **Last passed: Hockey socks · A-L**, or after a flag **🚩 Last flagged: Hockey socks · A-L · Duplicate** (with the reason). Passed one by mistake? **↶ Undo** beside the count, or on the Last passed line, takes back the last pass (and ends the wait).
7. Something wrong with a garment? **🚩 Flag**: **Damaged** (pick the reason), **Duplicate** (one more of this size than the order has) or **Extra** (a size the order does not have; pick its size).
8. The pills at the top and **🕘 History**, **🔧 Still out**, **🖨 Print** and **📦 Packing / Summary** at the bottom open on top of the count screen, and closing them leaves you on it; a flag opens on top of it too. **📷 Camera** at the top right (or Esc) goes back to the camera screen and the order's list.
9. A garment of the order is not there? **❓ Missing** beside Flag, then **Mark one missing**: one garment of the size in hand is marked missing (it goes on the MISSING list, and the size's count says "1 missing" and needs one fewer). If it turns up, **↶ Found one** takes the mark back and it is counted as usual. Before 4 Dec 2026 this could only be done from the order list.

On an order whose garments have no name and no number, nothing is scanned, so the screens say so: Packing, its Summary, 🔧 Still out and Finish order say **to count**, **Still to count** and **not counted** (where an order with names and numbers says to scan), and the Summary names each garment by its item and size (**Hockey socks A-L**), not by a number. The supervisor board says the same.

### Flag a garment

1. On the green screen, press **🚩 Flag**. (For a garment that already passed: **🚩 Flag it** on the "Last passed" bar, or **🕘 History** → Flag it, or the roster row's Mark menu → Flag / damage.)
2. Pick the **category** of the fault (since 2 Dec 2026 the menu follows the same categories as the checks on the green screen): **Decoration**, **Size tag**, **Fabric damage**, **Holes**, **Thread damage** or **General**. Each category says how many faults it holds.
3. Pick the **fault** in that category. A small line under each fault names its group (for example *Name and number*, *Logo or crest*, *Twill and stitching*). Picked the wrong category? **← Back** (or Esc) shows the categories again.

   | Category | Group | Faults |
   |---|---|---|
   | Decoration | Name and number | Missing name · Missing number · Names and numbers mismatch |
   | | Logo or crest | Missing logo · Wrong logo |
   | | Twill and stitching (stitched orders) | Wrong thread · Bad pressing · Missing stitching · Twill peeling |
   | | Placing | Bad placing or spacing |
   | | Sublimation and artwork | Bad sublimation · Color mismatch (sublimated orders only) · Bad artwork |
   | | Other | Other decoration |
   | Size tag | Labels | Wrong label (the label is the wrong one) · Missing label (no label sewn in) |
   | Fabric damage | Dirt | Spill or dirty (see below: cleaned at the station) |
   | | Marker or pen | Marker or pen on garment (cleaned at the station first) |
   | Holes | Holes | Holes in garment |
   | Thread damage | Hems and neck | Missing neck top stitch · Missing stitching, bottom hem · Missing stitching, sleeve hem |
   | | Missing work | Missing operation · Missing tape |
   | | Stitching and thread | Bad stitching · Loose thread (see below: cut off at the station) · Other sewing |
   | General | Order | Wrong order form |
   | | Other | Other |

   This is the app's own list. An admin can rename faults, add new ones, move them between categories and groups, or take them off the menu (**Admin panel → Floor rules → Flags and checks**), so your station may show other words. A station takes the new list at its next order; an order already open keeps its own.

   On a sublimated order, Decoration leaves out the four that only happen on stitched garments: Wrong thread, Bad pressing, Missing stitching and Twill peeling. Bad sublimation and Color mismatch come only on a sublimated order. **Other sewing**, **Other decoration** and **Other** flag at once, with nothing to type.

4. For a fault you can point to (every fault except Loose thread, Wrong label, Missing label, Spill or dirty, Wrong order form and the three Others; also Dirt that will not come out and Loose thread that needs the stitcher) the app asks **where the damage is** (below). The others go straight on.
5. The **FLAGGED** screen shows the garment and the reason, and the outline with your marks. Two flag tickets print (a black column with the garment in white, and the reason; on the tall labels also the outline with your marks). A garment with no name and no number (socks, a blank) has its **size** big where the number goes and what it is under it (**A-L** over **SOCKS**; 8 Dec 2026).
6. Stick a ticket on the garment and put it in the **DAMAGED** box.
7. Press **Continue**.

The pedal waits a moment after a category opens or closes, so a double press on a category does not also flag its first fault.

**Where is the damage.** The screen shows the garment from the **FRONT** and from the **BACK**, side by side.

1. Tap the garment where the damage is. A red numbered spot appears. Left and right are as you look at that side on the table.
2. Up to **5 spots** (an admin can change the number), on the front, the back or both. Under the garment the spots are written out ("Front: left sleeve · Back: lower middle").
3. Tapped the wrong place? Tap the spot to take it off, or press **↶ Undo last mark**.
4. Press **✓ Done · N marked**. The tickets print with the spots.

**Skip — no mark** flags the garment with no marks (on the tall labels the tickets print an empty garment and "Not marked"). **← Back** (or Esc) goes back to the list the fault was picked from, when the wrong fault was tapped: nothing is flagged and no ticket prints until Done or Skip. The pedal cannot tap the garment, so with nothing marked the pedal presses Skip; once a spot is on, the pedal presses Done. While this screen is up, Finish order, Finish later and By hand are greyed: finish the flag first.

The same step comes up when you flag a garment after it passed (Last passed, History, the roster's Mark menu) and when you flag a blank garment.

**Spill or dirty** (General) and **Marker or pen on garment** (Decoration) open a blue **CLEAN IT NOW** screen first (they do not ask where). Wipe the dirt or the marker off. **Back** flags nothing and returns to where you pressed Flag.

- **It is clean now**: the garment is not put in the DAMAGED box and no ticket prints. It goes back to the green screen (or stays passed). It is still written down as a flag, marked "Fixed at the station", so the reports count it.
- **It will not come out**: it is flagged as "Dirt that will not come out" (or "Marker or pen that will not come out"), the app asks where the mark is, and its ticket prints.

**Loose thread** (Sewing) works the same way: a blue **CUT IT NOW** screen. Cut the thread off.

- **It is cut now**: no ticket, no DAMAGED box; the garment carries on as it was. It is written down as a flag marked "Fixed at the station", the same as dirt.
- **It needs the stitcher**: it is flagged as "Loose thread — to the stitcher".

**Damage photo.** On the FLAGGED screen, press **Photo of the damage**. For a defect (a logo, twill, stitching, a hem, holes, dirt that will not come out …) the pedal takes the photo too; for Missing name, Missing number, Names and numbers mismatch, Wrong order form, Not on the roster, Duplicate and No size tag (the scan photo already shows them) the pedal presses **Continue** instead. Set the damaged part under the camera, then press **Enter**: the photo is taken at once (no countdown), so set the garment first. **Retake** or **Take another** as needed. The photos go to the supervisor and into the damage report.

**The DAMAGED box.** Every station has one, off to the side, besides the team and size boxes. Its label does not print by itself: it is the same box all day. Print it from **🖨 Print → Damaged box → Its label**. The Packing screen shows what is in it; its list prints with the other open-items lists (**🖨 Print open items** on the Packing screen, and Finish order on an order that is not complete), for the order form. The supervisor can print it on Letter paper too.

**What the repair department sees.** On the 2 x 1 in labels the ticket is as it always was: the garment in white on black, the reason, the station and the order number. On the tall labels (the 2 x 3 in roll the floor uses) that same ticket is the top inch, and under it the garment is drawn from the FRONT and the BACK with the numbered spots where you tapped. The flag ticket prints upright, not sideways like the packing labels. A ticket you skipped says "Not marked". The supervisor's board and the damage report show the same marks, in words too.

**Wrong size picked** on a "Not on the roster" or "Duplicate" flag: press **← Back · wrong size**. The flag is taken back. Throw away the tickets that printed, and pick the right size.

### Packing: start the boxes, close them, and the summary

Tap **📦 Packing / Summary** (bottom left, beside History; it is also the main button when the last garment passes, and **📦 Packing** on the "Order is done" screen). The screen has two tabs, **📦 Packing** and **📋 Summary**. The pedal (Enter) does nothing on this screen: touch the buttons. **Close** (or Esc) goes back to scanning.

**Three lanes** (3 Dec 2026), left to right as a garment moves: **On the table** (passed, no box yet: a card a team or size; each card, and each team in Start packing, says how many of it passed and how many are flagged or missing, "33 of 35 passed · 1 flagged · 1 missing", 4 Dec 2026), **Open** (a card for each box being filled) and **Closed** (the boxes closed, and the **DAMAGED** box under them). **🖨 Print ▾** at the top has **Team labels** (or **Size labels**: the spot labels again) and **Print open items** (the company's lists of what the order still waits for: **MISSING**, **DAMAGED**, **EXTRAS & DUPLICATES**, for the order form, never for a box).

**The Now strip.** The strip at the top says what to do **now**, with the one button that does it. What just happened ("Box 3 started…", "Red goes in Box 3 now." with **↶ Undo**) shows in the same strip.

- **Now: keep scanning · N to go**: garments are still to scan. Close, and carry on. (You can start boxes and close full ones at any time: **▶ Start packing** is in the On the table lane.)
- **Now: put the N garments on the table in a box**: everything is scanned, but some passed garments have no box yet. **▶ Start packing**.
- **Now: put the N garments on the table in a box** also counts the garments you took out of a box: they wait on the table.
- **Now: close Box 3, it is full**: **Box 3 done**.
- **Waiting on N damaged or missing: the outside labels print when they are sorted out**: every passed garment is in a box, but some are flagged or marked missing. Finish the order to print what it waits for, then **⏸ Finish later**.
- **Now: finish the order · the outside labels print**: every garment of the roster has passed and is in a box. **🏁 Finish order** opens the confirm.
- **The order is finished**: you opened Packing from the "Order is done" screen.

Under the sentence: "39 of 41 passed · 2 flagged · 0 unscanned" (and "· 1 marked missing", "· 1 extra" when there are any).

**🚚 Ships with** (8 Dec 2026): on an order that ships with other orders, a strip under the Now strip names each of them: its customer, how many boxes it has so far, and what is still to come ("2 boxes so far · 12 still to scan"), or "not in Jersey QC" when that order was not done here (an order packed by hand is typed in on the board, not here, since 16 Dec 2026); and **Boxes in the shipment so far**, this order's and theirs. A box that came from the other order (left open there) says **Also in it from order N** with what is in it. Its name lists everything in it, its count includes the other order's garments, and its fill bar counts them as they were made (9 Dec 2026). Its outside label shows both order numbers, this order's big and the other one beside it ("278186 + 278185"); the pieces count ("40 of 40 pcs") is still this order's garments. On the order that left the box open, the Print menu and the supervisor's order view say **left open for order N**, then **went on with order N** once the next order takes it. Found later in the Print menu (**Another order**), the box that came from the other order prints again with both orders' garments and the "Box X of Y" it went out with.

**Boxes shared by a shipment** (16 Dec 2026): an order that ships with others shows **🚚 Shipment** as one line, every order and where it is ("✓ 278436 finished · ● 278460 here · ● 278468 on Station 2"). The middle lane is **Open in the shipment**: every open box of the shipment, whichever order or station started it, each saying where it is:
- **● Here**: yours. Fill it as any box. **⤴ Let it go** leaves it open for the shipment and takes it off your screen; another station (or the Packer) takes it over. What you put in it stays in it.
- **At Station 2**: another station has it. **＋ Put in here** shows it in full on your screen to put your garments in (it stays at Station 2); **Box done** closes it from here.
- **Let go · nobody has it**: **✋ Take it over** makes it yours.

**📦 Pack order Y** (17 Dec 2026, every role, not only the Packer): under the shipment line, each order of the shipment that nobody has started yet has a button **📦 Pack order 278468**. The **Pack an order** screen opens with 278468 filled in: check where its garments come from (or type its sizes) and press **▶ Next: order 278468**. It asks **Is order 278468 packed yet?** **✓ Yes: say what went in each box**: type each box's sizes, **Save**, **Close**, and you are back on your order's Packing screen (your order stays open; 278468's boxes are in the shipment). Its garments went into a box the shipment already has open (yours, or another order's)? **＋ Into Box N** under the boxes adds that box: one open at a station stays open there, to close with Box done; one let go is closed with the save. **Not yet: pack it here**: as follows. The order you were on is finished (New order), or if it is not finished it is put aside (Finish later) and its open boxes stay open in the shipment. **← Back to order N** changes nothing. So either order can go first:
- Pack 278468 first, then pick your order up again from **⏸ Unfinished orders** (the Packer: type its number on Pack an order, **⏸ Pick up**) and fill the boxes 278468 left open.
- Or pack your order first, then **📦 Pack order 278468**: it fills the boxes your order left open.
- Once 278468 is done (**New order →** after Finish, or **⏸ Finish later**), your order opens again by itself on its Packing screen (17 Dec 2026).
- **Type the sizes** at a station: tap a box in the table and type on the keys under it; **Next box** moves along the row.
- When the whole shipment is complete, the done screen has **🖨 Print outside labels**: every box of the shipment as **Box N of Y**, and where each box is. **🖨 Print something else** has **🚚 The shipment**: every box of it, whichever order packed it, with its packing list and its outside labels.
- Finishing the last order of a shipment whose other orders are packed but not finished: **🏁 Finish order** lists them with **✓ … packed: finish them too**. Tap it and they are finished with this one (one open on another station right now has to be finished there). The outside labels print once every box of the shipment is closed, also before every order is finished.

**🚚 Shipment complete** (16 Dec 2026): when the last order of the shipment finishes and every box is closed, the station that did the last of it prints every box's two outside labels once, as **Box 3 of 7**, and a **SHIPMENT** list (for the order form) of where each box is. A card shows the same list: go to each box and stick its labels on. **🖨 Print them again** if the printer stopped; **OK** closes it. Finish order of one order of a shipment no longer prints outside labels by itself. If an order names a shipment that was already complete, it joins it and the labels print again with the new Y when it completes again: stick them over the old ones.

Box numbers come from the shipment: the server gives each new box the next number, and the button says so (**▶ Start Box 5**), so two stations never both make Box 4. **Box done** works from any station: the one that presses it weighs the box and prints its packing list with every order's garments in it, and the other station's screen says **Box 3 was closed at Station 1: its packing list printed there**. If both press it at once, only one closes it.

**When the box labels print** (3 Dec 2026). A box's **packing list** (it goes **inside** the box) prints when you close the box with **Box done**, so it goes in before it is taped. Nothing prints when a box is started (there is no BOX label or count label since 3 Dec 2026). Its two **outside labels** print twice (15 Dec 2026): at its **Box done** as **Box 3**, and every box's again at **🏁 Finish order** as **Box 3 of 5** (also when the order is not complete), where Y counts the boxes of the orders it ships with too. Put the Finish ones on in place of the first. Nothing prints twice because of the order you press buttons in: what printed is kept with the order, also through a reload and Finish later.

#### Start a box

Since 8 Dec 2026 (floor notes of 7 Dec 2026) **a box holds only what you put in it**. A garment that passes later lands **on the table**, never in a box by itself; you put it in with **＋ Put in**. Every move of more than one garment is **one number typed on a keypad** (since 8 Dec 2026, in place of the − n + buttons): the app counts, not you.

1. Take a box off the shelf. Tap **▶ Start packing** (or **▶ Start a box for Hawks** on a team's card).
2. **What size box did you take?** Tap **Bag**, **Small box**, **Medium box** or **Large box**: the one you really took. A bag is for one or two garments.
3. **What goes in it? Tap to choose.** Tap each team or size that goes in: all of it that is on the table goes in. Nothing is marked to start with (from a team's card: that team's sizes are marked; tap one to take it off). Any mix of sizes and teams can go in one box.
4. Tap **▶ Start the box · A-L 30**. The box gets the next number of the order (Box 1, Box 2 …). Nothing prints. What you did not tap stays on the table. Too many for the box? **− Take out** on the box (below).
   - **Too many for one box: fits in 1 large + 1 small** (11 Dec 2026): when what you tapped is more than one large box holds, a blue line says which boxes it fits in, a mix of sizes rather than two large boxes half empty. It shows only once the app has learnt the boxes well enough to suggest a box at all (95% right). It is advice: you still pick the box.

**On an order sorted by team** (21 Dec 2026) every team carries its number in front of its name (**Team 1** 8U Blue: Team 1 has the most garments) and the cards, the Start a box tiles and the rows of a box go in team-number order. A team's card has one line for the team; **▸ Sizes** opens a table of its sizes (a column a size and **Total**; rows On the table, In boxes, To scan, a row with nothing in it left out). In **Start a box** each team is one tile: a tap takes all of it on the table; **▸ Pick sizes** opens its sizes to tap some (the tile says "4 of 11 picked"). An open box names its teams with their numbers; **▸ Sizes** opens one table, a row a team and a column a size, with totals across and down; a team only partly in the box says how many of it are still on the table. On the **green screen** the team's number is a big block on the right of the TEAM box (violet for Team 1, 3, 5 …, sky blue for Team 2, 4, 6 …), the team's name on the left: sort by the number. **▸ Sizes** opens its table in a window of its own over the screen, big enough to read; **✕ Close** (or Esc) shuts it. **＋ Put in** and **− Take out** on an order sorted by team show the teams first (with their numbers): tap a team, then **All sizes** or one of its sizes, type how many. The window **stays open** after each move: a green line says what went in or out (**↶ Undo** beside it), the counts change, and you go on with the next team. **✓ Done** (or Esc) closes it.

**On an order sorted by size** (22 Dec 2026) it is the same, turned round: one card, one tile and one line a size, and the teams fold away. **▸ Teams** on a card opens a table with a line a team (On the table, In boxes, To scan, and a Total); on a box, a line a team and a column a size. In **Start a box** a tap on a size takes every team's; **▸ Pick teams** takes only some. **＋ Put in** and **− Take out** ask the size first, then **All teams** or one team. **Box done**, on both sorts, asks **What went in** the same way: one tile a team (or size), a tap to leave all of it out, **▸ Pick sizes** (or **▸ Pick teams**) for a part of it, and **Pick jerseys** for single garments.

Each card in **On the table** (on an order not sorted) says where its garments are, a line a size: **"40 A-S · 30 in boxes · 8 on the table · 2 to scan"** ("to count" on an order with no names). **＋ Put in Box N… (8)** opens the keypad: type how many go in (with two open boxes, one button a box).

**A flagged garment is never put in a box by itself.** The card says "1 flagged, not in a box: #7 Jones A-L: Twill peeling". If it must ship in that box anyway, **Put it in Box N anyway**: it goes in, its packing list says **(FLAGGED, TICKET STAYS ON)**, and the ticket stays on it until it comes back. A repaired garment that passed after its box was closed shows **Put it in Box N** (the closed box's list prints again).

**Extras & duplicates** (a jersey not on the roster, a duplicate) have their own card on the table, by size, with **＋ Put in Box N…** on every order: its packing list names them **(EXTRA)** or **(DUPLICATE)**. On an order with no roster (socks counted by size), **Use in place of a damaged one** puts a good duplicate in the box in place of a damaged garment of its size: the list says **IN PLACE OF A DAMAGED ONE**, and the damaged one stays on the DAMAGED list.

If the label did not print, write BOX and the number on the box, or print it from the 🖨 Print menu.

#### An open box

Each open box is a card in the **Open** lane: **Box 3**, its size (**Medium box ▾**), what is in it, and a **fill bar**: how full the box is, worked out from the sizes of the garments. It is **green**, **amber** from 75% ("nearly full"), and **red** at 100% ("Full by room: close it"; the **Box done** button turns red too). The fill bar never closes a box by itself.

- **Each size in the box** has its line ("40 A-S · 30 in boxes · 8 on the table · 2 to scan").
- **＋ Put in (10)** shows only when something is on the table ("Nothing on the table · 10 still to scan" when not). Tap it, pick the size if there are several, **type how many** (or **All**), and **Put 5 in**. It names the ones going in (the lowest numbers first): take those. Tap a name to swap it for another.
- **− Take out** works the same way, back to the table: it takes out **the last ones put in** first, and names them. They show on the table straight away.
- **⚖ Weigh** over the weight limit (45 lb unless your supervisor set another): "51 lb is over the 45 lb limit … take out about 4" with **− Take out 4…**: the weight is kept and Take out opens with 4 filled in. Change it if needed.
- **▼ Jerseys (N)** lists the garments in the box; **✕ Remove** takes one out: it is on the table at once. A flagged garment put in anyway is marked FLAGGED. Each list shows 30; type the number to find one.
- **↶ Undo** in the strip takes back the last move.
- **The box size** ("Medium box ▾") can be changed while the box is open: took a medium and it was too small? Pick **Large box**. The fill bar follows.
- **⚠ Short N: …** means garments of its team or size are flagged or marked missing, so they will not arrive by scanning. Check before you seal.
- A box with nothing in it shows **✕ Remove this empty box** instead of Box done: it is taken away and its number is free again.
- Un-check a garment that is in an open box (Mark → Un-check) and it leaves the box.

#### Close a box: Box done

Tap **Box done** on the box's card.

1. **What went in Box 3?** One tile for each size in the box (with the team in front when the box holds several teams). Every garment is ticked to start with. Tap a tile to take that whole size out of the box, or to put it back. **Pick jerseys** opens the garments of one size as number tiles: tap each one you really put in the box. What you leave out **stays on the table** for the team's next box; the bar says "6 in Box 3 · 6 stay on the table". Press **Next** (**Next: the weight →**). There is nothing to count: the app knows what is in the box from the scans.
2. **What size is Box 3?** This is asked only when the station does not know the box's size (a box that came open from another order or another station).
3. **Weight of Box 3.** Put the box on the scale and type its weight on the keypad (pounds, one decimal), then **Close the box**. **No scale right now** closes it too: the weight is left blank on the outside label, to write in by hand. The box size is shown as a button above (**Medium box ▾ not this size?**): if the box is really another size, tap it and pick the right one, so the weights the app learns are right.
   - **What the weight says** (8 Dec 2026): once the app has learnt enough weighed boxes (and an admin has switched the learnt weights on), the weight shows how many garments it is: "≈ 25 by weight · 25 put in". In amber when they differ by more than 2 garments and more than 5%: count the box, or check the weight. Until then it says "Not enough weighed boxes yet to estimate the count"; the weight is kept anyway and teaches the app.
   - **✎ Type the count**: counted the box and got another number? Tap it, type your count on the keypad, **Use my count**. Your count is kept with the box ("Packer counted 26" on its row under Closed, in amber when it differs from the list) and sent with the weight: it is what the app learns from. It does not change what the packing list names.
   - **How full is it?** (11 Dec 2026, optional): tap **Room left**, **About right** or **Too full** before **Close the box** (tap it again to take it back). It goes to the server with the box size and what is in it, and teaches the app what each size of box really holds: since 30 Nov the size is chosen before the box is filled, so this is the only way the box model still learns.
4. The box is closed and its **packing list** prints: put it in the box and tape it. Its two **outside labels** (the ID label with the weight you typed, and the detail label) print with it as **Box 3**: stick them on. At **🏁 Finish order** every box's outside labels print again as **Box 3 of 5**: put those on in place of the first (15 Dec 2026).
   - **Box X of Y on a shipment**: when the order ships with other orders, Y counts all their boxes too (a box that came open from one of them counts once). The order finished first has Box 1, 2, 3; the next order's boxes go on from there (Box 4 of 7, …). An order of the shipment that is still being scanned counts with the boxes it has so far.
   - When this is the team's last box (nothing of the team left to scan or on the table) and the team still lacks garments, its **NOT IN BOX** list prints too: every garment of its team or size that is in no box, and why. It is for the **order form**, not the box: the customer must not learn what was missing or damaged. Do not put it in the box.

The closed box moves to **Closed**, with its size and weight ("Box 3 · Hawks · 34 garments · Large box · 31.5 lb") and "✓ Packing list printed". **🖨 Print again** prints its packing list again (after Finish order, its outside labels too). Garments of the team that stayed on the table wait for the team's next box: **▶ Start a box for …** again, or the team on an open box's **+ Add** (only its garments on the table go in).

**A team in more than one box.** Each packing list says where the rest of the team is, on the team's line: "U-20 · 3 pcs · 4 more in Box 2" ("4 more in another box" while the rest has no box yet). Flagged and missing garments are never counted there.

**A garment that leaves a sealed box.** Un-check a garment that is in a closed box (Mark → Un-check: the question says the box is sealed), or flag it later, and the box still holds it. The closed box turns red: "⚠ Sealed with #12 ROSS: open it and take it out." Take it out and tap **I took it out**; the warning also goes by itself once the garment is in a box again. Its packing list still names it: **🖨 Print again** prints a corrected one.

**Back from repair after its box was sealed.** A garment that passes after its team's box was closed waits on the table. The team's card says "🔧 #7 SMITH back:" with **Put it in Box 3**: open Box 3, put it in, and swap in its new packing list, which prints at once. It can also go in an open box with one tap, or in a new box or a bag.

The **DAMAGED** box, under Closed, shows what is in it. Its list prints with **🖨 Print ▾ → Print open items** (for the order form, never for a box).

#### Weigh an open box (8 Dec 2026)

**⚖ Weigh** on an open box's card: put the box on the scale as it is and type the weight. The dialog shows what the weight says ("≈ 27 by weight · 25 put in", amber when off), then **Save the weight**, or **✎ Type the count** to save your own count with it. The card keeps the last weighing ("⚖ 31.2 lb · ≈ 27 garments by weight · 25 put in · Packer counted 26"); **✎ Type the count** on the card types a count for that weighing later. Weighing again with nothing put in or taken out corrects the last weight; after garments went in or out it is a new weighing. Every weighing goes to the server to teach the app, also while it cannot estimate yet. A box with no size cannot teach (there is no empty box to take off): pick its size first.

#### A box of its own (8 Dec 2026)

When the garments of one size on the table and still to come are enough to fill a medium or a large box by themselves, by the room and weight of their garment type (socks take far less than jerseys), the size's line on its card says "A-L: 40 to go — enough for a box of its own (large)" with **▶ Start a box with these**, which opens Start a box with that size and that box marked. It is only a suggestion, and shows only once the app's weights are learnt and switched on.

#### The labels a box gets

An order keeps the labels it started with. If an admin changes how a label looks while your order is open, your order's labels do not change: the change reaches the next order you start (the station takes the newest settings as an order starts). A reprint of an old order from the Print menu comes out the way that order's labels were laid out.

**Seeing every label (admins).** **Admin panel -> Labels** shows every label the floor prints, grouped by where it goes (inside the box, outside, stays with us, flag and sign-off), each drawn from a sample order: pick the sample order (the order of 2 Dec 2026, the same with very long team names, the walk-through order) and the roll, and look at every page of a list. A label an admin has changed shows "Changed by" and is drawn beside the app's own. The picture is made in the browser from the label's own code, so no customer name leaves the site; it is marked **Approximate: font 0 is a stand-in** (the printer's own letters are not in a browser), so a paper sample is still what proves a label. 

**Changing a label (admins, 3 Dec 2026).** Pick a label and, on the right, change what it says (**Wording**), its **Corner mark** (I, O, AK or none: the corner stays free), whether it **Prints at all**, and its **Copies**. The flag ticket and the packing list have no **Prints at all** switch: they always print. The copies are the standing ones, **every time this label prints**: a count for one print only (print 4 of this) belongs in the Print menu, not here. The flag ticket's copies are the tickets a flag prints (it prints in pairs, so 2 is today's). The two outside labels share one on/off switch and one copies box; their words are each their own. As you change a box the label is drawn again as a **Draft (not saved)** beside what the floor prints now, with a sample order and roll to choose. The **check** under it prints the draft to memory on every sample order, the longest names included: a wording with ^ or ~, one that is too long, a text off the label or over another text is an error and **Save is switched off** until it is put right. When the draft is good the panel shows the line the change log will get (for example `packList: words.pcs "pcs" -> "PIECES"`); **Save** writes it. A save restarts nothing: the next print uses it, and an order already open keeps the labels it started with. **Back to the app's own** puts one label (or, in the list's column, every label) back, after asking. **History** lists the sets the server keeps (every set an open or parked order still uses, and the newest ten) with who saved each and which orders use it, and **Restore** makes an old one the floor's set again (as a new set; the history only grows). **Export the labels** saves the set as a file and **Import a label set** reads one (from the testing server, for example), showing what it would change before it replaces the floor's set. **Print a sample** sends one real label of the draft to a station's printer: it uses paper, and it is how a label is proved before it goes live (the letters in the picture are estimated). A station that still prints on the 2 x 1 in roll is named in a warning at the top: the options change the 2 x 3 in labels only (copies and on or off apply on every roll). Which fields show, and in what order, is under **Fields** (next paragraph). A server whose admin panel is read only (the floor's, unless `JQC_ADMIN_WRITE=1`) shows the labels and what is saved but cannot change them.

**Fields on each label (admins, 3 Dec 2026).** Under the wording box a label lists its **Fields** as chips. A tick shows the field and un-ticking hides it (it is struck through in the list and the draft is drawn again at once). A field with a padlock is one the label always has (for example the packing list's grid of names): it cannot be hidden, and a saved file that tries is refused. Where the layout can take the fields in another place the chip has up and down arrows; a label whose fields have a fixed place shows the tick only. The change log line reads `hid box` or `order [...] -> [...]`. **Outside labels:** the ID label can hide the weight box and the customer (the order number and the box number of the total always show); the detail label can hide the teams or the sizes and, with the arrows, put the sizes above the teams (a rule goes between them). **Packing list:** the header's team, box, order and pieces can each be hidden (never the team and the box both: the box stays), and the pieces and the page number (shown on a list of two pages or more) can change places; the grid of names is locked. **Flag ticket:** the name and the team and size in the black column can each be hidden and can change places (the number then has more room); the station can be hidden; the number, the reason and the order number are locked. **Sign-off ticket:** PASSED, flagged, missing and boxes can each be hidden, and the totals line (flagged, missing, of how many garments, boxes) can be put in any order; "of how many garments" always shows. **The lists (NOT IN BOX, MISSING, EXTRAS & DUPLICATES, DAMAGED):** what a line says about the garment is the number (always first) and then the name, team, kind of garment and size; each of those can be hidden and they can be put in another order (the DAMAGED list's lines have the name and team only). The title, the reason and the lines themselves are locked. A station page that has not been reloaded since the update sends lines without their parts and prints them as they were until it is. **Team spot and DAMAGED box label:** the lines (the team or the big word, the line under it, the footer) can be put in any order (the first of the big lines is as big as the label always makes it, the footer small); the line under it and the footer can be hidden, the team (or the big word) never. (The BOX label, the count label, the short roll's box list, the PASSED list and the order summary label were retired on 3 Dec 2026: a saved set that still names one loads as before and is not used.)

**When a label prints (admins, 3 Dec 2026).** **Admin panel -> Labels -> Print rules** is a grid: a row for each label that prints by itself, a column for each event (a garment is flagged, the set-out screen opens, Box done, Finish order on a complete order, Finish order on an order that is not complete). A tick means the label prints on that event. With nothing saved every label prints when it always has: the packing list at Box done, the outside labels at Finish order on a complete order, the EXTRAS list at Finish order whenever extras are open. A label with no tick prints only when someone asks for it (the Print menu, Print again, Print open items). The flag ticket and the packing list have a padlock: their automatic print cannot be taken off. Any other label left with no tick asks you to confirm before it is saved. The change log says what changed, for example `teamSpot: only on request (was setOut)`, and **Back to the app's own** puts every rule back. A save reaches the next order a station starts; an order that is open keeps the rules it started with. A station's own switches in Settings -> Label printer (flag tickets, box lists, team labels by themselves) still turn printing off first. Read only on production unless `JQC_ADMIN_WRITE=1`.

The floor uses the 2 x 3 in roll. The spot labels, the outside labels and the lists all print **sideways** (turn them a quarter turn to read them); the packing list and the flag ticket print upright.

Every label has a small mark in its **top-right corner** that says where it goes, always in the same place and always the same look, the letters in a circle: **I** goes **inside** the box, **O** goes on the **outside** of the box, and **AK** stays **in the company** (spot labels, the DAMAGED box label, flag tickets, the lists, the sign-off).

- **Packing list** (inside the box, printed at Box done): it prints upright, read the long way down the label. On top of every label the team and box ("HAWKS · BOX 3"; "2 TEAMS" or "2 SIZES" when the box holds several), under it the order number and the pieces, and the page when the list takes more than one label ("34 pcs · page 1/2"; one label: just "34 pcs"). Under that the sizes in rack order, each with its heading and a line a garment, the number and the name: in one, two or three columns, as few as fit on as few labels, so the names print in full (a name is cut short with "…" only when three columns are needed). In a box with several teams, each team starts with its name in black across the label with a thin line under it ("HAWKS · 10 pcs"; no black band since 3 Dec 2026); a team in more than one box says where the rest is on that line. On an order sorted by size, a box of several sizes heads its columns with the size and the team ("A-S LAKERS"). The list prints one copy.
- **Outside labels**, two of them (stick them on the outside of the taped box), printed at Finish order. The **ID label**, to read from across the room: ORDER and the order number big, the **WEIGHT** square (the weight you typed, or blank), the customer in capitals, and "Box 3". The **detail label**: "BOX 3 of 5" at the top (the same number as on the packing list inside) and, on the right of the same line, **how many garments are in this box of how many the whole order has** ("128 of 1500 pcs"); the teams side by side, each in its own little box like the sizes, four to a row; and every size in its own little box. What the order is packed by shows **in this box / in the order**: on an order packed by team each team reads "U-11" over "8/14" (8 here, 14 in the order; "6/6": all of it is here), and each size how many are in this box (A-M | 3); on an order packed by size each size reads "A-L" over "12/30" and each team how many are in this box; on an order not sorted every little box just says how many are in this box. When the bottom half of a little box is **black** with the numbers in white, the rest of that team or size is in another box (or not packed yet). A long team name is squeezed, then cut with "…". A box with more teams or sizes than fit gets a second detail label ("SIZES continued"); nothing is left off. Neither has names on it, and neither says anything about missing or flagged garments. The customer is the one typed on the order screen; when it is empty the label shows the team's name. A box printed from the 🖨 Print menu before the order is finished says "Box 3".
- **NOT IN BOX**, **MISSING**, **DAMAGED** and **EXTRAS & DUPLICATES** lists (the company's, for the order form, never for a box): a black header with white letters (the title, the order number, the count and the page), then a line a garment with why, every line the same size. A line too long is cut short with "…" in the name, never in the size or the reason. **DAMAGED** lists the roster garments that are flagged; garments not on the roster, duplicates and no size tag are on **EXTRAS & DUPLICATES**.

#### The Summary tab

The counts (passed, missing, flagged, marked missing, not scanned), then every garment that **passed** (with its box) and every one that is **missing** (in no box), in three parts, each with its count: flagged (with the reason), marked missing, and not scanned; then the **extras and duplicates** (garments with no roster line), when there are any. **⬇ Excel** (supervisors only) and **🖨 Print ▾** are at the top.

**🖨 Print open items** prints the lists of what the order still waits for, those with anything on them: the **MISSING** list (every garment of the order that is in no box, a line each with why: "#7 SMITH Wolves A-L: flagged — Twill peeling", "#21 BAKER Wolves A-2XL: marked missing", "#29 COLLINS Tigers A-3XL: not scanned"), the **DAMAGED** list and the **EXTRAS & DUPLICATES** list (garments not on the roster, duplicates, no size tag). They are the company's, for the order form: never put them in a box.

#### What the station prints, what the supervisor prints

The station prints the spot labels and flag tickets; a box's packing list when it is closed; its outside labels at its Box done ("Box N") and every box's again at Finish order ("Box N of Y"); the NOT IN BOX lists; the open-items lists (MISSING, DAMAGED, EXTRAS & DUPLICATES); and the **sign-off ticket** (Operator and Supervisor lines, for the order form) at Finish order. No sticker prints on a passed garment (taken out on 2 Dec 2026). The supervisor can print the **order summary** with its sign-off lines and the same lists on Letter paper from the board (see "Print on Letter" in Part 2).

### Mark a garment missing

In the roster table, open the row's **Mark** menu and choose **Missing**. On a passed row the Mark menu offers **Un-check** (scan it again) and **🚩 Flag / damage**.

To find a garment in a long roster, tap **Number or name** above the table and type on the screen's keys. The **Filters** button narrows the table by box, done or to do, size and team.

### Finish the order

After the last garment is scanned, a screen counts what is still open, each kind on its own: **Damaged**, **Duplicate**, **Not on roster**, **No size tag**, **Missing** and **By hand**, and says it in one line ("6 still open: 2 damaged, 1 duplicate, 1 not on the roster, 1 missing, 1 entered by hand"). A line under the counts says which of them are with the supervisor, in the DAMAGED box. Missing and by hand are not.

**A box's outside labels print once every box is closed** (8 Dec 2026; from 4 to 8 Dec they printed at each Box done as "Box 3" with no "of N"): at the Box done that closes the last box of a complete order, or at **Finish order on a complete order** (the owner, 2 Dec 2026): every garment of the roster passed (by the camera, by hand, or checked off by the supervisor) and in a box. Each pair says **Box X of Y**, Y with the boxes of the orders it ships with; a box whose pair printed already prints again only if what is in it changed. An order with damaged or missing garments prints what it waits for instead, and is put aside with **⏸ Finish later** until they come back.

A box still open at Finish order prints its labels with the weight square blank. To have a box's weight printed, close it with **Box done** on the Packing screen first.

1. Tap **🏁 Finish order** in the header. (This is a click only: the pedal never finishes an order. It is greyed while a result screen waits for your answer.)
   - If some garments were **read but never passed or flagged**, a check comes first: "Before order N is finished". Each card says which box to look in, and beside it what of that team or size is still not scanned. **Check them** opens the Not confirmed cards. **Finish anyway** goes on; they stay listed for the supervisor and in the Excel.
2. Check the confirm:
   - the counts: Passed, Open, Unscanned, and under them what Open holds ("Open: 2 damaged, 1 duplicate, 1 missing");
   - a red block **Still on the table, in no box** when passed garments were never put in a box. Go back to 📦 Packing and **Start packing** for them, or they are on no box list;
   - an amber block **Before the boxes are sealed** with the garments that are in no box (unscanned, flagged, missing), box by box.

   **📋 See the summary first** opens the Packing screen on its Summary tab.
3. If the order **ships with** other orders (16 Dec 2026): nothing to choose. While another order of the shipment is still to come, the open boxes stay open for the shipment (the confirm names them) and leave this screen; whoever closes them prints their labels. When no order is left to come, every box must be closed first: the confirm lists each one with **Box done** (or **Take it away** for an empty one) and **✓ Finish order** waits until they are closed. A shipment of several orders prints its outside labels (**Box N of Y**) once the whole shipment is complete, not at each order's Finish.
4. Press **✓ Finish order** (a tap: the pedal does nothing here). Finish order asks nothing more (9 Dec 2026): it means the order is done and good. The question about the not-in-box list is on **⏸ Finish later** now (below). The confirm says what will print and how many labels. What prints:
   - **On an order that ships with others** (9 Dec 2026): a **STILL TO COME** list, what the shipment still waits for from the other orders: a line per order ("Order 278186: not started, 40 to come", "12 to scan, 1 flagged, 3 on table", or "not in Jersey QC yet") and a line per box left open for them ("Box 2: left open, 10 in it"). It prints once, and again only if it changed.
   - **On a complete order**: every box's two outside labels, once ("Box 3 of 5", Y with the boxes of the orders it ships with; not again when the last Box done printed them; with the weight typed at Box done, or the square blank for a box closed with No scale right now or still open); a packing list only for a box that changed since Box done or was never closed; the **EXTRAS & DUPLICATES** list when garments not on the roster or duplicates are still open. The **sign-off ticket** no longer prints by itself (14 Dec 2026): print it from **🖨 Print → Order form** when it is wanted.
   - **On an order that is not complete** (damaged, missing, or not scanned): **no outside labels**. What the order waits for prints instead, each list that has anything on it: **EXTRAS & DUPLICATES**, **DAMAGED** and **MISSING**, for the order form, never for a box.

   Nothing prints twice because of the order the buttons are pressed in: a second Finish after **← Back to this order**, Finish after **🖨 Print open items**, or a reload prints only what changed since it printed.
5. The **"Order N is done"** screen stays up (it reads **"Order N is waiting"** on an order that is not complete). From here:
   - **🖨 Print the lists again** (everything Finish printed, all again). After a printer error the button is **🖨 Print the rest**: only what did not come out.
   - **⏸ Finish later** (on an order that is waiting): put the order aside until the repairs or the missing garments come back. Picked up again and finished complete, its boxes' labels print then.
   - **📦 Packing** (the boxes and the summary),
   - **🖨 Print something else** (the Print menu),
   - **← Back to this order** if you are not finished,
   - **New order →** clears the order and waits for the next one.

If the server does not answer when you press New order, the screen keeps the order and says so. Go and tell the supervisor. "Start a new order anyway" deletes the order from this station: use it only if the supervisor says the order is safe.

### Finish later, and unfinished orders

When an order cannot be finished today (garments out for repair, missing, unscanned):

1. Tap **⏸ Finish later** in the header, or at the bottom of the 📦 Packing screen (beside 🏁 Finish order).
2. Read the summary: "N of M garments are done", and what is still out. If some garments are under Not confirmed, it says so, with **Check them**.
3. Print its list (14 Dec 2026): **🖨 Print the missing list and finish later** prints what is in no box, and why (the MISSING list; no packing lists), then saves the order. **⏸ Finish later, no print** saves it without printing. A printer that fails stops here with the order still open, and says so.
4. The whole order is saved on the server, and the station is free.

To pick it up again, on any station:

1. On the order screen, tap **⏸ Unfinished orders · N**.
2. Search by order number if needed, and tap the order.

On a picked-up order:

- Scan a garment that came back as usual. The green screen says **🔧 Back from repair — check it is fixed** or **✓ Found — it was marked missing**. Check it and confirm.
- **🔧 Still out · N** lists what the order still waits for: back from repair, missing, extra garments flagged, unscanned. **Pass it** passes one without the camera (tap twice to be sure). With a box open it then asks where it goes: tap the box (the one that already has its size comes first) or **Back on the table**.
- When every garment has passed and is in a box, **🏁 Finish order** prints every box's outside labels (and any packing list that changed); the done screen names what really printed (a box left open for a ship-with order prints nothing then). What printed before the order was put aside is remembered: the open-items lists do not print again unless they changed.

### The Print menu

**🖨 Print** (in the header, on the order screen and on the done screen) prints any label of the order again:

- **Team labels** (**Size labels** on an order sorted by size, **Order label** when it is not sorted): the spot labels, **All** or one team at a time, a team that already has a box too.
- **The whole order**: **Packing lists** (every box's packing list and, on the 2 x 3 in roll, its two outside labels).
- **One box**: its **Packing list**, or its **Outside label** (both outside labels; "Box 3 of 5" once the outside labels have printed with every box closed, "Box 3" before).
- **Damaged box**: **Its label**.
- **Missing**: the **Missing list**.
- **Order form**: the **Sign-off ticket** (the order, the passed garments per size, the totals, and the Operator and Supervisor lines to sign).
- **Flag tickets**: one, or all (with their marks).

**Another order** finds an order done before by its number (the last 90 days) and prints from it. Labels always print on this station's printer. Before printing more than 30 labels it asks first. What you print from this menu always prints, also when it printed before.

The DAMAGED list and the extras and duplicates are not in this menu: **🖨 Print ▾ → Print open items** on the Packing screen prints them with the MISSING list. The order summary is the supervisor's, on Letter paper.

### Other buttons

- **🕘 History**: every garment scanned in this order, newest first. Flag one after the fact.
- **↶ Undo** on the "Last passed" bar: un-checks the last garment (scan it again).
- **⚠ Mis · Dup · Flag** (in the header): the lists of missing, duplicate and flagged garments.
- **Not confirmed · N** (in the header, only when there are any): see "Not confirmed".
- **⚙ Settings**: keys, camera and its rotation, the wait after a confirm, the pick list's order, light or dark screen, the label printer switches (flag tickets, box lists, each with its roll), packing.

### The Stream Deck (22 Dec 2026)

Some stations have a small box with 15 lit keys. **The keys change by themselves with the screen.** Each one does the same as a button on the screen, so you can always use the screen instead. A dark key does nothing on this screen.

- **Counting garments with no names:** a key for each size, with its count ("9/15"). Press a size to turn the screen to it. **It does not pass the garment: the pedal does.** A green key with ✓ is a size that is done. The size you are on has a white ring. On an order sorted by team the key says which team the next one goes to. **MORE** shows more sizes, **FLAG** opens the flag menu, **PACKING** opens Packing.
- **A keypad is on the screen:** the keys are the digits, with ⌫. The bottom right key is the keypad's own button (**DONE**, **SAVE**, **PUT 7 IN**, **CLOSE THE BOX** …). The key beside it shows what you typed. Letters are on the screen only.
- **Scanning:** **SCAN** takes the picture. On a green, **TICK** ticks the next check, then **✓ OK** passes it. On a yellow list, **▲ ▼** move and **PICK** takes the marked one. **RETRY**, **FLAG**, **PUT ASIDE**, **BY HAND**, **PHOTO** and **BACK** are the buttons of the same name, and are lit only when you can use them.
- **Finish order** and **New order** are not on the deck. Use the screen.

**Setting one up** (once a station, by the supervisor or IT): plug it into the station's PC, quit the Elgato Stream Deck app (also by the clock, bottom right), then ⚙ **Settings** → **Stream Deck** → **Connect** and pick it in the list. After that it comes back by itself. The brightness is in the same place.

### Put a screen aside, Retry, breaks, and coming back (2 Dec 2026)

- **⏸ Put aside** (top left of a result screen): closes the screen without passing or flagging, so you can look at the roster or **Not confirmed**. Hands-free waits for the pedal. The amber strip "⏸ Put aside · #N is NOT checked" brings the same screen back when tapped.
- **Retry**: the amber strip "↻ Scanned again · #N is NOT checked" also brings the screen back when tapped.
- **Idle screen**: after 5 minutes untouched (never while Packing, Still out, Finish order or another working screen is open; UAT, 15 Dec 2026) the amber "Station idle" screen comes up (it shows no time: only the supervisor sees the times). A result screen that was up is put aside (its garment is NOT passed). The first Enter or tap asks **Back at work?**: **✓ Yes** or **No** (the owner, 3 Dec 2026: breaks are not counted for now). Nothing else on the station moves until you answer. If a garment was left on the screen, it then asks whether it is in the box: **Yes** brings the screen back to pass it, **No** leaves it under Not confirmed to scan again.
- **🔍 Inspect fully +5** (header): inspect the next 5 garments fully; each press adds 5 more. It never shortens a full inspection.

### When something goes wrong

| What you see | What to do |
|---|---|
| **"No label printer for this station"**, or a printer error | Check the Zebra is on, has labels and is not paused. Press **Reprint** when it is back. Tell the supervisor: IT checks the printer from the server PC. Scanning carries on without labels |
| **"Board offline"** pill | The supervisor's board cannot be reached. Keep working. If garments stop being read too (SCAN FAILED each time), the server is down: stop and go and tell the supervisor (a call from Help cannot reach the board while the server is down) |
| **The hub is not saving anything** (a message from the server) | The server cannot read its data file. Stop and go and tell the supervisor; IT must fix it (see `docs/DEPLOY.md`) |
| **A green you should not have passed** | Press **↶ Undo** on the "Last passed" bar (scan it again) or **🚩 Flag it**. For an older garment: **🕘 History** → Flag it, or its roster row's Mark menu → Un-check. Take it out of the box |
| **⚠ NOT SAVING — tell the supervisor** pill | The station's browser storage is full: a reload or crash would lose the work since. Do **not** reload or close the page. Tell the supervisor. **⏸ Finish later** puts the whole order on the server |
| **The page reloaded** | Press **▶ Resume** to carry on with the saved order. A garment that was on screen when it reloaded is under **Not confirmed** |
| **A garment went in a box but you did not confirm it** | Tap **Not confirmed · N** in the header: its card says which box to look in. Find it and **Pass it** or **Flag** it |
| **"Stream Deck not answering"** pill, or its keys stay dark on every screen | Keep working on the screen: it does everything. Check the deck's USB cable; it comes back by itself. Still nothing: tell the supervisor (the Elgato app may be running, or it needs **Connect** in ⚙ Settings) |
| **The camera shows nothing** | Press **■** to stop the camera and **Start camera** again. Check the camera in Settings |

---

## The Packer (16 Dec 2026)

The Packer packs an order with nothing to inspect: a stock order, blanks, garments already inspected. Nothing is scanned.

1. Sign in: **Packer**, your name, the Packer's PIN. There is no station to pick.
2. **📦 Pack an order**: type the order number on the keys. Under it:
   - **🚚 Shipment**: every order of its shipment and where it is ("✓ 278307 finished · 3 boxes", "● 278311 on Station 1", "○ 278319 not started · this one") and its boxes, closed with their weight, open with where they are and how many are in them.
   - **Its garments**: from the roster the board sent, else the website's roster, else Paragon's sizes ("24 garments · A-M 10 · A-L 6 …"). Found nowhere, or not what came: **✎ Type the sizes** opens the order-form grid. Typed sizes can't be more than Paragon has.
   - An order running on a station says **Order 278311 is on Station 1: pack it there**, and offers no Pack.
   - An order put aside earlier (Finish later, or **📦 Pack order Y** on another order) says **⏸ Order N was put aside**: **⏸ Pick up N** carries on where it was left.
3. **▶ Pack 278319**: the Packing screen opens, every garment on the table. It says **Packed, not inspected** where Close would be: this screen stays up until the order is finished or put aside.
4. Pack:
   - A whole size into a box: **All 8 into Box 4** on the size's card, one tap. It works for a box of the shipment at another station too (Box 4 at Station 1 half full: fill it first).
   - A size split between boxes: **＋ Put in Box 5…** and type how many.
   - A new box: **▶ Start Box 5** (the shipment's next number). **Box done**, the weight, and its packing list prints. A size packed whole keeps its names on the list; a split size prints as "A-L ×8".
5. **🏁 Finish order**: the order is recorded as packed, not inspected in Jersey QC. Boxes with room stay open for the shipment while an order of it is still to come; the outside labels (Box N of Y) print when the whole shipment is complete. Then **New order** for the next one.

## Part 2: the supervisor board

Sign in as **Supervisor** with the supervisor's PIN. The supervisor's sign-in is the board only: no scanning.

The board has four tabs across the top: **Floor**, **Orders**, **Repairs** and **Reports**. Each shows a small count when there is something there (stations calling, orders waiting, garments out for repair). The logo always brings you back to **Floor**. On the right of the header: **＋ Assign an order**, **❓ Help**, **🖨 Print**, **⏸ Unfinished · N**, **⛶** (full screen; Esc leaves it) and **Sign out**.

### A station needs help

When an operator presses **🙋 Call the supervisor** in Help, a red strip runs across the top of the board, on every tab: "Station 2 needs help", the operator, the screen they were on and the Help topic they were reading, the order, and how long ago. The board plays a short sound (three rising notes) when the call comes in and again every minute until someone answers. The station's tile on the Floor gets a red border and says **Needs help**.

- **On my way**: the sound stops, the strip turns amber, and the station shows "Supervisor is coming".
- **Done**: the problem is sorted; the strip goes and the station's call ends.

This is the only sound the board makes. There are no pop-ups or desktop notifications.

### The Floor tab

The board opens here. Across the top: **Garments today** (passed, every station), **Stations live**, **Out for repair** (tap it to go to Repairs) and, while a station is calling, **Calling you**.

Under it, one tile per station, always in the same place:

- the station, the operator and the order;
- how many garments are done of how many, in big numbers, with the pace and the time left, and a bar;
- one word for what the station is doing: **Scanning**, **Order done**, **Waiting for an order**, **Needs help**, **Not reporting**, **Signed out**;
- only when there are some: **⚑ N flagged**, **N missing**, **N up next** (orders waiting in its queue).

A station with nothing running has **Assign an order** on its tile. A station silent for 2 hours goes grey at the end of the row.

The Floor never lists flagged garments: they are on the **Repairs** tab and inside each order.

### A station's panel

Tap a tile. A panel opens on the right:

- the order: done of how many, the pace, then **Passed**, **Flagged on this order**, **Marked missing**, **Entered by hand**, **Read, never passed or flagged**, **Still to scan** (**Still to count** on an order of garments with no name and no number);
- **Open the order** (the whole order) and **See the flags** (the order, on its problems);
- **Up next**: the orders waiting for this station (below);
- **＋ From planned orders · N** and **＋ A new order** (or **Assign next order**);
- **Today**: how long the station worked and was idle, and **Last passed**: the last garment and when, a jersey by number and name (**#23 SMITH**), a garment with neither by size and item (**A-L Socks**);
- **Set the order number** names the order it is running; **Take off the board** removes the station until it reports again.

✕ or Esc closes the panel.

### Change the order of a station's queue

**Up next** in a station's panel lists the orders sent to that station and not started yet. The station takes them from the top; the first is marked **NEXT**.

- Drag a row by **⠿** to where it should go, or use its **▲** and **▼**. The station sees the new order at once.
- **↩** takes an order off this station and puts it back with the planned orders.

There is no Rush button: to make an order urgent, put it at the top. When you send a new order you can tick **First in line** instead.

### Assign an order

Press **＋ Assign an order** in the header (or **Assign an order** on an idle station's tile, or **＋ A new order** in a station's panel, which pick that station for you).

**Start an order** opens first (9 Dec 2026): three big rows. Point at a row, or Tab to it, and it grows a little and says where it leads.

- **🔎 Pull an order from Paragon and the website** (marked *Most orders*): the form below opens with the **Order number** at the top, ready to type. Type it: Paragon fills the order and the website the roster. Check it, pick a station, send. Under the order number are two big buttons side by side: **📂 Upload roster** (or drop the file on it) and **✎ Type sizes** (15 Dec 2026).
- **📂 Add an order by hand**: an order that is not in Paragon or on the website. The form opens with the order number, then **📂 Upload roster** and **✎ Type sizes**.
- **⏳ Orders waiting for a station**: shows how many planned and unfinished orders there are. Choose **📋 Planned orders** (for a station: its list of planned orders to add to its queue; from the header: **Orders → Planned**) or **⏸ Unfinished orders** (the pile of orders put aside with Finish later). **← Back** returns to the three rows.

**✎ Edit** and **Orders → Planned → ＋ Plan an order** skip this and open the form straight away. A click on the dark background beside the form does not close it (10 Dec 2026): only **Cancel**, **✕** or Esc do, so nothing typed is lost. Everything is on one screen:

1. **The order**: drop the roster file on the box, or tap it to choose one. A line shows what is in it ("60 garments · 3 teams · Y-M to A-XL"), and it fills the order number, ships with and the garment when the file has them. Check the **Order number**; fill **Customer** (printed on the box's outside label; empty prints the team name), **Ships with** and **Notes for the station**. **Ships with** takes only orders that exist (10 Dec 2026): each number is checked and turns green (in Jersey QC), blue (found in Paragon or on the website, not in Jersey QC) or red (no such order: the order cannot be sent until it is taken off). On a server without the order lookup the number shows amber **not checked** and goes as typed.
   **On a server with the order lookup** (the database servers; 9 Dec 2026): type the **Order number** first. A green box appears under it, "✓ Order N found on the website" (and in Paragon), with the customer, team, colours and the roster by size; the drop box turns green and reads **✓ The website's roster of order N**, so no file is needed. The customer and the notes fill in where they are empty. A roster file chosen after it still replaces it. "Order N is not in Paragon or on the website" means load its file or type the sizes.
   **No roster file?** Tap **✎ Type sizes**: a grid like the order form's SIZES block opens. One row a style and colour (both optional): tick its size range **A**, **Y** or **L** (and **G** for goalie: A-XL becomes **AG-XL**, L-M **LG-M**), then type how many under each size, XS to 4XL (**OSFA** for one size fits all, no range needed). A bigger size (5XL, 6XL, 7XL…)? **＋ 5XL** under the grid adds its column, or type one and **＋ Add column**; ✕ on a column takes it off. **TOTAL UNITS** adds up each row and the grid. **＋ Add a row** for more; ✕ takes a row off. **✓ Use these sizes** puts them on the order (a green box lists them; **✎ Change the sizes** opens the grid again). The garments are what you pick in step 2, and the order is sorted by size. The arrow keys move between the boxes (up, down, left, right), as in a spreadsheet.
2. **The garment**: the garment type, the garment, the **STOP sign** (**🛑 Has a STOP sign** when the garments carry the STOP patch below the collar: the station then checks each garment has it; the station can still change it), (the outline the station marks damage on; Hockey jersey unless you pick another), **How it is made** (tap **▸ Set it / read the order form** to read the Paragon order PDF; it fills this, the order number and the customer) and how the boxes are sorted.
3. **Send to**: **Any station**, one station, or **📋 Plan it for later** (below). Tick **First in line** to put it at the top of that station's queue; otherwise it goes at the end.

**Also in this order** (step 1, 8 Dec 2026): for laces and the like, type the **Item** (Laces to begin with), the **Length** and the **Colour**, how many, and **Add**. Length and colour offer every value any supervisor typed before; type a new one if it is not there, and it is offered next time on every PC. Each line goes to the station as that many garments to count and box ("24x Laces 84" White" on the box list).

**No inspection (sort only)** (step 3, 8 Dec 2026): tick it for a returned order or any order that is only to be sorted. The station then sorts and counts it, whoever signs in, under the sorter's rules. The Orders list shows **Sort only** beside it.

**More options** holds the inspection counts for this order. Press the button at the bottom (**Send order 264247 to Station 2**). "Order sent" says where it went; **Assign another** starts the next one, **Close** goes back. A station busy with an order gets the new one when its order ends.

### Planned orders

Set orders up a week or two ahead, then give them to the stations day by day. A planned order is complete (roster, garment, boxes) but no station sees it until you assign it.

**To plan one:** **Orders → Planned → ＋ Plan an order** (or **📋 Plan it for later** in Assign an order), pick the day it is for under **Planned for**, and press the button at the bottom (**Plan order 900401 for Mon 7 Dec**). **Plan another** sets up the next.

**Orders → Planned** lists them by day: today first, a day gone by in red, **No day set** last. To change an order's day, change its date box.

**Each day, to assign them:**

- one order: its **Assign to** menu, then the station;
- several: tick them (or tick a whole day); a blue bar says how many are ticked; pick the station under **Assign to** and press **Assign**. They join that station's queue in the order they were planned;
- from a station: its panel's **＋ From planned orders**, then **Add to queue** on each one.

**Remove** takes a planned order off the list. **✎ Edit** changes anything in a planned order (see "Edit an assigned order").

### The Orders tab

Every order in one table: **Order**, **Customer**, **Station**, **Progress**, **Flagged**, **Status**.

- Search by order number or customer. The chips show **All**, **Waiting**, **Running**, **Done** or **Unfinished**.
- **The day menu** (on the right): **Today**, the five days before it (**Yesterday** first), **📅 Pick a date** (a date box and **Show**) or **📅 A range of dates** (From, To and **Show**). **Back to today** resets it. The hub keeps 90 days; photos only for the newest 14.
- A running or done order: **Open** shows it (Summary, Roster, Problems, Not confirmed, Log); **⬇ Sheet** downloads its Excel workbook.
- A waiting order: **✎ Edit**, **Release** (when a station holds it, so another can take it), **↩ To planned**, **Remove**. A running order has **✎ Edit** too.
- **Sort only** beside the order number: it was sent with No inspection.
- **Possible batch problem: Twill peeling ×3 (Navy)** (11 Dec 2026), amber under the Flagged count and in the order's Summary: the same flag on three or more garments of the order (counted by team when the order has several). It is more likely the batch than the garment (a bad roll of twill, a press set wrong): check the rest of it. Not on the roster, duplicates and extras do not count. A line only: no sound, no pop-up.
- An unfinished order opens the Unfinished orders.

**An open order** starts on its **Summary** tab, the same summary the operator sees: pass rate, flag rate and pace, the boxes, the garments Passed (with their box) and Missing (flagged with the reason, marked missing, not scanned), and the extras and duplicates. **Roster**, **Problems** (each flag with its tag, photos and the marked spots), **Not confirmed** (each read with its picture, how it ended and the box to look in) and **Log** follow. Photos open large: the wheel or a pinch zooms, drag moves the picture, double-click toggles fit / 2x, the arrow keys or ‹ › show the next photo of the same garment, Esc closes. The order sheet's **QC Results** keeps a garment's flag history (**Flagged**, **Flag reason**, **Flagged at**, **Flagged by**, **Came back**) even after it came back from repair and passed; its **Scans** sheet lists every read.

### Edit an assigned order

**✎ Edit** beside an order on the Orders list (or under Planned), or on an order in a station panel's **Up next** (10 Dec 2026), opens Assign an order again, filled in as it was sent (8 Dec 2026).

- **Not started yet**: everything can change: the roster file or the sizes, Also in this order, the garment, how it is made, the boxes, No inspection, and where it goes (another station, any station, or back to the planned orders).
- **Started on a station**: only the **order number**, **customer**, **ships with**, **notes**, **STOP sign**, the **inspection counts** and **No inspection (sort only)**. The garments, the garment type, how it is made and the boxes are greyed out: they never change on a running order. To change those, Release the order and start it again, or send a new one.

Press **Save changes**. "Order changed" says what changed; a station working the order shows "The supervisor changed this order: …" within a few seconds.

### An order packed outside Jersey QC

Two orders ship together and one of them was done, or will be done, without Jersey QC (10 Dec 2026). Orders tab → **📦 Packed outside Jersey QC**, or, while typing **Ships with** on **Assign an order** (11 Dec 2026), the button **📦 278792: type its boxes** under it: one for each number that is not a Jersey QC order. That one opens the form over Assign an order with both numbers already in (the order packed outside, and this order in its Ships with); Esc or Cancel goes back to Assign an order, and once saved the button reads **✎ 278792: change its boxes**. The operator has the same button on the station: under **Ships with** on Set up the order, and on the Packing screen's **🚚 Ships with** panel beside an order "not in Jersey QC" (for when it was not typed in before); there the form types on the screen's keys, except the quantity boxes, which take only their ▲ ▼ arrows (14 Dec 2026).

**Several teams in one box** (11 Dec 2026): in a box's **Team** list pick **All teams**, or **Several teams…** and tap the teams that are in it. Each team gets its own row of sizes (type how many of each size for that team), with the box's total under them; the caps still count the whole order. A box left open for an order sorted by team is taken for every team in it.

**Since 16 Dec 2026 (shipments)** the form's boxes are numbered by the shipment ("this order's own boxes are numbered by the shipment, from Box 4"), and a box left open goes to the shipment: the stations of its other orders see it on their Packing screen as let go, and take it over. Saved again, its boxes keep their numbers; a box a station has taken over since can't change. The stations no longer have the form (the Packer packs such orders).

**The Shipment card** (16 Dec 2026): an order's view (Open, Summary tab) shows **🚚 Shipment** for an order that ships with others: every order and where it is (finished, on Station 1, not started; inspected, counted, packed by the Packer, packed outside Jersey QC), every box (closed where, open at which station or let go, which orders are in it, its weight), and **Complete · Box N of Y** once every order is finished and every box closed. A shipment completed by an order typed in here has no station to print its outside labels: **🖨 Print every box's Box N of Y** prints them once, on the station picked under the board's **🖨 Print** (Labels print on). If every order is finished and a box is still open (the last order was typed in here, or a station let its box go), the card says so in red with **Box N done here**: type its weight if there is a scale (or leave it blank), and its packing list prints on that station; the last one completes the shipment.

**A box left open for an order already running or finished** (11 Dec 2026): the Packing screen's 🚚 Ships with panel names it, "📦 Order 278805 left Box 1 open for this order", with **Take it as a box of this order** (it joins the Open boxes) or **Not this order**. On an order already finished, taking it opens the order again (as **← Back to this order** does); finish it again once the box is closed.

**Three or more orders in one shipment** (11 Dec 2026): the form gets every Ships with number. Say order 278791 is done in Jersey QC and 278792 and 278793 were packed by hand. Save 278792 first: Box 1 and Box 2, and Box 3 with **Left open for …** ticked. Then open 278793: Box 3 of 278792 is already on the form as **Into Box 3 of 278792** (type what 278793 put in it; ✕ takes it off), a line says "The shipment has 3 boxes already (order 278792: 3): this order's own boxes go on from Box 4", and its own boxes read Box 4, Box 5. The box labels print the same way: Box 1 and 2 of 5 for 278792, Box 3, 4 and 5 of 5 for 278793.

1. **Order number**: Paragon and the website fill the customer and the order's sizes and teams, where the server has the order lookup. An order found in neither cannot be saved.
2. **Customer** and **Ships with** (the Jersey QC order it ships with).
3. One card a box: **Team**, **Style** if any, and how many of each size (**＋ size** adds a size). **＋ Add a box** for the next one.
   - Packed first, outside: tick **Left open for …** on a box the Jersey QC order is to fill. The form says how that order is sorted (by team, by size, not sorted; when nobody knows yet, pick it) and, on an order sorted by team, offers **its own teams as buttons**: pick one, never type it. A green line says "✓ 278186's station will take this box for Hawks"; an amber one says why it would not (a team that order does not have, none of its sizes, two boxes for one team). That order's station takes the box at its start, or, if it is running already, is told and takes it then.
   - Packed after the Jersey QC order: **＋ Into Box N of …** is a box that order left open; its team fills in as that box's team is written. Type what went into it. Still not full? Tick **Still not full: leave it open for …**: the next order of the shipment takes it, with everything in it.
4. The line under the boxes says how many are packed against the order and which size is short or over. **Save order …**.
5. **Saved before?** Type its number: its boxes come back as they were saved. A box a station has taken since shows **🔒 Taken by Station 1 (order 278186)** and cannot change here (the station holds those garments now); a save that would change it is refused.
6. **Its box labels**: **🖨 Print its box labels** on the Saved message, or **🖨 Box labels** on the order's row of the Orders tab. The Print menu opens on that order. Each box it still holds shows its number in the shipment ("Box 1 of 3 of the shipment") and prints the outside labels (ID and detail; the weight square blank, to write in) and the packing list, laid out as every box's. Its pieces are under their style on the list ("7190-H · 278185 BY HAND · 6 pcs"). A box it left open for another order is greyed ("went on with order 278186: labelled there"): the order that closes it labels it. The boxes are numbered in the order the orders of the shipment finished: saved before the Jersey QC order finished, its boxes come first.
7. **The form keeps what you typed**: a click beside it does nothing; ✕, Cancel or Esc asks "Close without saving?" when something is typed. A box's **Team** is a drop-down of the teams of the order and of the Jersey QC order it ships with (**Type another…** for one not listed, ↩ back to the list); with no teams known yet it is a box to type in.
8. **Sizes and extras** (10 Dec 2026): the order's sizes show as a table, a row of sizes over a row of how many. Each box's sizes are a table of the same kind: the same columns, with a box to type in under each size and the box's total at the end. A size can't take more than the order has, over all its boxes (typing more puts in the most it can take, and says so). More of a size, or a size the order does not have: **＋ Extras** on the box, pick the size, type how many. The total line reads "Packed 13 of 13 + 2 extras".
   The size boxes always follow the order found: change the order number after typing and each box takes the new order's sizes; what was typed for a size it does not have, or more than it has, moves to that box's Extras, and an amber line says what moved and why. A box a station has taken is never changed.
9. **Left open, said plainly**: tick **Left open for …** only when that order's jerseys go into this same box. A box left open that its station would never take can't be saved: pick its team, or untick it. On **Assign an order** for that order the box is named ("📦 Order 262598 left Box 1 open for this order"), and the order is sorted the way the box is; sorted otherwise by hand, a warning says the station will ask, with a button to sort like the box. On the Ships with chips: **packed by hand** for an order typed in here, **not sent to a station yet** for one only in Paragon or on the website.

Saved, it counts like a finished order: the shipment's "Box X of Y" includes its boxes, the STILL TO COME list leaves it out, and it shows in the Orders list and the day sheet under **Outside Jersey QC**. Only its counts are kept, no scans or flags. Saving the same order again replaces it.

**On the Orders tab** (10 Dec 2026): a running order with a box left open for it that its station has not taken yet says **"278185's box is left open for 278186."**; an order packed outside Jersey QC with a box left open for it says the same, with **Put pieces in it**. A finished order whose outside labels say "Box X of Y" with a Y the shipment no longer has (another order of it was recorded after they printed) says **"Box labels out of date: printed as of 2, the shipment is now 4 boxes."** with **🖨 Print them again**: the Print menu opens on that order, its outside labels print with the new count on the printer picked, and the line goes.

### The Repairs tab

Every garment flagged and not back yet, from every order of the last 90 days.

- The chips at the top say where they went and how many: **REMAKE**, **STITCHER**, **DECORATION**, **CLEANING**, **CHECK ORDER** …, and **Over 7 days**. Tap one to see only those; **All** shows everything again. The search finds an order, a number or a name.
- One line per order: the customer and teams, the station, where its garments went, how many are out and the oldest. Tap it to see its garments, one line each: number, name, size, reason, tag, how many days, the station, and **📷** for the photos.
- **A garment leaves the list by itself** when it is passed back at any station, or settled in the Unfinished orders.
- **Close…** is for a garment that will never come back through a station. Say why: **Shipped short**, **Remade**, **Thrown out** or **Other**. **Close all N…** closes an order's garments together. A close cannot be undone; a closed garment comes back on the list only if it is flagged again later.

**What the tags mean:**

- **REMAKE** (weighs most): made again in full. Holes in garment, Bad sublimation, Color mismatch, Bad artwork.
- **DECORATION**: a pink slip to decoration. The Decoration faults (Missing name, Wrong logo, Twill peeling …), the STOP sign.
- **STITCHER**: to the stitcher. The Sewing faults (Bad stitching, Missing tape, Wrong label, Missing label …), No size tag, a loose thread that needs the stitcher.
- **CLEANING**: back to cleaning. Dirt that will not come out, Marker or pen that will not come out.
- **CHECK ORDER**: Not on the roster, Duplicate or Wrong order form: check it against the order.
- **SIGN OFF**: a garment typed in or not read: sign it off.
- **DECIDE**: Other, or anything else: your decision.
- **EXTRA**: a garment with no roster line of its own.

### The Reports tab

Pick the days with the day menu (the same as on Orders: today, the five days before, a date or a range), then **⬇ Download** on the file you want:

- **Day sheet**: every station: garments per hour, time per garment, flag rate, each operator, defects by category, every scan.
- **Damage report**: every flagged garment with its photos. **Where** says where the damage was marked ("Not marked" when the operator skipped), **Garment** which outline it was marked on.
- **Not confirmed**: every garment read and never passed or flagged, with its picture and the box to look in.
- **Compare days**: by day, by operator, by station, by part of the day, defects by day. Over the range picked, or the 7 days up to the day picked.

Over a range, each file covers every day in it that has scans.

### Print an order's labels again (🖨 Print)

**🖨 Print** in the board's header prints anything an order of the last 90 days printed, again.

1. Type the **order number** and press **🔎 Find** (or Enter). Tap the order in the list; an order run twice shows twice, with its day and station.
2. **Labels print on**: pick the station whose label printer to use. The printer the labels will go to is shown beside it. The board remembers your choice for next time.
3. Print what you need. Every label the app has is there:
   - the team or size labels (all, or one team);
   - every packing list, or one box's;
   - a box's outside labels: **Outside, both** (the pair), or the **ID** label or the **Detail** label alone;
   - a box's **NOT IN BOX** list (what its team or size lacks, and why);
   - the DAMAGED box's label and the **Missing list**;
   - under **The other lists**: every **NOT IN BOX** list of the order, the **EXTRAS & DUPLICATES** list and the **DAMAGED list**;
   - the sign-off ticket and the flag tickets (one, or all).

   More than 30 labels asks first.
4. **🖨 Print on Letter** at the bottom opens the same Letter dialog as the order view (below): order summary with the lines to sign, Missing list, DAMAGED list, Extras & duplicates, on the office printer.

The line under the search says what printed and on which printer, or why it did not ("no label printer for Station 2"). Esc closes the Letter dialog first, then the menu.

### Print on Letter paper (8.5 × 11 in)

The station prints the box paperwork (only once the order is complete), the NOT IN BOX lists, the open-items lists (MISSING, DAMAGED, EXTRAS & DUPLICATES) and the sign-off ticket on labels. The order summary is yours, on the office printer, and the same lists print there on Letter paper when you want them on paper.

1. Open the order: **Open the order** in a station's panel, or **Open** on the Orders tab (also an order of a past day). Or use **🖨 Print** in the header, find the order and press **🖨 Print on Letter** (then go on from step 3).
2. Press **🖨 Print on Letter** in the order's header.
3. Tick the parts you want (the first four are ticked to begin with; each says how many garments it has):
   - **Order summary**: the order, customer, teams, station, operator, date and finish time; the counts (on the roster, passed, flagged, marked missing, not scanned, extras and duplicates) with the sum spelt out; the passed garments per size; the boxes; and two lines to sign, **Operator** and **Supervisor** (name, signature, date). This is the sign-off sheet.
   - **Missing list**: every roster garment in no box, by number, with why (flagged with the reason, marked missing, not scanned).
   - **DAMAGED list**: every garment in the DAMAGED box (flagged now), with the reason and the time it was flagged.
   - **Extras & duplicates**: every flag with no roster line of its own (not on the roster, no size tag, duplicates), also the ones already dealt with.
   - **Every garment by box** (8 Dec 2026; not ticked unless you tick it, as it runs to pages on a big order): every garment of the order, box by box (an open box says so), then **Not in a box**, each with its number, name, team, size and status: passed, flagged, missing or not scanned. Garments with no name and no number are one line a kind ("24x Laces").
4. Press **🖨 Print** and pick the office printer in the browser's print window.

Each part starts on a new page, with the logo, the order number and the column headings (white on black) repeated on every page. A part with nothing in it prints "None.".

### Unfinished orders

**⏸ Unfinished · N** in the header opens every order put aside with Finish later (the Orders tab lists them too). Each shows how long it has waited (amber from 2 days, red from 5).

- **Search** by order number.
- **→ Station 1 / 2 / 3** gives an order to that station (tap again to take it back). **Free it** frees an order a station left open.
- **✓ Settle**: tick the garments still out, then:
  - **✓ Back and good**: they count as passed ("checked off by supervisor");
  - **📦 Ship short**: the order goes without them.
  Extra garments are closed either way. When nothing is left out, the entry closes. Settling is refused while a station has the order open.

### Sign out

**Sign out** in the board's header ends your session on this PC.
