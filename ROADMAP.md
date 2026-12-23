# Roadmap

What is still open, and what is planned. The app is a first prototype in UAT with one station. The goal is every order going through the system, which will take a long time. What is done is in [CHANGELOG.md](CHANGELOG.md).

## Before the floor goes live

- [ ] **"Box N of Y" waits for a complete order.** It should print only when every garment has passed, or when the supervisor decides to ship short. Today it prints as soon as every order of the shipment is finished and every box is closed.
- [ ] **Replace two secrets**: the database password and the website's roster key were pasted into a chat on 8 and 9 Dec 2026.
- [ ] **Set our own sign-in PINs.** The defaults are in the code and its history.
- [ ] **The testing stage becomes strict again**: nothing reaches production that was not tried on testing first. During UAT it is optional.
- [ ] **The server's final PC**: always on, on the wired network, with a certificate from IT (no browser warning). The steps in [DEPLOY.md](docs/DEPLOY.md) have not been tried yet.
- [ ] **Backups on another disk**, and one practice restore. Today they sit on the same disk as the data.
- [ ] **Hub sign-in.** Anyone on the network can call the server's addresses; only the PINs and the admin password are checked.

## To decide

- [ ] **Data and reports**: agree with the manager what the company needs to track. Used now: the day sheet and the damage report.
- [ ] **The final, detailed list of faults** (ask Mahesh or Polina for every flag type).
- [ ] **A real roster file from Polina**: does it carry more that the app could use?
- [ ] **Garments still out: Finish later, or Finish order?** The operator guide and Help say Finish later, because an order finished too early cannot get a new box when the garment comes back, and its "Box N of Y" labels print too soon. Arshil still has to confirm it.
- [ ] **Damage photos**: optional today; make them required?
- [ ] **Duplicate should never ask the size.** From a list or a red screen it still does.
- [ ] **Idle times beside a name.** The board shows the operator's name beside the station's idle time; the owner decided on 9 Nov 2026 that idle spells carry no name.
- [ ] **A red read walked away from** is cleared by the next garment's pass within 2 minutes. Should it stay on the Not confirmed list?
- [ ] **How exact the count by weight must be**: today one missing garment is not noticed (more than 2 garments and 5%).
- [ ] **"No size tag"** counts towards a possible batch problem on the board. Should it?

## Packing and hardware

- [ ] Measure the insides of the boxes and stacks of folded garments, so the room estimate is real.
- [ ] Enough weighed boxes for the count by weight; later the scale connected to the station PC.
- [ ] The Stream Deck and the Packer role: built, not used in UAT yet.
- [ ] A camera unplugged in the middle of an order; two cameras on one PC: not tried.
- [ ] Measuring garments with the camera: a trial, switched off, never tried on a real station.

## Orders and data

- [ ] **Paragon**: connect the real table ([PARAGON-CONNECT.md](docs/PARAGON-CONNECT.md)).
- [ ] **The database as the back end** in place of the data file ([NODE-SERVER.md](docs/NODE-SERVER.md)).
- [ ] Compare the damage report's columns with the existing Damage Scanning Spreadsheet.
- [ ] Real shift times, in place of before noon, noon to 6 pm and after 6 pm.

## Later

- **Pack by player**: one player's complete kit at a time, with a slip for each player.
- **Shipping documents**: packing lists and bills of lading from the scan data, with carrier, box count and weight filled in.
- **Tablets** for packing and labelling.
- **Inspection training mode**, and a prompt when garments are inspected too fast.

## Known weak spots

- A number not on the roster can be read as a look-alike that is (a #36 read as #35). See [STATION-UI.md](docs/features/STATION-UI.md), "Open items".
- "Not for this order" on a waiting box is forgotten when the page reloads.
- Saving an order packed outside again moves its record to today.
- Measures are filed by size and construction only, so socks would be measured as jerseys.
- The admin panel still describes a "Going on break" button that no longer exists.
