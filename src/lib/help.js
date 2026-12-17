// help.js: the Help screen's topics (the owner, 1 Dec 2026). A cheat sheet inside the app, so an
// operator who is stuck finds the next step without someone standing beside them.
//
// Every topic is plain data:
//   id        unique, used by "Next" links, the CHANGELOG's Help line and the tests
//   board     true = a supervisor board topic (the board's Help lists only these)
//   group     "screen" (On my screen now), "howto" (How do I…), "wrong" (Something is wrong),
//             "words" (What does this mean)
//   screens   the screens whose Help lists this topic (see HELP_SCREENS); the station header's
//             Help ("main") lists every station topic, the board's ("board") every board topic
//   title, when ("When you see this"), steps ("What to do"), watch (the amber "Watch out" box)
//   picture   a small drawing of the screen (HelpPicture in App.jsx), optional
//   next      ids of the topics to read next
//   words     more words the search finds it by
//   added, updated   dates (YYYY-MM-DD). A topic changed after the Help launch shows under
//             "What's new" for 14 days, tagged New or Changed.
//
// In the texts, **Button name** is drawn as a button. A step that starts with "• " is a point
// under the numbered step before it.
//
// THE RULE (the owner, 1 Dec 2026): every change made or merged onto development that adds a
// feature, or changes what an operator or the supervisor sees or does, updates its topics here in
// the same commit (and sets `updated`), and its CHANGELOG entry ends with a "- **Help:** ids" line
// (or "- **Help:** none — why"). src/lib/__tests__/help.test.js fails otherwise.
//
// No React and no config.js here (like labels.js): the tests read it as it is.

export const HELP_LAUNCH = "2026-12-01";
export const NEW_DAYS = 14;

export const HELP_GROUPS = [
  { id: "new",    label: "What's new" },
  { id: "screen", label: "On my screen now" },
  { id: "howto",  label: "How do I…" },
  { id: "wrong",  label: "Something is wrong" },
  { id: "words",  label: "What does this mean" },
];

// The screens Help can be opened on, and the name shown in its title ("Help · Packing").
export const HELP_SCREENS = {
  main:         "Everything",
  signin:       "Signing in",
  resume:       "Resume",
  setup:        "Setting up the order",
  setout:       "Set out the teams",
  green:        "Green screen",
  yellow:       "Yellow screen",
  red:          "Red screen",
  already:      "Already done",
  flag:         "Flagging",
  flagged:      "Flagged screen",
  clean:        "Clean it / cut it now",
  byhand:       "By hand",
  blanks:       "Count garments",
  notconfirmed: "Not confirmed",
  packing:      "Packing",
  print:        "Print menu",
  finish:       "Finish order",
  done:         "Order is done",
  later:        "Finish later",
  stillout:     "Still out",
  history:      "History",
  issues:       "Missing · Dup · Flag",
  settings:     "Settings",
  board:        "Supervisor board",
};

// The result screen's mode (ScanOverlay `state.mode`) → the Help screen it opens on.
const OVERLAY_SCREEN = {
  confirm: "green", done: "green",
  pick: "yellow", close: "yellow",
  flag: "red",
  duplicate: "already",
  supervisor: "flagged",
  locate: "flag", reasons: "flag", listFlag: "flag", offSize: "flag",
  clean: "clean",
  manual: "byhand",
};
export function helpScreenOfOverlay(mode) { return OVERLAY_SCREEN[mode] || "main"; }

const D = HELP_LAUNCH;
const T = (o) => ({ board: false, added: D, updated: D, next: [], words: [], ...o });

