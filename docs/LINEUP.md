# The boat lineup: a proposal

Status: the part for the twelve existing boats was approved and applied (see "Applied" at the end). Both ships are now built; the barque is described under "Applied (the four-masted barque)". Every number marked "measured" comes from
the code on `main` at 3baaefe (`tests/yard/polars.mjs`, `tests/econ/sim.mjs`, `shipyard.js` TIERS and SLOTS); every
number marked "target" is a proposal to be tuned and measured by whoever builds it.

## Summary

The fleet has twelve good boats but no ladder. Four things are wrong with it as a progression:

1. **Price does not follow speed or size in the middle.** The catamaran (14,000) is the fastest boat in the game, 1.5 knots
   faster on a reach than the 32,000 three-master, and costs less than the schooner (15,000) and the racing yacht
   (16,000). The expedition ketch is the dearest boat (36,000) and is slower than the three-master at every angle but one.
2. **The top is a clump, then a ceiling.** Four boats sit between 30,000 and 36,000, there is nothing between 16,000 and
   30,000, and nothing above 36,000. The economy simulation buys the three-master at hour 38.5 and has no boat left to want
   after about hour 45. The progression target runs to hour 100 (about 400,000 coins earned).
3. **The "flagship" is not the biggest boat.** The three-master is 14.6 m; the ketch (15 m) and the junk (16 m) are longer.
   Nothing is larger than 16 m, and the player has asked for a much larger flagship.
4. **The crew number does nothing.** `TIERS[i].crew` is shown in the panel and read by no game code, so "a big boat needs
   hands" is not yet true.

The fix: re-price eight boats so price follows what a boat does, keep all twelve (each has a clear job), and add a ship
class above them: a 24 m brigantine as the step that brings square sails, then a 55 m four-masted barque as the flagship.

### Recommended lineup

Speeds are measured in 14 knots of wind, flat water, no upgrades (knots at 45 degrees off the wind / best / dead downwind).
Hold is kg with the best hold upgrade (1,000 kg on the sloop). Slots are hull / rig / deck / cabin / work. "Lands" is
when a typical player can afford it on the simulated income curve, not a lock: any boat can be bought at any time.

| # | Boat | Size | Price now | Price proposed | Role | Key stats | Lands |
|---|---|---|---|---|---|---|---|
| 1 | Dinghy | 3.5 m | 300 | 300 | Tender: canals, caves, lagoons | 4.7 / 6.1 / 5.4 kn; floats in 0.3 m; half turn 2.9 s; 250 kg | hour 1 to 3 |
| 2 | Sloop | 7 m | starter | starter | All-rounder you start with | 7.3 / 9.1 / 7.4 kn; half turn 5.0 s; 1,000 kg; 2/2/2/1/1 | owned |
| 3 | Flats skiff | 6 m | 2,500 | **2,000** | Sight fishing on the flats | 6.1 / 8.2 / 6.8 kn; 0.25 m; bites 20 % sooner, 38 % from the platform | hour 3 to 5 |
| 4 | Cutter | 9.4 m | 4,500 | 4,500 | First storm boat, first real cabin | 8.8 / 9.8 / 7.7 kn; storm rating 1; 1,600 kg; 3/2/3/2/2 | hour 8 to 10 |
| 5 | Pearl lugger | 10 m | 7,000 | **6,000** | Dive boat | 6.1 / 8.7 / 7.9 kn; 0.5 m; board from 7 m; anchor twice as fast | hour 10 to 13 |
| 6 | Fishing smack | 12.2 m | 9,000 | **11,000** | Work boat for fishing income | 5.9 / 8.9 / 8.0 kn; 4,800 kg; lines bite 30 % sooner; 4 work slots | hour 13 to 17 |
| 7 | Racing yacht | 12 m | 16,000 | **12,000** | Regattas and windward work | 10.5 / 11.4 / 7.5 kn; points highest; 21 degrees of heel; 1,200 kg | hour 15 to 20 |
| 8 | Schooner | 13 m | 15,000 | 15,000 | The all-round voyager | 9.5 / 10.8 / 7.9 kn; storm rating 2; 2,600 kg; 4/3/4/3/3 | hour 18 to 23 |
| 9 | Catamaran | 12 m | 14,000 | **20,000** | Speed on a reach, co-op dive and party base | 5.0 / 13.2 / 8.1 kn; 15.6 kn in 21 kn of wind; 3 degrees of heel; 0.5 m | hour 23 to 28 |
| 10 | Trading junk | 16 m | 30,000 | **26,000** | Cargo, one-person sailing in any weather | 4.6 / 9.2 / 7.9 kn; 7,000 kg; derrick 2,600 kg; one-pull reefing | hour 28 to 34 |
| 11 | Expedition ketch | 15 m | 36,000 | **32,000** | Far voyages, research, gales | 8.7 / 11.0 / 8.7 kn; storm rating 3.5; lab; stores; 5 work slots | hour 32 to 38 |
| 12 | Classic three-master | 14.6 m | 32,000 | **38,000** | The classic yacht to live aboard | 8.3 / 11.7 / 8.8 kn; 13.9 kn in 21 kn; 23 slots, 5 cabin | hour 38 to 45 |
| 13 | Brigantine (new) | 24 m | none | **60,000** (target) | First square sails, first ship to crew | target 7 / 12 / 10 kn; 9,000 kg; 6/5/6/6/6 | hour 55 to 65 |
| 14 | Four-masted barque (new flagship) | 55 m | none | **150,000** (target) | The flagship: far regions, big cargo, co-op crew of four | target 6 / 14 / 12 kn; 20,000 kg; 8/6/8/10/8 | hour 85 to 100 |

