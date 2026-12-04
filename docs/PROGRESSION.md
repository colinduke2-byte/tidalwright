# Progression map and economy

Written by agent PG from the code as it stands, for the player's pick: "a progression map and economy: what a player
does, owns and earns at hour 1, 5, 20 and 50, set prices and rewards to match, tune at every demo".

How to read this page:
- A reference like `state.js:33` is a file and line in the code today. Every price, reward and rule below has one.
- A number marked **(E1)** to **(E6)** is an estimate. The method for each is in "Estimate methods" below. An estimate is
  a range to be checked with the measuring steps in section 4, never a fact.
- Anything marked **Proposal** is a suggestion for the lead and the player. Nothing in this file has been changed in the code.
- One in-game day is 20 minutes of real time (`state.js:6`), so one hour of play is three game days.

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
| Paint and looks | Hull paint 200 a colour (6 paid). Sheer stripe 120 (5). Bottom paint 120 (3). Boot top 120 (5). Topsides finish (varnished wood) 800 (3). Sail cloth 600 (2). Sail colour 300 (6). Sail pattern 250 (3). Rope 150 (5). Figurehead 600 (3). Ensign 100 (6). Paid once per colour or cloth for the whole fleet, not per boat. | `shipyard.js` `LOOKS` | 12,060 |
| Tackle, bought once | 17 lures from 25 (sabiki) to 260 (skirt), plus the 180 teaser. | `tackle.js:97-205` | 1,475 |
| Tackle, bought in packs | Live baits 10 to 24 a pack of 3 to 8, cut baits 8 to 9, soft plastics 20 to 30 a pack, fly 50 for 2, chum 20. | `tackle.js:48-205` | small, recurring |
| Charts | Mangrove 90, volcano 120, wrecks 130, cliffs 140, cays 150, kelp 160, trench 300. | `charts.js:13-19` | 1,090 |
| Small town items | Bait bucket 40 (`town.js:33`), lamp oil 45 (`lighthouse.js:567`), a drink for Old Tam's rumour 8 a day (`town.js:33`), lift bag 150 (`wrecks.js:72`). | as listed | small |

What the planned content adds, from `docs/BOATS.md`: the ten boats listed there total **159,300 coins** (300, 2,500,
4,500, 9,000, 14,000, 16,000, 15,000, 32,000, 30,000, 36,000). The fleet alone is 1.5 times the whole catalogue above.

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
   `rarity.js:84-120`), yet an open-water marlin sells for 229 and a bigeye for 400 (`market.js` price table, species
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
