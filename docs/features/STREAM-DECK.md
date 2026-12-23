# Stream Deck at the stations

*For developers, and for whoever sets one up. How to use it at a station is in [OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md), "The Stream Deck".*

**Status: built, not used yet in UAT.** It has been tried on a development PC with a real MK.2, not at the station.

An Elgato **Stream Deck MK.2** (15 keys, each a small screen) on USB beside a station. The station page drives it itself, so **the keys follow the screen**: digits while a keypad is open, a key a size on the count screen, SCAN and OK while scanning. **Every key does what a button or key on the screen already does**, and the screen works the same with no deck.

## 1. Why

The stations have a push button and a mouse, no keyboard. Two things are slow with a mouse:

- **Counting an order with no roster** ([UNROSTERED-COUNT.md](UNROSTERED-COUNT.md)): when the next garment is another size, the operator reaches for the mouse to tap its tab. Floor note 5 (7 Dec 2026) asked for a key a size.
- **Typing numbers** on the on-screen keypads (order numbers, weights, counts).

The owner asked (11 Dec 2026) for size keys, digits wherever the screen shows a keypad, and keys that change by themselves with the screen.

Rejected: the Elgato app sending keystrokes. Its labels are fixed, it cannot show counts, and it would have to run on every station PC.

## 2. The keys, screen by screen

Keys are numbered here as on the deck, left to right, top to bottom: 1-5, 6-10, 11-15. **The code counts from 0** (key 1 is index 0). A key with nothing to do is dark. On a screen not listed here (Settings, Help, Finish order, the supervisor board, the idle screen) the whole deck is dark, unless a keypad is open on it.

### Count garments (an order with no roster)

| | | | | |
|---|---|---|---|---|
| size | size | size | size | **FLAG** |
| size | size | size | size | **PACKING** |
| size | size | size | size | **MORE** (only past 12 sizes) |

- **A size key only turns the screen to that size**, as a tap on its tab. It never ticks a check and never passes a garment: the push button does both. (Arshil, 22 Dec 2026, after trying it.)
- It shows the count ("9/15"), turns green with a ✓ when the size is done, and the size in hand has a white ring. On an order counted by team it names the team the next garment goes to ("→ TEAM 2", violet for an odd number and sky blue for an even one, as on the screen).
- The size in hand's own key does nothing, so a second press does not end the pass lock.
- **MORE** turns to the next 12 sizes. A new size in hand turns the deck to its page.
- **FLAG** opens the screen's flag menu, and the deck shows DAMAGED, DUPLICATE, EXTRA and BACK. The reason, and an extra's size, are picked on the screen.
- When the screen asks "Mark one as missing?" (from its own ❓ Missing button) the deck offers MARK ONE MISSING and BACK. There is no key that opens that question. Undo and Found one are on the screen only.

### Any on-screen keypad

| | | | | |
|---|---|---|---|---|
| 1 | 2 | 3 | ⌫ | CLEAR (where the keypad has it) |
| 4 | 5 | 6 | 0 | **.** on the weight pad, NEXT NUMBER on Ships with, TEAM on By hand |
| 7 | 8 | 9 | what is typed so far | the keypad's own word: DONE, SAVE, PUT 7 IN, CLOSE THE BOX, NEXT BOX … |

This covers every `ScreenKeys` and `WeightPad`: order number, Ships with, roster search, By hand, the sizes table, Put in / Take out, the weight and the count at Box done, Quick Pass (development only). Letters stay on the screen. On the weight and count pads the last key is lit only while the button it stands for would work.