Twelve boats re-priced add up to 166,800 coins (today 166,300): the early and middle game costs the same as now, the order
inside it makes sense, and the two ships add 210,000 of goals for hours 50 to 100.

---

## 1. Evidence

### 1.1 Speed by point of sail (measured)

`node --import ./tests/zone/on-index.mjs tests/yard/polars.mjs --tier=N`, each tier run on its own, flat water, sheets
trimmed by autoTrim, no upgrades. Knots at true wind angles 45 / 60 / 90 / 120 / 150 / 175 degrees.

| Boat | Price | 8 kn of wind | 14 kn of wind | 21 kn of wind | Half turn | 90 % speed | Heel, 14 / 21 / 31 kn |
|---|---|---|---|---|---|---|---|
| Dinghy | 300 | 2.9 3.9 4.4 4.2 3.4 3.4 | 4.7 5.6 6.1 6.1 5.4 5.4 | 6.2 6.9 7.7 7.6 7.2 7.3 | 2.9 s | 3.1 s | 9 / 18 / 24 |
| Sloop | 0 | 4.0 5.8 7.0 6.5 4.3 4.0 | 7.3 8.3 9.1 8.8 7.7 7.4 | 9.0 10.0 11.0 10.7 10.0 9.6 | 5.0 s | 4.3 s | 13 / 16 / 20 |
| Flats skiff | 2,500 | 3.1 5.1 6.2 5.8 4.0 3.8 | 6.1 7.5 8.2 8.0 7.1 6.8 | 7.9 9.0 10.0 9.8 8.9 8.9 | 4.0 s | 3.6 s | 8 / 14 / 22 |
| Cutter | 4,500 | 5.4 7.1 7.5 6.6 4.3 4.0 | 8.8 9.4 9.8 9.4 8.1 7.7 | 10.4 11.0 11.8 11.4 10.7 10.2 | 6.0 s | 6.2 s | 13 / 14 / 19 |
| Pearl lugger | 7,000 | 2.8 5.5 6.6 6.2 4.7 4.6 | 6.1 7.8 8.7 8.3 7.8 7.9 | 7.9 9.4 10.6 10.3 10.5 10.2 | 5.9 s | 6.0 s | 8 / 11 / 18 |
| Fishing smack | 9,000 | 2.4 5.5 6.7 6.1 4.6 4.6 | 5.9 8.1 8.9 8.5 7.9 8.0 | 7.9 9.7 10.8 10.4 10.7 10.4 | 8.3 s | 9.5 s | 10 / 12 / 19 |
| Catamaran | 14,000 | 2.3 6.1 8.6 8.8 5.2 4.1 | 5.0 11.2 13.2 13.2 11.1 8.1 | 8.8 13.5 15.6 15.4 13.5 12.2 | 10.1 s | 6.2 s | 3 / 3 / 3 |
| Schooner | 15,000 | 5.1 6.9 7.9 6.7 4.3 4.0 | 9.5 10.4 10.8 10.4 8.5 7.9 | 11.3 12.0 12.8 12.3 11.2 10.8 | 7.5 s | 9.0 s | 11 / 12 / 19 |
| Racing yacht | 16,000 | 6.2 8.4 7.7 5.4 3.8 3.8 | 10.5 11.4 10.9 10.1 7.8 7.5 | 12.4 12.9 10.8 12.1 11.2 10.9 | 5.1 s | 8.6 s | 18 / 21 / 19 |
| Junk trader | 30,000 | 2.0 4.7 6.7 5.8 4.4 4.4 | 4.6 8.1 9.2 8.8 7.9 7.9 | 7.6 9.8 11.0 10.7 10.6 10.3 | 9.4 s | 12.9 s | 7 / 9 / 12 |
| Three-master | 32,000 | 3.7 6.0 8.2 7.8 5.1 4.7 | 8.3 10.5 11.7 11.4 9.9 8.8 | 10.9 12.4 13.9 13.4 12.4 12.1 | 8.8 s | 10.3 s | 11 / 11 / 16 |
| Expedition ketch | 36,000 | 3.9 6.1 7.7 6.9 4.8 4.7 | 8.7 10.2 11.0 10.6 9.2 8.7 | 10.8 11.9 13.1 12.6 11.9 11.9 | 8.5 s | 11.1 s | 10 / 10 / 14 |

What it shows:
- **Speed barely climbs with price among the keelboats.** Best speed in 14 knots runs from 9.1 (sloop, free) to 11.7
  (three-master, 32,000): 29 % for 32,000 coins. The catamaran is the only big jump (13.2) and she is in the middle of the
  price list. `docs/PROGRESSION.md` 3.2 already says boats must earn their price by what they carry and survive, not speed.
- **Upwind order is nearly the reverse of price at the top.** At 45 degrees in 14 knots: yacht 10.5, schooner 9.5, cutter
  8.8, ketch 8.7, three-master 8.3, sloop 7.3, then the lugger 6.1, skiff 6.1, smack 5.9, catamaran 5.0, junk 4.6. The
  30,000 junk is slower to windward than the free sloop. That is right for her rig, but it means the junk must be bought
  for her hold and her ease, never her sailing.
