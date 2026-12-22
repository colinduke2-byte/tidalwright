# Progression map and economy

Written by agent PG from the code as it stands, for the player's pick: "a progression map and economy: what a player
does, owns and earns at hour 1, 5, 20 and 50, set prices and rewards to match, tune at every demo".

How to read this page:
- A reference like `state.js:33` is a file and line in the code today. Every price, reward and rule below has one.
- A number marked **(E1)** to **(E6)** is an estimate. The method for each is in "Estimate methods" below. An estimate is
  a range to be checked with the measuring steps in section 4, never a fact.
- Anything marked **Proposal** was a suggestion. Since branch wip/econ2 (section 8) the price table in 5.6 is **applied** in the game, with the module tables listed there; tests/econ/econ-test.mjs checks the source files against it.
- One in-game day is 20 minutes of real time (`state.js:6`), so one hour of play is three game days.

**Phase 6 update (agent econ).** Sections 1 to 4 below are the first write-up, from reading the code. Section 5 onward is new:
a simulation that reads the real price tables, bite tables, fight formula and boat data (`tests/econ/sim.mjs`), the map at
hours 1, 5, 20 and 50 from it, a proposed price table checked against it, the Survival mode's costs, and a place for the
numbers the Phase 6 modules add. Where section 5 disagrees with an estimate above, section 5 wins: it is the same method with
the code run instead of added up by hand, and it is repeatable (`node tests/econ/econ-test.mjs`). The test coins button
("Add 100,000 test coins", `index.html`) is never used in any number here; a fair play-through has it off.

## Estimate methods

- **E1, value of one fish.** For each zone I took every rod-catchable species and weighted it by how often it should
  bite: rod abundance by length (`fishing.js:74-77`), times 1 for a matching zone or 0.35 for open and deep water
  swapping (`fishing.js:92`), times the rarity weight (common 1, uncommon 0.45, rare 0.035 shared among that zone's
  rare species; `rarity.js:22,152-153`). Value is `base + perKg x weight` at the middle of the species' size range
  (`catch.js:61-90`, `market.js:15-22`, species files). A bait takes fish at 0.75 of normal length on average and a
  lure at about 0.9 (`tackle.js` `size` field, `fishing.js:784-786`). I ignored which bait a species likes, so the
  true figure is somewhat different. Daily price swing is plus or minus 15% and averages out (`market.js:24`).
- **E2, fish per hour with the rod in hand.** One catch is about 3 s to cast, a wait of 3.5 to 9 s in a rich zone (the
  mean wait is clamped to 3.5 to 45 s, `fishing.js:102`), about 4 s of nibbling and hooking, a fight and about 3 s to
  land. The fight needs `3 + 90 x k^1.8` seconds of steady pressure (`fishing.js:128`), where `k` grows with weight:
  about 10 s at 0.5 kg, 27 s at 3 kg, 48 s at 12 kg and 93 s at 120 kg, plus the fish's rest phases. That gives 35 to
  50 s for a 1 kg fish, so 70 to 100 per hour of pure fishing. Selling trips, a full bag (6 fish at the start,
  `state.js:27`) and fish that get away cut that to about 60 to 70% of the time. I used 45 to 65 fish per hour at
  the home reef and 30 to 45 per hour for big open-water and deep fish.
- **E3, spear fishing.** The code has no catch-rate data. Breath is 45 s at the start (`state.js:24`), the bag holds 6
  fish (`state.js:27`), and each fish needs a stalk and a shot. I assumed 40 to 60 fish per hour at the reef on the
  better guns. Treat the spear band as a guess until it is measured.
- **E4, passive trolling lines.** Each line gets a bite every `clamp(mean wait x 24, 220, 600) x (0.75 to 1.25)`
  seconds while the boat moves at 1.5 to 4.5 m/s (`shipyard.js:378,388`; speed factor `fishing.js:79-82`). In rich water
  the mean wait sits on its 3.5 s floor, so the clamp gives the 220 s floor: one fish per line about every 3.7 minutes,
  or 16 per hour per line. Two lines is level 1, four lines is level 2 (`shipyard.js:374`). Only fish under 12 kg count
  (`shipyard.js:234`); value per fish uses E1 restricted to fish under 12 kg (about 14 to 16 coins in reef and open water).
- **E5, jobs.** Pay is the market value of the catch times 1.5, 1.9 or 2.45 for tier 1, 2 or 3 (`missions.js:94`), with
  the formulas in `missions.js:130-264`. Time per job is my guess: 5 to 10 minutes of targeted fishing for a count job,
  one leg of sailing for a courier or survey job. Sailing speed assumes 70% of the top speed in the shipyard table
  (`shipyard.js:32-43`): about 3.3 m/s for the sloop, 4.25 m/s for the three-master.
- **E6, one-time treasure.** I added up every `loot:` tag and every `amount:` in `discoveries.js`, `landmarks.js`,
  `seafloor.js`, `wrecks.js`, `kelpforest.js`, `guides.js`, `ruins.js` and `islands-extra/gullhaven.js` against
  `LOOT_PRICES` (`catch.js:95-153`). It is a lower bound: wreck interiors and the dune finds scatter more loot than the
  tags show.

---

## 1. The economy today

### 1.1 Ways to earn

Typical coins per hour of play, at the level of gear the activity needs. The rate is for the activity alone, with
fish sold at the market stall at its flat price (there is no supply and demand yet, `market.js:52-55`).

| Way to earn | Coins per hour | Basis and notes |
|---|---|---|
| Rod, bait and float, home reef or flats | 520 to 750 steady, 250 to 500 in the first hour | E1 gives 11.5 coins a fish on the reef and 11.3 on the flats; E2 gives 45 to 65 fish an hour. The first hour is lower because of learning and selling trips. |
| Rod, bait, kelp forest | 400 to 580 | E1: 8.9 coins a fish. The kelp is the poorest zone. |
| Rod, lures, open water | 870 to 1,300 | E1: 29 a fish with a lure (19.7 with bait), 30 to 45 fish an hour. Fish of 12 kg or more go to the hold only (`state.js:88`), and the 120 kg crate holds one tuna (`state.js:26`). |
| Rod, lures, deep water (the trench) | 1,050 to 1,600 | E1: 35 a fish with a lure (23 with bait). Needs a boat that goes 6 km out. |
| Spear, reef | 400 to 900 | E3, a guess. Big fish are limited by the gun: pole 5 kg, sling 8, band gun 14, pneumatic 20 (`spear.js:44-53`). The high-value spear-only fish (tiger shark about 367, thresher 243, lemon shark 107 coins) are far over those limits. |
| Rod holders, two lines | about 450 | E4: 32 fish an hour at about 14 coins. No input needed while sailing. |
| Rod holders, four lines | about 900, until the hold fills | E4: 65 fish an hour. The 120 kg crate fills in about 40 minutes at 3 kg a fish; the ice box (250 kg) in about 80. |
| Jobs, tier 1 count or weight job | 80 to 200 a job; 600 to 1,200 an hour | E5. For example 4 to 5 snapper at about 30 coins times 1.5. |
| Courier job | 197 (Stillwater Rock, tier 1) to 453 (Lantern Cays, tier 3) a leg | `missions.js:229`, `50 + km x 42 x (1 + 0.15 x tier)`, distances from the atlas. About 790 to 820 an hour one way (E5), about 400 for the round trip if the return is empty. |
| Survey job (find and log a place) | `70 + 45 x tier + metres / 40`, so about 165 for a 2 km tier 1 | `missions.js:211`. One short sail. |
| Fishing contest at Gullhaven | 150 plus 4 per kg | `events.js:251,1052`. Occasional. |
| Lighthouse relit | 600 once | `lighthouse.js:567`. |
| Set rewards in the journal | 3,650 once in total | Zone sets 150, 150, 200, 200, 250, 300 (reef, flats, kelp, wreck, open, deep); every sea 200, every island 400, rare moments 500, hidden places 300, the whole sea 1,000 (`journal.js:436-448`). |
| Rare job rewards | lure at 15 rep, a chart at 45, free sail colours at 90 | `missions.js:51-55`. The sail colours are worth 900 at shipyard prices (three colours at 300). |
| Coin finds (chests, tins, purses) | about 2,600 once | E6: counted amounts of 15 to 320 each, plus the seafloor anchors and chests I could not count. |
| Loot items sold at the market | at least 11,000 once | E6: pearls 45 to 420, wreck pieces 45 to 380, Tavari gold up to 900, the Ember idol 1,500 (`catch.js:95-124`). Each takes one bag slot. |
| Salvage (lift bag, tow, sell at the dock) | 420 to 1,400 a piece | Bronze cannon 900, swivel gun 420, bronze statue 1,400 (`wrecks.js:67-71`); each lift bag costs 150 (`wrecks.js:72`). |
| Legendary fish sold | 480 to 960 each | Computed from the size in `rarity.js:84-120` and the price in `catch.js:79-84`: Kelp King 480, Old Brassjaw 561, Moonfish 813, Pale Rider 923, Old Thunder 958. |

