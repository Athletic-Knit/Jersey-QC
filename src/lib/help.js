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
    id: "green", group: "screen", screens: ["green"], picture: "green", updated: "2026-12-23",
    title: "Green screen: one garment fits",
    when: "The camera read the garment and one line of the roster fits.",
    steps: [
      "Compare the number, name, team and size tag with the garment.",
      "**Inspect fully**: tick each check (Decoration, Size tag, Fabric damage, Thread damage). Each press of the **push button** ticks the next one, or tap it.",
      "**Quick look**: look at Decoration and Size tag, shown big. Usually there is nothing to tick.",
      "When everything is ticked, press the **push button** once more, or tap **✓ Confirm**.",
      "Put the garment on its team's (or size's) spot on the table. A BOX on the screen means a box is open for it: it is in that box only when you put it in on **📦 Packing**.",
    ],
    watch: "Something wrong with the garment? Press **🚩 Flag**, never Confirm. Sorted by team: the number in the big coloured block is the team's number, sort by it. \"Camera could not see the whole number\": read the number on the garment yourself first. A goalie size reads AG-XL (youth YG-M, ladies LG-M).",
    next: ["flag", "inspect", "stopsign", "wrong-green"],
    words: ["green", "confirm", "pass", "box", "size", "tick", "check", "hand tag", "team number", "goalie"],
  }),
  T({
    id: "stopsign", group: "screen", screens: ["green", "setup"], picture: "stop", updated: "2026-12-23",
    title: "Dark yellow green: STOP sign not seen",
    when: "Only on an order set up with a STOP sign. The camera did not see the red STOP patch, or it is in the wrong place, or turned.",
    steps: [
      "Look at the garment for the STOP patch.",
      "Tap the **STOP sign** tick.",
      "Answer the question. **✓ Yes**: the patch is there and right. **No**: the garment is flagged. **← Back** leaves it as it was.",
    ],
    watch: "These answers are taps only: the push button does nothing while the question is up.",
    next: ["green", "flag"],
    words: ["stop", "patch", "red"],
  }),
  T({
    id: "yellow", group: "screen", screens: ["yellow"], picture: "yellow", updated: "2026-12-23",
    title: "Yellow screen: pick the garment",
    when: "The camera was not sure, or more than one garment fits. The number read is at the top; a ? means the camera doubted it.",
    steps: [
      "Look at the garment's **size tag** and name.",
      "Find the row with that size and name. What tells the rows apart is in amber.",
      "Tap the row. (The **push button** takes the highlighted one.)",
      "The green screen comes up for that garment: check it and confirm.",
      "Wrong row? **← Back to the list**.",
    ],
    watch: "The size you passed last is at the top. At most 2 of each size show for the same name and number: take either one. A 6 and a 9 look alike upside down (so do 18 and 81): check the size tag. Amber letters show where the roster's name differs from the garment's. A row with a blue bar is a garment coming back; one you flagged on this order is taken by a tap only.",
    next: ["yellow-none", "green"],
    words: ["yellow", "list", "pick", "choose", "size tag", "twin", "6", "9", "blue bar", "repair"],
  }),
  T({
    id: "yellow-none", group: "screen", screens: ["yellow", "red", "flag"], updated: "2026-12-23",
    title: "The garment is not on the list",
    when: "None of the rows is this garment, or a red screen says NOT FOUND.",
    steps: [
      "A bad photo (a fold, a hand in the way)? **↻ Retry scan**.",
      "Otherwise press **🚩 Flag** and pick one:",
      "• **No size tag**: the garment has none.",
      "• **Duplicate**: this garment has already passed once. Pick its size. When the order has no garment of that size, the app flags it as an extra (not on the roster) instead.",
      "• **Not on the roster**: it is not in this order. Pick its size (tick **Goalie garment** if it is one).",
      "Two tickets print: one on the garment, one on the back of the order form. Put the garment in the **DAMAGED** box.",
    ],
    watch: "Picked the wrong size? **← Back · wrong size** on the flagged screen, then throw away the tickets that printed.",
    next: ["wrong-size", "flagged"],
    words: ["extra", "duplicate", "not on roster", "no size tag", "missing"],
  }),
  T({
    id: "red", group: "screen", screens: ["red"], picture: "red", updated: "2026-12-23",
    title: "Red screen: NOT FOUND or COULD NOT READ",
    when: "What the camera read is not on the roster, or it could not read the garment.",
    steps: [
      "Lay the garment flat, back up, with nothing over the number, and press **↻ Retry scan**.",
      "Still red: press **⌨ By hand** and type the number (and the name if you can).",
      "Not in this order: **🚩 Flag** → No size tag, Duplicate or Not on the roster.",
    ],
    watch: "Nothing is passed until you confirm or flag. A garment that went in a box without that is under **Not confirmed · N**.",
    next: ["byhand", "yellow-none", "notconfirmed"],
    words: ["red", "not found", "could not read", "unreadable", "error"],
  }),
  T({
    id: "scanfailed", group: "screen", screens: ["red"], picture: "red", updated: "2026-12-23",
    title: "Red screen: SCAN FAILED",
    when: "The reading service did not answer (the network or the server).",
    steps: [
      "Press **↻ Retry scan**.",
      "Fails again: wait a few seconds and retry once more.",
      "Every scan fails: stop and go and tell the supervisor. A call from Help cannot reach the board while the server is down.",
    ],
    watch: "**Board offline** at the top as well means the server cannot be reached.",
    next: ["offline", "byhand"],
    words: ["failed", "network", "server", "internet", "error"],
  }),
  T({
    id: "already", group: "screen", screens: ["already"], picture: "already", updated: "2026-12-23",
    title: "ALREADY DONE: scanned before",
    when: "This garment has already passed on this order.",
    steps: [
      "You scanned it twice by mistake: **✓ Skip**. The **push button** does this.",
      "There really are two: **🚩 Duplicate**. It is flagged at once, with no size asked. Put it, with its ticket, in the **DAMAGED** box.",
      "A bad read: **↻ Retry scan**.",
    ],
    watch: "Skip keeps the read under Not confirmed. A garment that was flagged does not come here: it comes as a yellow list with a blue bar, and you tap it when it is back from repair.",
    next: ["yellow-none", "notconfirmed"],
    words: ["twice", "duplicate", "skip", "repair", "done before"],
  }),
  T({
    id: "flagged", group: "screen", screens: ["flagged"], picture: "flagged", updated: "2026-12-23",
    title: "FLAGGED screen: tickets and DAMAGED box",
    when: "You flagged a garment. Two flag tickets print.",
    steps: [
      "Stick the first ticket on the garment.",
      "Stick the second on the **back of the order form**, for the supervisor to check off.",
      "Put the garment in the **DAMAGED** box.",
      "A photo is optional: set the damage in the live picture and press **📷 Take photo**, or press **✓ Continue without a photo**.",
      "No live picture on the screen? Press **✓ Continue**.",
    ],
    watch: "No ticket came out? **Reprint** on this screen. A garment with no name and no number has its size big on the ticket.",
    next: ["damaged-box", "printer", "wrong-size"],
    words: ["ticket", "photo", "damage", "continue", "damaged box", "order form"],
  }),
  T({
    id: "locate", group: "screen", screens: ["flag"], picture: "locate", updated: "2026-12-23",
    title: "Where is the damage",
    when: "You picked a fault you can point to. The garment is drawn from the FRONT and the BACK.",
    steps: [
      "Tap where the damage is. A red numbered spot appears. Left and right are as you look at that side on the table.",
      "Mark up to 5 spots. Wrong place? Tap the spot, or **↶ Undo last mark**.",
      "Press **✓ Done · N marked**. The tickets print with the spots.",
      "Can't point to it? **Skip — no mark**. It is still flagged.",
      "Tapped the wrong fault? **← Back**. Nothing is flagged until Done or Skip.",
    ],
    watch: "With nothing marked, the push button presses Skip. Finish order, Finish later and By hand wait until the flag is finished.",
    next: ["flagged"],
    words: ["mark", "spot", "where", "front", "back", "outline"],
  }),
  T({
    id: "clean", group: "screen", screens: ["clean", "flag"], picture: "clean", updated: "2026-12-23",
    title: "CLEAN IT NOW and CUT IT NOW",
    when: "You picked Spill or dirty or Marker or pen on garment (Fabric damage), or Loose thread (Thread damage).",
    steps: [
      "Wipe it off, or cut the thread.",
      "It worked: **✓ It is clean now** / **✓ It is cut now**. No ticket, no DAMAGED box: the garment carries on.",
      "It did not: **🚩 It will not come out** / **🚩 It needs the stitcher**. It is flagged like any other fault.",
      "**← Back**: nothing is flagged.",
    ],
    watch: "A garment fixed at the station still counts in the reports, as \"Fixed at the station\".",
    next: ["flag", "locate"],
    words: ["dirt", "mark", "stain", "spill", "dirty", "thread", "wipe", "cut"],
  }),
  T({
    id: "noview", group: "screen", screens: ["main", "red"], updated: "2026-12-23",
    title: "\"No garment in view\"",
    when: "A short yellow notice: the camera saw an empty table, or no lettering.",
    steps: [
      "It is not an error, and nothing is recorded.",
      "Lay the garment flat, back up, with the number in view.",
      "Press the **push button** again.",
    ],
    next: ["scan"],
    words: ["empty", "nothing", "no name", "no number"],
  }),
  T({
    id: "setout", group: "screen", screens: ["setout"], picture: "setout", updated: "2026-12-23",
    title: "Set out the teams",
    when: "The first screen of an order: Set out N teams (or sizes). No box is opened yet.",
    steps: [
      "Press **🖨 Print team labels** (**Print size labels** on an order sorted by size).",
      "Stick each label on the table where that team's or size's garments will wait.",
      "Put the **DAMAGED** box to the side.",
      "Press **Teams ready — start scanning** (**Sizes ready — start scanning**).",
    ],
    watch: "The team with the most garments is Team 1. A team called \"Box 1\" on the roster shows as Team 1. Something wrong on the order form? **← Back** before the first scan brings it back as you filled it in. A label got lost? **🖨 Print**, or **📦 Packing → 🖨 Print ▾ → Team labels**.",
    next: ["scan", "boxwords"],
    words: ["spot", "table", "labels", "start", "team labels", "size labels", "back", "wrong order", "change", "team number"],
  }),
  T({
    id: "done", group: "screen", screens: ["done"], updated: "2026-12-23",
    title: "\"Order N is done\", \"ships short\" or \"is waiting\"",
    when: "You pressed ✓ Finish order. The order is still open on this station.",
    steps: [
      "**Is done**: everything passed and is in a box. Press **New order →**.",
      "**Ships short**: the supervisor let it go without some garments. The MISSING list names what follows, for the order form. **New order →**, or **⏸ Finish later** first when something comes back later.",
      "**Is waiting**: garments are still out. Press **⏸ Finish later**. The lists that printed go with the order form, never in a box.",
      "A printer error: **🖨 Print the rest** prints what did not come out.",
      "**🖨 Print the lists again** prints the lists, not the outside labels. For those: **🖨 Print outside labels** (a shipment of several orders) or **🖨 Print something else**.",
      "Not finished after all: **← Back to this order**.",
    ],
    watch: "On an order that is waiting, New order takes a second tap: \"this one's outside labels never print\". Stop there and use **⏸ Finish later**. The server does not answer on New order? The order stays: tell the supervisor. \"Start a new order anyway\" only when they say the order is safe.",
    next: ["shipment-complete", "later", "print", "printer"],
    words: ["finished", "new order", "done", "waiting", "short", "print the rest", "incomplete"],
  }),
  T({
    id: "shipment-complete", group: "screen", screens: ["done", "finish", "packing"], added: "2026-12-23", updated: "2026-12-23",
    title: "🚚 Shipment complete",
    when: "Every order of the shipment is finished and every box is closed. It comes up for an order that ships alone too.",
    steps: [
      "Every box's two outside labels print, as **Box N of Y**.",
      "The card lists where each box is. Go to each box and stick its labels over the \"Box N\" ones.",
      "With two orders or more, a SHIPMENT list prints too: it goes with the order form.",
      "The printer stopped? **🖨 Print them again**.",
      "**OK** closes the card.",
    ],
    watch: "Box N of Y should be used only when every garment has passed, or when the supervisor ships the order short. The app does not hold the labels back yet: when garments are still out, use **⏸ Finish later**, not Finish order.",
    next: ["done", "boxlabels", "print"],
    words: ["shipment", "complete", "box n of y", "outside labels", "of"],
  }),

  // ── How do I… ──────────────────────────────────────────────────────────────────────
  T({
    id: "signin", group: "howto", screens: ["signin"], updated: "2026-12-23",
    title: "Sign in",
    when: "The station shows the sign-in screen.",
    steps: [
      "Pick your role: **Inspector** (checks and packs), **Sorter** (sorts only), **Packer** (packs without inspecting; not used yet) or **Supervisor** (the board).",
      "Pick the station you are at. One in red is in use on another PC.",
      "Pick your name. Not there? Pick **Other** and type it.",
      "Type **your own PIN** and press **Sign in**. A name with no PIN yet, or **Other**, uses the station's PIN.",
    ],
    watch: "After ten wrong PINs in a row, this PC must wait a minute. **Sign out** (top right) ends your shift; the order stays saved.",
    next: ["setup", "sorter", "resume"],
    words: ["login", "pin", "role", "name", "station", "packer", "wrong pin", "wait"],
  }),
  T({
    id: "setup", group: "howto", screens: ["setup"], updated: "2026-12-23",
    title: "Start an order",
    when: "The \"Set up the order\" screen.",
    steps: [
      "Tap **📥 Assigned orders** and take the top one, marked **▶ Next**. The supervisor sent it.",
      "Check what the supervisor chose, then press **Start order →**.",
      "It was not sent? Type its **Order number**. A green box, **✓ Order N found**, means Paragon or the website fills it in.",
      "Not found? Tap **Roster file** and pick the file. No roster at all? **✎ No roster - type qty for each size**.",
      "Then check the rest:",
      "• **Customer**: printed on the outside label. Empty prints the team's name.",
      "• **Ships with**: the other orders of the shipment. Empty when it ships alone.",
      "• **Boxes**: By team, By size or Not sorted.",
      "• **Garment type** and **How it is made**: they decide the faults and the checks. The Paragon PDF button is not used yet.",
      "• **STOP sign**, **Tacking**, **Hand tag**: only when the garments have them.",
      "• **Garment**: the outline you tap to show where the damage is.",
    ],
    watch: "A red line, \"No check is set up for …\": the order cannot start, tell the supervisor. \"In progress on Station N\": another station has it. A ⚠ in the green box: Paragon and the website do not agree, ask the supervisor.",
    next: ["setout", "pickup", "typed-order"],
    words: ["roster", "file", "order number", "customer", "ships with", "garment type", "new order", "lookup", "paragon", "website", "due date", "rush", "made", "decorated", "pressed logos", "cut & sew", "tacking", "hand tag", "assigned"],
  }),
  T({
    id: "scan", group: "howto", screens: ["main"], updated: "2026-12-23",
    title: "Scan a garment",
    when: "The order is open and the camera picture is on the screen.",
    steps: [
      "Press **Start camera** once, at the start of the order.",
      "Lay the garment flat under the camera, back up.",
      "Press the **push button** (or **⚡ SCAN**).",
      "Answer the green, yellow or red screen.",
    ],
    watch: "Picture the wrong way round? **↻** beside ■ turns it a quarter turn a tap.",
    next: ["green", "yellow", "red", "retry"],
    words: ["camera", "push button", "pedal", "start", "rotate", "turn"],
  }),
  T({
    id: "retry", group: "howto", screens: ["main", "green", "yellow", "red"], updated: "2026-12-23",
    title: "Retry, and Put aside",
    when: "The photo was bad, or you want to look at the roster before you answer the screen.",
    steps: [
      "**↻ Retry scan** takes the picture again. On a green it is a mouse click only.",
      "**⏸ Put aside** (top left) closes the screen without an answer.",
      "After both, an amber strip on the camera picture says the garment is **NOT checked**. Tap the strip to bring the screen back, or scan the garment again.",
    ],
    watch: "Not confirmed, not in the box.",
    next: ["notconfirmed", "idle"],
    words: ["again", "rescan", "retake", "put aside", "amber"],
  }),
  T({
    id: "idle", group: "howto", screens: ["main"], added: "2026-12-23", updated: "2026-12-23",
    title: "\"Station idle\"",
    when: "Nobody touched the station for 5 minutes. It never comes up while you are packing or finishing.",
    steps: [
      "Press the **push button** or tap the screen.",
      "\"Back at work?\": **✓ Yes**.",
      "A garment was left on the screen? It is **not** passed. The app asks whether it is in the box: **Yes** brings the screen back to pass it, **No** leaves it to scan again.",
    ],
    next: ["notconfirmed"],
    words: ["idle", "break", "lunch", "back at work", "dim"],
  }),
  T({
    id: "byhand", group: "howto", screens: ["byhand", "red"], updated: "2026-12-23",
    title: "Type a garment by hand",
    when: "The camera cannot read a garment.",
    steps: [
      "Press **⌨ By hand**.",
      "Type the number, and the name and team if you can. Save.",
      "• One garment fits: the green screen. Check it and confirm.",
      "• Several fit: pick from the list.",
      "• \"#88 is not on the roster\": **← Back** to fix a typo. If the number is right, press \"#88 — not on the roster\", then **🚩 Flag**.",
    ],
    next: ["green", "yellow-none"],
    words: ["type", "manual", "keyboard", "hand"],
  }),
  T({
    id: "blanks", group: "howto", screens: ["blanks", "main"], updated: "2026-12-23",
    title: "Count garments with no name or number (socks, blanks)",
    when: "The count screen. An order with no names or numbers opens it by itself; on other orders **✋ Count garments · N** opens it.",
    steps: [
      "Tap the size you are working on at the top (or turn the mouse wheel).",
      "Inspect the garment in your hand. On Inspect fully, tick each check.",
      "Press the **push button** (or **✓ Pass**). One garment a press.",
      "Watch for the green flash, **✓ PASSED · A-L · 7 of 24**. No flash means nothing passed.",
      "Sorted by team? The left box says **THIS ONE GOES TO · TEAM 1**: put it on that team's spot.",
      "Something else:",
      "• Take back the last pass: **↶ Undo** beside the count.",
      "• A fault: **🚩 Flag → Damaged**. One more of this size than the order has: **Duplicate**. A size the order does not have: **Extra**.",
      "• A garment is not there: **❓ Missing → Mark one missing**. It turned up? **↶ Found one**.",
      "• The order's list and the camera: **📷 Camera**.",
    ],
    watch: "After a pass the push button waits a few seconds (**⏳ Next pass in 4 s**), so a double press passes one garment. A finished size stays on the screen: tap the next size yourself. These orders say \"to count\" where others say \"to scan\".",
    next: ["flagged", "socks-in-box", "later"],
    words: ["blank", "plain", "count", "no number", "socks", "pass", "duplicate", "extra", "non-rostered", "unrostered", "missing", "found"],
  }),
  T({
    id: "typed-order", group: "howto", screens: ["setup"], updated: "2026-12-23",
    title: "Start an order with no roster (socks, blanks)",
    when: "The order has no names or numbers and no roster file: only how many of each size.",
    steps: [
      "Tap **✎ No roster - type qty for each size**. A table opens, like the order form.",
      "On a row, tap the size range: **A** adult, **Y** youth or **L** ladies.",
      "Tap a size's box and type how many on the keys below. **Next box** moves along the row.",
      "• Goalie sizes go on a row of their own: tap **G** too.",
      "• Several teams: type each one under **TEAM**, a row a team. The order is then sorted by team.",
      "• A size with no column: **＋ 5XL**, or type it and **＋ Add column**. **OSFA** needs no range.",
      "Tap **✓ Use these sizes**, and pick what they are under **Garment**.",
      "Type the **Order number**, and **Ships with** if they go with a jersey order.",
      "Press **Start order →**.",
    ],
    next: ["blanks", "socks-in-box"],
    words: ["no roster", "socks", "sizes", "quantity", "goalie", "osfa", "non-rostered", "unrostered", "type the sizes"],
  }),
  T({
    id: "socks-in-box", group: "howto", screens: ["packing"], updated: "2026-12-23",
    title: "Put socks in a jersey order's box",
    when: "A socks order ships with a jersey order whose last box is not full.",
    steps: [
      "One of the two orders names the other in **Ships with**. That links them.",
      "Start the socks order and count the socks.",
      "On **📦 Packing**, find the jersey box under **Open in the shipment**: **✋ Take it over**, or **＋ Put in here** when it is at another station.",
      "**＋ Put in** the socks.",
      "When the box is full, **Box done**: its packing list has the jerseys and the socks.",
    ],
    watch: "Sizes that do not fit go in a box of their own: **▶ Start Box N**.",
    next: ["shared-boxes", "openbox", "boxdone"],
    words: ["ship with", "ships with", "socks", "share", "open box", "half full"],
  }),
  T({
    id: "hand-packed-box", group: "howto", screens: ["packing"], added: "2026-12-10", updated: "2026-12-23",
    title: "A box from an order packed by hand",
    when: "This order ships with an order that was packed by hand, and that order left a box open for this one.",
    steps: [
      "The supervisor types that order in on the board.",
      "Its open box shows on **📦 Packing** under **Open in the shipment**, as **Let go · nobody has it**. Tap **✋ Take it over**.",
      "Fill it as any box, then **Box done**. Its packing list names both orders.",
    ],
    watch: "A blue strip asks \"Order N left a box open for this order\"? Your garments go in that same box: **Take it as a box of this order**. They do not: **Not for this order**. Finish order waits for the answer.",
    next: ["shared-boxes", "openbox", "boxdone"],
    words: ["packed by hand", "paper", "outside jersey qc", "ship with", "ships with", "open box", "waiting for this order", "take it"],
  }),
  T({
    id: "flag", group: "howto", screens: ["flag", "green"], updated: "2026-12-23",
    title: "Flag a faulty garment",
    when: "The garment has a fault and must not go in a team's box.",
    steps: [
      "On the green screen, press **🚩 Flag**.",
      "Pick the category, then the fault:",
      "• **Decoration**: names, numbers, logos, placing, artwork. Stitched orders also: Wrong thread, Bad pressing, Missing stitching, Twill peeling. Sublimated orders also: Bad sublimation, Color mismatch",
      "• **Size tag**: Wrong label, Missing label",
      "• **Fabric damage**: Spill or dirty, Marker or pen on garment, Holes in garment",
      "• **Thread damage**: missing top stitch or hem stitching, tacking, Missing operation, Missing tape, Bad stitching, Loose thread, Other sewing",
      "• **General**: Wrong order form, Other",
      "Wrong category? **← Back**.",
      "Tap where the damage is, then **✓ Done**. Some faults skip this.",
      "Two tickets print: one on the garment, one on the back of the order form.",
      "Put the garment in the **DAMAGED** box.",
    ],
    watch: "Spill or dirty, Marker or pen and Loose thread are fixed at the station first. Your station may show other words: an admin can change the list.",
    next: ["locate", "flagged", "clean", "flag-passed"],
    words: ["reason", "damage", "fault", "defect", "reject", "category", "decoration", "sublimation", "general", "spill", "marker", "hem", "logo", "label", "size tag", "fabric", "holes", "thread", "tacking"],
  }),
  T({
    id: "flag-passed", group: "howto", screens: ["main", "history"], updated: "2026-12-23",
    title: "Flag a garment that already passed",
    when: "You find a fault on a garment after you confirmed it.",
    steps: [
      "The last one: **🚩 Flag it** on the Last passed line.",
      "An older one: **🕘 History** → **🚩 Flag it**, or its row's **Mark** menu → 🚩 Flag / damage.",
      "Pick the fault and mark where, as usual.",
      "Take it out of its box, stick the ticket on it, and put it in the DAMAGED box.",
    ],
    next: ["flag", "wrong-green"],
    words: ["after", "late", "later", "already passed"],
  }),
  T({
    id: "missing", group: "howto", screens: ["main", "issues", "notconfirmed"], updated: "2026-12-23",
    title: "Mark a garment missing, or un-check one",
    when: "A garment of the roster is not here, or one was passed by mistake.",
    steps: [
      "In the roster table, open the row's **Mark** menu.",
      "**Missing**: it is not here. If it was read before, the screen asks \"Wait — is #N really missing?\" and says where it may be: **Look at the card** shows it, **Mark missing anyway** marks it.",
      "It turned up: scan it, or Mark → **✓ Found — pass it**.",
      "Passed by mistake: Mark → **Un-check**. It goes back to be scanned.",
    ],
    next: ["find", "issues"],
    words: ["missing", "uncheck", "mark", "short", "found"],
  }),
  T({
    id: "find", group: "howto", screens: ["main"], updated: "2026-12-23",
    title: "Find a garment in the roster",
    when: "The roster table is long and you need one garment.",
    steps: [
      "Tap **Number or name** above the table and type. A number finds that number only (7 is not 70).",
      "**Filters**: by box, done or to do, size and team.",
      "The menu beside it sorts the table. **Last scanned** puts the newest scan on top.",
      "**Show all** clears the search and the filters.",
    ],
    watch: "The table opens by status, to do first: still to scan, then missing, then flagged, then passed. An admin sets this (Station defaults).",
    next: ["missing"],
    words: ["search", "filter", "sort", "roster", "table", "status"],
  }),
  T({
    id: "packer", group: "howto", screens: ["packing", "signin"], added: "2026-12-16", updated: "2026-12-23",
    title: "Pack an order (the Packer)",
    when: "Not used yet. For an order with nothing to inspect: stock, blanks, garments inspected before.",
    steps: [
      "Sign in as **Packer** with the Packer's PIN. There is no station to pick.",
      "Type the order number. Its shipment and its garments show. Not what came? **✎ Type the sizes**.",
      "• \"Order N is on Station 1: pack it there\": it is being worked.",
      "• \"Order N was put aside\": **⏸ Pick up N**.",
      "**▶ Pack N**: Packing opens with every garment on the table.",
      "A whole size in a box: **All 8 into Box 4**, one tap. A part of it: **＋ Put in**. A new box: **▶ Start Box N**.",
      "**Box done**, the weight, the labels.",
      "**🏁 Finish order**: it is recorded as packed, not inspected.",
    ],
    watch: "A size that went in one box whole keeps its names on the packing list; a split size prints as A-L ×8.",
    next: ["shared-boxes", "boxdone", "finish"],
    words: ["packer", "pack", "stock", "packing table", "not inspected", "all into", "split size"],
  }),
  T({
    id: "shared-boxes", group: "howto", screens: ["packing", "finish", "done"], added: "2026-12-16", updated: "2026-12-23",
    title: "Boxes shared by a shipment",
    when: "This order ships with others. **Open in the shipment** on **📦 Packing** shows every open box, whoever started it.",
    steps: [
      "Each box says where it is:",
      "• **● Here**: yours to fill. **⤴ Let it go** leaves it open for the others.",
      "• **At Station 2**: **＋ Put in here** adds your garments; it stays there.",
      "• **Let go · nobody has it**: **✋ Take it over** makes it yours.",
      "**Box done** works from any station. The one that presses it weighs the box and prints its packing list, with every order's garments on it.",
      "Add or take off an order: **✎ Change** on the 🚚 Shipment line.",
      "Pack another order of the shipment here: **📦 Pack order N**, check its garments, **▶ Next**. \"Is order N packed yet?\"",
      "• **✓ Yes: say what went in each box**: type each box and save. Some went in a box already open? **＋ Into Box N**. You are back on your own order.",
      "• **Not yet: pack it here**: your order is put aside and opens again by itself when that one is finished or put aside.",
    ],
    watch: "\"Box 3 was closed at Station 1\": its packing list printed there. New boxes take the shipment's next number, so two stations never make the same one. The outside labels (Box N of Y) print when the whole shipment is complete.",
    next: ["packing", "boxdone", "shipment-complete", "finish"],
    words: ["shipment", "shared box", "let it go", "take it over", "another station", "box closed", "ships with", "open in the shipment", "pack order", "pack the other order first"],
  }),
  T({
    id: "packing", group: "howto", screens: ["packing"], picture: "packing", updated: "2026-12-23",
    title: "Packing: what to do now",
    when: "**📦 Packing / Summary** (bottom left). The strip at the top says what to do now, with the button for it.",
    steps: [
      "\"Keep scanning\": **Close**, and carry on. You can pack at any time.",
      "\"Put the N garments on the table in a box\": start a box, or **＋ Put in** on an open one.",
      "\"Close Box N, it is full\": **Box N done**.",
      "\"Waiting on N damaged or missing\": every passed garment is in a box. Use **⏸ Finish later**.",
      "\"Finish the order\": **🏁 Finish order**.",
      "Three lanes, left to right: **On the table** (passed, in no box), **Open** (being filled), **Closed** (and the DAMAGED box under it).",
    ],
    watch: "A box holds only what you put in it: what passes later waits on the table. The push button does nothing here: use the mouse. **▸ Sizes** or **▸ Teams** on a card shows the count of each.",
    next: ["startbox", "openbox", "boxdone", "shared-boxes", "summary"],
    words: ["pack", "boxes", "now", "seal", "waiting", "open items", "complete", "lanes", "table", "closed", "ships with", "shipment"],
  }),
  T({
    id: "startbox", group: "howto", screens: ["packing"], updated: "2026-12-23",
    title: "Start a box",
    when: "You are ready to put garments from the table in a box.",
    steps: [
      "Take a box off the shelf. Tap **▶ Start a box for …** on a card, or **▶ Start Box N** / **▶ Start packing**.",
      "\"What size box did you take?\": Bag, Small, Medium or Large. The one you really took.",
      "\"What goes in it?\": tap a team or a size. All of it on the table goes in. Only a part? **▸ Pick sizes** (or **▸ Pick teams**).",
      "Tap **▶ Start the box**. It gets the next number. Nothing prints until **Box done**.",
      "A flagged garment never goes in by itself. To ship it all the same: **Put it in anyway**; its ticket stays on it.",
      "**Extras & duplicates** have their own card. They can be put in a box by hand; the packing list then names them.",
    ],
    watch: "🚩 flagged and ❓ missing on a tile: the box will be short of those. Started the wrong box? **✕ Remove this empty box**.",
    next: ["openbox", "boxdone"],
    words: ["new box", "open box", "start packing", "bag", "fits", "sizes", "pick sizes", "part of a team", "extras", "anyway"],
  }),
  T({
    id: "openbox", group: "howto", screens: ["packing"], updated: "2026-12-23",
    title: "An open box: put in, take out, weigh",
    when: "Each open box is a card in the **Open** lane.",
    steps: [
      "**＋ Put in**: pick the team or size, type how many (or **All**), then **Put 5 in**. Take the ones it names; a tap on a name swaps it. **✓ Done** closes the window.",
      "**− Take out**: the same, back to the table. The last ones put in come out first.",
      "**↶ Undo** takes back the last move.",
      "**▼ Jerseys** lists what is in it; **✕ Remove** takes one out.",
      "**Medium box ▾**: took another size? Change it here.",
      "**⚖ Weigh**: weigh it as it is now. Over the limit, it says about how many to take out.",
    ],
    watch: "The bar is amber from 75% and red when the box is full. It never closes the box by itself. An amber count under the weight means the weight and the screen do not agree: count the box.",
    next: ["boxdone", "boxlabels"],
    words: ["fill", "full", "short", "add", "remove", "take out", "put back", "what is in", "contents", "box size", "change size", "empty box", "weigh", "scale", "count", "by weight", "put in", "how many", "keypad", "over the limit", "too heavy", "lost count"],
  }),
  T({
    id: "boxdone", group: "howto", screens: ["packing"], updated: "2026-12-23",
    title: "Close a box: Box done",
    when: "A box is full, or everything for it is in.",
    steps: [
      "Tap **Box done** on the box.",
      "\"What went in?\": everything is ticked. Tap a tile to leave it out; **▸ Pick sizes** and **Pick jerseys** leave out a part. Press **Next: the weight →**.",
      "Put the box on the scale, type its weight and press **Close the box**. Can't weigh it? **No scale right now**.",
      "**How full is it?** is optional.",
      "The **packing list** prints: put it **inside** the box, then tape it.",
      "Two **outside labels** print, \"Box 3\": stick them on the **outside**.",
      "A **NOT IN BOX** list, when one prints, goes with the **order form**, never in the box.",
    ],
    watch: "\"⚠ Sealed with #12 ROSS\": open the box, take it out and tap **I took it out**. A garment back from repair whose box is closed: **Put it in Box N** on its card, open the box, put it in, and swap in the new packing list.",
    next: ["boxlabels", "packing"],
    words: ["close", "seal", "weight", "scale", "full", "count", "sealed", "un-check", "repair", "put it in", "took it out", "by weight", "my count", "how full", "room left", "too full"],
  }),
  T({
    id: "boxlabels", group: "howto", screens: ["packing", "print", "setout"], picture: "boxlabel", updated: "2026-12-23",
    title: "What prints, and where it goes",
    when: "Every label has a letter in its top-right corner: **I** goes inside the box, **O** on the outside, **AK** stays with us.",
    steps: [
      "Set out the spots: a team or size label each, for the table.",
      "A flag: two tickets, one on the garment and one on the back of the order form.",
      "**Box done**: the packing list (inside) and two outside labels, **Box N**. On a team's or size's last box, a NOT IN BOX list when it lacks garments (order form).",
      "**Finish order**: the MISSING, DAMAGED and EXTRAS lists that have anything on them (order form).",
      "Every order of the shipment finished and every box closed: the outside labels again, **Box N of Y**. Stick them over the first ones.",
      "**Finish later**: the MISSING list, if you say print.",
      "Only when you ask, under **🖨 Print**: the sign-off ticket, the DAMAGED box's label, anything again.",
    ],
    watch: "A list that names what is missing or damaged never goes in a box. On the outside label, \"8/14\" means 8 here of 14 in the order; a black bottom half means the rest is in another box or not packed yet.",
    next: ["shipment-complete", "print", "printer"],
    words: ["label", "list", "packing list", "outside", "mark", "inside", "AK", "when", "box n of y", "not in box"],
  }),
  T({
    id: "change-label", group: "howto", screens: ["print"], added: "2026-12-03", updated: "2026-12-23",
    title: "A label looks different from before",
    when: "The words on a label changed, or one that used to print by itself does not.",
    steps: [
      "An admin can change the labels, and when they print. It is not a fault of the printer.",
      "An order keeps the labels it started with. The next order has the new ones.",
      "A label that no longer prints by itself: print it from **🖨 Print**.",
      "It looks wrong? Tell the supervisor.",
    ],
    next: ["boxlabels", "print"],
    words: ["label", "admin", "changed", "different", "wording"],
  }),
  T({
    id: "summary", group: "howto", screens: ["packing", "finish"], updated: "2026-12-23",
    title: "The Summary tab and the open-items lists",
    when: "Packing → **📋 Summary**, or **📋 See the summary first** at Finish order.",
    steps: [
      "Every garment that passed, with its box.",
      "Every garment in no box: flagged (with the reason), marked missing, not scanned. Then the extras and duplicates.",
      "**🖨 Print ▾ → 🖨 Print open items** prints the MISSING, DAMAGED and EXTRAS & DUPLICATES lists. They go with the order form, never in a box.",
    ],
    next: ["finish"],
    words: ["counts", "missing list", "report", "totals", "open items", "damaged list", "extras"],
  }),
  T({
    id: "print", group: "howto", screens: ["print", "done", "setup"], updated: "2026-12-23",
    title: "Print anything again",
    when: "**🖨 Print** in the header, on the order screen and on the done screen.",
    steps: [
      "**Team labels** (or **Size labels**): all, or one.",
      "**The whole order**: every box's packing list and its outside labels.",
      "**One box**: its **Packing list** or its **Outside label**.",
      "**🚚 The shipment**: every box of it. The outside labels say Box N of Y once every box is closed.",
      "**Damaged box** (its label), **Missing list**, **Sign-off ticket** (under Order form), **Flag tickets**.",
      "**Another order**: type the number of an order from the last 90 days.",
    ],
    watch: "It prints on this station's printer, on a click only, and asks first above 30 labels. The DAMAGED and EXTRAS lists are on **Packing → 🖨 Print ▾**.",
    next: ["printer", "boxlabels"],
    words: ["reprint", "label", "ticket", "again", "sign-off", "signoff", "order form"],
  }),
  T({
    id: "finish", group: "howto", screens: ["finish"], updated: "2026-12-23",
    title: "Finish the order",
    when: "Every garment has passed and is in a box. Is anything still out for repair, missing or not scanned? Use **⏸ Finish later** instead.",
    steps: [
      "Tap **🏁 Finish order** in the header.",
      "Garments read and never passed or flagged: **Check them**.",
      "**⚠ Still on the table, in no box**: **📦 Pack them first**.",
      "**⚠ Before the boxes are sealed**: garments in no box. Look for them.",
      "A box to close: **Box done** beside it. **✓ Finish order** waits for it.",
      "Another order of the shipment is still to come: the open boxes stay open for it. Nothing to do.",
      "The other orders are packed but not finished: **✓ … packed: finish them too**.",
      "Tap **✓ Finish order**. The push button never does this.",
    ],
    watch: "With garments still out, Finish order prints the lists for the order form, and today also the Box N of Y labels once every box is closed and no other order is to come. After those labels have printed, the app gives this order no new box.",
    next: ["shipment-complete", "done", "notconfirmed", "summary"],
    words: ["still to come", "ship with", "finish", "end", "close order", "complete", "incomplete", "waiting"],
  }),
  T({
    id: "notconfirmed", group: "howto", screens: ["notconfirmed", "finish", "later", "main"], picture: "notconfirmed", updated: "2026-12-23",
    title: "Not confirmed · N",
    when: "An amber pill at the top: garments the camera read that were never passed or flagged.",
    steps: [
      "Tap the pill. Each card shows what was read and **the box it would go in**.",
      "Find the garment. Look in that box first.",
      "It is fine: **✓ Pass it**, then tap again to be sure.",
      "It has a fault: **🚩 Flag**.",
      "It does not belong here: **Not this order**, then tap again.",
      "You scanned it again since: **↻ Scanned again — clear it**.",
    ],
    watch: "These are taps only. A garment that was read is not missing: find it.",
    next: ["retry", "already"],
    words: ["unconfirmed", "not confirmed", "journal", "read"],
  }),
  T({
    id: "later", group: "howto", screens: ["later", "packing"], updated: "2026-12-23",
    title: "Finish later",
    when: "Garments are still out for repair, missing or not scanned.",
    steps: [
      "Tap **⏸ Finish later** in the header, at the bottom of Packing, or on the \"Order N is waiting\" screen.",
      "Read what is still out. Garments not confirmed? **Check them**.",
      "**🖨 Print the missing list and finish later** (the list goes with the order form), or **⏸ Finish later, no print**.",
      "The whole order is saved on the server and the station is free.",
    ],
    watch: "Want the DAMAGED and EXTRAS lists too? Print them first: **Packing → 🖨 Print ▾ → Print open items**. Open boxes are let go: whoever picks the order up takes them over. A printer that fails stops here, with the order still open.",
    next: ["pickup"],
    words: ["pause", "park", "tomorrow", "set aside", "unfinished", "not in box", "missing list"],
  }),
  T({
    id: "pickup", group: "howto", screens: ["setup", "stillout"], updated: "2026-12-23",
    title: "Pick up an unfinished order",
    when: "An order put aside with Finish later, on any station.",
    steps: [
      "On the order screen, tap **⏸ Unfinished orders · N**, then the order.",
      "Scan each garment that came back: the green screen says **🔧 Back from repair** or **✓ Found**. Check it and confirm.",
      "Put it in a box and press **Box done**.",
      "Everything passed and in a box: **🏁 Finish order**.",
    ],
    watch: "\"No box started … the shipment is complete\": this order was finished before and its Box N of Y labels have printed. Use **Put it in Box N** on the garment's card, or call the supervisor.",
    next: ["stillout"],
    words: ["resume", "unfinished", "continue", "repair", "came back", "no box started"],
  }),
  T({
    id: "stillout", group: "howto", screens: ["stillout"], updated: "2026-12-23",
    title: "Still out · N",
    when: "**🔧 Still out** at the bottom: what the order still waits for.",
    steps: [
      "A garment is back: scan it.",
      "The camera cannot read it: **✓ It's back — pass it** (or **✓ Found — pass it**), then tap again to be sure.",
      "With a box open, the app asks where it goes: tap the box, or **Back on the table**.",
    ],
    watch: "Extra garments are for the supervisor to decide. A garment that will not come back: the supervisor marks it Ship short.",
    next: ["pickup"],
    words: ["still out", "waiting", "repair"],
  }),
  T({
    id: "history", group: "howto", screens: ["history"], updated: "2026-12-23",
    title: "History",
    when: "**🕘 History**: every garment scanned in this order, newest first.",
    steps: [
      "Find the garment. On an order sorted by team, the line says which team it went to.",
      "**🚩 Flag it** flags a garment after it passed.",
    ],
    next: ["flag-passed"],
    words: ["log", "past", "list"],
  }),
  T({
    id: "issues", group: "howto", screens: ["issues"], updated: "2026-12-23",
    title: "Missing · Dup · Flag",
    when: "The **⚠ Mis · Dup · Flag** pill at the top: three lists of this order.",
    steps: [
      "**Missing**: the garments marked missing.",
      "**Duplicate**: garments that came twice.",
      "**Flagged**: the flagged garments and why.",
    ],
    next: ["missing", "summary"],
    words: ["missing", "duplicate", "flagged", "lists"],
  }),
  T({
    id: "settings", group: "howto", screens: ["settings"], updated: "2026-12-23",
    title: "Settings",
    when: "**⚙** in the header.",
    steps: [
      "**Keyboard shortcuts**: the keys, for the emergency keyboard. The push button sends Enter.",
      "**Camera**: which camera, and which way up. Hands-free is off and is not used.",
      "**Pick list** and **Roster table**: how they are sorted when they open.",
      "**Screen**: light or dark.",
      "**Label printer**: the flag tickets and the box lists, on or off, and the roll. We use 2 × 3 in.",
      "**Packing**: the weight limit of a box.",
      "**Stream Deck** and **Measuring jerseys** are not used yet.",
    ],
    watch: "Change a setting only when the supervisor asks: everyone on this station shares it.",
    next: ["camera"],
    words: ["keys", "camera", "printer", "options", "dark", "hands-free", "keyboard", "measuring"],
  }),

  T({
    id: "stream-deck", group: "howto", screens: ["blanks", "settings"], added: "2026-12-22", updated: "2026-12-23",
    title: "The Stream Deck (the box with 15 lit keys)",
    when: "Not used yet. Its keys change with the screen, and each does the same as a button on the screen.",
    steps: [
      "**Scanning**: **SCAN**; on a green **TICK**, then **✓ OK**; on a yellow list **▲ ▼**, then **PICK**.",
      "**Counting**: a size key turns the screen to that size. The **push button** passes the garment.",
      "**Typing**: the keys are the digits; the bottom right key is the keypad's own button. In By hand, **TEAM** turns to the next team.",
      "**PRINT**: a menu. Blue opens a list, green prints. For a box: **BOX LABELS**, the box, then **OUTSIDE** or **INSIDE** (its packing list).",
      "**BACK** goes back one step, and closes Packing, History and Print.",
      "A dark key does nothing on this screen.",
      "Setting it up: quit the Elgato app, then **⚙ Settings** → Stream Deck → **Connect**.",
    ],
    watch: "\"Stream Deck not answering\": check its cable and carry on with the screen. A size key never passes a garment.",
    next: ["blanks", "settings"],
    words: ["stream deck", "elgato", "keys", "buttons", "deck", "dark", "connect", "size key", "brightness"],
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
    id: "printer", group: "wrong", screens: ["main", "print", "packing", "flagged", "done", "setout"], updated: "2026-12-23",
    title: "Nothing printed, or a printer error",
    when: "\"No label printer for this station\", or the label did not come out.",
    steps: [
      "Check the printer: on, has labels, not paused.",
      "Press **Reprint**, or print it again from **🖨 Print**.",
      "Still nothing: tell the supervisor.",
    ],
    watch: "Scanning goes on without labels. Write the ticket by hand meanwhile.",
    next: ["print"],
    words: ["printer", "zebra", "label", "ticket", "print"],
  }),
  T({
    id: "offline", group: "wrong", screens: ["main"], updated: "2026-12-23",
    title: "\"Board offline\"",
    when: "A red pill at the top: the supervisor's board cannot be reached.",
    steps: [
      "Keep working: the order is saved on this PC.",
      "Every scan fails too? The server is down: stop and go and tell the supervisor. **🙋 Call the supervisor** cannot reach the board then.",
    ],
    next: ["scanfailed"],
    words: ["offline", "server", "network", "board"],
  }),
  T({
    id: "notsaving", group: "wrong", screens: ["main"], updated: "2026-12-23",
    title: "\"⚠ NOT SAVING — tell the supervisor\"",
    when: "A red pill at the top: this PC cannot save the order, so a reload would lose the work since.",
    steps: [
      "Do **not** reload or close the page.",
      "Tell the supervisor.",
      "**⏸ Finish later** puts the whole order on the server.",
    ],
    next: ["later"],
    words: ["saving", "storage", "full", "lost"],
  }),
  T({
    id: "resume", group: "wrong", screens: ["resume", "main"], updated: "2026-12-23",
    title: "The page reloaded, or an order was still open",
    when: "The station asks \"Resume order N?\", or says the order is a sorting or an inspection order.",
    steps: [
      "**▶ Resume** carries on with the saved order.",
      "A garment that was on the screen is under **Not confirmed**: check it.",
      "\"Order N is a sorting order\" (or \"an inspection order\"): someone in another role started it. **⏸ Set it aside** keeps it under Unfinished orders for that role, and you start your own.",
    ],
    watch: "**Start a new order** throws the saved order away on this station. What was read and not confirmed goes to the board first. Press it only when the supervisor says so.",
    next: ["notconfirmed", "pickup"],
    words: ["reload", "refresh", "crash", "resume", "restart", "set aside", "sorting order", "inspection order"],
  }),
  T({
    id: "wrong-green", group: "wrong", screens: ["main", "history", "green"], updated: "2026-12-23",
    title: "A garment passed that should not have",
    when: "You confirmed a garment by mistake, or found its fault after.",
    steps: [
      "The last one: **↶ Undo** on the Last passed line (scan it again), or **🚩 Flag it**.",
      "An older one: **🕘 History** → **🚩 Flag it**, or its row's **Mark** menu → Un-check.",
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
    id: "garment-in-box", group: "wrong", screens: ["main", "notconfirmed"], updated: "2026-12-23",
    title: "A garment went in a box without a confirm",
    when: "You boxed a garment but never confirmed (or flagged) it.",
    steps: [
      "Tap **Not confirmed · N** at the top.",
      "Its card says which box to look in.",
      "Find it, then **✓ Pass it** or **🚩 Flag**.",
    ],
    next: ["notconfirmed"],
    words: ["boxed", "forgot", "not confirmed", "missed"],
  }),

  // ── What does this mean ─────────────────────────────────────────────────────────────
  T({
    id: "pills", group: "words", screens: ["main"], picture: "pills", updated: "2026-12-23",
    title: "The pills under the header",
    when: "The small coloured labels in the row under the header.",
    steps: [
      "**N Pass**: garments passed. Tap to show them in the table.",
      "**⚠ Mis · Dup · Flag**: missing, duplicates, flagged. Tap for the lists.",
      "**Not confirmed · N**: read, never passed or flagged. Tap to settle them.",
      "**Inspect fully** / **Quick look**: how closely to check the next garment.",
      "**Checking · N**: the next N garments are read twice. Normal.",
      "**Sorting** or **Sort only — no inspection**: nothing is inspected.",
      "**Board offline**, **⚠ NOT SAVING**: see Something is wrong.",
    ],
    next: ["inspect", "notconfirmed", "offline", "notsaving"],
    words: ["pill", "header", "badge", "top"],
  }),
  T({
    id: "inspect", group: "words", screens: ["green"], updated: "2026-12-23",
    title: "Inspect fully, Quick look, Checking",
    when: "The pill at the top, and the banner on the green screen.",
    steps: [
      "**Inspect fully**: the first 5 garments of an order, then one after every 10 quick looks. Tick every check.",
      "**Quick look**: the rest. Look at Decoration and Size tag.",
      "After a flag, the check that goes with it must be ticked on the next 5 garments. After **Other** or **Wrong order form**, the next 5 are inspected fully.",
      "**🔍 Inspect fully +5**: 5 more, each press.",
      "**Checking · N**: after you corrected the app, the next garments are read twice.",
    ],
    watch: "Which checks show follows how the order is made.",
    next: ["green"],
    words: ["inspect", "quick", "spot check", "checking", "double"],
  }),
  T({
    id: "boxwords", group: "words", screens: ["main", "setout", "packing"], updated: "2026-12-23",
    title: "Spots, boxes and box numbers",
    when: "The words for where garments go.",
    steps: [
      "**Spot**: the place on the table where one team's (or size's) garments wait for a box.",
      "**Box**: a packing box, started on the Packing screen. It gets the next number: Box 1, Box 2 …",
      "One box can hold several teams; a big team can fill several boxes.",
      "**Shipment**: orders that ship together. They share the boxes and the numbers.",
    ],
    next: ["startbox", "damaged-box"],
    words: ["spot", "box", "number", "where", "shipment"],
  }),
  T({
    id: "damaged-box", group: "words", screens: ["flagged", "packing", "print"], updated: "2026-12-23",
    title: "The DAMAGED box",
    when: "One box at every station, to the side, for flagged garments.",
    steps: [
      "Every flagged garment goes in it, with its ticket.",
      "A garment cleaned or cut at the station does not.",
      "Its label: **🖨 Print → Damaged box → Its label**.",
      "Its list goes with the order form: **Packing → 🖨 Print ▾ → 🖨 Print open items**.",
    ],
    next: ["flagged"],
    words: ["damaged", "rejects", "flagged box"],
  }),
  T({
    id: "sorter", group: "words", screens: ["main", "signin", "setup"], updated: "2026-12-23",
    title: "Signed in as a sorter, or a sort-only order",
    when: "**Sorting**: you signed in as a sorter. **Sort only — no inspection**: the supervisor sent this order only to be sorted.",
    steps: [
      "No inspection checklist and no damage photos.",
      "Only three flags: No size tag, Duplicate and Not on the roster.",
    ],
    watch: "A blue strip, \"The supervisor changed this order: …\", can come up on any order. Read it and carry on; **✕** hides it.",
    next: ["signin"],
    words: ["sorter", "sorting", "role", "sort only", "no inspection", "returned", "changed"],
  }),

  // ── The supervisor board (rebuilt 4 Dec 2026: Floor · Orders · Repairs · Reports; src/board/) ──────────
  T({
    id: "board-calls", board: true, group: "screen", screens: ["board"], updated: "2026-12-23",
    title: "🙋 A station needs help",
    when: "A red strip on every tab, \"Station N needs help\", and a sound that repeats every minute.",
    steps: [
      "Press **On my way**: the sound stops and the station shows \"Supervisor is coming\".",
      "Go to the station.",
      "Sorted: press **Done**.",
    ],
    watch: "This is the only sound the board makes.",
    next: ["board-cards"],
    words: ["call", "help", "ping", "needs help", "sound", "tone"],
  }),
  T({
    id: "board-cards", board: true, group: "screen", screens: ["board"], updated: "2026-12-23",
    title: "The Floor tab",
    when: "The board opens here. The logo brings you back from any tab.",
    steps: [
      "Across the top: **Garments today**, **Stations live** and **Out for repair**.",
      "A tile for each station: the operator, the order, how many are done, the pace, and one word for what it is doing.",
      "Only when there are some: flagged, missing, and orders up next.",
      "Tap a tile for the station's panel, also when nobody is signed in there.",
    ],
    watch: "\"Not reporting\": the station has gone quiet. After 2 hours its tile goes grey.",
    next: ["board-station", "board-assign", "board-repairs"],
    words: ["floor", "station", "tile", "card", "live", "home"],
  }),
  T({
    id: "board-station", board: true, group: "screen", screens: ["board"], added: "2026-12-04", updated: "2026-12-23",
    title: "A station's panel",
    when: "You tapped a station's tile on the Floor. It opens also when nobody is signed in there: set up its queue before the day starts.",
    steps: [
      "**Open the order**, or **See the flags**.",
      "**📊 Station summary**: every order the station worked on, today or on the days you pick.",
      "**Up next**: the orders waiting for it.",
      "**＋ From planned orders** or **＋ A new order** adds to its queue.",
      "**Today**: how long it worked and was idle.",
      "**Set the order number** shows while an order runs. **Take off the board** shows when the station is signed out, silent or done.",
    ],
    next: ["board-queue", "board-planned", "board-orders"],
    words: ["station", "panel", "pace", "idle", "order number", "remove", "summary"],
  }),
  T({
    id: "board-hub-down", board: true, group: "wrong", screens: ["board"], added: "2026-12-23", updated: "2026-12-23",
    title: "\"The hub stopped answering\"",
    when: "A bar under the header: \"⚠ The hub stopped answering at …\". Nothing on the board is live.",
    steps: [
      "Press **Try again**.",
      "It stays: call IT. The server may be down.",
      "Go to the station: if every scan fails there too, work stops until the server is back.",
    ],
    next: ["board-cards"],
    words: ["hub", "server", "down", "offline", "not live", "stopped"],
  }),
  T({
    id: "board-assign", board: true, group: "howto", screens: ["board"], added: "2026-12-04", updated: "2026-12-23",
    title: "Assign an order",
    when: "**＋ Assign an order** in the header, or the button on a station's tile or panel.",
    steps: [
      "Pick a row: **🔎 Pull an order from Paragon and the website** (most orders), **📂 Add an order by hand**, or **⏳ Orders waiting for a station**.",
      "Type the **Order number**. A green box shows what was found. Otherwise **📂 Upload roster** or **✎ Type sizes**.",
      "Check the **Customer**, **Ships with** and the **Notes for the station**. Laces and the like go under **Also in this order**.",
      "**The garment**: type, garment, STOP sign, tacking, hand tag, and how it is made.",
      "**Send to**: any station, one station, or **📋 Plan it for later**.",
      "**Boxes**: by team, by size or not sorted.",
      "• **First in line** shows when that station has orders waiting.",
      "• **No inspection (sort only)**: for a returned order.",
      "• **More options**: how many garments are inspected fully.",
      "Press **Send order N to …**.",
    ],
    watch: "Ships with: green is in Jersey QC or packed by hand, blue is not sent to a station yet, amber \"no roster found\" is a stock order and can still go. Each order that is not in Jersey QC has a row: **📦 Type its Qnty** or **📂 Roster**. A click beside the form does not close it.",
    next: ["board-sizes", "board-edit", "board-queue", "board-planned"],
    words: ["assign", "send", "roster", "order", "station", "stop sign", "laces", "also", "no inspection", "sort only", "returned", "lookup", "website", "order number", "paragon", "start an order", "by hand", "waiting", "planned", "unfinished", "no roster found", "stock"],
  }),
  T({
    id: "board-sizes", board: true, group: "howto", screens: ["board"], added: "2026-12-23", updated: "2026-12-23",
    title: "Type sizes: an order with no roster",
    when: "**✎ Type sizes** on Assign an order: a table like the order form.",
    steps: [
      "A row a style and colour. Tick **A**, **Y** or **L**, and **G** for goalie.",
      "Type how many under each size. The arrow keys move between the boxes.",
      "Several teams: fill the **TEAM** column, a row a team. The order is then sorted by team.",
      "A size with no column: **＋ 5XL**, or type it and **＋ Add column**. **OSFA** needs no range.",
      "**✓ Use these sizes**. **✎ Change the sizes** opens it again.",
    ],
    next: ["board-assign"],
    words: ["socks", "no roster", "unrostered", "sizes", "quantity", "team", "goalie", "osfa"],
  }),
  T({
    id: "board-queue", board: true, group: "howto", screens: ["board"], added: "2026-12-04", updated: "2026-12-23",
    title: "Change the order of a station's queue",
    when: "**Up next** in a station's panel: the orders sent to it and not started yet.",
    steps: [
      "Drag a row by **⠿**, or use **▲** and **▼**. They show when two or more orders wait.",
      "The station takes them from the top. An urgent order: put it there.",
      "**↩** sends an order back to the planned orders.",
    ],
    next: ["board-station", "board-planned"],
    words: ["queue", "up next", "order", "rush", "urgent", "move", "drag", "first"],
  }),
  T({
    id: "board-planned", board: true, group: "howto", screens: ["board"], added: "2026-12-04", updated: "2026-12-23",
    title: "Planned orders",
    when: "**Orders → Planned**: orders set up ahead. When it is quiet, plan every 2 or 3 days; in peak season, a week at a time.",
    steps: [
      "**＋ Plan an order**, and pick its day. **Plan another** does the next.",
      "When it is time: its **Assign to** menu, then the station. For several, tick them (or a whole day), pick the station and press **Assign**.",
      "Change a day in its date box. **✎ Edit** changes anything. **Remove** takes it off.",
    ],
    watch: "No station sees a planned order until you assign it.",
    next: ["board-queue", "board-assign"],
    words: ["planned", "plan", "ahead", "week", "schedule", "assign", "future"],
  }),
  T({
    id: "board-orders", board: true, group: "howto", screens: ["board"], updated: "2026-12-23",
    title: "The Orders tab",
    when: "**Orders**: every order in one table, and **Planned** beside it.",
    steps: [
      "Search by number or customer. The chips and the day menu narrow the list; 90 days are kept.",
      "Waiting: **✎ Edit**, **↩ To planned**, **Remove**.",
      "Running: **Open**, **✎ Edit**, **⬇ Sheet** (Excel). Done: **Open**, **⬇ Sheet**. Unfinished: **Manage**.",
      "An open order: Summary, Roster, Problems, Not confirmed, Log.",
      "**🚚 Shipment** on its Summary shows every order and box of the shipment.",
      "• **Box N done here**: every order is finished and a box is still open.",
      "• **🖨 Print every box's Box N of Y**: the shipment is complete and its labels have not printed.",
    ],
    watch: "\"Possible batch problem: Twill peeling ×3\": the same flag on three or more garments, check the rest of the batch. \"Box labels out of date\": the shipment grew after they printed, **🖨 Print them again**.",
    next: ["board-edit", "board-a4", "board-reports", "board-planned"],
    words: ["orders", "list", "day", "date", "range", "order sheet", "excel", "batch", "same flag", "repeat", "shipment", "box labels out of date"],
  }),
  T({
    id: "board-outside", board: true, group: "howto", screens: ["board"], added: "2026-12-10", updated: "2026-12-23",
    title: "An order packed outside Jersey QC",
    when: "An order that was packed by hand ships with one done in the app. Usually it was packed first.",
    steps: [
      "**Orders → 📦 Packed outside Jersey QC**, or **📦 Type its Qnty** on its row under Ships with.",
      "Type its **Order number**. \"No roster found\" is a stock order: type its sizes.",
      "**Ships with**: the order done in the app.",
      "A card a box: **Team** and **Style** if any, and how many of each size. **＋ Add a box** for the next.",
      "The other order's garments go in one of these boxes too? Tick **Left open for …** on it.",
      "Packed after the order in the app? **＋ Into Box N** adds garments to a box that is still open.",
      "**Save order N**, then **🖨 Print its box labels**.",
    ],
    watch: "Several teams in one box: Team → **All teams** or **Several teams…**. More of a size than the order has goes under **＋ Extras**. To correct it, type the number again; a box with 🔒 is at a station and cannot change here. To remove it, take off every box and save.",
    next: ["board-assign", "board-orders"],
    words: ["outside", "not in jersey qc", "ships with", "ship with", "packed by hand", "boxes", "shipment", "paper", "left open", "taken", "box labels", "outside label", "packing list", "extras", "stock"],
  }),
  T({
    id: "board-edit", board: true, group: "howto", screens: ["board"], added: "2026-12-08", updated: "2026-12-23",
    title: "Edit an order",
    when: "**✎ Edit** beside an order on the Orders tab, under Planned, or in a station's **Up next**.",
    steps: [
      "Not started: change anything.",
      "Running: only the order number, customer, ships with, notes, STOP sign, tacking, the inspection counts and sort only.",
      "Press **Save changes**. The station is told within seconds.",
    ],
    watch: "The garments of a running order cannot change: send a corrected order. An admin can release the old one (Admin panel → Data).",
    next: ["board-assign", "board-orders"],
    words: ["edit", "change", "order", "correct", "wrong", "customer", "ships with", "release"],
  }),
  T({
    id: "board-repairs", board: true, group: "howto", screens: ["board"], added: "2026-12-04", updated: "2026-12-23",
    title: "The Repairs tab",
    when: "**Repairs**: every garment flagged and not back yet, from the last 90 days.",
    steps: [
      "The chips say where garments went, and which are **Over 7 days**. Search by order, number or name.",
      "One line an order. Tap it to see its garments; **📷** shows the photos.",
      "A garment leaves the list by itself when it passes at a station or is settled.",
      "One that will never come back: **Close**, then Shipped short, Remade, Thrown out or Other.",
    ],
    watch: "Close cannot be undone. Photos are kept 14 days.",
    next: ["board-tags", "board-orders"],
    words: ["repairs", "repair", "flags", "out", "stitcher", "remake", "close", "shipped short"],
  }),
  T({
    id: "board-tags", board: true, group: "words", screens: ["board"], updated: "2026-12-23",
    title: "What the tags mean",
    when: "Each garment on the Repairs tab, and each problem in an order, has a tag for where it goes.",
    steps: [
      "**REMAKE**: made again. Holes, bad sublimation, color mismatch, bad artwork.",
      "**DECORATION**: a pink slip to decoration. The other Decoration faults, and the STOP sign.",
      "**STITCHER**: the Thread damage faults, wrong or missing label, no size tag.",
      "**CLEANING**: dirt or marker that will not come out.",
      "**CHECK ORDER**: Not on the roster, Duplicate, Wrong order form.",
      "**SIGN OFF**: a garment that could not be read.",
      "**DECIDE**: Other. Your decision.",
      "**EXTRA**: a garment with no line on the roster.",
    ],
    next: ["board-repairs"],
    words: ["tag", "route", "remake", "stitcher", "extra"],
  }),
  T({
    id: "board-reports", board: true, group: "howto", screens: ["board"], added: "2026-12-04", updated: "2026-12-23",
    title: "The Reports tab (Excel)",
    when: "**Reports**: the Excel files.",
    steps: [
      "Pick the day or the days on the right, then **⬇ Download**.",
      "**Day sheet**: every station's day. Garments per hour, flag rate, each operator, the defects, every scan.",
      "**Damage report**: every flagged garment with its photos, the reason and where the damage was marked.",
      "**Not confirmed**: garments read and never passed or flagged.",
      "**Compare days**: day against day, operator against operator.",
    ],
    watch: "Over a range, each file covers every day in it. Photos are kept 14 days.",
    next: ["board-orders", "board-notconfirmed"],
    words: ["excel", "report", "day sheet", "damage report", "compare", "export"],
  }),
  T({
    id: "board-print", board: true, group: "howto", screens: ["board"], added: "2026-12-04", updated: "2026-12-23",
    title: "Print an order's labels again (the board's 🖨 Print)",
    when: "**🖨 Print** in the board's header: any order of the last 90 days.",
    steps: [
      "Type the order number, press **🔎 Find**, and tap the order.",
      "**Labels print on**: pick the station whose printer to use.",
      "Press what you need: everything the station can print, and also the NOT IN BOX, EXTRAS & DUPLICATES and DAMAGED lists.",
      "**🖨 Print on Letter** at the bottom is for the office printer.",
    ],
    watch: "The line under the search says what printed, or why it did not. It asks first above 30 labels.",
    next: ["board-a4", "board-orders"],
    words: ["print", "reprint", "labels", "ticket", "packing list", "order number", "again"],
  }),
  T({
    id: "board-a4", board: true, group: "howto", screens: ["board"], updated: "2026-12-23",
    title: "Print on Letter (8.5 x 11 in)",
    when: "You want an order's summary or lists on the office printer.",
    steps: [
      "Open the order, or find it with **🖨 Print**, and press **🖨 Print on Letter**.",
      "Tick the parts: Order summary (with the lines to sign), Missing list, DAMAGED list, Extras & duplicates, Every garment by box.",
      "Press **🖨 Print** and pick the office printer.",
    ],
    next: ["board-orders"],
    words: ["a4", "letter", "print", "sign off", "summary", "damaged list", "every garment", "by box", "packing list"],
  }),
  T({
    id: "board-pile", board: true, group: "howto", screens: ["board"], updated: "2026-12-23",
    title: "Unfinished orders, and Ship short",
    when: "**⏸ Unfinished · N** in the header: every order put aside with Finish later (amber from 2 days, red from 5).",
    steps: [
      "**👁 View** opens the order.",
      "**→ Station N** gives it to that station; tap again to take it back. **Free it** when a station left it open.",
      "**✓ Settle**: tick the garments still out, then:",
      "• **✓ Back and good**: they count as passed.",
      "• **📦 Ship short**: the order goes without them. Your decision, and rare: an order should be complete.",
      "The station then picks the order up, packs the rest and finishes it: \"Order N ships short\".",
    ],
    watch: "Settle everything that was out and the order closes: no station can open it any more, and its labels come from the board's **🖨 Print**. Settling is refused while a station has the order open.",
    next: ["board-orders", "board-repairs", "board-print"],
    words: ["unfinished", "pile", "settle", "ship short", "assign", "short"],
  }),
  T({
    id: "board-operators", board: true, group: "howto", screens: ["board"], added: "2026-12-14", updated: "2026-12-23",
    title: "Operator names and PINs",
    when: "**👥 Operators** in the header: the names offered at sign-in.",
    steps: [
      "Add one: type the name and **their PIN** (4 to 8 digits), then **＋ Add**.",
      "Change a PIN: type the new one in their PIN box. A PIN is never shown.",
      "Rename: change the name; the PIN stays. **✕** removes it, **▲ ▼** moves it.",
      "Type the **Supervisor PIN** and press **Save**.",
    ],
    watch: "A name with no PIN yet signs in with the station's PIN until you set one. \"Other\" is always offered, with the station's PIN.",
    next: ["board-station"],
    words: ["operators", "names", "sign in", "rename", "add", "remove", "people", "pin", "password"],
  }),
  T({
    id: "board-notconfirmed", board: true, group: "words", screens: ["board"], updated: "2026-12-23",
    title: "Not confirmed on the board",
    when: "\"Read, never passed or flagged\" in a station's panel, or **Not confirmed** in an order.",
    steps: [
      "Garments a station read and never passed or flagged. One may be in a box.",
      "Open the order → **Not confirmed**: each read with its photo and the box to look in.",
      "**⬇ Not confirmed** gives them as Excel; for a day or a range, use Reports.",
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