- **The three gaff cruisers are within a knot of each other.** Schooner, ketch and three-master differ by 0.4 to 1.2 knots at
  every angle; the schooner beats both to windward. The three-master's edge over the ketch is 0.7 knots on a beam reach.
- **Handling falls in a smooth line with size** (half turn 2.9 s on the dinghy to 10.1 s on the catamaran), which is good:
  a big boat already feels big. A 55 m ship continues the same line (section 4).
- The racing yacht drops to 10.8 knots on a beam reach in 21 knots of wind: she rounds up past the broach angle unless
  reefed, as `docs/BOATS.md` describes. That is her character, not a fault.

### 1.2 What each boat carries (measured from `shipyard.js`)

| Boat | Price | Hold kg | Slots | Total | Draught | Floats in | Mast | Beam | Storm rating | Parts that fit | Sells for |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Dinghy | 300 | 250 | 1/1/1/0/0 | 3 | 0.8 | 0.3 | 4.9 | 1.50 | -3 | 6 of 21 | 150 |
| Sloop | 0 | 1,000 | 2/2/2/1/1 | 8 | 1.65 | 0.8 | 9.7 | 2.47 | 0 | 18 | 0 |
| Flats skiff | 2,500 | 600 | 2/1/2/0/2 | 7 | 0.5 | 0.25 | 6.6 | 1.98 | -2 | 10 | 1,250 |
| Cutter | 4,500 | 1,600 | 3/2/3/2/2 | 12 | 1.65 | 0.8 | 12.0 | 3.01 | 1 | 21 | 2,250 |
| Pearl lugger | 7,000 | 1,800 | 2/2/3/2/3 | 12 | 0.9 | 0.5 | 10.6 | 3.42 | 0.5 | 19 | 3,500 |
| Fishing smack | 9,000 | 4,800 | 3/3/3/2/4 | 15 | 1.9 | 0.8 | 14.9 | 3.67 | 2 | 21 | 4,500 |
| Catamaran | 14,000 | 2,200 | 3/2/5/3/2 | 15 | 0.5 | 0.5 | 15.3 | 5.99 | 1 | 20 | 7,000 |
| Schooner | 15,000 | 2,600 | 4/3/4/3/3 | 17 | 1.8 | 0.8 | 14.7 | 3.51 | 2 | 21 | 7,500 |
| Racing yacht | 16,000 | 1,200 | 3/3/2/1/1 | 10 | 2.65 | 1.0 | 17.45 | 2.88 | 0 | 15 | 8,000 |
| Junk trader | 30,000 | 7,000 | 4/3/4/4/5 | 20 | 1.6 | 0.8 | 11.9 | 4.19 | 3 | 17 | 15,000 |
| Three-master | 32,000 | 4,000 | 5/4/5/5/4 | 23 | 1.95 | 0.8 | 15.2 | 3.84 | 2.5 | 21 | 16,000 |
| Expedition ketch | 36,000 | 3,400 | 5/3/4/4/5 | 21 | 2.1 | 0.8 | 16.3 | 4.03 | 3.5 | 21 | 18,000 |

Storm rating is `tune.gale`. Draught is with the deep keel (board down on the small boats). Crew is not listed because no
game code reads it (searched: only the panel shows it).

### 1.3 Price against what she does: redundant, inverted and too-big steps

Inverted (a cheaper boat is better at the thing the dearer one is sold on):
- **Catamaran 14,000 against schooner 15,000, yacht 16,000 and three-master 32,000.** She is the fastest boat in the game
  on a reach in every wind (13.2 knots, 15.6 in 21 knots), has the most deck slots of any boat (5, tied with the
  three-master), floats in half a metre and hardly heels. She is a top-end boat priced as a mid one. Raise to 20,000.
- **Ketch 36,000 against three-master 32,000.** The ketch is slower at five of six angles, has fewer slots (21 against 23),
  less cabin (4 against 5) and less hold (3,400 against 4,000). Her real value is the storm rating (3.5, the best), the lab
  (+50 % research pay near her) and the stores. That is a specialist's value, not the top price. Drop to 32,000 and move the
  three-master to the top of the boats at 38,000.
- **Racing yacht 16,000 against schooner 15,000.** She earns nothing (hold 1,200, 10 slots, one work slot), and the schooner is
  the better all-round boat for 1,000 less. `docs/PROGRESSION.md` 3.2 already proposed 12,000; it was never applied.
- **Pearl lugger 7,000 against cutter 4,500.** The cutter is faster at every angle in 14 knots except dead downwind
  (7.7 against 7.9) and has more hull slots. The lugger's value is her dive kit and shallow draught; 6,000 keeps her above the
  cutter without asking 2,500 more for a slower boat.

Redundant (two boats doing one job at close prices):
- **Schooner, ketch and three-master** are three gaff cruisers of 13 to 15 m within a knot of each other. They are kept,
  because each now has a separate job (all-rounder; voyages and research; living aboard), but the three-master needs one
  sailing number that is hers alone. Proposal: raise her `polar.free` from 1.3 to 1.4, so she is clearly the fastest
  monohull from a beam reach to a broad reach (about +0.6 knots there, to be measured). The schooner keeps windward.
