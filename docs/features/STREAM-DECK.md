# Stream Deck at the stations (approved plan, not built)

*For developers. Written 11 Dec 2026 as a hand-over guide, from the planning session of that day.*

**Nothing on this page is in the code yet.** It is the plan the owner approved on 11 Dec 2026, the test to run before any building, and where the code would go. The plan page with the key mock-ups (an interactive picture of the deck beside the station monitor, playing through an order): https://claude.ai/artifact/WarmPxdnzUabroYPEvLWhU (private to Shiv's account: Arshil cannot open it; the key layouts below are the same as on that page)

---

## 1. Status (11 Dec 2026)

| Step | State |
|---|---|
| Plan and key layouts | **Approved by the owner, 11 Dec 2026** |
| Hardware | **No deck bought yet.** One Elgato Stream Deck MK.2 (15 keys) for the test first |
| The 10-minute one-station test (section 5) | Not run (needs the deck) |
| Build | Not started. It waited for the box-packing work on `Shiv_feature` (both change `src/App.jsx`); that was merged into development on 11 Dec 2026 (`36a846f`), so only the deck and the test are left |
| development / testing / production | Nothing on any branch |

## 2. Why

The stations have no keyboard. Two things are slow with a mouse:

- **Counting an order with no roster** ([UNROSTERED-COUNT.md](UNROSTERED-COUNT.md)): when the next garment is another size, the operator must reach for the mouse, tap the size tab, then pass. Floor note 5 (7 Dec 2026) asked for a count station with a key per size. Size-tag scanning with the camera was tried as an idea and dropped the same day (slower than a tap).
- **Typing numbers** on the on-screen keypads (order number, weights, counts).

The owner asked (11 Dec 2026) for: 9 keys, one per size, on the count screen; the other keys as helpers; and the digits on the deck wherever the screen shows a keypad. Then: "can we have it that it automatically switches based on which screen the operator is at?" Yes: that is the plan.

## 3. The plan in one paragraph

One **Elgato Stream Deck MK.2** (15 keys, 5 × 3, each key a 72 × 72 px screen) beside each station, on USB to the station PC. The **station page drives it directly** through Edge's **WebHID**, with the open-source library `@elgato-stream-deck/webhid` (MIT, version 7.9.0 supports the MK.2). No Elgato software. The page draws every key and hears every press, so **the keys follow the screen by themselves**: each screen that has keys for the deck says "I am open" while it shows, the newest wins, and when it closes the deck goes back to the screen underneath. **Every key does exactly what an existing button or key already does**; nothing new is decided on the deck, and the screen keeps working in full if the deck is unplugged.

Rejected: the Elgato app sending keystrokes. Its labels are fixed (a "4" stays "4" on every screen), it cannot show counts, and it would have to run on every station PC.

## 4. Key layouts per screen

Keys are numbered left to right, top to bottom (1-5 top row, 6-10 middle, 11-15 bottom). A key that does nothing on the open screen goes dark.

**Count garments (an order with no roster)**

| | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| top | size 1 | size 2 | size 3 | UNDO | FLAG |
| middle | size 4 | size 5 | size 6 | DUPLICATE | PHOTO |
| bottom | size 7 | size 8 | size 9 | MORE SIZES | BOX DONE |

Each size key shows its count ("9/15") and turns green with ✓ when the size is complete. Pressing it does what tapping that size and pressing Pass does now: it ticks the next check first during a full inspection, and it goes through the same **pass lock**, so a bounced key cannot count two garments. MORE SIZES pages to the next 9 sizes on an order with more than 9.