export const HELP_TOPICS = [
  // ── On my screen now ───────────────────────────────────────────────────────────────
  T({
    id: "green", group: "screen", screens: ["green"], picture: "green", updated: "2026-12-15",
    title: "Green screen: one garment fits",
    when: "The camera read the garment and one roster line fits. The number, name and team are on the left; the SIZE and the BOX are on the right.",
    steps: [
      "Look at the pill in the header: **Inspect fully** or **Quick look**.",
      "Inspect fully: tick every check (Decoration, Size tag, Fabric damage, Holes, Thread damage). Each press of the **pedal** ticks the next one, or tap a check.",
      "Quick look: look at Decoration and Size tag (shown big). Usually there is nothing to tick.",
      "Order set up with a **Hand tag**? **Hand tag** is a tick on every garment, a quick look too: tick it once the tag is on.",
      "When every check is ticked, **✓ Confirm** unlocks. Press the **pedal** or tap it.",
      "Put the garment in the BOX shown on the screen. No BOX on the screen? Put it on its team's (or size's) spot on the table.",
      "The order notes are in the header, not on this screen. A goalie size reads **AG-XL** (YG-M for youth, LG-M for ladies).",
    ],
    watch: "Something wrong with the garment? Press **🚩 Flag**, never Confirm. An amber line \"Camera could not see the whole number — check it is #N\" means: look at the number yourself before you confirm. Retry on this screen is a mouse click only, so a stray key never passes a garment.",
    next: ["flag", "inspect", "stopsign", "wrong-green"],
    words: ["green", "confirm", "pass", "box", "size", "tick", "check"],
  }),
  T({
    id: "stopsign", group: "screen", screens: ["green", "setup"], picture: "stop",
    title: "Dark yellow green: STOP sign not seen",
    when: "Only on an order set up with a STOP sign. The green screen is dark yellow: the camera did not see the red STOP patch, or it is in the wrong place, or turned.",
    steps: [
      "Look at the garment for the STOP patch.",
      "Tap the **STOP sign** tick.",
      "A question fills the screen. **✓ Yes**: the patch is there and right; it is ticked.",
      "**No**: the garment is flagged (missing STOP sign, wrong place or turned).",
      "**← Back** leaves it as it was.",
    ],
    watch: "These answers are taps only: the pedal does nothing while the question is up.",
    next: ["green", "flag"],
    words: ["stop", "patch", "red"],
  }),
  T({
    id: "yellow", group: "screen", screens: ["yellow"], picture: "yellow", updated: "2026-12-14",
    title: "Yellow screen: pick the garment",
    when: "The camera was not sure, or more than one roster line fits (two #23s on different teams). The number read is at the top; a ? beside it means the camera doubted it.",
    steps: [
      "Look at the garment's size tag and its name.",
      "Find the row with the same size and name. The size is big on the right of every row (a goalie size reads **AG-XL**); what tells the rows apart is in amber. On an order sorted by size the rows show no team or style: any row of that number and size will do.",
      "A name almost the same as the one read has the letters that differ marked in amber, with a line under it: \"roster has an extra E\" (the roster says STEPHEENSON, the garment STEPHENSON). Check the garment; if it is that player, pick the row.",
      "Tap the row, or move the highlight with **↑** (or A) and press the **pedal**.",
      "You get the green screen for that garment. Check it and confirm.",
      "Picked the wrong row? Press **← Back to the list**.",
    ],
    watch: "The list starts with the size you passed last, so a bundle of one size is one pedal press each. A 6 and a 9 look alike upside down (so do 18 and 81, 66 and 99): when both are still open, both are listed. Check the size tag. A row with a blue bar is a garment coming back (from repair, or found after it was marked missing).",
    next: ["yellow-none", "green"],
    words: ["yellow", "list", "pick", "choose", "size tag", "twin", "6", "9"],
  }),
  T({
    id: "yellow-none", group: "screen", screens: ["yellow", "red", "flag"],
    title: "The garment is not on the list",
    when: "None of the rows on the yellow list is this garment, or a red screen says NOT FOUND.",
    steps: [
      "Bad photo (a fold, a hand, a crease)? Press **↻ Retry scan**.",
      "Still not there: press **🚩 Flag** and pick one:",
      "• **No size tag**: the garment has no size tag.",
      "• **Duplicate**: this garment already passed once. Pick its size.",
      "• **Not on the roster**: the number, name or size is not in this order. Pick its size (tick Goalie garment if it is one).",
      "Stick the ticket on it and put it in the **DAMAGED** box.",
    ],
    watch: "Picked the wrong size? Press **← Back · wrong size** on the flagged screen, throw away the tickets that printed, and pick again.",
    next: ["wrong-size", "flagged"],
    words: ["extra", "duplicate", "not on roster", "no size tag", "missing"],
  }),
  T({
    id: "red", group: "screen", screens: ["red"], picture: "red",
    title: "Red screen: NOT FOUND or COULD NOT READ",
    when: "The camera read something that matches no roster line, or could not read the garment at all.",
    steps: [
      "Lay the garment flat, back up, with nothing covering the number, and press **↻ Retry scan**.",
      "Still red: press **⌨ By hand** and type the number (and the name if you can).",
      "Not in this order at all: **🚩 Flag** → No size tag, Duplicate or Not on the roster.",
    ],
    watch: "Nothing is passed until you confirm or flag. A garment that went in a box without that shows under **Not confirmed · N** in the header.",
    next: ["byhand", "yellow-none", "notconfirmed"],
    words: ["red", "not found", "could not read", "unreadable", "error"],
  }),
  T({
    id: "scanfailed", group: "screen", screens: ["red"], picture: "red",
    title: "Red screen: SCAN FAILED",
    when: "The reading service did not answer (the network or the server).",
    steps: [
      "Press **↻ Retry scan**.",
      "Fails again: wait a few seconds and retry once more.",
      "Every scan fails: the server or the network is down. Stop and go and tell the supervisor (a call from Help cannot reach the board while the server is down).",
      "Meanwhile you can type garments in with **⌨ By hand**.",
    ],
    watch: "A red **Board offline** pill in the header as well means the server cannot be reached.",
    next: ["offline", "byhand"],
    words: ["failed", "network", "server", "internet", "error"],
  }),
  T({
    id: "already", group: "screen", screens: ["already"], picture: "already",
    title: "ALREADY DONE: scanned before",
    when: "This garment was passed (or flagged) earlier in this order.",
    steps: [
      "It passed before and you scanned it twice by mistake: **Skip**. The pedal does this.",
      "There really are two of this garment: **Duplicate**. It is flagged; pick its size.",
      "A bad read: **↻ Retry**.",
      "The screen says FLAGGED (it was flagged before): **Skip** is first. Only if it really came back from repair, tap **🔧 Back from repair — pass it** with the mouse.",
    ],
    watch: "The pedal never passes a flagged garment. A Skip keeps the read under Not confirmed until it is passed or flagged.",
    next: ["yellow-none", "notconfirmed"],
    words: ["twice", "duplicate", "skip", "repair", "done before"],
  }),
  T({
    id: "flagged", group: "screen", screens: ["flagged"], picture: "flagged", updated: "2026-12-08",
    title: "FLAGGED screen: ticket and DAMAGED box",
    when: "You flagged a garment. The screen shows the garment, the reason and your marks. Two flag tickets print.",
    steps: [
      "Take a ticket off the printer and stick it on the garment.",
      "Put the garment in the **DAMAGED** box (not in a team box, not on a spot).",
      "For damage you can see: press **Photo of the damage**, set the damaged part under the camera, press **Enter**. **Retake** or **Take another** if needed.",
      "Press **Continue**.",
    ],
    watch: "A garment with no name and no number (socks, a blank): its ticket shows its **size** big where the number goes and what it is under it (**A-L** over **SOCKS**). No ticket came out? Press **Reprint** on this screen. After a flag hands-free waits, because the flagged garment is still under the camera: press the pedal to scan the next one.",
    next: ["damaged-box", "printer", "wrong-size"],
    words: ["ticket", "photo", "damage", "continue", "damaged box"],
  }),
  T({
    id: "locate", group: "screen", screens: ["flag"], picture: "locate", updated: "2026-12-15",
    title: "Where is the damage",
    when: "After a reason you can point to, the garment is drawn from the FRONT and from the BACK, side by side.",
    steps: [
      "Tap the garment where the damage is. A red numbered spot appears. Left and right are as you look at that side on the table.",
      "Up to 5 spots (the admin panel can set another number), on the front, the back or both. Under the drawing they are written out (\"Front: left sleeve\").",
      "Wrong place? Tap the spot to take it off, or press **↶ Undo last mark**.",
      "Press **✓ Done · N marked**. The tickets print with the spots.",
      "Cannot point to it? **Skip — no mark**. The garment is still flagged.",
      "Tapped the wrong fault? **← Back** (or Esc) goes back to the list. Nothing is flagged until Done or Skip.",
    ],
    watch: "With nothing marked the pedal presses Skip; once a spot is on, the pedal presses Done. Finish order, Finish later and By hand are greyed until the flag is finished.",
    next: ["flagged"],
    words: ["mark", "spot", "where", "front", "back", "outline"],
  }),
  T({
    id: "clean", group: "screen", screens: ["clean", "flag"], picture: "clean", updated: "2026-12-01",
    title: "CLEAN IT NOW and CUT IT NOW",
    when: "You chose General › Spill or dirty or Decoration › Marker or pen on garment (a blue CLEAN IT NOW screen), or Sewing › Loose thread (a blue CUT IT NOW screen).",
    steps: [
      "Wipe the dirt or the marker off, or cut the thread off.",
      "It is gone: **It is clean now** / **It is cut now**. No ticket, no DAMAGED box: the garment carries on (back to the green screen, or it stays passed).",
      "It will not come off: **It will not come out** / **It needs the stitcher**. It is flagged and the app asks where.",
      "**Back**: nothing is flagged; you are back where you pressed Flag (the green screen).",
    ],
    watch: "A garment fixed at the station is still written down (\"Fixed at the station\") so the reports count it.",
    next: ["flag", "locate"],
    words: ["dirt", "mark", "stain", "spill", "dirty", "thread", "wipe", "cut"],
  }),
  T({
    id: "noview", group: "screen", screens: ["main", "red"],
    title: "\"No garment in view\"",
    when: "A short yellow notice: the camera saw an empty table, or fabric with no lettering.",
    steps: [
      "It is not an error, and nothing is recorded.",
      "Lay the garment flat, back up, with the number in view.",
      "Press the **pedal** to scan again.",
    ],
    next: ["scan"],
    words: ["empty", "nothing", "no name", "no number"],
  }),
  T({
    id: "setout", group: "screen", screens: ["setout"], picture: "setout", updated: "2026-12-02",
    title: "Set out the teams",
    when: "The first screen of an order: Set out N teams (or sizes, or The whole order in one place). Each row shows the team's (or size's) name, as on its label. No box is opened yet.",
    steps: [
      "Press **🖨 Print team labels** (Print size labels on an order sorted by size).",
      "Stick each label on the table where that team's (or size's) garments will wait.",
      "Put a **DAMAGED** box to the side for flagged garments.",
      "Press **Teams ready — start scanning** (Sizes ready on an order sorted by size).",
    ],
    watch: "Something wrong on the order form? Press **← Back** (or Esc) before you scan anything: the order is not started and the form comes back as you filled it in. A box left open by an order this one ships with shows here: use that box, no new label. A label lost later: Packing → **🖨 Team labels**, or the **🖨 Print** menu. Labels that print by themselves (Settings) print once an order: **← Back** and starting the same order again do not print them twice; **Print them again** always prints.",
    next: ["scan", "boxwords"],
    words: ["spot", "table", "labels", "start", "team labels", "size labels", "back", "wrong order", "change"],
  }),
  T({
    id: "done", group: "screen", screens: ["done"], updated: "2026-12-03",
    title: "\"Order N is done\", \"ships short\" or \"is waiting\"",
    when: "You pressed ✓ Finish order. It printed, and the order is still open on this station. **Done**: every garment passed and is in a box, so every box's labels printed. **Ships short**: the supervisor let the order go without some garments (📦 Ship short), so the boxes' labels printed, with the MISSING list of what follows for the order form. **Waiting**: garments are damaged or missing, so the boxes' labels did NOT print; the lists of what it waits for did.",
    steps: [
      "Done: the packing list is inside each box (it printed at Box done); tape it, stick the two outside labels on.",
      "Waiting: put the MISSING, DAMAGED and EXTRAS lists and the sign-off ticket with the order form (never in a box). Then **⏸ Finish later**: the order waits until the garments come back.",
      "A printer error: **🖨 Print the rest** prints only what did not come out. Labels came out wrong or got lost: **🖨 Print the lists again** prints it all again.",
      "Anything else: **🖨 Print something else**, or **📦 Packing**.",
      "Not finished after all: **← Back to this order**. Finish again later prints only what changed.",
      "Everything sealed: **New order →**. The station waits for the next order.",
    ],
    watch: "The sign-off ticket (Operator and Supervisor lines) goes with the order form. The pedal does nothing on this screen. If the server does not answer on New order, go and tell the supervisor; press \"Start a new order anyway\" only if they say the order is safe.",
    next: ["later", "print", "printer"],
    words: ["finished", "new order", "done", "waiting", "sign-off", "print the rest", "incomplete"],
  }),

  // ── How do I… ──────────────────────────────────────────────────────────────────────
  T({
    id: "signin", group: "howto", screens: ["signin"], updated: "2026-12-15",
    title: "Sign in",
    when: "The station shows the sign-in screen (at the start of a shift, or after Sign out).",
    steps: [
      "Pick your role: **Inspector** (checks and packs) or **Sorter** (sorts only). **Supervisor** opens the board.",
      "Pick the station you are at. A station shown in red is in use on another PC.",
      "Pick your name. Not there? Pick **Other** and type it on the screen's keys.",
      "Type **your own PIN** (the box says \"Your name's PIN\"; your supervisor sets it) and press **Sign in**. A name with no PIN yet, or **Other**, uses the station's PIN.",
    ],
    watch: "**Sign out** (top right) ends your shift at this station. The order stays saved.",
    next: ["setup", "sorter"],
    words: ["login", "pin", "role", "name", "station"],
  }),
  T({
    id: "setup", group: "howto", screens: ["setup"], updated: "2026-12-16",
    title: "Start an order",
    when: "The \"Set up the order\" screen: the order on the left, the garment on the right.",
    steps: [
      "Type the **Order number** on the keypad (**Done** puts the keypad away). On a server that has the order lookup, a green box appears under it: **✓ Order found in Paragon and on the website**, with the customer, due date, sizes, decoration and colours (the website gives them when Paragon has none). The customer, garment, STOP sign, how it is made and decorated, and the website's roster are filled in for you; a socks order gets its sizes and quantities. Check them.",
      "No green box (\"not in Paragon or on the website\")? Tap **📥 Assigned orders** and pick the order the supervisor sent (the top one is the one to do next), or tap **Roster file** and pick the file. No roster (socks and the like)? **✎ No roster - type qty for each size**.",
      "An order the supervisor sent comes with what they chose: the garment, the boxes, and whether it has a STOP sign. Check them; you can still change them.",
      "A roster file or the supervisor's roster always wins over the website's. Anything you change by hand stays.",
      "**Customer**: printed on the box's outside label. Left empty, the team name prints.",
      "**Ships with**: the other orders of the shipment. The orders link by themselves and share their boxes (see **Boxes shared by a shipment**). One of them packed by hand or from stock? The **Packer** packs it; one packed already is typed in on the board.",
      "**Ships with**: the other orders' numbers, only if they ship together.",
      "**Boxes**: By team, By size or Not sorted (it may say \"set by the supervisor\").",
      "**Garment type**: ECHL, ECHL replica, Cut & Sew (inspected as ECHL) or Sublimated. It decides the flag reasons offered.",
      "**Tacking**: **🧵 Has tacking** when the garments have the stitching round the neck. The flag menu then offers **Bad or missing tacking** under Thread damage.",
      "**Hand tag**: **🏷 Hand tag** when each garment gets a hand tag. Every garment then has a **Hand tag** tick on its green screen.",
      "Logos pressed on? Pick **Pressed Logos** under how it is decorated: the Decoration check is asked.",
      "**How it is made**: filled from Paragon when the order was found (check it). Not found? Tap **📄 Paragon order form (PDF)** and pick the order's PDF: it ticks how the garment is made (Cut & Sew, Knitted), how it is decorated (Tackle Twill, DTF, …) and Stock, and fills the order number and customer when they are empty. Tap a line to change it. It decides the checks on the green screen.",
      "**STOP sign**: only when the garments carry the red STOP patch.",
      "**Garment**: the outline you tap when you flag (picked from the file when it has a Style column).",
      "Press **Start order →**.",
    ],
    watch: "A red line under How it is made (\"No check is set up for …\") means the order cannot start: call the supervisor, an admin adds a check for it. An order already open on another station is greyed (\"In progress on Station N\"). **⏸ Unfinished orders** picks up an order put aside with Finish later. Started it with a mistake? **← Back** on the next screen (Set out the teams) brings this form back as you filled it in.",
    next: ["setout", "pickup", "typed-order"],
    words: ["roster", "file", "order number", "customer", "ships with", "garment type", "new order", "lookup", "paragon", "website", "due date", "colours", "rush", "construction", "made", "decorated", "pdf", "order form", "stock"],
  }),
  T({
    id: "scan", group: "howto", screens: ["main"], updated: "2026-12-07",
    title: "Scan a garment",
    when: "The order is open and the camera picture is on the screen.",
    steps: [
      "Press **Start camera** once at the start of the order.",
      "Picture the wrong way round? **↻** beside ■ turns it a quarter turn each tap; this PC keeps it.",
      "Lay the garment flat under the camera, back up.",
      "Press the **pedal** (or **⚡ SCAN**).",
      "Answer the green, yellow or red screen.",
      "Hands-free is off unless it is switched on in **⚙ Settings** → Camera. When on, the app scans by itself when the next garment lies still, 3 seconds after a confirm, and **⏸ Pause scan** / **▶ Hands-free** beside SCAN pauses it.",
    ],
    watch: "With hands-free on, after a flag it waits: press the pedal to scan the next garment, and hands-free comes back.",
    next: ["green", "yellow", "red", "retry"],
    words: ["camera", "pedal", "hands-free", "auto", "start", "rotate", "turn"],
  }),
  T({
    id: "retry", group: "howto", screens: ["main", "green", "yellow", "red"], updated: "2026-12-02",
    title: "Retry: read the same garment again",
    when: "The photo was bad, or you want the camera to look again.",
    steps: [
      "Press **R** or **↻ Retry scan**.",
      "The garment is NOT passed: an amber strip says \"#N is NOT checked\" until the next scan.",
      "Scan it again and answer the screen.",
      "Changed your mind? Tap the amber strip: the same screen comes back.",
      "To look at the roster or Not confirmed without answering the screen, tap **⏸ Put aside** (top left). Hands-free then waits for the pedal; the amber strip brings the screen back.",
    ],
    watch: "Not confirmed, not in the box. On the green screen Retry is a mouse click only. After a break, the idle screen asks \"Back at work?\" first, and tells you if a garment was left on the screen NOT confirmed.",
    next: ["notconfirmed"],
    words: ["again", "rescan", "retake"],
  }),
  T({
    id: "byhand", group: "howto", screens: ["byhand", "red"],
    title: "Type a garment by hand",
    when: "The camera cannot read a garment.",
    steps: [
      "Press **⌨ By hand** (or the W key).",
      "Type the number, and the name and team if you can, on the screen's keys.",
      "Save.",
      "• One roster line fits: the same green screen as a scan. Confirm it (\"Entered by hand\").",
      "• Several fit: pick from the list, as on the yellow screen.",
      "• \"#88 is not on the roster\": **← Back** (the pedal) to fix a typo. If the number is right, press \"#88 — not on the roster\", then **🚩 Flag**.",
    ],
    next: ["green", "yellow-none"],
    words: ["type", "manual", "keyboard", "hand"],
  }),
  T({
    id: "blanks", group: "howto", screens: ["blanks", "main"], updated: "2026-12-14",
    title: "Count garments with no name or number (socks, blanks)",
    when: "The count screen: a non-rostered order (socks and the like) opens it by itself; on another order the green **✋ Count garments · N** button beside Start camera opens it.",
    steps: [
      "Tap the size you are working on in the row at the top, or turn the mouse wheel: down for the next size, up for the one before. Each tab shows the size alone (two tabs of the same size say the team and style under it). Three boxes: the size big on the left (**Working on**), the count top right (**7 / 24** with Passed, On the table, In boxes, To count), what to check bottom right.",
      "Inspect the garment in your hand. On Inspect fully, tick every check; on a quick look, just look at what it lists.",
      "Press **✓ Pass** (or the pedal: it ticks the next check first, then passes). One garment a press.",
      "Every pass turns the right side of the screen green for a second: **✓ PASSED · A-L · 7 of 24**. No green flash, nothing passed.",
      "Something wrong? **🚩 Flag** then:",
      "• **Damaged**: pick the reason, as on any garment.",
      "• **Duplicate**: one more of this size than the order has. It is flagged as this size.",
      "• **Extra**: a size this order does not have. Pick its size (Goalie if it is a goalie one).",
      "A garment of the order is not there? **❓ Missing** beside Flag, then **Mark one missing**: one of the size in hand goes on the MISSING list and the count needs one fewer. It turned up after all? **↶ Found one** puts it back to count.",
      "After a pass the pedal waits a few seconds before it passes again (**⏳ Next pass in 4 s** on the button): a second press passes nothing and says **Already passed**. Checks still tick at once. Tapping another size ends the wait.",
      "The bottom left says what you did last: **Last passed**, or **🚩 Last flagged** with the reason after a flag.",
      "Passed one by mistake? **↶ Undo** beside the count, or on the Last passed line, takes back the last pass.",
      "Each size says where its garments are: **40 A-S · 30 in boxes · 8 on the table · 2 to count** (under its tab, and in the count box of the size you are working on).",
      "On an order of garments with no name and no number, Packing, its Summary, Still out and Finish order say **to count** and **not counted** where a roster order says to scan.",
      "The **Pass** pill at the top says how many of the order passed, of how many (**1/72 Pass**; 9 Dec 2026, in place of \"71 still to pass\"). It and **Mis · Dup · Flag** at the top, and **🕘 History**, **🔧 Still out**, **🖨 Print** and **📦 Packing / Summary** at the foot, open their list or menu on top of this screen; closing it leaves you here. A flag opens over this screen too.",
      "**📷 Camera** at the top right (or Esc) leaves the count screen for the camera screen and the order's list.",
    ],
    watch: "The top shows the order's Pass and Mis · Dup · Flag counts; the bottom has History, Still out, Print, Packing / Summary and Finish later, so you never need to leave it. A size you finish stays on the screen: tap the next size yourself (the pedal does nothing until you do). Switching size clears the ticks: they belong to the garment in your hand. Duplicate and Extra go in the DAMAGED box with their ticket, like any flag.",
    next: ["flagged", "socks-in-box", "later"],
    words: ["blank", "plain", "count", "no number", "socks", "pass", "duplicate", "extra", "non-rostered", "unrostered", "missing", "found"],
  }),
  T({
    id: "typed-order", group: "howto", screens: ["setup"], updated: "2026-12-02",
    title: "Start an order with no roster (socks, blanks)",
    when: "The order has no names or numbers (socks and the like): it comes with an order number and how many of each size, and no roster file.",
    steps: [
      "On Set up the order, tap **✎ No roster - type qty for each size**.",
      "Tap a size, type how many on the keypad, then **Add**. Do it for every size.",
      "• A goalie size: turn on **☐ Goalie** first, then tap the size (it becomes \"A-XL Goalie\").",
      "• Typed a wrong one? Tap its **✕**, or tap the size and **✕ Remove**. Tap a size again to change its number.",
      "• Under **Other**: **OSFA** (One Size Fits All), and **Other size** for a size not on the tiles.",
      "Tap **Done**. Pick what the garments are under **Garment** (Hockey socks…).",
      "Type the **Order number**. If they ship with a jersey order, put its number in **Ships with**.",
      "Press **Start order →**, then **Sizes ready**: the count screen opens.",
    ],
    next: ["blanks", "socks-in-box"],
    words: ["no roster", "socks", "sizes", "quantity", "goalie", "osfa", "non-rostered", "unrostered", "type the sizes"],
  }),
  T({
    id: "socks-in-box", group: "howto", screens: ["packing"], updated: "2026-12-16",
    title: "Put socks in a jersey order's box",
    when: "A non-rostered order (socks) ships with a jersey order whose last box is not full.",
    steps: [
      "On the jersey order, **Ships with** has the socks order's number (or the socks order names the jersey order). The two are one shipment: the jersey box that is not full stays open for it, nothing to choose at **Finish order**.",
      "Start the socks order. On **📦 Packing**, the jersey box is under **Open in the shipment** (\"Let go · nobody has it\", or \"At Station 1\"): **✋ Take it over**, or **＋ Put in here**.",
      "Count the socks, then **＋ Put in** on that box.",
      "When the box is full, **Box done**: it closes with the jerseys and the socks on its lists.",
    ],
    watch: "The two orders can run at the same time on two stations: both see the box. Sizes that do not fit go in a box of their own: **▶ Start Box N**.",
    next: ["shared-boxes", "openbox", "boxdone"],
    words: ["ship with", "ships with", "socks", "share", "open box", "half full", "leave open"],
  }),
  T({
    id: "hand-packed-box", group: "howto", screens: ["packing"], added: "2026-12-10", updated: "2026-12-10",
    title: "A box from an order packed by hand",
    when: "This order ships with an order that was packed on paper, outside Jersey QC, and that order left a box open for this one.",
    steps: [
      "The supervisor types that order in on the board (**📦 Packed outside Jersey QC**) and ticks **Left open for …** on the box.",
      "Start this order. The set-out screen says \"Already open: 14 from order 278185 in it\": use that box, no new label.",
      "On **📦 Packing** the box's card says **Also in it from order 278185 (packed by hand)**, with each style and its sizes (\"7190-H A-M ×4 · A-L ×8\").",
      "Fill it with this order's garments as usual, then **Box done**. Its packing list has a line for each style of the other order (\"7190-H · 278185 by hand\") with how many of each size.",
    ],
    watch: "The outside label's Box X of Y counts the other order's boxes too, so this order's boxes may start above 1. If the supervisor types the box in after this order started, a blue strip says \"Order 278185 left a box open for this order\": if this order's jerseys go into that same box, press **Take it as a box of this order** (it gets a free box number if this order has that one); if not, **Not for this order**. **Finish order** waits until each such box is answered.",
    next: ["openbox", "boxdone", "socks-in-box"],
    words: ["packed by hand", "paper", "outside jersey qc", "ship with", "ships with", "style", "open box", "already open", "waiting for this order", "take it"],
  }),
  T({
    id: "flag", group: "howto", screens: ["flag", "green"], updated: "2026-12-14",
    title: "Flag a faulty garment",
    when: "The garment has a fault and must not go into a team box.",
    steps: [
      "Order set up with **Tacking**? **Bad or missing tacking** is under **Thread damage** (Hems and neck).",
      "On the green screen press **🚩 Flag**.",
      "Pick the category: **Decoration**, **Size tag**, **Fabric damage**, **Holes**, **Thread damage** or **General**.",
      "Pick the fault. The small line under a fault names its group (Name and number, Logo or crest, …):",
      "• Decoration: Missing name, Missing number, Names and numbers mismatch, Missing logo, Wrong logo, Bad placing or spacing, Bad artwork, Other decoration; on stitched orders also Wrong thread, Bad pressing, Missing stitching, Twill peeling; on sublimated orders also Bad sublimation, Color mismatch",
      "• Size tag: Wrong label, Missing label",
      "• Fabric damage: Spill or dirty, Marker or pen on garment (clean them at the station)",
      "• Holes: Holes in garment",
      "• Thread damage: Missing neck top stitch, Missing stitching (bottom hem or sleeve hem), Missing operation, Missing tape, Bad stitching, Loose thread (cut it at the station), Other sewing",
      "• General: Wrong order form, Other",
      "Wrong category? **← Back** (or Esc).",
      "Tap where the damage is, then **✓ Done** (Wrong label, Missing label, Wrong order form and each Other skip this).",
      "Stick a ticket on it, put it in the **DAMAGED** box, and press **Continue**.",
    ],
    watch: "Spill or dirty, Marker or pen and loose thread are fixed at the station first: see CLEAN IT NOW. Each Other flags at once, with nothing to type. Missing name, Missing number and Names and numbers mismatch show only for a garment that has a name or a number on the roster. This is the app's own list: the admin panel can rename, add, move or take off faults, so your station may show other words.",
    next: ["locate", "flagged", "clean", "flag-passed"],
    words: ["reason", "damage", "fault", "defect", "reject", "area", "category", "sewing", "decoration", "sublimation", "general", "spill", "marker", "hem", "logo", "label", "size tag", "fabric", "holes", "thread"],
  }),
  T({
    id: "flag-passed", group: "howto", screens: ["main", "history"],
    title: "Flag a garment that already passed",
    when: "You find a fault on a garment after you confirmed it.",
    steps: [
      "The last one: **🚩 Flag it** on the Last passed bar.",
      "An older one: **🕘 History** → Flag it, or its roster row's **Mark** menu → 🚩 Flag / damage.",
      "Pick the reason and mark where, as usual.",
      "Take it out of its box, stick the ticket on it, and put it in the DAMAGED box.",
    ],
    next: ["flag", "wrong-green"],
    words: ["after", "late", "later", "already passed"],
  }),
  T({
    id: "missing", group: "howto", screens: ["main", "issues", "notconfirmed"], updated: "2026-12-01",
    title: "Mark a garment missing, or un-check one",
    when: "A garment of the roster is not here, or one was passed by mistake.",
    steps: [
      "In the roster table, open the row's **Mark** menu.",
      "**Missing**: the garment is not here. If it was read earlier, a screen asks \"Wait — is #N really missing?\": **Look at the card** (Not confirmed), **Mark missing anyway**, or **Back**.",
      "On a passed row: **Un-check** (it goes back to be scanned) or **🚩 Flag / damage**.",
    ],
    next: ["find", "issues"],
    words: ["missing", "uncheck", "mark", "short"],
  }),
  T({
    id: "find", group: "howto", screens: ["main"],
    title: "Find a garment in the roster",
    when: "The roster table under the camera is long and you need one garment.",
    steps: [
      "Tap **Number or name** above the table and type on the screen's keys. A number finds that number exactly (7 is not 70).",
      "**Filters**: by box, done or to do, size and team.",
      "The sort menu: Size, Status, Name, Number, Team or Box.",
      "**Show all** clears the search and the filters.",
    ],
    next: ["missing"],
    words: ["search", "filter", "sort", "roster", "table"],
  }),
  T({
    id: "packer", group: "howto", screens: ["packing", "signin"], added: "2026-12-16", updated: "2026-12-17",
    title: "Pack an order (the Packer)",
    when: "An order with nothing to inspect (stock, blanks, garments already inspected): the Packer packs it.",
    steps: [
      "Sign in as **Packer** with the Packer's PIN. There is no station to pick.",
      "Type the order number on the keys. Its **🚚 Shipment** shows: every order of it and where it is, and its boxes (closed with their weight, open with where they are and how many are in them).",
      "Its garments come from the first place that has them: the roster the board sent, the website's roster, Paragon's sizes. Nowhere? **✎ Type the sizes** (the order-form grid). Typed sizes can't be more than Paragon has.",
      "An order running on a station says **Order N is on Station 1: pack it there**.",
      "An order put aside earlier says **⏸ Order N was put aside**: **⏸ Pick up N** carries on where it was left (its boxes, what is in them).",
      "**▶ Pack N**: the Packing screen opens with every garment on the table (nothing to scan).",
      "A whole size into a box: **All 8 into Box 4**, one tap (also a box of the shipment at another station). A size split between boxes: **＋ Put in Box N…** and type how many.",
      "No box with room? **▶ Start Box N** (the shipment's next number). **Box done** → weight → its packing list prints.",
      "**🏁 Finish order**: the order is recorded as packed, not inspected in Jersey QC.",
    ],
    watch: "A size that went into one box whole keeps its names on the packing list; a size split between boxes prints as **A-L ×8** (nobody saw which garment went where). The outside labels (Box N of Y) print when the whole shipment is complete.",
    next: ["shared-boxes", "boxdone", "finish"],
    words: ["packer", "pack", "stock", "packing table", "not inspected", "all into", "split size"],
  }),
  T({
    id: "shared-boxes", group: "howto", screens: ["packing", "finish", "done"], added: "2026-12-16", updated: "2026-12-17",
    title: "Boxes shared by a shipment",
    when: "This order ships with other orders. Their boxes and yours are the shipment's: **Open in the shipment** on **📦 Packing** shows every open one.",
    steps: [
      "A box on this screen says where it is: **● Here** (yours to fill), **At Station 2** (another station has it), or **Let go · nobody has it**.",
      "Any order of the shipment can go in any of its boxes, whatever the boxes are sorted by. A box at another station: **＋ Put in here** shows it in full here; it stays at that station.",
      "**⤴ Let it go** on your box: it stays open for the shipment and leaves your screen; another station, or the Packer, takes it over. What you put in it stays in it.",
      "A box let go: **✋ Take it over** makes it yours.",
      "**Box done** works from any station. The station that presses it weighs it and prints its packing list, with every order's garments in it. The other station's screen says **Box 3 was closed at Station 1**.",
      "New boxes get the shipment's next number: the button says **▶ Start Box 5**.",
      "Another order of the shipment not packed yet: **📦 Pack order 278468** (under the shipment line, at any station, not only the Packer) packs it here next. The Pack an order screen opens with its number filled in: check where its garments come from and press **▶ Pack 278468**. This order is finished, or else put aside (Finish later) with its boxes left open in the shipment. **← Back to order N** changes nothing.",
      "So either order can go first: pack 278468, then pick this order up again from **⏸ Unfinished orders** and fill the boxes 278468 left open; or pack this order, then 278468 uses its open boxes.",
    ],
    watch: "Two stations press Box done on the same box at once: only one closes it; the other is told where it was closed. The outside labels with **Box N of Y** print once every order of the shipment is finished and every box is closed, at the station that did the last of it: a card **🚚 Shipment complete** lists where each box is, to stick its labels on. An order that names a shipment already complete joins it; its labels print again, with the new Y, when it completes again: stick them over the old ones.",
    next: ["packing", "boxdone", "finish"],
    words: ["shipment", "shared box", "let it go", "take it over", "another station", "box closed", "ships with", "open in the shipment", "pack order", "pack the other order first"],
  }),
  T({
    id: "packing", group: "howto", screens: ["packing"], picture: "packing", updated: "2026-12-16",
    title: "Packing: what to do now",
    when: "**📦 Packing / Summary** (bottom left). The strip at the top says what to do now, with the one button that does it; what just printed shows in the same strip.",
    steps: [
      "Ships with another order? **🚚 Ships with … ✎ Change** (or **✎ Add a ships-with order** when there is none) adds or takes off a ships-with order number on the running order: type it on the keys, ✕ takes one off, **✓ Save**.",
      "Ships with other orders? **🚚 Shipment** is one line: every order of it and where it is (\"✓ 278436 finished · ● 278460 here · ● 278468 on Station 2\"). Every open box of the shipment is under **Open in the shipment**, whichever order or station started it: see **Boxes shared by a shipment**.",
      "A box an order packed by hand left open for this one shows as before: **📦 Order 278805 left Box 1 open for this order** with **Take it as a box of this order** or **Not this order**.",
      "An order of the shipment packed by hand is typed in on the board (Orders → 📦 Packed outside Jersey QC): its boxes join the shipment's, and a box it left open shows here under **Open in the shipment**, let go, to take over. Boxes are numbered across the shipment: the server gives each new box the shipment's next number (the button says **▶ Start Box 5**), so two stations never both make Box 4.",
      "Three lanes, left to right, as a garment moves: **On the table** (passed, no box yet), **Open** (boxes being filled), **Closed** (and the DAMAGED box under it).",
      "\"Now: keep scanning · N to go\": close, and carry on. You can start and close boxes at any time.",
      "\"Now: put the N garments on the table in a box\": press **▶ Start packing** (tap what goes in), or **＋ Put in** on an open box. A box holds only what you put in it: what passes later waits on the table.",
      "\"Now: close Box N, it is full\": press **Box N done**.",
      "\"Waiting on N damaged or missing\": every passed garment is in a box. Finish the order to print what it waits for, then **⏸ Finish later**.",
      "\"Now: finish the order · the outside labels print\": press **🏁 Finish order** (it prints the outside labels, **Box X of Y**, unless the last **Box done** printed them already).",
      "Each team's or size's card says how many of it passed, and how many are flagged or missing (**33 of 35 passed · 1 flagged · 1 missing**).",
      "A size with enough garments on the table and still to come to fill a box by itself says so on its card: \"A-L: 40 to go — enough for a box of its own (large)\". **▶ Start a box with these** starts it with that box marked. Only a suggestion, and only once the app has learnt enough weighed boxes.",
      "An order that ships with others shows **🚚 Ships with**: each other order with its customer, its boxes so far and what is still to come (\"not in Jersey QC\" when it was not done here), and the boxes of the whole shipment. A box that came from that order says **Also in it from order N**. Taking a box another order left open is enough: that order shows here even if nobody typed it in **Ships with**, and the outside labels count its boxes. That box is named for everything in it, counts the other order's garments too, and its outside label shows both order numbers (\"278186 + 278185\").",
    ],
    watch: "A box's packing list prints when you close it (**Box done**). Its two outside labels print once **every** box of the order is closed, as **Box 2 of 5** (Y counts the boxes of the orders it ships with too): at the Box done that closes the last box of a complete order, or at **🏁 Finish order**. **🖨 Print ▾** (top) has the team labels and the open items (MISSING, DAMAGED, EXTRAS) for the order form. The pedal does nothing on the Packing screen: touch the buttons. **Close** (or Esc) goes back to scanning.",
    next: ["startbox", "openbox", "boxdone", "shared-boxes", "summary"],
    words: ["pack", "boxes", "now", "seal", "waiting", "open items", "complete", "lanes", "table", "closed", "ships with", "shipment", "box of its own", "own box"],
  }),
  T({
    id: "startbox", group: "howto", screens: ["packing"], updated: "2026-12-14",
    title: "Start a box",
    when: "You are ready to put garments from the table into a box.",
    steps: [
      "Each team and size on Start a box says how many of its garments are **🚩 flagged** or **❓ missing**, so you know the box will be short of them.",
      "Take a box off the shelf. Press **▶ Start packing**, or **▶ Start a box for …** on a team's card.",
      "\"What size box did you take?\": tap **Bag**, **Small box**, **Medium box** or **Large box** (the one you really took). A bag is for one or two garments.",
      "\"What goes in it? Tap to choose.\": tap each team or size that goes in; all of it on the table goes in. Nothing is marked to start with (from a team's card: that team's sizes). Any mix of sizes and teams can go in one box.",
      "Chose more than one large box holds? Once the app has learnt the boxes well enough it says so in blue: **Too many for one box: fits in 1 large + 1 small**. It is advice: you still pick the box.",
      "Tap **▶ Start the box · A-L 30**. It gets the next number (Box 1, Box 2…). Nothing prints: the box's packing list prints when you close it. Too many for the box? **− Take out** on the box.",
      "A box holds only what you put in it. What passes later waits **on the table**: **＋ Put in** on the box, type how many.",
      "A flagged garment never goes in by itself: the card says \"1 flagged, not in a box\". **Put it in Box N anyway** puts it in; its list says FLAGGED, TICKET STAYS ON, and the ticket stays on until it comes back.",
      "**Extras & duplicates** have their own card, by size, with **＋ Put in Box N…**: the box list names them. On an order with no roster, **Use in place of a damaged one** puts a good duplicate in place of a damaged garment (the damaged one stays on the DAMAGED list).",
    ],
    watch: "Each size says where its garments are: \"40 A-S · 30 in boxes · 8 on the table · 2 to scan\". Started the wrong box and nothing is in it yet? **✕ Remove this empty box** on its card.",
    next: ["openbox", "boxdone"],
    words: ["new box", "open box", "start packing", "bag", "fits", "sizes", "some sizes", "pick sizes", "part of a team"],
  }),
  T({
    id: "openbox", group: "howto", screens: ["packing"], updated: "2026-12-08",
    title: "An open box: what is in it, take garments out",
    when: "Each open box is a card in the **Open** lane.",
    steps: [
      "The fill bar: green, amber from 75% (nearly full), red at 100% (\"Full by room: close it\"). It never closes a box by itself.",
      "Each size in the box has its line (\"40 A-S · 30 in boxes · 8 on the table · 2 to scan\").",
      "**＋ Put in (10)** (only when something is on the table): type how many on the keypad, or **All**, then **Put 5 in**. It names the ones going in, the lowest numbers first: take those. Tap a name to swap it.",
      "**− Take out**: type how many come out, back on the table. It takes **the last ones put in** first, and names them.",
      "**⚖ Weigh** over the weight limit (45 lb unless set): it says about how many to take out; **− Take out N…** keeps the weight and opens Take out with N filled in.",
      "**▼ Jerseys (N)**: the garments in the box; **✕ Remove** takes one out. A list shows 30: type the number to find one. A flagged garment put in anyway is marked FLAGGED.",
      "A garment taken out shows on the table at once: **＋ Put in** puts it straight back. **↶ Undo** in the strip takes back the last move.",
      "The box size (**Medium box ▾**): took a bigger box? Change it here; the fill bar follows.",
      "**⚠ Short N**: garments of its team or size are flagged or missing. Check before you seal.",
      "Un-checking a garment that is in an open box takes it out of the box.",
      "**⚖ Weigh**: put the box on the scale at any time and type its weight on the keypad. Once the app has learnt enough weighed boxes it says how many garments that weight is: \"≈ 27 by weight · 25 put in\". In amber (off by more than 2 and more than 5%): count the box, or check the weight.",
      "Counted the box and the number is different? **✎ Type the count** and type what you counted. Your count is kept with the weight and teaches the app; the box still holds what the screen says. Weighing again with nothing put in or taken out corrects the last weight.",
    ],
    watch: "One way in (the table card), one way out (the box card). An open box prints nothing until you close it with **Box done**.",
    next: ["boxdone", "boxlabels"],
    words: ["fill", "full", "short", "add", "also put in", "remove", "take out", "put back", "what is in", "contents", "box size", "change size", "bigger box", "empty box", "take a size out", "size out", "move a size", "new box", "weigh", "scale", "count", "it is", "by weight", "put in", "how many", "keypad", "over the limit", "too heavy", "lost count"],
  }),
  T({
    id: "boxdone", group: "howto", screens: ["packing"], updated: "2026-12-15",
    title: "Close a box: Box done",
    when: "A box is full, or its teams are all in it.",
    steps: [
      "Tap **Box done** on the box's card. There is nothing to count: the app knows what is in the box from the scans.",
      "\"What went in Box N?\": every size is ticked. Tap a size to take it out; **Pick jerseys** to tick single garments. What you leave out stays on the table for the team's next box. Press **Next**.",
      "Put the box on the scale and type its weight, then **Close the box**. No scale? **No scale right now** (the weight is left blank on the outside label, to write in).",
      "Once the app has learnt enough weighed boxes, the weight says how many garments are in the box (\"≈ 25 by weight · 25 put in\"; amber when they differ). Counted something else? **✎ Type the count**, type your count, **Use my count**: it is kept with the box (\"Packer counted 26\" on its row) and teaches the app. The packing list still names what the screen has.",
      "**How full is it?** (optional): tap **Room left**, **About right** or **Too full** before **Close the box**. It teaches the app what each size of box really holds; tap it again to take it back.",
      "Its **packing list** prints now: put it in the box, then tape it. Its two **outside labels** print with it, as **Box 1** (with the weight in its square): stick them on.",
      "At **🏁 Finish order** every box's outside labels print again, **Box 1 of 3**, **Box 2 of 3**…: put those on in place of the first ones.",
      "The packing list names a flagged garment put in anyway (**FLAGGED, TICKET STAYS ON**) and the extras and duplicates put in it (**EXTRA**, **DUPLICATE**, **IN PLACE OF A DAMAGED ONE**).",
      "• On a team's last box that still lacks garments, a **NOT IN BOX** list prints too: it goes with the order form, never in the box.",
    ],
    watch: "A garment back from repair whose team's box is closed: **Put it in Box N** on the team's card; open the box, put it in, and swap in the new packing list that prints. A closed box turns red when a garment in it was un-checked or flagged after it was sealed: open the box, take it out, and tap **I took it out**.",
    next: ["boxlabels", "packing"],
    words: ["close", "seal", "weight", "scale", "full", "count", "sealed", "un-check", "repair", "put it in", "took it out", "by weight", "it is", "my count", "how full", "room left", "about right", "too full"],
  }),
  T({
    id: "boxlabels", group: "howto", screens: ["packing", "print", "setout"], picture: "boxlabel", updated: "2026-12-16",
    title: "The labels a box gets",
    when: "The 2 x 3 in roll. Everything prints sideways except the flag ticket and the packing list, which print upright.",
    steps: [
      "Every label has a small circled mark in its top-right corner: **I** goes **inside** the box, **O** goes on the **outside**, **AK** stays **in the company**.",
      "**Packing list** (one copy, upright): it goes inside the box; it has the names in a grid: up to three sizes side by side, each with its heading and its garments on lines that run straight across; the next sizes start under the longest. A size of more than 13 takes two or three columns. A box of several teams has each team's name in black with a thin line under it. Need another? **🖨 Print** → the box → Packing list, or **🖨 Print again** on the closed box.",
      "**Outside labels**, two: the ID label (ORDER, the weight, the customer) and the detail label (the box and, on the right, \"128 of 1500 pcs\": the garments in this box of the whole order; each team and each size in its own little box). Stick both on the **outside**. No names of players on them. A box with many teams or sizes gets a second detail label.",
      "On the detail label, what the order is packed by reads **in this box / in the order**: packed by team, each team reads \"8/14\" (8 of its garments here, 14 in the whole order) and each size how many are here; packed by size, each size reads \"12/30\" and each team how many are here; not sorted, every little box just says how many are here. A little box with its **bottom half black** and white numbers means the rest of that team or size is in another box, or not packed yet.",
      "At **Box done** the packing list prints (it goes in before the box is taped) and the box's two outside labels, as \"Box 3\": stick them on. At **🏁 Finish order** every box's outside labels print again, as \"Box 3 of 5\", also when the order is not complete: put those on in place of the first ones. On an order that ships with others, Y counts their boxes too, and the order finished first has the first numbers (Box 1, 2, 3; the next one Box 4 on). On an order of one kind of garment with no names (blank hockey jerseys), the packing list is a size and its count a line, big, and neither label names the garment. A team in more than one box says on its packing list where the rest is (\"4 more in Box 2\").",
      "**Box N of Y** (16 Dec 2026): when the whole shipment is complete (every order of it finished, every box closed), the station that completed it prints every box's outside labels once, as \"Box 3 of 7\", and a **SHIPMENT** list of where each box is; a card on screen shows the same list (**🖨 Print them again** if the printer stopped). Finish order of one order of a shipment prints no outside labels.",
      "**NOT IN BOX** list (with a team's last box) and the **MISSING**, **DAMAGED** and **EXTRAS** lists: the company's, for the order form. Never put them in a box.",
      "An order keeps the labels it started with. If an admin changes a label's words or fields while your order is open, your order's labels stay as they were; the next order starts with the new ones.",
      "Admins can see and change the labels under **Admin panel → Labels**: each one's mark, when it prints, its words, corner mark, copies, on or off, and which fields show (and, for some, their order: tick a field, use the arrows; a padlock is a field it always has). The draft is drawn beside today's label and checked before it can be saved; the picture is approximate (the printer's letters are not in a browser), so a paper sample proves a label. A change applies to the next order; an order that is open keeps the labels it started with.",
      "Admins also choose **which label prints by itself, and when**, under **Admin panel → Labels → Print rules**. With nothing changed, every label prints when it always has. A label can be set to print only when you ask (the **Print** menu or **Print again**); the packing list and the flag ticket always keep their automatic print.",
      "There is no BOX label, count label, PASSED list or order summary label any more (the owner, 3 Dec 2026): the packing list and the outside labels say what is in a box.",
    ],
    next: ["print", "printer"],
    words: ["label", "list", "packing list", "outside", "count", "sideways", "upright", "portrait", "mark", "inside", "AK"],
  }),
  T({
    id: "change-label", group: "howto", screens: ["packing", "print", "setout"], added: "2026-12-03", updated: "2026-12-04",
    title: "Changing a label",
    when: "For admins, in the admin panel. The labels on the floor are the app's own until an admin saves a change; nothing here changes what an operator does at a station.",
    steps: [
      "Open **Admin panel → Labels**. Pick the label on the left: it is drawn from a sample order, the app's own beside what the floor prints now.",
      "On the right, change what it says (**Wording**), its **Corner mark**, whether it **Prints at all**, its **Copies**, and which **Fields** show (with the arrows, in what order). A padlock is a field the label always has. The flag ticket and the packing list have no **Prints at all** switch: they always print. The draft is drawn beside today's label and checked: a label that would run off the paper, overlap or print over itself cannot be saved.",
      "Press **Save**. The change log says what changed. It applies to the **next order** a station starts; an order that is open keeps the labels it started with.",
      "To choose **when** a label prints by itself, open the **Print rules** tab: a tick is an event that prints it (a garment is flagged, the set-out screen opens, Box done, Finish order on a complete or an incomplete order). With nothing changed: the packing list at **Box done**, the outside labels at Finish order on a complete order. The packing list cannot be taken off Box done, nor the flag ticket off the flag. Any other label can be set to print only on request: the page asks you to confirm that.",
      "A station's own switches in Settings → Label printer (flag tickets, box lists, team labels by themselves) still turn printing off. A label can always be printed on request from the **Print** menu.",
      "**Back to the app's own** puts one label, or every label, or every print rule, back as the code has it. **History** keeps the earlier sets with **Restore**; **Export** and **Import** carry a set to another server.",
      "The packing list's **Most columns** caps the columns it picks (it takes fewer when that takes no more labels), and \"4 more in Box 2\" on a split team can be hidden.",
      "The outside detail label's \"128 of 1500 pcs\" can be hidden (**The pieces in the box of the order**) and its words changed (**of**, **pcs**). Which little boxes read X/Y follows how the order is packed and is not a setting.",
      "Before a changed customer label (the outside labels, the packing list) goes live, print a **sample** on the Zebra and look at it: the picture on the screen is approximate.",
    ],
    watch: "A label set to print only on request is never printed unless somebody asks for it. Say so on the floor before you change it.",
    next: ["boxlabels", "print"],
    words: ["label", "admin", "print rules", "wording", "corner mark", "copies", "fields", "sample", "labels tab"],
  }),
  T({
    id: "summary", group: "howto", screens: ["packing", "finish"], updated: "2026-12-08",
    title: "The Summary tab and the open-items lists",
    when: "Packing → **📋 Summary**, or **📋 See the summary first** at Finish order.",
    steps: [
      "The counts: passed, missing, flagged, marked missing, not scanned.",
      "Every garment that passed, with its box.",
      "Every garment in no box, in three parts: flagged (with the reason), marked missing, not scanned. Then the extras and duplicates.",
      "An order of garments with no name and no number says **not counted** instead of not scanned, and names each garment by its item and size (**Hockey socks A-L**), not by a number.",
      "**🖨 Print open items** (top) prints what the order still waits for on labels: the MISSING, DAMAGED and EXTRAS & DUPLICATES lists. They go with the order form, never in a box.",
    ],
    next: ["finish"],
    words: ["counts", "missing list", "report", "totals", "open items", "damaged list", "extras"],
  }),
  T({
    id: "print", group: "howto", screens: ["print", "done", "setup"], updated: "2026-12-08",
    title: "Print anything again",
    when: "**🖨 Print** in the header, on the order screen and on the done screen.",
    steps: [
      "**Team labels** (or Size labels): the spot labels, all or one team.",
      "**The whole order**: every box's **Packing lists** (and, on the 2 x 3 in roll, its outside labels).",
      "**One box**: its **Packing list**, or its **Outside label** (\"Box 2 of 5\" once every box is closed; \"Box 2\" before).",
      "**Damaged box**: its label. **Missing**: the Missing list. **Flag tickets**: one, or all.",
      "**Order form**: the **Sign-off ticket** (Operator and Supervisor lines to sign).",
      "**Another order**: find an order done before (the last 90 days) by its number.",
    ],
    watch: "What you print here always prints, also when it printed before. Print buttons print on a click or a tap only: the pedal and Enter never print, so a held key cannot print the same label over and over. Labels always print on this station's printer. Over 30 labels it asks first. The DAMAGED and EXTRAS lists: Packing → **🖨 Print open items**. The order summary is the supervisor's, on Letter paper.",
    next: ["printer", "boxlabels"],
    words: ["reprint", "label", "ticket", "again", "sign-off", "signoff", "order form"],
  }),
  T({
    id: "finish", group: "howto", screens: ["finish"], updated: "2026-12-16",
    title: "Finish the order",
    when: "Every garment is scanned, flagged or marked missing, and the boxes are packed.",
    steps: [
      "Tap **🏁 Finish order** in the header (a click only; the pedal never finishes an order).",
      "Garments read but never passed or flagged come first: **Check them**, or **Finish anyway**.",
      "Read the confirm: the counts; a red block of garments **still on the table** (**📦 Pack them first** opens Packing; finished anyway, they go on the MISSING list as \"passed, in no box\"); an amber block of garments in no box.",
      "Ships with other orders? Nothing to choose: while another order of the shipment is still to come, the open boxes stay open for the shipment (the confirm names them) and leave this screen; whoever closes them prints their labels. When no order is left to come, every box must be closed first: the confirm lists them with **Box done** and **✓ Finish order** waits.",
      "• An order of a shipment (every order started since 16 Dec 2026): its boxes' outside labels (**Box N of Y**) print once the whole shipment is complete, at the station that completes it, with a card that lists where each box is. When this Finish completes it, the card comes up here.",
      "Press **✓ Finish order** (a tap: the pedal does nothing here). It asks nothing more: Finish order means the order is done and good. The not-in-box list is offered on **⏸ Finish later** instead.",
      "• Ships with other orders: a **STILL TO COME** list prints too, what the shipment still waits for: a line per other order (not started, to scan, flagged, on table, or not in Jersey QC yet) and a line per box left open for them.",
      "The confirm says what prints:",
      "• Complete order (every garment passed and in a box): every box's outside labels, **Box X of Y** (unless the last Box done printed them), and a packing list that changed since Box done. The sign-off ticket no longer prints by itself: **🖨 Print → Order form** prints it.",
      "• Shipping short (the supervisor marked garments 📦 Ship short): complete without them. The boxes' labels print, and the MISSING list names what follows. When it comes back: pick the order up, pass it, pack it in a new box, Box done, Finish: only that box prints; the boxes that shipped do not print again.",
      "• Not complete (damaged or missing garments): NO outside labels. The EXTRAS & DUPLICATES, DAMAGED and MISSING lists print for the order form. Then **⏸ Finish later** until the garments come back.",
    ],
    watch: "Nothing prints twice: a second Finish (after **← Back to this order**), Finish after Print open items, or a reload prints only what changed. After the last scan a screen counts what is still open, each kind apart: Damaged, Duplicate, Not on roster, No size tag (all with the supervisor, in the DAMAGED box), Missing and By hand. The Finish order confirm says the same under Open. A box still open at Finish prints with the weight square blank: close it with Box done first to have its weight printed.",
    next: ["done", "notconfirmed", "summary"],
    words: ["still to come", "ship with", "finish", "end", "close order", "complete", "sign-off", "incomplete", "waiting"],
  }),
  T({
    id: "notconfirmed", group: "howto", screens: ["notconfirmed", "finish", "later", "main"], picture: "notconfirmed", updated: "2026-12-02",
    title: "Not confirmed · N",
    when: "An amber pill in the header: garments the camera read that were never passed or flagged (a Retry, a Skip, a reload, a sign-out with a result up).",
    steps: [
      "Tap the pill. Each card shows the photo, what was read, the size and **the box it would go in**.",
      "Find the garment (look in that box first).",
      "Fine: **✓ Pass it**, then tap again to be sure. It goes in its box.",
      "Faulty: **🚩 Flag**.",
      "Not from this order: **Not this order** (tap again to be sure).",
      "Already scanned again and passed (red reads): **Scanned again — clear it**.",
    ],
    watch: "The pedal never passes, flags or clears a card: these are taps only. A garment that was read is not missing: at Finish order its card says \"is not missing: it was read at … most likely in Box …\". Find it and Pass it.",
    next: ["retry", "already"],
    words: ["unconfirmed", "not confirmed", "journal", "read"],
  }),
  T({
    id: "later", group: "howto", screens: ["later", "packing"], updated: "2026-12-16",
    title: "Finish later",
    when: "The order cannot be finished today (garments out for repair, missing, not scanned), or the done screen reads \"Order N is waiting\".",
    steps: [
      "Tap **⏸ Finish later** in the header, at the bottom of the 📦 Packing screen beside Finish order, or on the \"Order N is waiting\" screen.",
      "Read the summary: how many are done, what is still out, any Not confirmed.",
      "**🖨 Print the missing list and finish later** prints what is in no box, and why (the MISSING list; no packing lists), then saves the order. **⏸ Finish later, no print** saves it without printing.",
      "The whole order is saved on the server and the station is free. A printer that fails stops before saving, with the order still open, and says so.",
    ],
    watch: "The boxes' labels have not printed yet: they print when the order is picked up and finished complete. What already printed (the open-items lists, the sign-off) is remembered and prints again only if it changed. A box of a shipment that is still open stays open, let go: whoever picks the order up, or any station, taps ✋ Take it over on Packing.",
    next: ["pickup"],
    words: ["pause", "park", "tomorrow", "set aside", "unfinished", "not in box", "print the lists", "missing list"],
  }),
  T({
    id: "pickup", group: "howto", screens: ["setup", "stillout"], updated: "2026-12-14",
    title: "Pick up an unfinished order",
    when: "An order put aside with Finish later, on any station.",
    steps: [
      "On the order screen, tap **⏸ Unfinished orders · N**.",
      "Search by order number if needed, and tap the order.",
      "Scan a garment that came back as usual: the green screen says **🔧 Back from repair** or **✓ Found**. Check it and confirm.",
      "Every garment passed and in a box: **🏁 Finish order**. Every box's labels print now.",
    ],
    next: ["stillout"],
    words: ["resume", "unfinished", "continue", "repair", "came back"],
  }),
  T({
    id: "stillout", group: "howto", screens: ["stillout"], updated: "2026-12-09",
    title: "Still out · N",
    when: "**🔧 Still out** at the bottom (and on the count screen): what the order still waits for.",
    steps: [
      "The list: back from repair, missing, extra garments flagged, not scanned.",
      "A garment that is back: scan it, or **Pass it** here without the camera (tap twice to be sure).",
      "Passed here while boxes are open, it asks **where it goes**: tap the box (the one that already has its size comes first), or **Back on the table**.",
      "The list stays open: what you passed moves to **Passed now**, with its box.",
      "**Close** when you are done. Opened from the count screen, it takes you back there.",
    ],
    next: ["pickup"],
    words: ["still out", "waiting", "repair"],
  }),
  T({
    id: "history", group: "howto", screens: ["history"],
    title: "History",
    when: "**🕘 History**: every garment scanned in this order, newest first.",
    steps: [
      "Find the garment in the list.",
      "**Flag it** to flag a garment after it passed.",
    ],
    next: ["flag-passed"],
    words: ["log", "past", "list"],
  }),
  T({
    id: "issues", group: "howto", screens: ["issues"],
    title: "Missing · Dup · Flag",
    when: "The **⚠ Mis · Dup · Flag** pill in the header: three lists of this order.",
    steps: [
      "**Missing**: the garments marked missing.",
      "**Dup**: the duplicates (a garment that came twice).",
      "**Flag**: the flagged garments and why.",
    ],
    next: ["missing", "summary"],
    words: ["missing", "duplicate", "flagged", "lists"],
  }),
  T({
    id: "settings", group: "howto", screens: ["settings"], updated: "2026-12-11",
    title: "Settings",
    when: "**⚙** in the header.",
    steps: [
      "Keys: the scan, select, retry and by-hand keys.",
      "Camera: which camera, and its rotation (the **↻** button on the camera screen turns it too).",
      "Hands-free: off unless you tick it. Ticked, the app scans by itself when the next garment lies still; \"Wait after a confirm\" is how long it waits.",
      "The pick list's order, light or dark screen.",
      "Roster table: the order it opens on. Size by default (the rack order). Status, to do first: still to scan, then missing, then flagged, then passed. The menu over the table changes it for the moment.",
      "Label printer: flag tickets, box lists (the packing list and the outside labels), each with its roll.",
      "Measuring jerseys (a trial, off unless an admin turns it on in the admin panel; until then the section says so): coloured lines over the camera measure the garment in inches. Turn the camera on, clear the table, **1. Learn the empty table**; lay a letter sheet in the middle, **2. Calibrate with a letter sheet**; take the sheet away and **Save**. The lines never change what a scan does.",
    ],
    watch: "Change a setting only when the supervisor asks: the station's setup is shared by everyone on it.",
    next: ["camera"],
    words: ["keys", "camera", "printer", "options", "dark", "measure", "measuring", "lines", "calibrate", "letter sheet", "inches"],
  }),

  // ── Something is wrong ──────────────────────────────────────────────────────────────
  T({
    id: "call", group: "wrong", screens: ["main", "signin"],
    title: "Call the supervisor",
    when: "You are stuck and Help did not sort it out, or something needs the supervisor's decision.",
    steps: [
      "Open **❓ Help** (or the **? Help** on the screen you are on).",
      "At the foot of any topic, press **🙋 Call the supervisor**.",
      "The supervisor's board shows \"Station N needs help\", with the screen you were on, and rings.",
      "Your header shows **🙋 Supervisor called**; it turns green, **Supervisor is coming**, when they tap On my way.",
      "Stay with the garment. Sorted it yourself? **Sorted it myself — cancel the call** at the foot of Help.",
    ],
    watch: "When the board is offline or every scan fails, the call cannot reach the board: go and tell the supervisor.",
    next: ["offline"],
    words: ["call", "help", "supervisor", "stuck", "ping", "tell"],
  }),
  T({
    id: "printer", group: "wrong", screens: ["main", "print", "packing", "flagged", "done", "setout"],
    title: "Nothing printed, or a printer error",
    when: "\"No label printer for this station\", \"did not answer in 30 s\", or the label did not come out.",
    steps: [
      "Check the Zebra: on, has labels, not paused (no blinking light).",
      "Press **Reprint** (or print it again from **🖨 Print**) when it is back.",
      "Still nothing: tell the supervisor. IT checks the printer from the server PC.",
    ],
    watch: "Scanning carries on without labels. Write the box or the reason by hand meanwhile.",
    next: ["print"],
    words: ["printer", "zebra", "label", "ticket", "sticker", "print"],
  }),
  T({
    id: "offline", group: "wrong", screens: ["main"],
    title: "\"Board offline\"",
    when: "A red pill in the header: the supervisor's board cannot be reached.",
    steps: [
      "Keep working: scanning still works and the order is saved on this PC.",
      "If garments stop being read too (SCAN FAILED every time), the server is down: stop and go and tell the supervisor. **🙋 Call the supervisor** cannot reach the board then.",
    ],
    next: ["scanfailed"],
    words: ["offline", "server", "network", "board"],
  }),
  T({
    id: "notsaving", group: "wrong", screens: ["main"],
    title: "\"⚠ NOT SAVING — tell the supervisor\"",
    when: "A red pill in the header: this PC cannot save the order, so a reload or a crash would lose the work since.",
    steps: [
      "Do **not** reload or close the page.",
      "Tell the supervisor.",
      "**⏸ Finish later** puts the whole order on the server.",
    ],
    next: ["later"],
    words: ["saving", "storage", "full", "lost"],
  }),
  T({
    id: "resume", group: "wrong", screens: ["resume", "main"],
    title: "The page reloaded",
    when: "The station was reloaded or crashed with an order open, and asks to resume it.",
    steps: [
      "Press **▶ Resume** to carry on with the saved order.",
      "A garment that was on the screen when it reloaded is under **Not confirmed**: check it.",
      "Do not discard the order unless the supervisor says so.",
    ],
    next: ["notconfirmed"],
    words: ["reload", "refresh", "crash", "resume", "restart"],
  }),
  T({
    id: "wrong-green", group: "wrong", screens: ["main", "history", "green"], updated: "2026-12-02",
    title: "A garment passed that should not have",
    when: "You confirmed a garment by mistake, or found its fault after.",
    steps: [
      "The last one: **↶ Undo** on the Last passed bar (scan it again), or **🚩 Flag it**.",
      "An older one: **🕘 History** → Flag it, or its roster row's **Mark** menu → Un-check.",
      "Take it out of the box.",
    ],
    next: ["flag-passed"],
    words: ["mistake", "undo", "wrong", "uncheck"],
  }),
  T({
    id: "wrong-size", group: "wrong", screens: ["flagged", "flag"],
    title: "Wrong size picked on a flag",
    when: "On a \"Not on the roster\" or \"Duplicate\" flag you picked the wrong size.",
    steps: [
      "Press **← Back · wrong size**. The flag is taken back.",
      "Throw away the tickets that printed.",
      "Pick the right size.",
    ],
    next: ["yellow-none"],
    words: ["size", "mistake", "undo"],
  }),
  T({
    id: "camera", group: "wrong", screens: ["main", "settings"],
    title: "The camera shows nothing",
    when: "The camera picture is black, frozen or missing.",
    steps: [
      "Press **■** to stop the camera, then **Start camera** again.",
      "Check the camera is plugged in.",
      "Check which camera is chosen in **⚙ Settings**.",
      "Still nothing: **🙋 Call the supervisor** at the foot of this page. Meanwhile **⌨ By hand** works.",
    ],
    next: ["settings", "byhand"],
    words: ["camera", "black", "frozen", "picture", "video"],
  }),
  T({
    id: "garment-in-box", group: "wrong", screens: ["main", "notconfirmed"],
    title: "A garment went in a box without a confirm",
    when: "You boxed a garment but never confirmed (or flagged) it.",
    steps: [
      "Tap **Not confirmed · N** in the header.",
      "Its card says which box to look in.",
      "Find it, then **Pass it** or **🚩 Flag**.",
    ],
    next: ["notconfirmed"],
    words: ["boxed", "forgot", "not confirmed", "missed"],
  }),

  // ── What does this mean ─────────────────────────────────────────────────────────────
  T({
    id: "pills", group: "words", screens: ["main"], picture: "pills",
    title: "The pills in the header",
    when: "The small coloured labels across the top of the station.",
    steps: [
      "**N Pass**: garments passed. Tap to show them in the table.",
      "**⚠ Mis · Dup · Flag**: missing, duplicates, flagged. Tap for the lists.",
      "**Not confirmed · N**: reads never passed or flagged. Tap to settle them.",
      "**Inspect fully** / **Quick look**: how closely to check the next garment.",
      "**Checking · N**: the next N garments are read twice (after a correction). Normal.",
      "**Sorting**: signed in as a sorter.",
      "**N By hand**: garments typed in.",
      "**Board offline**, **⚠ NOT SAVING**: see Something is wrong.",
    ],
    next: ["inspect", "notconfirmed", "offline", "notsaving"],
    words: ["pill", "header", "badge", "top"],
  }),
  T({
    id: "inspect", group: "words", screens: ["green"], updated: "2026-12-03",
    title: "Inspect fully, Quick look, Checking",
    when: "The header pill on the green screen.",
    steps: [
      "**Inspect fully**: the first 5 garments of an order, the 5 after a flag for Other or Wrong order form, and a spot check after every 10. Tick every check.",
      "**Quick look**: the rest. Look at Decoration and Size tag. After a flag, the check that goes with it is a tick button for the next 5.",
      "**Checking · N**: after you corrected the app, the next N garments are read twice and must agree before a green.",
      "Which checks you see follows how the order is made (Cut & Sew, Tackle Twill, DTF, …): each check is set apart for a full inspection and for a quick look (military).",
      "**🔍 Inspect fully +5** in the header: the next 5 garments are inspected fully; each press adds 5 more (5, 10, 15 …). It never shortens it.",
    ],
    next: ["green"],
    words: ["inspect", "quick", "spot check", "checking", "double"],
  }),
  T({
    id: "boxwords", group: "words", screens: ["main", "setout", "packing"],
    title: "Spots, boxes and box numbers",
    when: "The words for where garments go.",
    steps: [
      "**Spot**: the place on the table where one team's (or size's) garments wait for a box. It has a team label.",
      "**Box**: a packing box, started on the Packing screen. Boxes are numbered in the order they start (Box 1, Box 2…). One box can hold several teams; a big team can fill several boxes.",
      "No BOX on the green screen: the garment goes on its spot.",
      "An order started before 30 Nov 2026 keeps old names such as 5.2.",
    ],
    next: ["startbox", "damaged-box"],
    words: ["spot", "box", "number", "where"],
  }),
  T({
    id: "damaged-box", group: "words", screens: ["flagged", "packing", "print"], updated: "2026-12-02",
    title: "The DAMAGED box",
    when: "One more box at every station, off to the side, for flagged garments.",
    steps: [
      "Every flagged garment goes in it, with its ticket.",
      "A garment cleaned or cut at the station does not go in.",
      "Its label: **🖨 Print** → Damaged box → Its label.",
      "Its list (DAMAGED) prints with Packing → **🖨 Print open items**, and at Finish order on an order that is not complete. It goes with the order form. The supervisor can print it on Letter paper too.",
    ],
    next: ["flagged"],
    words: ["damaged", "rejects", "flagged box"],
  }),
  T({
    id: "sorter", group: "words", screens: ["main", "signin", "setup"], updated: "2026-12-08",
    title: "Signed in as a sorter, or a sort-only order",
    when: "The **Sorting** pill: you sort only. **Sort only — no inspection**: the supervisor sent this order to be sorted, not inspected (a returned order, for one), whoever signs in.",
    steps: [
      "No inspection checklist and no damage photos.",
      "Only three flags: No size tag, Duplicate and Not on the roster.",
      "On the order screen a sort-only order says **Sort only — no inspection** beside its number.",
      "A blue strip \"The supervisor changed this order: …\" says what the supervisor changed on the board (the number, the customer, ships with, the notes, the STOP sign, the inspection). Carry on; **✕** hides it.",
    ],
    next: ["signin"],
    words: ["sorter", "sorting", "role", "sort only", "no inspection", "returned", "changed"],
  }),

  // ── The supervisor board (rebuilt 4 Dec 2026: Floor · Orders · Repairs · Reports; src/board/) ──────────
  T({
    id: "board-calls", board: true, group: "screen", screens: ["board"], updated: "2026-12-04",
    title: "🙋 A station needs help",
    when: "A red strip across the top of the board, \"Station N needs help\", and a sound: an operator pressed Call the supervisor in Help.",
    steps: [
      "Read the strip: the station, the operator, the screen they were on and the Help topic they were reading, the order, how long ago.",
      "Press **On my way**: the sound stops and the station shows \"Supervisor is coming\".",
      "Go to the station.",
      "Sorted: press **Done**. The strip goes, and the station's call ends.",
    ],
    watch: "The strip shows on every tab. The sound plays when the call comes in and again every minute until someone presses On my way. The station's tile on the Floor has a red border and says Needs help while the call is open.",
    next: ["board-cards"],
    words: ["call", "help", "ping", "needs help", "sound", "tone"],
  }),
  T({
    id: "board-cards", board: true, group: "screen", screens: ["board"], updated: "2026-12-04",
    title: "The Floor tab",
    when: "The board opens on **Floor**: a tile for each station, always in the same place. The logo in the header brings you back here from any tab.",
    steps: [
      "Across the top: **Garments today** (passed, every station), **Stations live**, **Out for repair** (tap it for the Repairs tab), and **Calling you** while a station needs help.",
      "Each tile: the station, the operator and the order, how many are done of how many, the pace and the time left, and one word for what it is doing: Scanning, Order done, Waiting for an order, Needs help, Not reporting, Signed out.",
      "Under the numbers, only when there are some: **⚑ N flagged**, **N missing**, **N up next** (orders waiting in its queue).",
      "A station with nothing running has **Assign an order** on its tile.",
      "Tap a tile for its panel: more numbers, its queue, and what you can do there.",
    ],
    watch: "No flag lists here: the flagged garments are on the Repairs tab and in each order. A station silent for 2 hours goes grey at the end of the row. The board makes no sound except for a station calling for help; no pop-ups.",
    next: ["board-station", "board-assign", "board-repairs"],
    words: ["floor", "station", "tile", "card", "live", "home"],
  }),
  T({
    id: "board-station", board: true, group: "screen", screens: ["board"], added: "2026-12-04", updated: "2026-12-14",
    title: "A station's panel",
    when: "Tap a station's tile on the Floor: its panel opens on the right.",
    steps: [
      "The order: done of how many, the pace, then Passed, Flagged on this order, Marked missing, Entered by hand, Read never passed or flagged, Still to scan (**Still to count** on an order of garments with no name and no number).",
      "**Today**'s **Last passed** names the last garment: a jersey by number and name (**#23 SMITH**), a garment with neither by size and item (**A-L Socks**).",
      "**Open the order** shows the whole order; **See the flags** opens it on its problems.",
      "**📊 Station summary**: every order this station worked on today (or pick a day, or a range of days): passed of each order, flagged, missing, not scanned, finished or running, the most common flag reasons and any possible batch problem. **Open** on a row opens that order.",
      "**Up next**: the orders waiting for this station, in the order it takes them (see Change the order of a station's queue).",
      "**＋ From planned orders** adds planned orders to its queue; **＋ A new order** (or **Assign next order**) opens Assign an order for this station.",
      "**Today**: how long it worked and was idle. **Set the order number** names the order it is running; **Take off the board** removes the station until it reports again.",
      "✕ or Esc closes the panel.",
    ],
    next: ["board-queue", "board-planned", "board-orders"],
    words: ["station", "panel", "pace", "idle", "order number", "remove"],
  }),
  T({
    id: "board-assign", board: true, group: "howto", screens: ["board"], added: "2026-12-04", updated: "2026-12-15",
    title: "Assign an order",
    when: "**＋ Assign an order** in the header, **Assign an order** on a station's tile, or **＋ A new order** in a station's panel.",
    steps: [
      "**Start an order** opens first: three rows; point at one (or Tab to it) and it grows and says where it leads. **🔎 Pull an order from Paragon and the website** (most orders): the form opens with the **Order number** first; type it and check what fills in. **📂 Add an order by hand**: not in Paragon or on the website; **Upload roster** or **Type sizes**. **⏳ Orders waiting for a station**: the planned and the unfinished orders, with how many of each; pick one of the two. A station's tile or panel carries its station through.",
      "**1 · The order**: drop the roster file on the box, or tap it to choose one. It fills the order number, ships with and the garment when the file has them. Check the **Order number**, then **Customer**, **Ships with** and **Notes for the station**.",
      "**Ships with**: each number turns green (in Jersey QC, or **packed by hand** when it was typed in as packed outside Jersey QC), blue (**not sent to a station yet**: in Paragon or on the website only) or amber **no roster found** (in neither: a stock order). Amber goes too. Under Ships with, one row an order: **📦 type its boxes** (packed outside Jersey QC) or **📂 Upload its roster** (a roster file the website did not have: it goes to the planned orders as that order, shipping with this one). Amber **not checked**: this server cannot look orders up, so the number goes as typed.",
      "On a server with the order lookup, type the **Order number** first: a green box shows what was found (customer, team, colours, the roster by size) and the drop box reads **✓ The website's roster of order N**, so no file is needed. A file chosen after it replaces it.",
      "Under the order number: **📂 Upload roster** (or drop the file on it) or **✎ Type sizes**.",
      "**✎ Type sizes** opens a grid like the order form: a row a style and colour, tick **A**, **Y** or **L** (and **G** for goalie, ladies too: LG-M), type how many under each size (**OSFA** needs no range). A size the form has no column for (5XL, 6XL…): **＋ 5XL** under the grid, or type it and **＋ Add column**. **TOTAL UNITS** adds up. **✓ Use these sizes**; **✎ Change the sizes** opens it again. They are the garment you pick in step 2; the order is sorted by size.",
      "**Also in this order** (laces and the like): the item, its length, its colour and how many, then **Add**. Length and colour offer every value typed before; type a new one if it is not there. The station counts them and boxes them by quantity; the box list says **24x Laces 84\" White**.",
      "**2 · The garment**: the garment type, the garment, the **STOP sign** (**🛑 Has a STOP sign** when the garments carry the STOP patch: the station then checks each one), **Tacking**, **Hand tag** (**🏷 Hand tag**: a Hand tag tick on every garment), how it is made (**Pressed Logos** is one of the ways to decorate) (**▸ Set it / read the order form** reads the Paragon PDF) and how the boxes are sorted.",
      "**3 · Send to**: **Any station**, one station, or **📋 Plan it for later** with a day (see Planned orders).",
      "Tick **First in line** to put it at the top of that station's queue; otherwise it goes at the end.",
      "**No inspection (sort only)**: a returned order, or any order only to be sorted. The station sorts and counts it, whoever signs in: no inspection, no damage photo, only the sorter's flags.",
      "**More options**: the inspection counts for this order.",
      "Press the button at the bottom (**Send order 264247 to Station 2**, or **Plan order … for …**). **Assign another** starts a new one; **Close** goes back.",
    ],
    watch: "A click beside the form does not close it: only **Cancel**, **✕** or Esc do, so nothing typed is lost. A station busy with an order gets the new one when its order ends. An order with a construction no check covers cannot be sent: an admin adds the check.",
    next: ["board-edit", "board-queue", "board-planned"],
    words: ["assign", "send", "roster", "order", "station", "socks", "no roster", "unrostered", "sizes", "stop sign", "laces", "also", "no inspection", "sort only", "returned", "lookup", "website", "order number", "paragon", "start an order", "by hand", "waiting", "planned", "unfinished"],
  }),
  T({
    id: "board-queue", board: true, group: "howto", screens: ["board"], added: "2026-12-04", updated: "2026-12-04",
    title: "Change the order of a station's queue",
    when: "A station's panel, **Up next**: the orders sent to that station and not started yet. NEXT is the one it takes next.",
    steps: [
      "Drag a row by **⠿** to where it should go, or use its **▲** and **▼**.",
      "The station takes them from the top; the change reaches it at once.",
      "**↩** takes an order off this station and puts it back with the planned orders.",
    ],
    watch: "An order a station has started is not in the queue and cannot be moved. Rush is gone: put an urgent order at the top.",
    next: ["board-station", "board-planned"],
    words: ["queue", "up next", "order", "rush", "move", "drag", "first"],
  }),
  T({
    id: "board-planned", board: true, group: "howto", screens: ["board"], added: "2026-12-04", updated: "2026-12-08",
    title: "Planned orders: set them up ahead, assign them each day",
    when: "**Orders → Planned**: orders set up whole (roster, garment, boxes) that no station sees yet.",
    steps: [
      "Set one up: **＋ Plan an order** (or **📋 Plan it for later** in Assign an order), with the day it is for. **Plan another** sets up the next.",
      "They are listed by day: today first, a day gone by in red, \"No day set\" last. Change a day with its date box.",
      "Each day, give each order a station: its **Assign to** menu. For several, tick them (or a whole day), pick the station under **Assign to** and press **Assign**. They go at the end of that station's queue, in the order planned.",
      "From a station: its panel's **＋ From planned orders**, then **Add to queue** on each.",
      "**Remove** takes a planned order off the list.",
    ],
    watch: "No station can see or start a planned order until it is assigned. **✎ Edit** changes anything in it.",
    next: ["board-queue", "board-assign"],
    words: ["planned", "plan", "ahead", "week", "schedule", "assign", "future"],
  }),
  T({
    id: "board-orders", board: true, group: "howto", screens: ["board"], updated: "2026-12-16",
    title: "The Orders tab",
    when: "**Orders**: every order in one list, and **Planned** beside it.",
    steps: [
      "Find an order by number or customer; the chips show **All**, **Waiting**, **Running**, **Done**, **Unfinished**.",
      "The day menu: **Today**, the five days before it, **📅 Pick a date** or **📅 A range of dates**, then **Show**. **Back to today** resets it. The hub keeps 90 days.",
      "**Open** shows the order: Summary, Roster, Problems, Not confirmed, Log. **⬇ Sheet** is its Excel workbook.",
      "A waiting order: **✎ Edit**, **Release** (a station holds it), **↩ To planned**, **Remove**. A running one has **✎ Edit** too. An unfinished one opens the Unfinished orders.",
      "**Sort only** beside an order number: it was sent with No inspection.",
      "An order that ships with others: its Summary shows **🚚 Shipment**: every order of it and where it is (finished, on Station 1, not started; inspected, counted, packed by the Packer, packed outside Jersey QC), and every box: closed where, open at which station or let go, which orders are in it, its weight. Complete, it says **Box N of Y**. A shipment completed by an order typed in here has no station to print its labels: **🖨 Print every box's Box N of Y** prints them, once, on the station picked under 🖨 Print (Labels print on). Every order finished and a box still open? **Box N done here**: its weight (blank with no scale), its packing list prints there.",
      "An amber line **Possible batch problem: Twill peeling ×3 (Navy)**: the same flag on three or more garments of the order (of one team, when it has several). More likely the batch than the garment: check the rest of it. Not on the roster and duplicates do not count. It is a line only: no sound, no pop-up.",
    ],
    next: ["board-edit", "board-a4", "board-reports", "board-planned"],
    words: ["orders", "list", "day", "date", "range", "order sheet", "excel", "batch", "batch problem", "same flag", "repeat"],
  }),
  T({
    id: "board-outside", board: true, group: "howto", screens: ["board"], added: "2026-12-10", updated: "2026-12-16",
    title: "An order packed outside Jersey QC",
    when: "Two orders ship together and one of them was done, or will be done, without Jersey QC. Orders tab → **📦 Packed outside Jersey QC**, or on **Assign an order** the button under **Ships with**.",
    steps: [
      "Its boxes are numbered by the shipment (16 Dec 2026): the form says from which box (\"this order's own boxes are numbered by the shipment, from Box 4\"). A box left open goes to the shipment: the stations of its other orders see it on Packing, let go, to take over. Saved again, its boxes keep their numbers; a box a station has taken over since can't change.",
      "Typing **Ships with** on Assign an order? Under it, each number that is not a Jersey QC order has a row. **📦 Type its Qnty**: the same grid as **Type sizes** (a row a style and colour, its size range A, Y, L or G, how many of each size), then **✓ Use these sizes**. Or **📂 Roster**: pick its roster file. Either way the form asks **Is it boxed or packed yet?** **✓ Yes** and you say what went in each box (each size can only go up to the quantities); **Not yet** and it goes to the supervisor's planned orders, shipping with this one. Saved as boxed, its button reads **✎ Its boxes**; Esc or Cancel goes back to Assign an order.",
      "Several teams in one box: in **Team**, pick **All teams** or **Several teams…**, then tap the teams in the box. Each team gets its own row of sizes to type in, and the box's total is under them. Tap teams down to one to go back to one row.",
      "Three or more orders in one shipment: the form gets every Ships with number. A box an order packed by hand left open for this one is already on the form (**Into Box 3 of 278792**; ✕ takes it off), and this order's own boxes go on from the next number (\"The shipment has 3 boxes already … from Box 4\"), as Box X of Y prints them.",
      "Type the **Order number**. Paragon and the website fill the customer and the order's sizes and teams (on a server with the order lookup); an order found in neither (a stock order) says **No roster found** and is saved as you type it. Saved before? Its boxes come back as they were saved.",
      "A size typed by mistake: the ✕ beside the size in the box's table. A box: its ✕ (the only box too). Saved before and now with no box left, **Save** removes the order's boxes, so the other order's **Box X of Y** no longer counts them.",
      "**Ships with**: the Jersey QC order it ships with. The form says how that order is sorted (by team, by size, not sorted); when nobody knows yet, pick it.",
      "One card a box: its **Style** if any, and how many of each size (**＋ size** adds one). **＋ Add a box** for the next.",
      "Packed first, outside? Tick **Left open for …** on a box the Jersey QC order is to fill. On an order sorted by team, pick the team from that order's own team buttons. The green line says its station will take the box; an amber one says why it would not.",
      "Packed after the Jersey QC order? **＋ Into Box N of …** is a box that order left open: type what went into it. Still not full? Tick **Still not full: leave it open for …** and the next order of the shipment takes it.",
      "The line under the boxes says how many are packed against the order, and which size is short. Press **Save order …**.",
      "Its boxes' labels: **🖨 Print its box labels** on the Saved message, or **🖨 Box labels** on its row of the Orders tab. The Print menu opens on the order: each box it still holds is numbered across the shipment (\"Box 1 of 3\"), with the outside labels (ID and detail) and the packing list every box gets. A box it left open for another order is greyed: the order that closes it labels it.",
      "A box's **Team** is a drop-down of the teams of the order and of the Jersey QC order it ships with; **Type another…** for one not listed. A click beside the form does not close it; ✕, Cancel or Esc with something typed asks first.",
      "The order's sizes show as a table (a row of sizes over a row of how many), and so does each box: the same columns, a box to type in under each size, the box's total at the end. A size can't take more than the order has, over all its boxes: more of it, or a size the order does not have, go under **＋ Extras** (pick the size, type how many). Extras are saved apart and are not counted against the order.",
      "Change the order number after typing sizes and the boxes follow the new order: their size boxes become its sizes, and what was typed for a size it does not have (or more than it has) moves to the box's Extras, with a line that says so. A box a station has taken is never changed.",
      "**Left open for …** only when that order's jerseys go into this same box. A box left open may hold any size or team: one that order does not have (or no team picked) says so in amber, and its station takes it as a box of its own, which the operator fills by hand. On **Assign an order** for that order, the box is named (\"Order 262598 left Box 1 open for this order\") and the order is sorted the way the box is, unless you pick otherwise (then it warns, with a button to sort like the box).",
    ],
    watch: "Saved, it counts like a finished order: the shipment's Box X of Y includes its boxes, STILL TO COME leaves it out, it is in the Orders list and the day sheet as Outside Jersey QC. Only the counts are kept: no scans, no flags. Saving the same order again replaces it, but a box a station has taken shows 🔒 and stays as it is: change it at that station. A box left open after the Jersey QC order started still reaches it: its station is told and takes it. A finished order whose Box X of Y is out of date (the shipment grew after its labels printed) says so on the Orders tab, with **🖨 Print them again**.",
    next: ["board-assign", "board-orders"],
    words: ["outside", "not in jersey qc", "ships with", "ship with", "packed by hand", "boxes", "shipment", "paper", "box labels out of date", "left open", "taken", "print them again", "box labels", "outside label", "packing list"],
  }),
  T({
    id: "board-edit", board: true, group: "howto", screens: ["board"], added: "2026-12-08", updated: "2026-12-10",
    title: "Edit an assigned order",
    when: "**✎ Edit** beside an order on the Orders tab (or under Planned), or on an order in a station panel's **Up next**: an order sent to the stations, waiting or running.",
    steps: [
      "Assign an order opens again, filled in as it was sent.",
      "Not started yet: change anything, the roster file, the sizes, the garment, the boxes, where it goes.",
      "Started on a station: only the order number, customer, ships with, notes, STOP sign, the inspection counts and **No inspection (sort only)**. The garments, the garment type and the boxes are greyed out: they never change on a running order.",
      "Press **Save changes**. The station shows \"The supervisor changed this order: …\" within a few seconds.",
    ],
    watch: "To change the garments of a running order, Release it and start it again, or send a new order.",
    next: ["board-assign", "board-orders"],
    words: ["edit", "change", "order", "correct", "wrong", "customer", "ships with"],
  }),
  T({
    id: "board-repairs", board: true, group: "howto", screens: ["board"], added: "2026-12-04", updated: "2026-12-04",
    title: "The Repairs tab",
    when: "**Repairs**: every garment flagged and not back yet, from every order of the last 90 days.",
    steps: [
      "The chips say where they went (**REMAKE**, **STITCHER**, **DECORATION**, **CLEANING** …) and how many are **Over 7 days**; tap one to see only those. Find one by order, number or name.",
      "One line an order: how many are out and the oldest. Tap it to see its garments: number, name, size, reason, tag, how many days, the station, **📷** for the photos.",
      "A garment passed back at any station leaves the list by itself; so does one settled in the Unfinished orders.",
      "One that will never come back through a station: **Close…** and say why: **Shipped short**, **Remade**, **Thrown out** or **Other**. **Close all N…** closes an order's garments together.",
    ],
    watch: "Close is only for a garment that will not be scanned again; it cannot be undone. A closed garment comes back on the list if it is flagged again later. Photos are kept 14 days.",
    next: ["board-tags", "board-orders"],
    words: ["repairs", "repair", "flags", "out", "stitcher", "remake", "close", "shipped short"],
  }),
  T({
    id: "board-tags", board: true, group: "words", screens: ["board"], updated: "2026-12-04",
    title: "What the tags mean",
    when: "Each garment on the Repairs tab, and each problem in an order, has a tag for where it goes.",
    steps: [
      "**REMAKE** (weighs most): made again in full. Holes in garment, Bad sublimation, Color mismatch, Bad artwork.",
      "**DECORATION**: a pink slip to decoration. The Decoration faults (Missing name, Wrong logo, Twill peeling …), the STOP sign.",
      "**STITCHER**: to the stitcher. The Sewing faults (Bad stitching, Missing tape, Wrong label, Missing label …), No size tag, a loose thread that needs the stitcher.",
      "**CLEANING**: back to cleaning. Dirt that will not come out, Marker or pen that will not come out.",
      "**CHECK ORDER**: Not on the roster, Duplicate or Wrong order form: check it against the order.",
      "**SIGN OFF**: a garment typed in or not read: sign it off.",
      "**DECIDE**: Other, or anything else: your decision.",
      "**EXTRA** (Repairs): a garment with no roster line of its own.",
      "A flag from before 1 Dec 2026 keeps its old reason (Name or number, Holes, Others …) and its tag.",
    ],
    next: ["board-repairs"],
    words: ["tag", "route", "remake", "stitcher", "extra"],
  }),
  T({
    id: "board-reports", board: true, group: "howto", screens: ["board"], added: "2026-12-04", updated: "2026-12-04",
    title: "The Reports tab (Excel)",
    when: "**Reports**: the Excel files, each with a line saying what is in it.",
    steps: [
      "Pick the days with the day menu: **Today**, one of the five days before, **📅 Pick a date** or **📅 A range of dates**.",
      "**Day sheet**: every station, garments per hour, flag rate, each operator, defects, every scan.",
      "**Damage report**: every flagged garment with its photos and where the damage was marked.",
      "**Not confirmed**: every garment read and never passed or flagged, with its picture and the box to look in.",
      "**Compare days**: day by day, operator by operator, morning against afternoon. Over the range picked, else the 7 days up to the day picked.",
      "Press **⬇ Download** on the one you want.",
    ],
    watch: "Over a range, each file covers every day in it. Photos are kept 14 days: an older damage report has no pictures.",
    next: ["board-orders", "board-notconfirmed"],
    words: ["excel", "report", "day sheet", "damage report", "compare", "export"],
  }),
  T({
    id: "board-print", board: true, group: "howto", screens: ["board"], added: "2026-12-04", updated: "2026-12-04",
    title: "Print an order's labels again (the board's 🖨 Print)",
    when: "**🖨 Print** in the board's header: any order of the last 90 days, by its number.",
    steps: [
      "Type the order number and press **🔎 Find** (or Enter), then tap the order in the list (an order run twice shows twice: the day and station say which).",
      "**Labels print on**: pick the station whose label printer to use. Beside it, the printer the labels go to. The board remembers your choice.",
      "Print what you need. Every label there is: the team or size labels; the packing lists (all, or one box); a box's outside labels (**Outside, both**, or the **ID** or **Detail** label alone) and its **NOT IN BOX** list; the DAMAGED box's label; the Missing list; under **The other lists**, every **NOT IN BOX** list, the **EXTRAS & DUPLICATES** list and the **DAMAGED list**; the sign-off ticket; the flag tickets (one or all).",
      "**🖨 Print on Letter** at the bottom prints the order's summary with the lines to sign, the Missing list, the DAMAGED list and the extras on the office printer.",
      "The line under the search says what printed and on which printer, or why it did not.",
    ],
    watch: "Labels go to the printer of the station you picked, not to the office. More than 30 labels asks first. Esc closes the Letter dialog first, then the menu.",
    next: ["board-a4", "board-orders"],
    words: ["print", "reprint", "labels", "ticket", "packing list", "order number", "again"],
  }),
  T({
    id: "board-a4", board: true, group: "howto", screens: ["board"], updated: "2026-12-08",
    title: "Print on Letter (8.5 x 11 in): summary, sign-off, DAMAGED, extras, every garment",
    when: "The station prints only the box paperwork. The rest is yours, on the office printer.",
    steps: [
      "Open the order: **Open the order** in a station's panel, or **Open** on the Orders tab, and press **🖨 Print on Letter** in its header. Or: **🖨 Print** in the board's header, find the order, **🖨 Print on Letter**.",
      "Tick the parts: Order summary (with the sign-off lines), Missing list, DAMAGED list, Extras & duplicates, and **Every garment by box** (not ticked unless you tick it: every garment of the order box by box, then the ones in no box, each passed, flagged, missing or not scanned).",
      "Press **🖨 Print** and pick the office printer.",
    ],
    next: ["board-orders"],
    words: ["a4", "letter", "print", "sign off", "summary", "damaged list", "every garment", "by box", "packing list"],
  }),
  T({
    id: "board-pile", board: true, group: "howto", screens: ["board"], updated: "2026-12-14",
    title: "Unfinished orders",
    when: "**⏸ Unfinished · N** in the header: every order put aside with Finish later (amber from 2 days, red from 5). The Orders tab lists them too.",
    steps: [
      "Search by order number.",
      "**👁 View** opens the order: its garments, flags, boxes and log.",
      "**→ Station N** gives an order to that station; tap again to take it back. **Free it** frees one a station left open.",
      "**✓ Settle**: tick the garments still out, then **✓ Back and good** (they count as passed) or **📦 Ship short** (the order ships without them: at the station's Finish its boxes' labels print, counting only what ships, and the MISSING list names what follows).",
    ],
    watch: "Settling is refused while a station has the order open.",
    next: ["board-orders", "board-repairs"],
    words: ["unfinished", "pile", "settle", "ship short", "assign"],
  }),
  T({
    id: "board-operators", board: true, group: "howto", screens: ["board"], added: "2026-12-14", updated: "2026-12-15",
    title: "Operator names and PINs",
    when: "**👥 Operators** in the header: the names offered when an operator signs in at a station.",
    steps: [
      "Change a name in its box to rename it (its PIN goes with it); **✕** removes it; **▲ ▼** put the list in order.",
      "Type a new name and **their PIN** (4 to 8 digits), then **＋ Add**. A name cannot be added without a PIN.",
      "To change someone's PIN, type the new one in their PIN box. A PIN is never shown: **✓ set** means they have one; amber means no PIN yet (they sign in with the station's PIN until you set one).",
      "Type the **Supervisor PIN** and press **Save**. Each station shows the new list at its next sign-in.",
    ],
    watch: "Operators sign in at any station with their own PIN. \"Other\" is always offered at sign-in for a name not on the list, with the station's PIN. Remove every name to go back to the server's own list. The admin panel's Operators section edits the same list.",
    next: ["board-station"],
    words: ["operators", "names", "sign in", "rename", "add", "remove", "people", "pin", "password"],
  }),
  T({
    id: "board-notconfirmed", board: true, group: "words", screens: ["board"], updated: "2026-12-04",
    title: "Not confirmed on the board",
    when: "\"Read, never passed or flagged\" in a station's panel, or **Not confirmed** in an order.",
    steps: [
      "Garments a station read but never passed or flagged.",
      "Open the order → the **Not confirmed** tab: each read with its photo, how it ended and the box to look in.",
      "**⬇ Not confirmed** in the order gives them as Excel; for a day or a range, **Reports → Not confirmed**.",
    ],
    next: ["board-orders", "board-reports"],
    words: ["not confirmed", "unconfirmed", "journal"],
  }),
];