- **Smack and junk** both sell on hold. The smack holds 4,800 kg for 9,000; the junk holds 7,000 for 30,000, is slower to
  windward than the smack (4.6 against 5.9) and only 0.3 knots faster on a reach. Per coin the smack wins by far. The junk's
  own reasons are the derrick (2,600 kg, no crane needed), one-pull reefing that keeps 90 / 78 / 64 % of drive, and a storm
  rating of 3. Bring her to 26,000 and the smack up to 11,000 (the sim note in `PROGRESSION.md` 5.5 already said raise the
  smack to 11,000 if players buy it before the schooner, and at 9,000 she is the best value per coin in the fleet).
- **Skiff and dinghy** overlap in shallow water, but the skiff fishes (bites sooner) and the dinghy goes where no other boat
  can. Both are kept. The sim never buys the skiff: at 2,500 she competes with saving for the cutter. At 2,000 she is a
  real hour-4 choice.

Too-big steps:
- **16,000 to 30,000 with nothing between,** then **36,000 and nothing above.** On the simulated income (`tests/econ/sim.mjs`,
  today's prices: 916 coins an hour at hour 5, 3,837 at hour 20, 4,749 at hour 50) the schooner lands at hour 22.3, the smack
  at 30.6 and the three-master at 38.5. By hour 50 the player has earned 183,000 and the twelve boats cost 166,300 together.
  Hours 50 to 100 (the target is about 400,000 earned by hour 100) have no boat to want. Two ships at 60,000 and 150,000
  fill that: about 12 hours of hour-50 income for the brigantine and 20 to 25 hours of hour-80 income for the flagship.
- The re-priced middle spreads evenly: 11,000, 12,000, 15,000, 20,000, 26,000, 32,000, 38,000. Each step is 1.1 to 1.4 times
  the last, and two to four hours of income at the hour it lands.

### 1.4 A reason to buy each boat

| Boat | Why you buy her | Identity, one line | Problem now |
|---|---|---|---|
| Dinghy | The canals, the caves, the 0.3 m lagoons | The tender | Fine. Later: carried and launched by big boats |
| Sloop | You own her | Quick, light, forgiving | Fine |
| Flats skiff | Bonefish and permit on the flats | The quiet hunter | Too dear for when she is wanted |
| Cutter | The first storm and the first cabin | The tough little sea boat | Fine; the first real upgrade |
| Pearl lugger | Diving all day: board from 7 m, quick anchor | The dive boat | Slower than the cheaper cutter; price |
| Fishing smack | Money: biggest hold under the junk, lines bite sooner | The work boat | Best value per coin in the fleet; price |
| Racing yacht | Regattas, and windward passages | The racer | Dearer than the schooner and earns nothing |
| Schooner | Good at everything; room below | The voyager | Fine |
| Catamaran | Speed, and the biggest flat deck for co-op | The fast reacher | Fastest boat priced in the middle |
| Junk | Cargo and salvage; easy in any weather | The trader | Weak per coin against the smack; price |
| Ketch | Far voyages, research pay, the worst weather | The expedition boat | Top price for a specialist |
| Three-master | Living aboard; the most slots and cabins; beauty | The classic yacht | Called the flagship but not the biggest boat |
| Brigantine (new) | Square sails, a crew, 9 tonnes of cargo | The first ship | Does not exist |
| Four-master (new) | The dream: the far regions in a real ship | The flagship | Does not exist |

### 1.5 Gaps in the roster

- **Size:** 3.5, 6, 7, 9.4, 10, 12, 12, 12.2, 13, 14.6, 15, 16 m, then nothing. Three boats share 12 m. The gap above 16 m is
  the one that matters.
- **Rig:** every sail in the game is fore-and-aft (Bermudan, gaff, lug, battened junk). There are no square sails anywhere
  in `ship.js`, no yawl, no lateen and no spinnaker (built since: `spinnaker.js`, the racing yacht's; `docs/BOATS.md` notes the spinnaker needs a pole, a guy and a sail type
  that do not exist). The look of a tall ship needs square sails.
- **Role:** nothing needs a crew. Hired hands exist (`roster.js`, `travel.js`, mast stations `m1`, `m2`, `head`) and make the
  big boats easier, but no boat needs them.
- Candidates from `docs/BOATS.md` 1b (felucca, outrigger, houseboat, steam tug, training ship) stay candidates. The tug fits
  best as a harbour service for the big ships (section 4), not as a boat to buy.

### 1.6 Names and order

- The shipyard already lists boats cheapest first (`shipyard.js` yard panel sorts by price), so re-pricing re-orders the
  panel with no other change.
- **"Junk-rigged trader" to "Trading junk":** shorter, and says what she does. The id stays `junk`.
- **"Classic three-master" keeps her name** but stops being called the flagship in text and docs once a larger ship exists.
- New names: **Brigantine** (square-rigged foremast, gaff main) and **Four-masted barque** (square sails on three masts, a
  gaff spanker on the fourth), or **Four-masted schooner** if option A in section 4 is chosen.
- Unlock: the player's rule is "buy any boat at any time once you can afford it" (`docs/BOATS.md`). This proposal keeps it
  for the twelve boats. Whether the two ships should be commissioned at the dry dock instead (built over some game days, after
  a story beat) is an open question.

---

## 2. What the slots and upgrades look like across the ladder

Total slots run 3, 7, 8, 12, 12, 15, 10, 17, 15, 20, 21, 23 in lineup order: they climb with size except the racing yacht,
which is right for a racer. Parts cost about 121,200 for every part at its three tiers on one boat (`PROGRESSION.md`), and a
part moves between boats for a small labour fee, so upgrades are already the long sink the player asked for.

For the ships, proposed:
- **Brigantine 6/5/6/6/6 (29 slots), four-master 8/6/8/10/8 (40 slots).** More slots than any boat today, so a player who moves
  up has room to fit everything they own.
- **Ship-only parts** (new entries in `parts2.js` style, fitted to the two ships only): royals and studding sails (rig: more
  sail off the wind), a capstan (deck: the anchor and warping), davits with a working ship's boat (deck: launch the dinghy,
  section 4), a cargo hold section (work: +2,000 kg each), a captain's cabin, a saloon and a fo'c'sle for crew (cabin), a
  workshop (work: repair at sea).