Some facts that shape every row:
- Fish keep full value for half a game day (10 real minutes), then fall 30% a day to a floor of 40% (`state.js:125`).
  That floor is reached after 50 real minutes. The ice chest halves the loss (`shipyard.js:64`).
- Selling from the hold needs the boat within 30 m of the home dock (`market.js:25`). Gullhaven has no fish buyer.
- The market's daily swing is plus or minus 15% per species (`market.js:24`) and the "best price today" tag is the only
  hint to chase it.

### 1.2 Things to buy

Everything with a price in the code, grouped. The total of all fixed prices is about **103,000 coins** (a plain sum of the lines below; tackle packs are left out).

| Group | Items and prices | Source | Total |
|---|---|---|---|
| Base kit (market, Upgrades tab) | Rod 120, 400, 1,200. Spear 100, 350, 1,000. Fins 80, 300, 900. Sails 150, 500, 1,500. Fish hold 90, 300, 900. Fish bag 60, 200, 600. | `state.js:10-15` | 8,750 |
| Dive gear | Breath training 150, 450, 1,100. Dive light 250. Air tank 2,400 (needs the second breath level). | `discoveries.js:52-58` | 4,350 |
| Spear extras | Paralyser tip 60, slip tip 240, float line 180. | `spear.js:55-60` | 480 |
| Boats | Cutter 4,500. Schooner 15,000. Classic three-master 32,000. Any boat can be bought at any time, and you can own several; selling returns half the price. | `shipyard.js` TIERS | 51,500 |
| Boat upgrades (fifteen kinds, twelve of them in three tiers) | Basic, good, best, each about three times the one before. Keel 600, 1,800, 5,400. Rudder 400, 1,200, 3,600. Bottom sheathing 1,500, 4,500, 12,000. Winches 500, 2,000, 6,000. Wind vane 1,400, 4,200. Sounder 900, 2,600, 7,800. Rod holders 450, 1,100, 3,300. Livewell 800, 2,400, 7,200. Ice chest 700, 2,100, 6,300. Dive platform 600, 1,800, 5,400. Salvage crane 2,200. Lanterns 500, 1,500, 4,500. Bunk and stove 1,200. Signal gun 350, 1,000, 3,000. Crow's nest 1,600, 4,800, 12,000. The basic tier of everything is 13,700, the good tiers add 31,000 and the best tiers 76,500: hour 10 to 20, hour 20 to 35 and hour 35 on at the target rates of section 2 (one best part is one to three hours of income at hour 50). | `shipyard.js` `UPGRADES` | 121,200 |
| Working parts (six kinds, `BOATS.md` section 1e) | Basic, good, best, each three times the one before. Fighting chair 900, 2,700, 8,100. Pot hauler 500, 1,500, 4,500. Storm sails 800, 2,400, 7,200. Chart table 600, 1,800, 5,400. Bait tank 450, 1,350, 4,000. Water casks 300, 900, 2,700. Two rare levels are never sold (contest chair, admiral's weather station). None earns money by itself. | `parts2.js` `PARTS2` | 46,100 |
| Paint and looks | Hull paint 200 a colour (6 paid). Sheer stripe 120 (5). Bottom paint 120 (3). Boot top 120 (5). Topsides finish (varnished wood) 800 (3). Sail cloth 600 (2). Sail colour 300 (6). Sail pattern 250 (3). Rope 150 (5). Figurehead 600 (3). Ensign 100 (6). Paid once per colour or cloth for the whole fleet, not per boat. | `shipyard.js` `LOOKS` | 12,060 |
| Tackle, bought once | 17 lures from 25 (sabiki) to 260 (skirt), plus the 180 teaser. | `tackle.js:97-205` | 1,475 |
| Tackle, bought in packs | Live baits 10 to 24 a pack of 3 to 8, cut baits 8 to 9, soft plastics 20 to 30 a pack, fly 50 for 2, chum 20. | `tackle.js:48-205` | small, recurring |
| Charts | Mangrove 90, volcano 120, wrecks 130, cliffs 140, cays 150, kelp 160, trench 300. | `charts.js:13-19` | 1,090 |
| Small town items | Bait bucket 40 (`town.js:33`), lamp oil 45 (`lighthouse.js:567`), a drink for Old Tam's rumour 8 a day (`town.js:33`), lift bag 150 (`wrecks.js:72`). | as listed | small |

What the planned content adds, from `docs/BOATS.md`: the ten boats listed there total **159,300 coins** (300, 2,500,
4,500, 9,000, 14,000, 16,000, 15,000, 32,000, 30,000, 36,000). The fleet alone is 1.5 times the whole catalogue above.

### 1.3a Fixed since this was written (checked in the Phase 6 code)

- Problem 2 and 3, boats: any boat can be bought in any order (`shipyard.js` `buyTier` has no order check), the three-master costs 32,000, and
  the fleet now holds seven boats: dinghy 300, flats skiff 2,500, cutter 4,500, fishing smack 9,000, schooner 15,000, three-master 32,000, and
  the sloop you start with (63,300 in all). The smack has `lineK 0.7`: her rod holders bite 30% sooner (`shipyard.js:593`).
- Looks (item 4 of the proposals): paid per boat now (`Y.paid[k]` is kept for each boat), a cost the first write-up proposed (change 4).
- New sinks that exist: fitting a part on another boat costs 25 coins plus 4% of its price (`shipyard.js:131`), repairs are priced to the boat
  (0.04% of her price per point of hull wear, 0.03% for sails, `shipyard.js:138`), and selling a boat returns half her price (`shipyard.js:141`).
- Still open and unchanged: the rod holder floor of 220 s, the reputation ranks, set rewards, the contest prize and the Ember idol. These are the
  proposals in section 5.5.

### 1.3 Problems I found

Ordered by how much they matter to the progression.

1. **Passive trolling is the best money for the least effort, and it is cheap.** Two rod holders cost 450 and four cost
   another 1,100 (`shipyard.js:60`). The comment says a bite every four to ten minutes on each line
   (`shipyard.js:387`), but the clamp floor of 220 s (`shipyard.js:388`) makes it one every 2.75 to 4.6 minutes in rich
   water. Four lines earn about 900 coins an hour (E4) with no input, which matches careful hand fishing on the reef
   and pays back in about two hours. It also stacks with courier and survey jobs, because the lines work while you sail
   to the job. The crate hold limits it early (it fills in about 40 minutes), and the four-times-bigger hold of the
   three-master removes that limit.
2. **Income does not grow with the boat.** The three boats add only speed (9.1 to 9.8, 10.8 and 11.8 knots at best,
   `shipyard.js:32-43`: +8%, +19%, +30%) and hold size (x1.6, x2.6, x4). Upgrades move across when you buy a boat
   (`shipyard.js:557`), so the cheap route is to buy all 22,400 coins of upgrades on the sloop first. The 38,000 coin
   three-master costs 2.5 times the schooner for 9% more top speed. Nothing it adds raises coins per hour except a hold
   big enough for a marlin (189 kg) or a lot of troll catch.
3. **Boats must be bought in order.** `shipyard.js:554` refuses the schooner until you own the cutter. `docs/BOATS.md`
   says "buy any boat at any time once you can afford it". Also the three-master costs 38,000 in the code and 32,000 in
   `BOATS.md`, and it is 17 m in the code against 14.6 m in the design.
4. **Treasure is front-loaded and large against early income.** At least 11,000 coins of loot items and about 2,600 of
   coins sit in places a lunged-up diver can reach in the first five hours. The Ember idol alone is 1,500
   (`catch.js:105`), 60 times the starting money. It is a one-time boost, which is fine, but it is as much as three
   hours of early fishing and it can fund the cutter by hour three. Reaching it takes the temple door (three tablets,
   `discoveries.js:452`) and dive gear, so it is not trivially early, but the market pays full price for everything
   and the bag is the only limit.
5. **Reputation is quick.** A tier 1 job gives 2 reputation, tier 2 gives 4, tier 3 gives 7 (`missions.js:96`). The ranks
   are at 12, 35 and 80 (`missions.js:43-48`) and the rare gifts at 15, 45 and 90. By my estimate (E5, about 4 to 6 jobs
   an hour at an average of 3 to 4 reputation) the player reaches "Friend of the harbour" with six active jobs and all
   three gifts at about hour 4 to 7, long before the 50 hour mark. Missed jobs cost 2, dropped ones 1 (`missions.js:475,517`).
6. **Freshness barely matters, so the livewell, ice chest and big holds have no use yet.** A fish keeps full price for
   10 real minutes and the only buyer is at the home dock, a few minutes away. The livewell (800, `shipyard.js:61`) and ice
   chest (700, `shipyard.js:64`) are items almost nobody will buy until markets differ by island and far runs exist
   (`docs/COOKING-TRADE.md` section 6).
7. **Set rewards are tiny against the late game.** The whole-sea set pays 1,000 for seeing about 250 species
   (`journal.js:448`), "Open ocean life" pays 250. At the 2,000 or more coins an hour a good player earns by hour 20
   (section 2), the reward is about 6 minutes of income. Collections are one of the four things the player chose to
   keep them playing, so the reward should be felt.
8. **Legendary fish are worth 480 to 960 coins.** They are hard to find (need an exact place, weather or moon,
   `rarity.js:84-120`), yet an open-water marlin sells for 504 (229 before the big fish were repriced) and a bigeye for 400 (`market.js` price table, species
   files). The legends sell for only about three to four times a good ordinary fish. For a legendary challenge the
   money is not the point, but nothing marks the first catch.
9. **The contest prize is small.** 150 coins plus 4 per kg (`events.js:251,1052`) is about 10 minutes of income at hour 5.
10. **The player has no real coin sinks after the one-time buys.** There is no upkeep, no repair cost, no docking fee and
    no fast travel (boats never sink for good, `docs/VISION.md`). Once the 103,000 coins of items are bought, money has
    no use. The planned buildings, outposts, repairs and a bigger fleet are the sinks, so their prices matter (section 3).
11. **Items that few players will buy as they stand.** The signal gun (350, `shipyard.js:74`) only helps in co-op. The bunk
    and stove (1,200, `shipyard.js:72`) duplicates the free hut bed (`market.js:120-125`) until the walk-in cabins arrive.
    Tackle tops out at 260 coins against 8,000 to 38,000 coin purchases, so after about hour 2 lures cost nothing
    that matters, and a pack of live squid (24 for 3, `tackle.js:53`) finds fish worth 100 to 230. That is good value,
    but it also means tackle is no longer a goal after the early game.
12. **The starting 25 coins are fine.** They buy one drink, two packs of live shrimp or a sabiki rig (25) but not the cheapest
    market upgrade (the bag, 60). That makes the first sale the first event, which is the right shape. I would not change it.
13. **Income is not measured.** `stats.earned` counts only market sales (`market.js:202`). Job pay (`missions.js:501`),
    chests (`discoveries.js:883`), contests, set rewards and salvage are not counted, so the real income cannot be read
    from the save. Section 4 asks for one ledger by source.
14. **Two small mismatches in the text.** Elowen says "if it floats or sinks, I sell it" (`town.js:47`) but the chandlery
    sells only the bait bucket and lamp oil (`town.js:746-751`). The comment at `market.js:12` says upgrades total
    about 8,700 coins, which is right for the base kit only.

---

## 2. The target progression

Design rules that drive the table (all proposals):
- Cosy first. No wall: every place is reachable from the start by anyone who dares (`docs/VISION.md`). What changes with
  hours is what is **practical**: how far you can fish before the hold is full, how rough a sea you can take, how deep you
  can stay down, how many things you can carry.
- A purchase should land about every 10 to 20 minutes in the first hours, every 1 to 2 hours by hour 20, and a big one
  every few hours after. That is the "something to save up for" the player asked for.
- The base kit at its second step (2,650 coins for all six) is the target for hour 5, the cutter or a schooner for hour 10 to 20, the flagship and a second
  boat for hour 40 to 60, and the full dream fleet (159,000 coins) for hour 100 or more.
- Coins per hour is a proposal. It should rise because the player moves to richer places and does smarter things, and
  because jobs, trade runs and outposts add up. It should not rise because a button was bought.

| | Hour 1 | Hour 5 | Hour 20 | Hour 50 | Hour 100 and on (the huge world) |
|---|---|---|---|---|---|
| What the player does | Fishes from the dock and the home reef with bait. Sells to the stall. Walks the home island. Takes the first two board jobs. Finds the hut and the first shore finds. | Sails the whole home sea. Dives the reefs, the Palm Ring lagoon and the first wrecks. Does Gullhaven jobs and tavern rumours. Starts the keeper's log and the first Tavari fragments. | Chases rare fish and events, runs courier and survey jobs, holds a home and builds the first outpost. Dives the deep sites (the Blue Hole, the temple, the trench lip). Relights the lighthouse. | Trades between outposts, fills the journal, hunts the legends, finishes the lost people's story, builds the village, sails the dream fleet. | Voyages to the far regions: the coral chain, the cold north, the delta, the deep crossing, the Fire Coast, the Pearl Banks, the drowned capital. Fleet and village grow; coins are mostly for the next boat and outpost. |
| Boat | Sloop. | Sloop, with the first boat upgrades (rod holders, a keel). Dinghy (300) if the boats are in. | Cutter (4,500), or a flats skiff (2,500) for fishing, with a second boat in the yard. Schooner in sight (15,000). | Schooner or catamaran as the daily boat, a trader or the three-master as the dream boat (30,000 to 38,000). Three or more boats owned. | A boat for each job: expedition ketch (36,000) for far voyages, junk trader (30,000) for cargo, a racing yacht for regattas. |
| Gear | Bamboo rod, pole spear, bare feet, crate, small bag. A few lures (about 100 coins). | Rod, spear and bag at level 2, fins at level 2, hold level 2. Lung training 1. Dive light. | Rod and spear at level 3 (1,200 and 1,000 are the big buys), breath training 2, all charts, sounder, copper bottom. | Everything bought: deep-sea rod, pneumatic gun, freediver lungs, air tank, wind vane, self-tailing winches. Cosmetics are the remaining sink. | New gear for the new places: cold-water suit, deeper tank and torches, better navigation, a sextant and star charts. |
| Coins per hour (target) | 250 to 500 | 800 to 1,200 | 2,000 to 3,000 | 4,000 to 6,000 | 6,000 to 10,000, with trade and outposts. |
| Total earned by then (target) | about 400 | about 3,500 | about 30,000 | about 130,000 | about 400,000 by hour 100. |
| Saving up for next | The bag (60), the first rod (120), a dive light (250). | The cutter (4,500), a chart or two, breath training, rod holders (450). | The schooner (15,000), the boathouse, an outpost, the air tank (2,400). | The three-master (32,000 to 38,000), the dream fleet, village homes. | The next far boat and the next outpost; the rare cosmetics. |
| Practical places | The home reef, the dock, the shore, the shallows to Palm Ring (2.3 km). | Gullhaven (3.7 km), Emberpeak (3.1 km), Tangle Isles (3.4 km), Lantern Cays (4.3 km), Stillwater Rock (4.7 km). A 4 to 5 km voyage is 20 to 25 minutes in the sloop (E5). | The whole home sea including Whalebone and the trench (5.7 to 6.9 km). A storm is survivable in the cutter or bigger. | All of it, at night and in weather, by the stars. | The far regions: voyages of 30 to 100 km, 2.5 to 8 hours at 3.3 m/s (E5), made bearable by autopilot, sleeping aboard, outposts and hired skippers. |
| Collections | The first dozen species, the first landmarks. | About 40 species, 5 landmarks, the first set (reef life). | Half the species, most landmarks, 3 or 4 sets, a legend or two. | Most sets, all wrecks and ruins, the lost people story ending. | The new regions' species, wrecks, discs and legends. |
| Story | The keeper's cottage and the first fragments by chance. | Seren, the first wreck pages, the lighthouse parts. | The lighthouse lit, the star disc whole, the Last Landing, Hale's temple. | The ending and the capital's door (see `docs/WRITING.md`). | Free play after the ending; the capital as a region. |

How this lines up with the numbers (written before the part tiers: the 22,400 of boat upgrades below is now the basic tier and the five good tiers that existed then; the full three tiers come to 121,200 and run on to hour 50 and past): the base kit (8,750) plus dive gear (4,350) plus all charts (1,090) is about 14,000,
which is the total earned by about hour 10 to 12 on this curve, so the kit is finished a few hours after the first
boat. The 22,400 of boat upgrades and the schooner are the hour 15 to 25 goals. The 57,500 of boats plus 7,100 of
looks and the rest of the catalogue are the 130,000 of hour 50. The remaining 159,000 of the planned fleet and the
buildings are what keeps hour 50 to 100 interesting, which is why section 3 prices them as sinks.

### Check against today's code

At the estimated rates of section 1.1, the first hour earns 250 to 500, so the first rod (120) is about 15 minutes in and
the bag (60) is within 10. Hour 5 at the reef rate of 520 to 750 an hour gives about 2,500 to 3,500 without jobs: it
matches. The curve breaks at hour 20 and later: today the best steady rates are about 900 to 1,600 an hour (open and deep
water with lures, E1 and E2, or four rod holders while sailing, E4), and jobs add to either. That already meets the
hour 20 target of 2,000 to 3,000 with jobs and leaves little room to grow by hour 50. The reason is that nothing scales: prices per fish are flat
and the boat tiers add no earning power. Section 3 adds that growth through trade, outposts and jobs rather than by
raising fish prices.

---

## 3. Proposed price and reward changes

All of this section is a **Proposal**. "Now" is from the code; "Proposed" is the suggestion; "Why" says what the change is for.
I kept the list short on purpose: ten changes to what exists, then priced additions for what is planned.

### 3.1 Changes to what exists

| # | Item | Now | Proposed | Why |
|---|---|---|---|---|
| 1 | Rod holder bite floor (`shipyard.js:388`) | 220 s minimum between bites on one line (about 16 fish an hour a line) | 420 s (about 8.5 an hour a line), and keep the rest | The comment promises a bite every four to ten minutes. With 420 s, four lines make about 500 coins an hour (E4), clearly below hand fishing and a fair reward for the 1,550 coins spent. |
| 2 | Order of buying boats (`shipyard.js:554`) | Must own the previous boat | Any boat once you can afford it | `docs/BOATS.md` section 4 says so, and the planned fleet of ten boats makes an order pointless. |
| 3 | Three-masted schooner price (`shipyard.js:41`) | 38,000 | 32,000 when it is resized to 48 ft (the `BOATS.md` price) | One flagship price; the 38,000 only fits the 17 m boat that is being replaced. |
| 4 | Look prices (`shipyard.js:102-109`) | One price per colour for all boats, paid once | Paid per boat, price times a boat factor: 1 for a dinghy, sloop or skiff, 1.5 for the cutter and smack, 2 for the schooner, catamaran and yacht, 3 for the three-master, trader and ketch | `BOATS.md` gives every boat its own paint. A ten-boat fleet then makes cosmetics a real late sink (the 7,110 look set costs about 10,000 to 20,000 on a flagship). |
| 5 | Reputation ranks (`missions.js:43-48`) | 12, 35, 80 | 40, 120, 260 | At 12 to 24 reputation an hour (E5) this puts Known face at about hour 3, Trusted hand at about hour 8 and Friend of the harbour at about hour 18, instead of hour 4 to 7 for the last. |
| 6 | Rare job rewards (`missions.js:51-55`) | lure at 15, chart at 45, sail colours at 90 | at 45, 135 and 280 | Keeps each gift just after a rank, as today, and spreads the three over the first 20 hours. |
| 7 | Set rewards (`journal.js:436-448`) | 150 to 300 for zone sets; 200 to 500 for islands, seas, moments and places; 1,000 for the whole sea | 600 to 1,200 for zone sets (reef 600, flats 600, kelp 800, wreck 800, open 1,000, deep 1,200); every sea 800, every island 1,000, rare moments 1,500, hidden places 1,200; and 5,000 for the whole sea | Each reward is meant to be about 20 to 40 minutes of income at the stage where the set is usually completed. Collections are one of the chosen goals. |
| 8 | Fishing contest prize (`events.js:251,1052`) | 150 plus 4 per kg | 500 plus 8 per kg | About half an hour of income at hour 10 to 20; a 100 kg marlin wins 1,300. |
| 9 | First catch of a legendary fish | No reward beyond the sale (480 to 960) | Keep the sale price; add a journal "Legends" set worth 3,000 once, and a trophy-wall mount when the wall exists | The challenge is the point. Raising the sale price would make a repeatable legend farmable. |
| 10 | Ember idol (`catch.js:105`) | 1,500 | 1,000 | It is the single biggest item and it pays as much as three hours of early fishing. 1,000 still feels like a treasure and keeps the cutter out of reach for the first few hours. |

I looked at and did **not** propose changing: the starting 25 coins, the base kit prices (they match the early curve in
section 2), charts (cheap on purpose: 90 to 300 for a region, and the 8 coin rumour already points at places), dive
gear, tackle prices (cheap by design; a packet of lures should not be a decision), job multipliers 1.5, 1.9 and 2.45
(jobs should beat the market), and the courier formula (about 800 an hour one way is high but the sail is the cost). Check
these again in the first measured demo.

### 3.2 Prices for the planned boats (`docs/BOATS.md`)

Rule: a boat costs about as much as the player earns in the number of hours before they would want it. Prices in the
design are kept except where the rule or a clash says otherwise. The "bought around hour" column is what the target curve
in section 2 allows; none of them is locked.

| Boat | `BOATS.md` price | Proposed | Bought around hour | Note |
|---|---|---|---|---|
| Dinghy (tender) | 300 | 300 | 1 to 3 | Cheap on purpose: it opens the canals and caves early. |
| Flats skiff | 2,500 | 2,500 | 4 to 8 | A fun specialist, not a growth step. |
| Cutter | 4,500 | 4,500 | 6 to 10 | Matches the code (`shipyard.js:35`). The first storm boat. |
| Fishing smack | 9,000 | 9,000 | 10 to 15 | Gives the passive and big-fish earnings a real home (hold and rod holders). |
| Catamaran | 14,000 | 14,000 | 15 to 22 | |
| Schooner | 15,000 | 15,000 | 15 to 22 | Matches the code (`shipyard.js:38`). |
| Racing yacht | 16,000 | 12,000 | 15 to 25 | No earning power, so it should be cheaper than the schooner: it is for regattas. |
| Junk-rigged trader | 30,000 | 30,000 | 35 to 50 | The trade boat should arrive with trade runs (the biggest hold in the fleet, `BOATS.md`). |
| Classic three-master | 32,000 | 32,000 | 40 to 55 | The flagship and dream boat (see change 3). |
| Expedition ketch | 36,000 | 36,000 | 45 to 70 | Arrives with the far voyages. |

Selling returns half the price plus half the value of fitted parts (`BOATS.md` section 4). Moving parts between boats
costs a refit fee, proposed at 5% of the parts moved, so a swap is cheap but not free.

Speed alone does not make a boat worth its price: the current spread is 9.1 to 11.8 knots, only 30% across the fleet
(`shipyard.js:32-43`), and a 16 km crossing is about 81 minutes in the sloop and 63 in the three-master (E5). The planned
boats must earn their price by what they carry and survive: hold and cargo, storm rating (`gale` 0 to 3 today,
`shipyard.js:35-41`), range (water and food stores in survival mode), crew bunks and work rooms.

### 3.3 Prices for planned buildings, outposts and services

Rule: a home or outpost step costs about 30 to 90 minutes of income at the hour it is meant to be built, and the late
steps cost more. Materials (wood, stone, rope) are a second price for the player to gather, so the coin price is the
smaller part. All are **Proposals**.

| Item | Proposed coins | Built around hour | Notes |
|---|---|---|---|
| Home: the house | 1,200 | 3 to 6 | First home step; also a free bed that saves. |
| Home: longer dock | 600 | 4 to 8 | |
| Home: smokehouse | 900 | 6 to 10 | Smoking makes fish worth more far away (`COOKING-TRADE.md` section 4). |
| Home: workshop | 1,500 | 8 to 12 | Lures, repair kits, pots. |
| Home: garden bed | 250 each, up to 6 | 5 and on | Herbs and fruit for cooking. |
| Home: boathouse and dry dock | 3,500 | 10 to 15 | Cheaper repairs, repaints and refits (`BOATS.md` section 5). |
| Home: aquarium | 1,800 | 12 to 20 | For live catches; visitors pay a few coins a day. |
| Home: lookout tower | 2,000 | 15 to 25 | |
| Home: trophy wall | 800 | 15 to 25 | Mounts the biggest fish with size, weight and date. |
| Home: settler's cottage | 1,000 each, up to 6 | 30 to 60 | A settler pays rent in goods, not coins. |
| Outpost: jetty | 500 | 12 to 25 | Dock, rest and save. |
| Outpost: hut | 700 | 12 to 25 | Sleep and save. |
| Outpost: trading stall | 900 | 15 to 30 | Sell the catch on the spot at that island's prices. |
| Outpost: storage | 600 | 15 to 30 | |
| Outpost: smokehouse | 1,200 | 20 to 40 | |
| Outpost: beacon | 1,500 | 25 to 45 | A light for night voyages. |
| Fast travel between outposts | 30 plus 25 per km | 15 and on | The Palm Ring leg of 2.3 km is 88 coins against 12 minutes of sailing, about 300 coins of mid-game income. It must cost less than the time it saves. |
| Hired skipper on a sailed route | 20 per km | 20 and on | Half the fast travel price per km, with the boat arriving a bit later. |
| Hull repair at the yard | 5 coins per point of wear, at most 200 | on damage | Light damage only; at an outpost the cost is materials. |
| Towed home after a bad grounding | 100 | rare | A small setback with no loss, as `VISION.md` says. |
| Hired hand (crew) | 150 to hire, plus a share of the catch | 15 and on | Not a wage. A wage would punish the player who goes offline. |
| Dive torches (the planned list, `ROADMAP.md`) | wide-beam 400, head lamp 600, long-throw 750, blue torch 900 | 8 to 25 | In steps from the 250 dive light (`discoveries.js:55`). |
| Cold-water suit, deeper tank | about 1,500 and 3,500 | 40 and on | Sets the "practical" for the cold north and the trench. |

New earning that goes with these (Proposal): a trade run should pay about 1,500 to 3,000 an hour in the mid game, and
more with a bigger hold, by making preserved goods sell 1.5 to 2 times far from home (`COOKING-TRADE.md` section 6).
Prices that move with the supply you sell (about 3% off per item sold, recovering over a few days) stop one stall
from being a bottomless buyer, which is today's weakness. A new fleet and village are then paid for by trade, not by
selling 120 sardines.

---

## 4. How to tune it at every demo

### Checklist

1. **Play the first hour fresh**, with the test coins off (a new game, no cheats), by a person or the scripted player.
   Record the clock when each of these happens: first sale, bag level 2 (60), first rod (120), dive light (250). Note
   any minute when the player had nothing to spend or nothing to do.
2. **Add the ledger.** Count every coin in and out by source: market sales, jobs, chests and coin finds, loot sold, salvage,
   contests, set rewards, passive lines, and spending by group. Today only market sales are counted (`market.js:202`), so
   a small `stats.income[source]` and `stats.spent[group]` is the first thing to add. Without it the numbers below cannot
   be read.
3. **Play hour 5, hour 20 and hour 50 slices** from saved games that start with the target kit, not by playing through. A
   saved game for each of the four stages (kit, boat, charts, jobs, rep) is the cheapest test.
4. **Fill in the table below** and compare with the target in section 2. A miss of more than 30% in either direction is a
   reason to change a number; a miss of less is noise.
5. **Test the exploits.** Four rod holders on the sloop in the richest water for an hour. A courier loop with the lines out.
   The temple and wreck treasure run at hour 2 with the best gear a new player could have bought. Sell 100 of the same
   fish. Write the coins an hour of each.
6. **Check the sinks.** At hour 50, is there still something the player wants to buy? If the money pile at that point is
   over 30,000 coins, the late sinks (section 3.3) are too cheap or too few.
7. **Change one group of numbers per demo**, rerun, and write what moved in this file under "History".

### Numbers to measure

| Measure | How | Target (proposal) |
|---|---|---|
| Coins per hour, by source, in each 10-minute block | The ledger | Hour 1: 250 to 500. Hour 5: 800 to 1,200. Hour 20: 2,000 to 3,000. Hour 50: 4,000 to 6,000. |
| Share of income by source at hour 5 | The ledger | Fish at most 60%, jobs at least 25%, treasure at most 15% |
| Share of income from passive lines | The ledger | At most 25% at any hour |
| Fish landed per hour of active fishing (rod, spear) | A counter on `catch` events, separate for each method | Rod 45 to 65 on the reef (E2); spear to be measured (E3) |
| Average sale value per fish, by zone | Mean of `priceOf` at sale | Within 30% of E1: reef about 11, open about 20, deep about 23 with bait |
| Minutes to first purchase of each kind | A purchase log with the game clock | Anything under 60 coins within 10 minutes; first rod within 20 |
| Minutes between purchases | The purchase log | 10 to 20 in hour 1 to 5, 60 to 120 around hour 20 |
| Times the bag or hold was full per hour | A counter on the "full" message (`state.js:91`) | Under 4 an hour at hour 1 to 5 |
| Idle minutes with nothing to buy or do | A person | None in the first 5 hours |
| Time to afford the cutter, schooner and three-master | The purchase log | About hour 8, hour 18 and hour 45 |
| Time to each reputation rank and each gift | The mission data (`missions.js:43-55`) | Known face about hour 3, Trusted about hour 8, Friend about hour 18 |
| Time to complete the first four sets | The journal sets | Reef life by hour 5 to 8; the island and sea sets by hour 20 |
| Money pile at each stage | State | Under one purchase of the next tier up, so the player is always saving |
| Sailing minutes per hour | The boat's moving time | At least 20 at hour 5, because the sea is the game |

### History

- First write-up (agent PG): the numbers above are from reading the code. Every E1 to E6 estimate is unmeasured. Nothing has been tuned yet.

---

## 5. The simulated map (Phase 6, agent econ)

### 5.1 How the simulation works

`node tests/econ/sim.mjs` (and `--zones`, `--timeline`, `--proposed`) plays a typical player in expected values, with no
randomness, so the same run prints the same numbers. `node tests/econ/econ-test.mjs` prints the hour 1, 5, 20 and 50
snapshot with today's prices and with the proposed table, and checks the proposal against the targets of section 2.

What is real (read from the code, not typed in): the market price table (`catch.js` ZONE_PRICES, LOOT_PRICES, the species
files), the bite table of every zone and lure (`fishing.js` `biteTable`, with the rarity bite weights of `rarity.js`), the
fight formula (`3 + 90 x k^1.8` seconds, `fishing.js:128`), fish weights (`sealife.js` `weightOf`), every base-kit price
(`state.js`), every boat, boat part and tier (`shipyard.js` TIERS and UPGRADES), boat speeds, hold sizes and the smack's `lineK`.

What is assumed (table `ASSUME` at the top of `sim.mjs`; each is an estimate to be measured in play):

| Assumption | Value | Why |
|---|---|---|
| Cast, nibble and hook, land | 3 s, 4 s, 3 s | E2 of the first write-up |
| Rest phases lengthen the fight | x1.4 | The fish alternates rest and run |
| Fish that get away | 15% | |
| Handling (fumbled casts, repositioning) | 62% of the pure cycle | E2 said 60 to 70% |
| A new player's skill | 50% at the start, full after 6 hours | The learning curve of the first hour |
| Share of an hour at the rod | 80% | The rest is walking and menus |
| Sailing speed | 3.3 m/s in the sloop, scaled by boat and sails | 70% of top speed |
| Distance to the dock | reef 0.3 km, flats 1.2, kelp 1.5, wreck 2.5, open 4, deep 6.2 | atlas |
| Selling | 60 s a visit, one visit per full bag and hold | |
| Jobs | 25 to 45% of play hours by rank, paying 1.5 to 2.45 times the market | `missions.js` MULT |
| Treasure from diving | 600 coins in hours 0 to 5, about 6,500 in 5 to 20, 8,500 in 20 to 50 | E6, a lower bound |
| Sets | paid once, at hours 4 to 45 | `journal.js` |
| Buying order | `buildQueue` in `sim.mjs`: bag, rod, hold, lures, spear, fins, sails, dive gear, charts, rod holders, the cutter, the schooner, the smack, the three-master, with parts between | A typical order |

The player picks the best zone they can practically reach (the open sea needs a lure or the first rod, the trench needs a boat
bigger than the sloop) and fishes it until the next purchase.

### 5.2 What a zone pays, per hour at the rod (today's prices)

Fish value is the mean over the zone's bite table at the middle of the lure's size range; seconds is the whole cycle for
one landed fish; coins an hour is at 80% of an hour with full skill and no handling loss. The figures `sim.mjs` uses are 62%
of this and ramp up over six hours, so read the table as a ceiling.

| Zone | Bait: coins a fish | Seconds | Coins/h | Metal jig: coins a fish | Seconds | Coins/h |
|---|---|---|---|---|---|---|
| Reef | 10.3 | 30 | 934 | 27.8 | 53 | 1,406 |
| Flats | 10.1 | 34 | 804 | 21.7 | 47 | 1,235 |
| Kelp | 8.1 | 31 | 705 | 23.0 | 48 | 1,285 |
| Wreck | 9.9 | 33 | 789 | 33.5 | 65 | 1,378 |
| Open | 15.9 | 45 | 948 | 52.6 | 75 | 1,889 |
| Deep | 19.4 | 48 | 1,090 | 65.6 | 79 | 2,228 |

Two things stand out. A **jig is worth two to three times a bait** on every zone, because it takes bigger fish; the first lure
purchase is the best 200 coins in the game, and tackle should stay cheap. And **the reef, flats and kelp pay within 15% of
each other on bait**, so the home sea has no obvious best spot early; the open sea and the trench pay about twice as much
with a jig, which is what pulls the player out of the home sea around hour 3 to 5.

### 5.3 The snapshot: today's prices against the proposed table

Both from the starting 25 coins, the test coins off.

| Hour | Today: coins/h | Today: earned | Proposed: coins/h | Proposed: earned | Target coins/h | Target earned |
|---|---|---|---|---|---|---|
| 1 | 448 | 420 | 448 | 420 | 250 to 500 | about 400 |
| 5 | 1,419 | 3,486 | 1,019 | 3,666 | 800 to 1,200 | about 3,500 |
| 10 | 2,593 | 13,809 | 1,761 | 11,549 | | |
| 20 | 3,102 | 42,575 | 2,840 | 36,215 | 2,000 to 3,000 | about 30,000 |
| 35 | 3,724 | 94,312 | 3,680 | 87,404 | | |
| 50 | 3,267 | 148,784 | 4,334 | 150,228 | 4,000 to 6,000 | about 130,000 |

How today's curve misses: it is **too high at hours 5 to 20** (rod holders make 630 coins an hour from hour 4 and 1,260 by
hour 20, 41% of the income) and it **stops growing after hour 20** (3,100 to 3,700 coins an hour for the rest of the game,
because fish prices are flat and the boats add speed, not money). The proposed table fixes the first with the line floor and
the second with income the planned modules must add (5.6).