A keypad inside a form or dialog that has a way back (By hand, Box done, Put in, the Print screen's order number) also shows that **BACK**, on key 5, or on key 10 where key 5 is CLEAR.

### Scanning

| | | | | |
|---|---|---|---|---|
| SCAN | OK | RETRY | ▲ | FLAG |
| PUT ASIDE | BY HAND | PHOTO | ▼ | BACK |
| HANDS-FREE | PACKING | PRINT | HISTORY | FINISH LATER |

- **Camera, ready:** SCAN, BY HAND, HANDS-FREE (only when it is on in Settings), and the bottom row. SCAN is dark while a read is running or the camera is off.
- **Green:** OK reads **TICK** with the next check's name while checks are left, then **✓ OK**. FLAG and PUT ASIDE. **RETRY and SCAN are dark**, so a retry is never taken for a confirm.
- **Yellow list:** ▲ ▼ move the highlight, OK reads **PICK** with the row's number and size. A garment just flagged is a tap on the screen only, so PICK stays dark on it.
- **Red, already done:** OK does the highlighted button. RETRY and FLAG where the screen has them.
- **Flagged:** OK takes the photo, or reads CONTINUE. BACK reads "wrong size" where it takes a flag back.
- **By hand:** the digits, BACK, SAVE, and **TEAM**, which turns to the next team of the form's list (a name is typed on the screen). When the number fits several garments, the list that follows is a yellow list: ▲ ▼, PICK, BACK.

### Packing, its dialogs, History, Finish later

**BACK** on key 15, the same as Close (Esc), or as "Keep going" on Finish later. Everything else is on the screen; a dialog with a keypad has its digits too. The Packer's Packing screen has no Close, so no BACK either.

### Print

A menu, a level at a time, with **BACK** on key 15 at each. Choices fill the first four columns, 12 a page; the last column has **ALL** (key 5), **MORE** (key 10, only past 12) and BACK. **Blue opens a level, green prints.** Only what can print now has a key.

| First level | Then |
|---|---|
| TEAM / SIZE / ORDER LABELS | ALL, or one team or size |
| BOX LABELS | ALL (every packing list), or a box, then **OUTSIDE** (its outside label) or **INSIDE** (its packing list) |
| MISSING LIST, DAMAGED box label, SIGN-OFF ticket | print at once |
| FLAG LABELS | ALL, or one garment's ticket |
| SHIPMENT LABELS | only when the order ships with others: ALL outside labels, WHERE each box is, or a box |
| OTHER ORDER | the digits and FIND; the orders found are then keys |

- The key that printed says printing…, then ✓ printed or NOT PRINTED.
- **One press, one print**: nothing prints while a print is on its way, and the same key again within 3 seconds does nothing.
- More than 30 labels asks on the deck first: PRINT or BACK.

**Kept off the deck on purpose:** Finish order, New order, Un-check. Each is rare, final, and better done with eyes on the screen.

## 3. How it works

One paragraph: the page opens the deck through **WebHID** (Edge or Chrome) with the open-source library `@elgato-stream-deck/webhid`. Each screen that has keys calls `useDeck` with its 15 keys and what a press does. The newest of those screens that is really **in view** owns the deck. A press looks up the owner's key at that moment and runs it. A loop sends the deck only the keys whose picture changed.

| File | What is in it |
|---|---|
| `src/lib/decklayout.js` | Pure: the 15 keys of each screen (`countKeys`, `keypadKeys`, `scanKeys`, `cameraKeys`, `menuKeys`, `backKeys`; `withOuterBack` adds a form's BACK to its keypad), the colours (`TONES`), pages of sizes, and which screen owns the deck (`createDeckStack`). No device, no React |
| `src/lib/streamdeck.js` | The device: connect, reconnect, unplugged, brightness, drawing (`createDeckDevice`, `drawKey`, `encodeJpegNow`). Knows nothing about the app |
| `src/App.jsx` | `useDeck` (a screen says "these are my keys"), `deckInView`, `deckPress`, `stationDeck` (the one deck of the page), `deckSendKey`, `DeckSettings` (⚙ Settings → Stream Deck), the red pill. The screens that call `useDeck`: `ScreenKeys`, `WeightPad`, `ScanOverlay`, `BlanksModal`, `PrintModal`, and the station itself (the camera screen); `useDeckBack` (only BACK): `PackingScreen`, `PackDialog`, `HistoryModal`, Finish later |
| `src/lib/persist.js` | `loadDeckSettings` / `saveDeckSettings`: `jerseyqc.deck.v1` on the PC, `on` (default yes) and `brightness` (default 60). They belong to the PC, like the camera, so the admin panel does not set them |

Details that matter:

- **In view** (`deckInView`): a screen owns the deck only if the middle of it is not covered. A dialog with no keys, Help or the idle screen over it makes the deck go dark; closing it gives the keys back. A 0.7 s timer catches a cover React does not tell us about.
- **A screen inside another one wins** (`chain` in `createDeckStack`): React adds a form's keypad before the form itself, so By hand once showed only the form's BACK.
- **A Print key runs the button's own function** (`prints` in `PrintModal`), so the two cannot print different labels.
- **OK, RETRY, ▲ ▼ and SCAN are sent as the station's own keys** (`deckSendKey`), so the screen's key handler decides, with its quiet times and mouse-only rules. FLAG, BACK, PHOTO and BY HAND press the button itself, never a disabled or mouse-only one.
- **A key that bounces** within 80 ms is one press.
- **The library loads only when a deck is used** (`loadLib`), so a station with none never downloads it.
- **Drawing had to be fast**: the library's own JPEG step waited for an idle moment, and a page of 9 keys took 4-5 s on a busy station. `encodeJpegNow` does it at once; the loop always sends the newest picture and the key in hand first. `jqcDeckTimes()` in the console shows how long the last 60 keys took.

## 4. Setting up a station

1. Plug the deck into the **station PC** (not the server), in a USB data port.
2. **Quit the Elgato Stream Deck app**, also from the system tray, and stop it from starting with Windows. While it runs it holds the deck. Uninstalling it is the sure way; the station does not need it.
3. Open the station in **Edge or Chrome** at the address it will really use, sign in, ⚙ **Settings → Stream Deck → Connect**, and pick the deck in the browser's list.
4. After that the deck comes back by itself at every sign-in. The permission belongs to the **browser profile and the address** (port included), so a deck allowed on 5174 has to be connected once more on 5173, and once more in the kiosk's own profile (`%APPDATA%\JerseyQC\edge-profile`).

If the browser refuses WebHID on a PC (a policy), the fallback is the Edge policy `WebHidAllowDevicesForUrls` (REG_SZ under `HKLM\SOFTWARE\Policies\Microsoft\Edge`, decimal ids; Elgato vendor 4057, MK.2 product 128):

```
[{"devices":[{"vendor_id":4057,"product_id":128}],"urls":["https://<server address>:5173"]}]
```

**When something is wrong**

| What you see | Why | What to do |
|---|---|---|
| Settings says "This browser cannot reach a Stream Deck" | Not Edge or Chrome, or the page is not on https | Open the station in Edge |
| "No Stream Deck connected" | Never allowed at this address, or the box is unticked | Connect |
| The deck is not in the browser's list | The Elgato app holds it, or a charge-only cable | Quit the app; another cable or port |
| Red pill **Stream Deck not answering** | Unplugged, or the Elgato app took it | Check the cable, quit the app. It comes back by itself |
| All keys dark, or only BACK | The screen up now has no other keys for the deck | Normal |

## 5. Rules (do not break these)

1. **A deck key never decides anything.** It is a button or key the screen already has, with the same guards: the pass lock, `dialogOverResult`, "nothing acts while a result is waiting", the mouse-only Retry on a green.
2. **A size key never ticks and never passes.**
3. **RETRY is dark on a green.**
4. **Finish order, New order and Un-check never go on the deck.**
5. **The station works the same with no deck**, a deck unplugged mid-order included.
6. A new screen with a keypad gets its keys by using `ScreenKeys` or `WeightPad`. A new kind of screen calls `useDeck` with a layout from `decklayout.js`, and passes `elRef`, so it lets go of the deck when it is covered.
7. A new key layout is shown as a mock-up first ([STATION-UI.md](STATION-UI.md), rule 1).

## 6. Decisions

| Date | Decision |
|---|---|
| 7 Dec 2026 | Floor note 5 (a count station with a key a size) parked until a deck exists; size-tag scanning dropped |
| 11 Dec 2026 | The owner chose the **15-key MK.2**, not the 32-key XL; keys switch with the screen; plan approved |
| 11 Dec 2026 | A cheaper 15-key pad ("Serounder", about CA$129) looked at: no library lets a web page drive it. MK.2 recommended (about CA$200-210 a station; check the price before buying) |
| 21 Dec 2026 | Key layouts approved from a mock-up (Arshil) |
| 22 Dec 2026 | Size keys only change the size and never pass; 12 sizes a page, with FLAG, PACKING and MORE. DUPLICATE is behind FLAG; Undo and Box done stay on the screen (Arshil) |
| 23 Dec 2026 | After trying it: By hand's digits, a BACK on Packing and History, Print as a menu down to a box's outside or inside label. The count screen stays as it is (Arshil). BACK on Finish later and TEAM on By hand added with them |

## 7. Tests, and trying it

No API tokens needed.

- `src/lib/__tests__/decklayout.test.js`: every layout, dark keys, pages, which screen owns the deck.
- `src/lib/__tests__/streamdeck-pump.test.js`: the drawing loop sends only the newest picture, the key in hand first.
- `src/__tests__/stream-deck.test.jsx`: the real count screen and keypads, pressed with `deckPressKey(i)` and read with `deckKeysNow()` (exported from App.jsx for tests; no device).
- `src/__tests__/stream-deck-app.test.jsx`: the whole station: By hand, Packing, History, Finish later and the Print menu.
- **With a real deck** (nothing above covers it): connect, reload, unplug and plug back in mid-order, close and reopen the browser, a full count order, a scan to each colour of screen, Box done with a weight.

## 8. Known limits and open questions

- One deck a page: with two plugged in, the first allowed one is used.
- Written for 15 keys. Another Elgato model would open, but the layouts do not fit it.
- Drawing slows while the browser tab is in the background; the kiosk keeps it in front.
- Open: which station gets the first deck, and whether switching the deck off in the Elgato app is enough instead of quitting it.

## 9. When you change it

Update this page, the Help topic `stream-deck` in `src/lib/help.js`, "The Stream Deck" in [OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md) and CHANGELOG.md.