- **Looks:** `boatlooks.js` `boatFactor` prices paint by length (1, 1.5, 2, 3 up to 14 m and over). Add 4 for 20 m and over,
  6 for 40 m and over, so painting a ship is a sink of its own.

---

## 3. Change lists per file (the twelve boats)

This part is numbers and text only. No model, rig or handling code changes except the one polar number in 3.1. Every test that
pins a price is listed so the build agent updates it in the same commit.

### 3.1 Game code

- `shipyard.js` TIERS:
  - `skiff` price 2,500 to 2,000.
  - `lugger` price 7,000 to 6,000.
  - `smack` price 9,000 to 11,000; her text "the biggest fish hold of any boat under the three-master" reads as if the three-master
    holds more (she holds 4,800 kg against 4,000): change to "the biggest fish hold of any boat but the trading junk".
  - `catamaran` price 14,000 to 20,000.
  - `classic` price 32,000 to 38,000; `polar.free` 1.3 to 1.4 (re-measure with `polars.mjs --tier=3` and update `stats`; check
    `tests/ship/tier-trace.mjs` shows only tier 3 moved). Text: keep "the fastest boat with the wind free" only if the measured
    number supports it against the catamaran; today it does not (11.7 against 13.2). Proposed: "the fastest monohull with
    the wind free".
  - `crew`: either make it count (see section 4.4: ships only) or stop showing it in the panel. Do not leave a number that does
    nothing.
- `yacht.js` `TIER.price` 16,000 to 12,000.
- `junk.js` `JUNK_TIER.price` 30,000 to 26,000; `name` to "Trading junk" (check `mangroves.js` BOATS name and any text that
  quotes the old name).
- `ketch.js` `KETCH.yard.price` 36,000 to 32,000.
- `boatlooks.js` `boatFactor`: add the 20 m and 40 m steps (only matters once a ship exists).
- `shipyard.js` `repairRate`: today 0.04 % of the price per point of hull wear. At 150,000 that is 60 coins a point, 6,000 for a
  full repair. Cap the price used at 40,000 so a ship's repair costs what the three-master's does, or accept it as a sink
  (open question 7).
- `usedboats.js`: no change (prices are shares of the new price).

### 3.2 Tests that pin a price or a name

- `tests/yard/fleet.mjs:146` "the three-master costs 32,000".
- `tests/fleet/ketch.mjs:31` checks `price === 36000`.
- `tests/fleet/yacht.mjs:57` checks `price === 16000`.
- `tests/own/own-node.mjs:26` compares the looks total with the three-master's price (still passes at 38,000; re-run).
- `tests/econ/sim.mjs` `buildQueue`: buys only the cutter, schooner, smack and three-master. Add the boats a typical player buys
  (skiff, lugger or catamaran, junk or ketch) so the curve is checked against the whole ladder; `tests/econ/econ-test.mjs`
  ranges then show whether hour 20 and hour 50 still land in target.
- `tests/yard/polars.mjs` for tier 3 after the polar change; `tests/ship/tier-trace.mjs <base>` for every other tier.

### 3.3 Docs

- `docs/BOATS.md` section 1 table (prices, the flagship line), section 1b (the ship class and its quality bar).
- `docs/PROGRESSION.md` 3.2 and 5.5 (boat prices and when they land), with a new sim run.
- `docs/PLAYER-GUIDE.md` if it quotes prices.

Estimated work: half an agent session for 3.1 to 3.3, plus a sim run.

---

## 4. The larger flagship

### 4.1 What the game can and cannot do today (measured from the code)

Sailing model (`ocean.js`). One rigid body for every boat, set by `tune` multipliers. Hull speed is 3.2 m/s times
`tune.hull` (`HULL_SPEED`, about 6.2 knots on the sloop); the three-master's 1.47 gives 9.1 knots before the drag wall. A
55 m ship at 13 to 15 knots needs `hull` about 2.2 to 2.4, `acc` about 0.2, `turn` about 0.25. The model has no length term
of its own beyond what `tune` and the hull profile give, so the size is all in those numbers: feasible, but tuned by hand and
measured, as every boat has been.