The jobs column is strong in this run (555 coins an hour at hour 20, a fifth of income), so the rank table stays as it is.

Income by source, proposed run:

| Hour | Fish at the rod | Jobs (extra over selling) | Passive lines | Treasure | Trade, outposts, research (to be built) |
|---|---|---|---|---|---|
| 1 | 291 | 36 | 0 | 120 | 0 |
| 5 | 581 | 87 | 231 | 120 | 0 |
| 20 | 851 | 555 | 463 | 400 | 570 |
| 50 | 918 | 599 | 538 | 283 | 1,995 |

Fish at the rod barely moves after hour 20 (850 to 920 coins an hour): by then the player fishes the best zone with the
best gear. Every extra coin an hour after that has to come from somewhere else, which is what the trade runs, outposts and
research pay in `COOKING-TRADE.md` and the Phase 6 modules are for.

### 5.4 The map: what the player does, owns and earns

From the simulation with the proposed table. "Owns" is what the typical buying order has bought by then.

| | Hour 1 | Hour 5 | Hour 20 | Hour 50 |
|---|---|---|---|---|
| **Does** | Fishes the home reef and flats with bait, sells at the stall, takes the first board jobs, walks Driftwood Key, finds the hut. About 30 fish an hour while learning. | Fishes the open sea with a lure, 12 big fish an hour. Dives the reefs and the Palm Ring lagoon, first wreck pieces, Gullhaven jobs. First rod holders. In Survival, drinks at the hut spring and buys a meal at the stall. | Runs jobs at Known face, fishes open water and the trench from the cutter, relights the lighthouse, builds the home and the first outpost, deep dives. Sets for reef, flats, kelp and wreck are done. | Trades between outposts, hunts legends, buys the three-master (about hour 46), builds village homes, finishes the sets. Fish at the rod is under a quarter of income. |
| **Owns** | Sloop, shoulder bag (60), fibreglass rod (120), ice box (90): 3 purchases, 270 coins spent, 175 in hand. | Sloop; carbon rod, band speargun, long fins, dive bag, new canvas, ice box; two rod holders, dive light, lung training 2, three charts: 15 purchases, 3,270 spent. | Cutter (hour 9); all six base items at their best (deep-sea rod, pneumatic gun, freediving set, laminate sails, large hold, large dive bag); four rod holders, livewell, fish finder, copper bottom, deep keel, ice chest, dive platform, lanterns, air tank: 39 purchases, 30,240 spent. | Three-master (hour 46), the schooner (23) and the smack (30) before it, parts at their second and third tiers: 59 purchases, 149,840 spent. |
| **Earns** | 448 coins an hour; 420 earned | 1,019 an hour; 3,666 earned | 2,840 an hour; 36,215 earned | 4,334 an hour; 150,228 earned |
| **Saves for next** | Lures (200), the dive light (250) | Racing sails (500), the cutter (4,500) | The schooner (15,000) | Bronze bottom (12,000), the next outpost, the far-voyage boat |
| **Practical places** | Home reef, the dock, the shore, the shallows to Palm Ring | The home sea in fair weather: Gullhaven, Emberpeak, Tangle Isles | The home sea in any weather, the trench lip, Whalebone | All of it; the far regions as they arrive |