// ── Lookups ───────────────────────────────────────────────────────────────────────────

const byId = new Map(HELP_TOPICS.map(t => [t.id, t]));
export function helpTopic(id) { return byId.get(id) || null; }

// The topics Help lists on one screen, in the order above.
export function helpFor(screen, topics = HELP_TOPICS) {
  if (screen === "board") return topics.filter(t => t.board);
  if (screen === "main" || !screen) return topics.filter(t => !t.board);
  return topics.filter(t => t.screens.includes(screen));
}

// Text of a topic without the ** marks, for the search.
const plain = s => String(s || "").replace(/\*\*/g, "").replace(/^• /, "");
function haystack(t) {
  return [t.title, t.when, ...t.steps, t.watch, ...(t.words || [])].map(plain).join(" ").toLowerCase();
}

// Every word typed must be in the topic. The title counts most, then the words.
export function searchHelp(q, topics = HELP_TOPICS) {
  const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return topics;
  const scored = [];
  for (const t of topics) {
    const h = haystack(t);
    if (!words.every(w => h.includes(w))) continue;
    const title = t.title.toLowerCase(), extra = (t.words || []).join(" ").toLowerCase();
    const score = words.reduce((s, w) => s + (title.includes(w) ? 3 : 0) + (extra.includes(w) ? 2 : 0), 0);
    scored.push({ t, score });
  }
  return scored.sort((a, b) => b.score - a.score).map(x => x.t);
}