**Any on-screen keypad** (order number on the order screen, roster search digits, the Print menu's number boxes, the weight and count pads on Packing)

| | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| top | 1 | 2 | 3 | ⌫ | CLEAR |
| middle | 4 | 5 | 6 | 0 | "." (weight pad only) |
| bottom | 7 | 8 | 9 | what is typed so far | the screen's own word (DONE, SAVE, FIND, ADD) |

The deck and the screen both work and show the same digits. Boxes that take letters (name search) keep their letter keys on screen only.

**Scanning a named roster**

| | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| top | SCAN | ✓ OK | RETRY | ▲ | FLAG |
| middle | EDIT | BY HAND | PHOTO | ▼ | BACK |
| bottom | HANDS-FREE | BOX DONE | PRINT | HISTORY | FINISH LATER |

How it changes by screen:
- **Camera, ready:** SCAN lit; OK, the arrows, Photo, Back dark.
- **Green:** ✓ OK lit; **SCAN and RETRY dark**, so a retry can never be taken for a confirm (the floor rule: no sticker, no box).
- **Yellow list:** ▲ ▼ move the highlight; the OK key reads PICK. Retry and Flag stay.
- **Flagged:** PHOTO lit (the damage photo); the OK key reads CONTINUE.

**Kept off the deck on purpose:** Finish order, New order, Un-check, Missing. Each is rare, final, and better done with eyes on the screen and its confirm.

What each key maps to (from the plan):

| Key | Does exactly what |
|---|---|
| Size key | Pick that size and Pass (`BlanksModal`'s pass, its checks and lock) |
| UNDO | Undo beside the last count |
| FLAG / DUPLICATE / EXTRA | Open the same menus as on the screen; the reason is chosen on the screen or with ▲ ▼ ✓ |
| 0-9, ".", ⌫, CLEAR, DONE | The same `onKey` / `onEnter` as the open keypad (`ScreenKeys`, `WeightPad`) |
| SCAN, ✓ OK, RETRY, EDIT, ▲ ▼, BACK | The station's own keys (scan key, Enter, R, A, arrows, Esc), sent the way a key press is |
| PHOTO | Photo of the damage on the FLAGGED screen |
| BOX DONE | Opens Box done for the box being filled |
| HANDS-FREE, BY HAND, PRINT, HISTORY, FINISH LATER | The header buttons of the same name: each opens its screen, nothing more |

## 5. The 10-minute one-station test (before any code)

It answers two questions: can Edge reach the deck on the station link (WebHID over the LAN's self-signed HTTPS)? And does the permission stay in the kiosk's own Edge profile, so the kiosk reopens the deck with no prompt? Nothing in the app changes for it.

**Before you start:** one MK.2 plugged into a station PC by USB (a data port, not a charge-only one). The Elgato Stream Deck app must not be running (it holds the deck): quit it or uninstall it. Close the kiosk window (Alt+F4).

**Step 1.** Win+R, then (with the station's own server address):

```
msedge --user-data-dir="%APPDATA%\JerseyQC\edge-profile" https://<server address>:5173/?station=station1
```

Accept the certificate warning if it shows.

**Step 2.** F12 → Console, paste, Enter. Edge lists the deck: pick it, Connect.

```js
(async () => {
  const [d] = await navigator.hid.requestDevice({ filters: [{ vendorId: 0x0fd9 }] });
  if (!d) return console.log("No deck picked");
  await d.open();
  console.log("Opened:", d.productName, "product id 0x" + d.productId.toString(16));
  const bright = p => { const b = new Uint8Array(31); b[0] = 0x08; b[1] = p; return d.sendFeatureReport(0x03, b); };
  for (const p of [10, 100, 10, 100, 60]) { await bright(p); await new Promise(r => setTimeout(r, 300)); }
  d.addEventListener("inputreport", e => {
    const v = new Uint8Array(e.data.buffer), down = [];
    for (let i = 3; i < 18; i++) if (v[i]) down.push(i - 2);
    if (down.length) console.log("Key down:", down.join(", "));
  });
  console.log("Press keys on the deck: each press prints its number (1-15).");
})();
```

Pass: the deck's light flashes bright and dim twice, and each key pressed prints its number. "navigator.hid is undefined" or a security error: WebHID is refused on this link (write the message down). No deck in the list: the Elgato app is still running, or the cable is in a charge-only port.

**Step 3.** Close Edge, run the Step 1 line again, F12 → Console: `(await navigator.hid.getDevices()).length`. Pass: `1`, with no list shown.

**Step 4.** Start the station as usual (`Start Station (kiosk).bat`). Nothing shows on the deck yet; this only checks the kiosk still opens.

Write down the station PC, Pass/Fail for steps 2 and 3, and any message. **If step 2 fails**, the fallback is the Edge policy `WebHidAllowDevicesForUrls` (REG_SZ under `HKLM\SOFTWARE\Policies\Microsoft\Edge`, decimal ids; Elgato vendor 4057, MK.2 product 128):

```
[{"devices":[{"vendor_id":4057,"product_id":128}],"urls":["https://<server address>:5173"]}]
```

Then run the test again.

## 6. Where the code would go

| File | Change |
|---|---|
| `package.json` | Add `@elgato-stream-deck/webhid` (MIT) |
| `src/lib/streamdeck.js` (new) | Connect; reconnect at start (`getStreamDecks`, which uses `navigator.hid.getDevices()`) and after an unplug; brightness; draw a key from a canvas (`fillKeyCanvas`); pass presses on. Always add an `error` listener (the library drops errors otherwise). Nothing about the app in it |
| `src/lib/decklayout.js` (new) + test | Pure: what is open on the screen + the deck's size → the 15 keys (label, colour, action, dark or lit), the three layouts above, size paging. Unit tests need no device |
| `src/App.jsx` | A small deck registry: `ScreenKeys`, `WeightPad`, `BlanksModal` and the scanning screens say "I am open" with their `onKey` / `onEnter` / sizes while they show (newest wins, the one underneath comes back when it closes); a Settings → Stream Deck panel (Connect, status); a small "Stream Deck not answering" pill |
| `src/lib/persist.js` | Two station settings for the deck (the plan names the file, not the settings) |
| Docs | `src/lib/help.js`, docs/OPERATOR-GUIDE.md, README.md, CLAUDE.md, CHANGELOG.md (with its Help line), this page |

Rules for the build: a deck key never bypasses a screen's own guards (the pass lock, `dialogOverResult`, "nothing acts while a result is waiting", the green screen's Retry being mouse-only). A deck press is the same as the button or key it stands for.

Library facts checked on 11 Dec 2026: `requestStreamDecks()` shows Edge's device picker (needs a user gesture); `getStreamDecks()` reopens devices already allowed with no picker; `openDevice(hidDevice)`. Drawing: `fillKeyColor`, `fillKeyBuffer`, `fillKeyCanvas`, `clearKey`, `clearPanel`, `setBrightness`. The `down` / `up` events now pass a control object, not a bare key index (the README is out of date). Needs Chromium 89+; drawing slows while the tab is in the background (the kiosk keeps it in front). MK.2 key images are 72 × 72 px JPEG, turned 180°; vendor id 0x0FD9, MK.2 product 0x0080 (0x00A5 for the scissor-key version).

## 7. Cost and hardware

- About CA$200-210 per station for the MK.2 (prices of 11 Dec 2026; check before buying). Buy one for the test; the other stations wait until it passes.
- About two days to build, plus a morning on the development test server, then a trial at one station.
- One USB cable to the station PC (not the server). No hub, no software to install.
- The existing scan button stays; the deck's SCAN is a second way, not a replacement.

## 8. Decisions

| Date | Decision |
|---|---|
| 7 Dec 2026 | Floor note 5 (a count station with Stream Deck keys) parked until a deck exists; size-tag scanning dropped |
| 11 Dec 2026 | The owner chose the **15-key MK.2**, not the 32-key XL (the first link was to the MK.2 but the message said "XL") |
| 11 Dec 2026 | Keys switch automatically with the screen; mock-up of seven screens shown; **plan approved** |
| 11 Dec 2026 | A cheaper 15-key LCD pad sold as "Serounder" (about CA$129) was looked at. No library lets a web page drive it; it would need its own app with a plugin we write, or our own helper program on every station PC, about 3-5 days and an extra part that can break, to save about CA$80 a station. **Elgato MK.2 recommended**; the owner may buy one Serounder as an experiment if saving money matters |

## 9. Open questions

- Does WebHID work over the stations' self-signed certificate, and does Edge show its device list in kiosk mode? (The test, section 5.)
- Does the Elgato app have to be uninstalled, or is switching the deck off in its Preferences → Devices enough? No source says for WebHID; check on the station PC.
- Which station PC gets the first deck (asked on 7 Dec 2026, "which PC will be the count station", not answered)? The floor note spoke of a station set aside for unrostered orders; the approved plan puts a deck at every station, with keys that follow the screen.
- (Answered by the plan: a size key picks the size AND passes one garment, as Pass does.)

## 10. How to test it once built (no API tokens)

- `decklayout.js` is pure: unit tests for every screen's 15 keys, dark keys, size paging and the counts on size keys.
- In jsdom, stand in for `navigator.hid` and check that a size press calls the same pass as the Pass button and respects the lock.
- On the development test server (Arshil's PC, AK-NB-164, port 5174) with a real deck plugged into the PC running the browser; stub the camera and the read as in [SCAN-JOURNAL.md](SCAN-JOURNAL.md), section 9.

## 11. When you change the plan

Any new key layout gets a rendered mock-up first ([STATION-UI.md](STATION-UI.md), rule 1), and the plan page should be updated with it. Nothing is merged to development, or promoted, without the owner's word.