### 5.5 When each key purchase lands

| Purchase | Price | Hour (proposed) | Hour (today) | Target |
|---|---|---|---|---|
| Shoulder bag | 60 | 0.1 | 0.1 | within 10 minutes |
| Fibreglass rod | 120 | 0.4 | 0.4 | within 20 minutes |
| First lures | 200 | 1.1 | 1.1 | hour 1 |
| Dive light | 250 | 2.2 | 2.2 | hour 2 to 3 |
| Carbon rod | 400 | 3.4 | 3.4 | hour 3 to 5 |
| Two rod holders | 450 | 4.1 | 4.4 | hour 4 to 6 |
| Cutter | 4,500 | 9.1 | 8.4 | hour 6 to 11 |
| Four rod holders | 1,100 | 9.8 | 9.0 | hour 8 to 12 |
| Deep-sea rod | 1,200 | 12.3 | 11.1 | hour 10 to 15 |
| Air tank | 2,400 | 14.9 | 13.5 | hour 12 to 20 |
| Schooner | 15,000 | 22.9 | 20.9 | hour 15 to 25 |
| Fishing smack | 9,000 | 30.3 | 28.7 | hour 10 to 30 |
| Three-master | 32,000 | 45.7 | 45.0 | hour 40 to 55 |

The smack is priced for hour 10 to 15 in `BOATS.md` but arrives at hour 30 in this order, because the sim buys the schooner
first. A player who wants the work boat early (4.8 times the sloop's hold, lines that bite 30% sooner) can have it around hour
13 by waiting on the schooner. Watch which one players buy first; if the smack nearly always comes first, raise it to 11,000.

### 5.6 The proposed price table

Nothing below is applied. `catch.js`, `market.js`, `shipyard.js`, `state.js`, `missions.js`, `journal.js` and `events.js` are
shared or other agents' files; the lead decides. The same table is code (`tests/econ/proposed.mjs`, `CHANGES` and `P`) and
feeds the simulation.

**Changes to numbers that exist today**

| # | File | Now | Proposed | Why |
|---|---|---|---|---|
| 1 | `shipyard.js:593` rod holder bite clamp | 220 to 600 s | 600 to 900 s | Four lines pay 1,260 coins an hour at hour 20, 41% of income and more than the person at the rod. At ten minutes a line the comment at `shipyard.js:592` ("four to ten minutes") is true and the lines are a fifth of income. |
| 2 | `missions.js:43-48` reputation ranks | 12, 35, 80 | **Keep, unless play shows more than 6 reputation an hour** | At 12 reputation per hour of job play, with jobs taking 25 to 45% of the hours, the simulation reaches Known face at hour 4, Trusted hand at 10 and Friend of the harbour at 20, which is on the map. The first write-up estimated two to four times that rate, which would put Friend at hour 4 to 7; if a measured play agrees, use 40, 120, 260. |
| 3 | `missions.js:51-55` rare gifts | 15, 45, 90 | Keep with the ranks (45, 135, 280 if they move) | Each gift stays just after its rank. |
| 4 | `journal.js:436-448` set rewards | zone sets 150 to 300; seas 200; islands 400; moments 500; whole sea 1,000 | reef 500, flats 500, kelp 700, wreck 700, open 900, deep 1,200; seas 800; islands 1,000; moments 1,500; hidden places 1,200; whole sea 5,000 | A set should be felt: 20 to 40 minutes of income at the hour it is usually finished. |
| 5 | `events.js:251,1052` contest prize | 150 plus 4 a kg | 500 plus 8 a kg | About half an hour of income at hour 10 to 20. |
| 6 | `catch.js` `loot-idol` | 1,500 | 1,000 | One find paid three hours of early fishing. |
| 7 | New journal set "Legends" | none | 3,000 once | The first legend caught is marked. The sale price stays (480 to 960) so a legend cannot be farmed. |

**Kept (checked against the simulation and fine):** the starting 25 coins, every base-kit price, every boat price (cutter
4,500, smack 9,000, schooner 15,000, three-master 32,000), every part price, charts, tackle, the job multipliers 1.5, 1.9 and
2.45, and the 15% daily price swing.

**What the other modules must add.** The proposed run needs about **570 coins an hour from trade, outposts, research pay and
homestead goods at hour 20, and about 2,000 at hour 50** (a ramp from hour 10, `tradeRamp` in `proposed.mjs`). That is the gap
between the fish income the game has (850 to 920 an hour at the rod) and the target. If the Phase 6 modules produce less,
the late game stalls at about 2,300 coins an hour; if more, the three-master and the fleet arrive early and the prices below
must rise.

**Prices for the planned modules** (kept from section 3.3; "hours of income" is the price over the proposed coins an hour at
that hour):

| Item | Price | Built around hour | Coins an hour then | Hours of income |
|---|---|---|---|---|
| Home: house | 1,200 | 3 to 6 | 800 to 1,000 | 1.2 to 1.5 |
| Home: longer dock | 600 | 4 to 8 | 900 to 1,400 | 0.5 |
| Home: smokehouse | 900 | 6 to 10 | 1,100 to 1,700 | 0.6 |
| Home: workshop | 1,500 | 8 to 12 | 1,500 to 1,900 | 0.9 |
| Home: boathouse | 3,500 | 10 to 15 | 1,700 to 2,200 | 1.8 |
| Home: lookout tower | 2,000 | 15 to 25 | 2,200 to 2,600 | 0.8 |
| Outpost: jetty and hut | 1,200 | 12 to 25 | 2,000 to 2,600 | 0.5 |
| Outpost: trading stall | 900 | 15 to 30 | 2,200 to 3,100 | 0.4 |
| Cat, parrot (`wip/life`, `PET_PRICE`) | 40, 150 | 1 to 5 | 450 to 1,000 | 0.1 to 0.2 |
| Fast travel, a 2.3 km leg | 88 | any | | A 12 minute sail is 200 to 500 coins of income |

Each is under two hours of income when it is meant to be bought. That is deliberate: these make the world feel like home, so
they should arrive in the first 20 hours rather than be a grind.

### 5.7 Survival mode costs

The numbers are in `SURVIVAL` at the top of `modes.js` (meters 0 to 100; a game day is 20 minutes of play):

| Meter | Starts at | Falls per game day at the helm (walking, swimming) | Empty after, from the start | Restored by |
|---|---|---|---|---|
| Food | 80 | 24 (33, 42) | 3.3 days, 67 minutes | A dish (cook), or a meal at the stall: 8 coins, 40 food, 8 water |
| Water | 90 | 40 (54, 68) | 2.2 days, 44 minutes | The spring at the hut, the dock tap, the cask aboard (1 litre is 12 points) |
| Rest | 100 | 36 (44, 68; x1.25 at night) | 2.8 days, 56 minutes | Sleep in the hut or a bunk (`state.sleep()`: full) |

Low is under 30 and very low under 12. The worst meter sets the penalty: swim speed x0.92, 0.82 then 0.66; breath x0.9,
0.78, 0.6; walking x0.96, 0.9, 0.8; and the screen edge darkens. Two game hours (40 minutes of play) with any meter empty is a
black-out: the bag's fish are lost as with a shark, money, gear and the hold are safe, and you wake with food 35, water 45 and
rest 60. A cask holds 4 litres in the dinghy, 8 in the skiff, 20 in the sloop, 40 in the cutter, 60 in the smack, 80 in the
schooner and 100 in the three-master; the sloop's 20 litres last about five days of drinking, the dinghy's about one.

What it costs in coins: a meal every 1.5 game days is 8 coins per 30 minutes of play, 16 coins an hour. That is 3.5% of the
income at hour 1 (448), 1.6% at hour 5 and under 1% from hour 20: a reminder, not a tax. Water is free. The real cost of
Survival is time (a sleep each day, a stop to eat), not coins. If the cook agent wants cooked meals to be a small sink, a
tavern meal at 10 to 25 coins is right: more than the 8 coin plain meal, less than the fish that goes into it.

The `COOK_STUB` table in `modes.js` holds the suggested food value of each dish (raw fish 8, ship's biscuit 15, sea grape
salad 18, fish broth 20, smoked fish 30, grilled fish 35, coconut fish curry 55, a full meal 70). Cook calls
`window.__tw.modes.eat({ food, water, rest, name })` or `state.emit('eat', { ... })`; in Normal both do nothing.

Sleeping: `state.sleep()` (the hut bed, the market) is wrapped: rest goes to full and food and water fall at 35% of the day
rate for the hours slept. `travel.js` sleeps by calling `state.advanceTime` in hour steps while the game is paused behind its
card, as it does for the hired skipper and fast travel. `modes.js` reads a paused skip that starts between 18:00 and 06:00 as
sleep (rest +14.5 an hour, food and water at the sleeping rate) and any other paused skip as a voyage at the helm. The owner
can be exact: `window.__tw.modes.sleeping(true)` before the skip, `sleeping(false)` for a voyage that happens at night, and
`sleeping(null)` after. Recommendation to the travel agent: call it, three lines in `travel.js` `sleep()` and `skipper()`.

---

## 6. Numbers from the other Phase 6 modules

To be filled as their branches appear, fetched with
`git fetch -q https://github.com/colinduke2-byte/tidalwright.git 'refs/heads/wip/*:refs/remotes/gh/wip/*'`. Nothing in their
modules is edited from here; the right-hand column is a recommendation to the owner.

| Agent | Branch state at the last fetch | Prices and rewards found | Recommendation |
|---|---|---|---|
| life (pet, wildlife) | `wip/life` holds the pet (`pet.js`) | cat 40, parrot 150 (`PET_PRICE`) | Fine: under 0.2 hours of income. No rescue or photography rewards in the branch yet. |
| travel | `wip/travel`: `travel.js`, `outposts.js` | Outposts: jetty 500, hut 700, trading stall 900, storage 600, smokehouse 1,200, beacon 1,500, plus timber 4, stone 3, rope 5 each. Skipper 20 coins a km (at least 40). Fast travel 30 plus 25 a km (x0.75 to a beacon). Hired hand 150 and 10% of the day's earnings. | All match the table in 5.6, so no change. The hand's 10% is fair at hour 5 and grows with income: at hour 50 one hand costs about 430 coins an hour, a fair price for the work. Sleeping: see 5.7, call `modes.sleeping()`. |
| world | `wip/world`: `activities.js` (pots) | Pot 18 coins, 1 owned, up to 4; 1.6 animals a soaked day, up to 3 days and 5 animals a haul; finds in `FIND_PRICES` (coconut 3, green coconut 2). Trap animals sell for about 10 to 50 coins (lobsters 48 to 52, octopus 26, crabs 10 to 19, deep spider crab 129). | **Too strong at hour 1 (fixed, see the end of section 8).** Four pots hauled every few days make about 100 coins an hour each (a haul of up to 5 animals at about 20 coins, once an hour of play), so 18 coins of pots can nearly double the 448 coins an hour of the first hour. The module should add 10 to 20% to income (100 to 200 coins an hour at hour 5 with 4 pots). Suggested: `potPerDay` 0.8, `potDaysCap` 2, `potPrice` 60 (the first still free): about 50 coins an hour a pot, 190 for four, 19% of the income at hour 5. |
| fish | `wip/fish`: the fight model | No prices | A fight that is easier or harder moves the seconds per fish in 5.2; the simulation reads `fightK` and the `tire` formula from `fishing.js` and must be rechecked when it merges. |
| home | no branch pushed | none | Use the table in 5.6 (house 1,200 to boathouse 3,500). Keep every price in one table at the top of `home.js`. |
| cook | no branch pushed | none | Tavern dishes 10 to 25 coins; food values from `COOK_STUB` for Survival; smoked fish worth 1.5 to 2 times far from home. |
| people | no branch pushed | none | Rescue rewards 150 to 600 by tier (30 to 90 minutes of income at the hour) and a share of the catch for a hired hand, never a wage. |

---

## 7. How to keep this current

1. `node tests/econ/econ-test.mjs` prints the snapshot. Run it after any price change. It fails when the proposal leaves a
   target of section 2 by more than 5%.
2. Change a price in `tests/econ/proposed.mjs` first, read the snapshot, then ask the owner of the file to change the game.
3. When a module lands, add its purchases to `buildQueue` in `sim.mjs`, its income to `tradeRamp` or a new source, and rerun.
   Anything that moves hour 20 or 50 by more than 30% is a reason to change a number.
4. The simulation is a model. The first measured play of hour 1 (checklist item 1 of section 4) replaces the assumptions
   of 5.1 one by one; until then every figure above is an estimate.

### History (addition)

- Phase 6, agent econ: the simulation, the map at hours 1, 5, 20 and 50, the proposed table, the Survival costs.


## 8. Applied on wip/econ2 (agent econ, Phase B)

The simulation now reads the Phase 6 fight model (`fight.js`: tire seconds = (tireBase + tireK * k^tirePow) times the species' stamina; release-only species are skipped) and the real tables of home.js, cooking.js, wildlife.js, rescues.js and outposts.js. `node tests/econ/econ-test.mjs` prints the before and applied snapshots and checks the applied numbers in the source files.

| Hour | Before (old tables) coins/h, earned | Applied coins/h, earned | Target coins/h |
|---|---|---|---|
| 1 | 459, 429 | 480, 450 | 250 to 500 |
| 5 | 795, 3,103 | 887, 3,780 | 800 to 1,200 |
| 20 | 3,528, 44,318 | 2,992, 39,871 | 2,000 to 3,000 |
| 50 | 4,089, 164,457 | 3,808, 150,020 | 4,000 to 6,000 (5% tolerance) |

Key purchases land at cutter hour 9.8, schooner 25.2, three-master 44.7. The first home building (shore hut, 1,244 coins) is the longest wait in the first five hours (0.9 h). Home buildings total about 128,000 coins plus about 12,000 in materials: a second large sink beside the boats.

Applied game changes (each at the top of its file, or one line):
- shipyard.js rod-holder bite clamp bite floor 220 s to a 600 to 900 s clamp: four lines paid more than hand fishing. Lines are now 15% of income at hour 20.
- journal.js zone sets 500 to 1,200, every sea 800, every island 1,000, rare moments 1,500, hidden places 1,200, whole sea 5,000; new Legends set 3,000: a set should be worth 20 to 40 minutes of income.
- events.js contest prize 500 plus 8 per kg (was 150 plus 4): about half an hour of income at hour 10 to 20.
- catch.js ember idol 1,000 (was 1,500): one find paid three hours of early fishing.
- cooking.js: preserve.away 1.3 to 2.0 (COOKING-TRADE.md: preserved goods sell far better far away; the late-game income the map needs); dish base 14/30/55 to 18/40/70 (a cooked dish was barely worth the stop); register 20/45/140/300 to 30/70/200/400.
- wildlife.js request pay 30/50/90/150 to 50/80/140/220 (a request is a 5 to 10 minute task that paid less than fishing).
- rescues.js rewards crew 40, tow 60, pump 70, cut 60, dive 50 to 120, 200, 220, 200, 160 (a rescue is a 10 to 20 minute detour at most once in four game days).
- travel.js and outposts.js: no change; their numbers already match the proposal.

World pots, applied (`activities.js` TUNE): `potPerDay` 1.6 to 0.8, `potDaysCap` 3 to 2, `potPrice` 18 to 60 (the first pot stays free). Income from `node tests/econ/sim.mjs`, coins an hour:

| Hour | No pots | Old pots (1.6 a day, 3 day cap, 18 coins) | New pots (0.8 a day, 2 day cap, 60 coins) |
|---|---|---|---|
| 1 | 481 | 530 (+10%) | 499 (+4%) |
| 5 | 894 | 944 (+6%) | 913 (+2%) |
| 20 | 3,851 | 3,962 (+3%) | 3,893 (+1%) |
| 50 | 4,776 | 4,871 (+2%) | 4,812 (+1%) |

The pots now add 1 to 4% in the first hours and leave hour 50 well above the 4,000 floor: it is 4,812 with them and 4,776 without, so they do not push it down. The 3,808 at hour 50 in the table above was measured before later price changes by other agents; the current simulation gives 4,812. Hour 20 (3,893) is above its 2,000 to 3,000 target with or without pots; that is not caused by the pots and is left for the economy owner. Still a module guess: measure pots in real play.