What does not exist and a ship needs:
- **Square sails.** All sails go through `shapeSail` as fore-and-aft cloth on a boom, gaff or lug yard. A square sail hangs
  from a yard square to the mast, is braced round instead of sheeted, and drives best with the wind aft of the beam. New:
  the sail shape, yards that turn about the mast, a drive curve for square sails in `createSailPlan` (close about 0.5, free
  about 1.3, run about 1.2), and reefing drawn as clewing up.
- **Deck height.** Every boat's deck is kept at about 0.67 m so the sloop's cockpit fits (`BOATS-REVIEW` section 3, cause 4),
  and the helm group sits at a fixed (0, 0.78, -2.15) that `player.js`, `crew.js`, `rowing.js` and the camera find by place.
  A 55 m ship has 3 to 4 m of freeboard. A per-tier deck height through `ship.js`, `player.js`, `crew.js`, `cabins.js`,
  `boatlooks.js`, `docking.js` and the clip tests is the largest single prerequisite. It also fixes the "raft" look of the
  12 to 16 m boats.
- **Berths.** Town quays are 10 to 30 m long (`town.js:130`), the home dock 27 m (`world.js:526`), and a berth face must stand in
  0.6 m of water (`docking.js`). A 55 m ship cannot lie alongside anything. A 24 m brigantine (about 30 m with her bowsprit)
  fits only the longest quays, to be measured.
- **Canals and caves.** The widest mangrove canal pinch is 12.1 m (Heron Run); a ship's beam of 8 to 10 m plus room to row
  rules out every canal. Sea caves check `mastH`; a 40 m mast fits none. That is fine: the dinghy goes there.
- **Getting ashore.** Done: the brigantine, the barque and the ketch carry a working ship's boat (`shipsboat.js`): at anchor
  lower the dinghy, row in, come back alongside and hoist it.
- **Moving without wind in harbour.** Every boat rows with sweeps (`rowing.js`). A ship cannot. A harbour tow (a fee, a small
  tug from the candidate list in `BOATS.md` 1b, drawn as a service, not a boat to own) or warping on the capstan.
- **Camera.** The helm camera and its zoom were set for 7 to 18 m boats and are locked by the Phase 8 rules. From the helm of a
  55 m ship with 40 m masts the sails are mostly off the top of the screen. It needs a ship camera (higher, further back): the
  player's decision.
- **Draw budget** (`BOATS-REVIEW` section 7). The view budget is 1,700,000 triangles and 400 draw calls; the worst boat view was
  1,348,306 and 363 calls, so 37 calls are left. The three-master's cap is 60,000 triangles near, 34,000 far, 26 draw calls
  plus 13 shadow casters, and a triangle on the boat costs up to three (main, shadow, mirror). A four-masted barque has about
  30 sails (today one mesh each) and four masts of rigging. To fit: all sails of a ship in one or two dynamic meshes, ropes
  through the budgeted `makeRopes` segments, small detail only in the near batch `D`. Proposed cap for the four-master:
  100,000 near (of which at most 40,000 in the always-drawn batch), 45,000 far, no more draw calls than the three-master.
  Three passes of 40,000 plus one of 60,000 is 180,000, which puts the worst view near 1.53 M before the rest of Phase 8.
  If the land work has used that room, the far version must carry the mirror and the shadow.
- **Hold and crew.** `holdK` scales the hold; a ship at 20 gives 20,000 kg, enough for trade between outposts. Hired hands man
  mast stations (`roster.js` `MAST_STATIONS` = `m1`, `m2`, `head`); a four-master needs `m3` and a braces station.
- **Saves and co-op.** A new boat is a new tier at the end of TIERS, found by `tierOf(id)`, as the yacht, junk and ketch were;
  `tests/yard/code-node.mjs` round-trips every tier in the co-op string. No change in kind.

### 4.2 Options

Estimates in agent sessions as in `BOATS-REVIEW` (S half a session, M one, L two). Shared prerequisites are counted once in
each option.

**Option A: a 55 m four-masted gaff schooner (no square sails).** Real ones were built for the coastal timber and coal trade.
Four gaff masts of equal height, gaff topsails, three headsails on a long jib-boom. She reuses the three-master's gaff rig code.