// The topics changed after the launch and in the last NEW_DAYS days: { topic, tag: "New" | "Changed" }.
export function whatsNew(topics = HELP_TOPICS, today = new Date()) {
  const day = typeof today === "string" ? today : today.toISOString().slice(0, 10);
  const from = new Date(Date.parse(day) - NEW_DAYS * 86400000).toISOString().slice(0, 10);
  return topics
    .filter(t => t.updated > HELP_LAUNCH && t.updated >= from)
    .sort((a, b) => (b.updated > a.updated ? 1 : b.updated < a.updated ? -1 : 0))
    .map(t => ({ topic: t, tag: t.added >= from && t.added > HELP_LAUNCH ? "New" : "Changed" }));
}

// A text cut into plain parts and button parts: "Press **↻ Retry**." → [{t:"Press "},{t:"↻ Retry",button:true},{t:"."}].
export function helpParts(text) {
  return String(text || "").split(/\*\*(.+?)\*\*/g).map((t, i) => ({ t, button: i % 2 === 1 })).filter(p => p.t !== "");
}

// The steps as numbered items with their points: [{ n: 1, text, points: [...] }].
export function helpSteps(steps) {
  const out = [];
  for (const s of steps || []) {
    if (s.startsWith("• ") && out.length) out[out.length - 1].points.push(s.slice(2));
    else out.push({ n: out.length + 1, text: s.replace(/^• /, ""), points: [] });
  }
  return out;
}
