# Box packing research: 3D bin packing (DRL) and what the big packers do

*For developers. Written 11 Dec 2026 from the research session of that day (chat 7025068c on Shiv's PC (AK-NB-165)). Nothing on this page is code; it records what was looked at, what was concluded, and what was built because of it. The packing guide is [PACKING.md](PACKING.md).*

## The question

The owner asked (11 Dec 2026) whether a public project on **DRL 3D bin packing** ("3D bin packing when carton sizes vary, which is similar to what we need") could inspire the box model, and then widened it: two more public projects, a search of public GitHub for packing in sportswear manufacturing and for apps like Jersey QC, and how Amazon and apparel warehouses pack. The facts about outside companies below are as the research agents reported them in the chat (with their sources); they were not checked again for this page.

## 1. The DRL 3D bin-packing project

**What it is.** A TensorFlow 1.x pointer network (an encoder LSTM, a decoder LSTM, attention that points back at the inputs) trained with REINFORCE. Each problem is up to 10 rigid items with length, width and height (hard-coded; shorter orders are padded with 0 × 0 × 0 items).

**How it works.** The network decides only one thing: the **order** in which the items are handed to a packing program. That program, a Java jar (`idad-solver-binpacking_least_area.jar`, from the Taobao/Cainiao team), places the items and returns one cost, probably the surface area of the carton needed. Training makes an order more likely when its cost beats a fixed baseline number stored in the data file, less likely when it does not. Decoding is greedy (argmax at each step), with an optional beam of 3.

```
items (L, W, H) x 10 -> encoder LSTM -> decoder + pointer -> an ORDER, e.g. 3, 7, 1, ...
                                                              |  (the network decides only this)
                                                              v
                     Java jar (missing): places the items -> one cost number
                                                              v
                     learn: was the cost better or worse than the baseline in the data file?
```

**Why it does not help as code.**
- The jar and the data are **not in the project**: where items go, which way they face and what the cost measures can only be guessed. It cannot run as downloaded (Python 2, TensorFlow 1.0), and it has bugs of its own (`test()` crashes, the beam flag is broken, the padding items get "packed").
- **A different problem.** "Carton sizes vary" there means designing one custom-sized carton per order with the least surface. Jersey QC chooses one of three stock boxes (or a bag) for soft, folded garments, 30 or more to a box, from counts.
- **Too heavy for the data.** Picking a box from about 10 count features is a small classification problem; `fitBoxModel` in `src/lib/boxmodel.js` solves it with 13 numbers. A reinforcement-learning network needs tens of thousands of labelled instances; the floor makes a few boxes a day.

**What carries over (ideas).** (1) Learn from outcomes against a baseline: `fitBoxModel` already does that with the packers' answers. (2) The review's most important finding was about our own code: since 30 Nov 2026 (`89d93b3`, the size chosen at Start packing) no station sent box-size answers, so the room model had stopped learning and could never reach its 95% gate. Production had 18 old answers. This led to **How full is it?**

The workflow had the comparison checked by a second model against the source; it made 13 corrections and agreed with the verdict.

## 2. Two more projects the owner pointed at

- **A clothing back-office app (React, Node, MongoDB).** Orders, stock, invoices, payroll; most screens are empty placeholders, an order is one line with a quantity, and its order routes have no sign-in check. Nothing overlaps with Jersey QC. Only note: its product record has empty slots for weight and dimensions, the same data our box model lacks.
- **A FedEx hackathon 3D packer (C++).** 6 fixed air-cargo containers with weight limits, 400 rigid parcels, priority and economy; extreme-point placement with all six rotations, a "least wasted space" score, gravity, neighbour swaps; also a genetic algorithm and a MILP (Gurobi). Closer to our problem (fixed stock containers, a weight cap) but about rigid parcels, and it chooses which parcels to leave behind, which we never do. **One idea taken**: past one large box, `predictBox` said "2 large boxes" when 1 large + 1 small would do. Now it gives full large boxes and the smallest box for the rest (mixed box sizes, 11 Dec 2026).

## 3. Public GitHub (as found on 11 Dec 2026)

- **Nothing public does what Jersey QC does** (photograph each finished jersey, read name and number, check the roster, flag defects with reasons, print box and flag labels, feed a supervisor board).
- **Packing libraries**: `fontanf/packingsolver` (MIT, C++/Python; cheapest mix of box types with a weight cap per box: its 1-D mode is our "room units + 45 lb + 3 boxes"), `olragon/binpackingjs` (MIT, JavaScript 3D; needs real carton and folded-garment dimensions), `dvdoug/BoxPacker` (MIT, PHP; smallest box from a catalogue with a weight cap). None learns box capacities from operator answers; that part is ours. None is used.
- **Garment QC and shop-floor apps**: a few with ideas (sample-based AQL inspection, a TV line board, an operator terminal with an offline queue, a carton that cannot be closed until it matches the order 100%), none with code we could take (licences missing or AGPL, or one-commit projects).

## 4. How Amazon and apparel warehouses do it

All of them run one loop: **work out what the box should hold, measure what it actually holds, and send a mismatch to a person.**

- Amazon picks the box the contents fill best, learns packaging choices from outcomes (with an ordering trick: a result in one box size says something about the sizes on either side), weighs every parcel against its expected weight and pulls out the ones outside the tolerance, and stops a product when the same defect repeats ("Andon").
- Apparel warehouses measure garments **folded**, not flat; cap cartons at about 50 lb (our 45 lb is under it); keep one size or style per carton where they can and mark mixed cartons; label each carton "1 of N"; weigh each carton against its expected weight (about ±8% for soft goods, one operation's figure) and open a 5-10% sample of sealed cartons.
- What Jersey QC already matches: every jersey checked before it is packed, a separate DAMAGED box, no orders mixed in a box (except ship-with, on purpose), a cap under the retailers', "Box X of Y", and box weighings that teach per-size weights.

## 5. What was built from it (11 Dec 2026, on development)

| Idea | Built as | Where |
|---|---|---|
| Learn again from boxes, using the order of box sizes | **How full is it?** at Box done (Room left / About right / Too full); one-sided answers in `fitBoxModel` | `boxmodel.js`, `BoxDoneModal` / `FillPicks` in App.jsx, `POST /api/hub/boxes` `fill` |
| Mixed stock boxes for a big group | `predictBox` → "1 large + 1 small" (`parts`); a hint at Start a box once the model is trusted | `boxmodel.js`, `planFor` in App.jsx |
| Measure, don't guess | Room from the tape measure (`BOX_DIMS`, `FOLD`, `roomFromMeasures`), still waiting for the numbers | `boxmodel.js` |
| Measure each garment | The camera measuring lines (trial, admin switch off) | [MEASURING.md](MEASURING.md) |
| Weight check against expected weight | Already there since 8 Dec 2026 (count by weight, amber beyond 2 garments and 5%); tightening it to one jersey is the owner's call | `piecesFromWeight`, `countOff` in boxmodel.js |
| Andon: the same defect again and again | "Possible batch problem" on the board when one reason is on 3 or more garments of an order (or team) | `src/lib/repeats.js`, the hub's order record |

## 6. Ideas not built

- **A depth camera** (RealSense or Orbbec, about $300-500): over the scanning table it adds little (a jersey's thickness is lost in its error); over the packing area it could measure the height of the stack in an open box, giving real fill and folded thickness per size. Needs a helper program on each station PC (a web page cannot read depth).
- **A distance sensor on an Arduino Uno** (the owner has an Elegoo kit with an HC-SR04 ultrasonic sensor; a TF-Luna single-point LiDAR, about $25, or a VL53L1X, about $15, is steadier), pointing down at each box spot and read by the browser over Web Serial: it could answer "how full" by itself. A bench test is an afternoon; one sensor per box spot on the floor is more. The owner said "do the camera lines … then we will see" (11 Dec 2026).
- **Measuring old scan pictures** (the owner's first idea): not possible, they are cropped to the jersey and have nothing of known size in view.
- **A wrong-size warning** from the camera measure (a jersey two sizes off its tag), once enough measures exist.
- **A sample audit of sealed boxes**, and refusing to seal a box that does not match: not asked for.