| Work | Size |
|---|---|
| Per-tier deck height (shared prerequisite) | L |
| Her own hull lines (as `yacht.js` has), high freeboard, wheel and deckhouses | M |
| Rig: four gaff masts, topsails, headsails, from the gaff code | M |
| Sails batched into one or two meshes | M |
| Working ship's boat from davits; harbour tow service | M |
| Interior: several rooms (saloon, captain's cabin, fo'c'sle) | L |
| Ship camera (if the player approves) | S |
| Handling tune, polars, crew stations `m3`, tests, far version, perf | M |
| **Total** | **about 10 sessions** |

Sails like a big three-master: good off the wind, fair to windward (gaff schooners point well). Cheapest way to 55 m. Does
not look like the tall ship most players picture.

**Option B: a 55 m four-masted barque (square sails on three masts, gaff spanker on the fourth).** The classic tall ship:
fore, main and mizzen each with courses, double topsails, topgallants and royals; staysails between the masts.

| Work | Size |
|---|---|
| Everything in option A except the gaff rig | about 8.5 sessions |
| Square sail system: sail shape, yards, braces, clewing up, drive curve | L |
| Rig: three square-rigged masts, the spanker, staysails | L |
| Braces as a crew station; hired hands per mast | M |
| **Total** | **about 14 sessions** |

Sails like a real barque: slow to windward (no better than 60 degrees off the wind), very fast with the wind on the quarter,
half a turn in perhaps 30 s, minutes to stop. The look the player has talked about.

**Option C (recommended): the brigantine first, then the four-masted barque.**
Build a 24 m brigantine (square sails on the foremast, a gaff main) as boat 13. She proves square sails, deck height, the ship
camera and the ship's boat at a size that still lies alongside a long quay and stays near today's draw budget. Then the 55 m
barque reuses all of it.

| Work | Size |
|---|---|
| Brigantine: deck height (L), hull (M), square foremast and gaff main (L), ship's boat (M), cabins (M), tune and tests (M) | about 9 sessions |
| Four-masted barque on top: hull (M), rig scaled from the brigantine (M), sail batching (M), interior (M), tow service (S), tune, perf, tests (M) | about 5.5 sessions |
| **Total** | **about 14.5 sessions, in two releases, each with a new boat** |

Same total as B, less risk: square sails are tested on a ship small enough to sail every day, and the player has a new boat
halfway through.

### 4.3 How the flagship fits the progression

- **Price 150,000** (range 120,000 to 200,000). At the target income of 6,000 to 10,000 coins an hour after hour 60, that is 15
  to 25 hours of income, bought around hour 85 to 100, with the brigantine at 60,000 around hour 55 to 65. The two together are
  the "something to save up for" of hours 50 to 100 that the fleet lacks today.
- **What she does that no other boat does:** the far regions in comfort (sleep aboard in any weather, the biggest stores,
  a storm rating of 4), 20,000 kg of cargo for trade between outposts, the most slots and cabins, carries the dinghy, and a
  crew of four co-op players each with a station (helm, two masts of braces, lookout). She anchors off every town and you row
  ashore. She is the wrong boat for the home sea's reefs, lagoons and canals, which keeps every smaller boat useful.
- **Upkeep:** a light sink only (repairs, hands' pay), in keeping with "upkeep is light damage only".
- **Targets to measure, not promises** (14 knots of wind): about 6 knots at 60 degrees, about 14 on a broad reach, about 12
  dead downwind, 16 or more in 21 knots; half a turn in 25 to 35 s; 90 % of full speed after 40 to 60 s; heel under 10
  degrees. The brigantine: about 7 / 12 / 10 knots, half a turn in about 12 s.

### 4.4 Crew

Proposal: make `TIERS[i].crew` mean something for the two ships only. Below her crew number she sets fewer sails (each hand
or co-op player missing takes one mast's upper sails off), so a ship sailed alone is safe but slow and a full crew makes her
the fastest thing at sea. The twelve boats stay sailable alone at full speed, as now.

---

## 5. Open questions for the player

1. **Which flagship:** the four-masted barque with square sails (option B or C), or the four-masted gaff schooner (option A,
   about 4 sessions cheaper, not the classic tall-ship look)?
2. **The brigantine:** add her as boat 13 and the step to the flagship (option C), or go straight to 55 m?
3. **Size:** a true 55 m ship that anchors off every town and needs a ship's boat to go ashore, or a 35 to 40 m ship that can
   lie alongside a new deep-water quay?
4. **Approve the re-pricing:** skiff 2,000, lugger 6,000, smack 11,000, yacht 12,000, catamaran 20,000, junk 26,000,
   ketch 32,000, three-master 38,000? And the three-master's one polar change (wind free 1.3 to 1.4)?
5. **Unlocks:** keep "buy any boat at any time" for the ships too, or have them commissioned at the dry dock (built over a few
   game days, after a story beat such as the lighthouse being lit)?
6. **Crew:** should the ships need hands to set all their sail (section 4.4)? If not, should the crew number be removed from
   the shipyard panel?
7. **Repairs on a ship:** a real sink (6,000 for a full hull repair at 150,000) or capped at the three-master's cost?
8. **Camera:** may a ship have its own helm camera, higher and further back than the locked Phase 8 one?
9. **Names:** "Trading junk" for the junk-rigged trader; the three-master no longer called the flagship once the ship exists?

---

## Applied (the twelve boats)

Approved and applied on `wip/p9-prices`. Nothing about crew numbers changed (`TIERS[i].crew` and its display are as before; that is
still an open question). The two ships and the `repairRate` cap (open question 7) are not applied.

- Prices: skiff 2,000, lugger 6,000, smack 11,000, racing yacht 12,000, catamaran 20,000, trading junk 26,000, expedition ketch
  32,000, classic three-master 38,000. Dinghy, sloop, cutter and schooner unchanged. The yard panel already sorts by price, so
  the order follows with no other change.
- Names and text: "Junk-rigged trader" is now "Trading junk" (id `junk`). The smack's text says "the biggest fish hold of any boat
  but the trading junk". The three-master's text says "the fastest monohull with the wind free".
- Three-master: `polar.free` 1.3 to 1.4. Measured with `tests/yard/polars.mjs --tier=3`, 14 knots of wind, knots at 45 / 60 / 90 /
  120 / 150 / 175 degrees: 8.3 / 10.5 / 11.8 / 11.5 / 10.1 / 8.9 (was 8.3 / 10.5 / 11.7 / 11.4 / 9.9 / 8.8). In 8 knots: 3.8 / 6.1 /
  8.4 / 8.1 / 5.2 / 4.8; in 21 knots: 10.9 / 12.4 / 14.0 / 13.6 / 12.5 / 12.2. Half turn 8.8 s, 90 % of full speed after 9.7 s
  (was 10.3 s), 10.5 degrees of heel close-hauled. `stats` is now speed 11.8, accel 9.7. The catamaran is still faster on a reach.
- `boatlooks.js` `boatFactor`: paint is priced at 4 for 20 m and over, 6 for 40 m and over (no current boat reaches 20 m).
- Tests moved to the new prices: `tests/yard/fleet.mjs`, `tests/fleet/ketch.mjs`, `tests/fleet/yacht.mjs`, `tests/fleet/junk.mjs`,
  `tests/fleet/check.mjs` (catamaran). `tests/econ/sim.mjs` has a new `--ladder` option that also buys the side boats.

### Economy simulation after the change (`node tests/econ/sim.mjs --timeline`)

Default queue (cutter, schooner, smack, three-master), the one `tests/econ/econ-test.mjs` checks; hour of purchase, before then after:

| Boat | Before | After |
|---|---|---|
| Cutter | 9.3 | 9.3 |
| Schooner | 22.3 | 22.3 |
| Fishing smack | 30.6 | 31.1 |
| Classic three-master | 38.5 | 40.2 |

With `--ladder` (skiff, lugger and trading junk are bought too, as side boats that do not change the income):

| Boat | Price | Hour |
|---|---|---|
| Flats skiff | 2,000 | 5.6 |
| Cutter | 4,500 | 10.6 |
| Pearl lugger | 6,000 | 12.9 |
| Schooner | 15,000 | 25.5 |
| Fishing smack | 11,000 | 34.1 |
| Trading junk | 26,000 | 39.4 |
| Classic three-master | 38,000 | 48.2 |

Earned by hour 20 / 50: 48,622 / 183,446 on the default queue; 44,625 / 180,049 with `--ladder`. The ladder run shows that a player who
also buys the skiff and the lugger reaches the schooner at hour 25.5, just past the 15 to 26 hour window `econ-test.mjs` checks (26.3
with the skiff alone), so those boats are not in the default queue and that window is unchanged.

## The user's decisions (9 December 2026)
- Flagship: option C. The 24 m brigantine first (the first square sails), then the 55 m four-masted barque.
- In port: the barque is a true 55 m ship. She anchors off every town, you go ashore in a working ship's boat, and a
  tow service brings her in and out of harbour.
- Unlock: buy any time once you can afford her, like every other boat.
- Prices: the eight price changes and the three-master's `polar.free` 1.4 are approved (wip/p9-prices).
- Ship camera (decided later the same day): yes, for the two ships only. At the brigantine's and the barque's helm the
  camera sits higher and further back so the sails stay in view; every other boat keeps the current camera exactly.
- Still open: crew numbers on the ships, repair cost on a ship.

## Applied (the four-masted barque)

Built on `wip/p9-barque` (`barque.js`, `tierOf('barque')`, the last tier), to section 4 option C and the decisions above.
Crew numbers and a ship's repair cost are still open and not applied.

- Fleet data: 150,000 coins, crew 4, a hold of 20,000 kg, slots 8/6/8/10/8, storm rating 4. Measured by `tests/fleet/barque.mjs`
  in 14 kn of wind: 5.8 kn at 60 degrees, 13.7 on a broad reach, 11.5 dead downwind, 18.0 on a broad reach in 21 kn; half a turn
  in 27.7 s, 90 % of full speed after 48.9 s, 3.3 degrees of heel (7.7 in 21 kn). She is faster on a broad reach than the
  catamaran (13.2), so `tests/fleet/yacht.mjs` and `tests/fleet/check.mjs` leave her out of "the catamaran is fastest on a reach",
  as they do the brigantine.
- Rig: three square-rigged masts of six yards each and a gaff spanker on the jigger, built on the brigantine's square-sail code
  (`brig.js` `buildSquareRigs`): all 18 yards are one mesh and all 18 square sails one more. 27 meshes and 14 shadow casters on the
  whole ship, fewer than the three-master.
- Triangles: 57,028 near and 36,946 far off as bought; 66,708 and 44,476 with every part and look (caps 100,000 and 45,000). Far
  off her square sails are drawn through every third row and second column of the same cloth (`G.squareLod`), 72 triangles a
  sail in place of 432.
- In port: she never lies alongside (`docking.js` refuses her: "Too big to lie alongside: anchor off"). Her ship's boat is the
  dinghy, lowered at anchor as on the brigantine. The tow is the simplest option: O at her helm within 600 m of a dock head calls
  a tug for 400 coins; lying off, it tows her in at 2.2 m/s to anchor 90 m off the head (in water at least her draught and
  1.5 m deep, the line clear of shallows); at the anchorage it tows her 260 m out and casts off. Solo games only; O again casts
  off with no refund.
- Ship camera: closer than the chase camera every boat has at the default and farthest zoom (about 94 m behind her at the
  default, in place of 162), higher and looking higher; at the nearest zoom the boom stops at 86 m so her trucks and taffrail stay
  in frame (`camera.js` `shipCam.min`). Every other tier's camera is unchanged (`tests/fleet/shipcam.mjs`).
