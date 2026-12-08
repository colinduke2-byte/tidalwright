# Phase 7 traders: ships, captains, jobs and island markets (draft, ChatGPT)

Supplied by the player from ChatGPT, checked by the lead against docs/WRITING.md (sections 2, 3 and 6) and the game's
data. Not in the game yet. For ROADMAP.md Phase 7: "the trading sails become real traders" with hails, trade and jobs,
and prices that differ by island.

Lead's edits:
- Captain Inés Vidal is renamed Lucía Vidal: the contest rivals (events.js) already have an Ines Calder.
- Samuel's fishing tip names snapper, not bream (the game has no bream).

Notes for the build:
- Ship kinds: the brigantine Exe needs a square rig, which the ship builder does not have yet. Build her as a
  schooner until it does, or keep her for the brigantine candidate in docs/BOATS.md section 1b.
- Goods that are not in the game yet: sailcloth, hooks, iron tools, hinges and nails, glazed jars, palm matting, coir
  cord, coffee, limes, ginger, mangrove honey, cane baskets, hardwood poles, dressed stone, fired tiles, sawn timber,
  ash oar blanks, dried kelp, dried sprats, flat wick, lamp glass. Lamp oil, salt, ice, smoked and dried fish, coconuts
  and net twine have something close today (market.js, cooking.js, home.js materials). Map them onto home.js materials
  where they fit (timber, stone, rope) so trade feeds building.
- Places and people it names that exist: Elowen (chandler), Piran (shipwright), the Gull and Anchor, the keeper at the
  Lantern Cays (Ada Marrow), a ferry (Bram and Nell, the ferry hand; Pell the ferryman), the Driftwood Key smokehouse
  and jetty. New ones it assumes: a sail loft and smithy at Gullhaven, salt pans at the Lantern Cays, a quarry, kilns
  and a potter at Stillwater Rock, a sawyard at Whalebone. Each is a small dressing job on its island.
- The game's trading sails already have names (town.js): Morning Star, Kestrel (to become Skylark, WRITING.md 3.2),
  Patience, Three Sisters, Wanderer and Grey Lady. Three Sisters and Skylark match this draft. Give the other four of
  these names to four of the draft's ships, or keep both sets and have twelve traders.
- Job rewards run from 420 to 1,780 coins. Check them against docs/PROGRESSION.md before building.

## 1. Trading ships

**1.1 The schooner Skylark**
- Home: Gullhaven.
- Captain: Tressa. She speaks briskly and checks a bale's seams before she asks what's in it.
- Route: Gullhaven, Driftwood Key, Lantern Cays, Gullhaven.
- Trade: she carries sailcloth, hooks and lamp oil, and buys smoked mullet and dried fish.
- Alongside: she has a cream stripe above the waterline and flat bales lashed under grey canvas.

**1.2 The lugger Good Measure**
- Home: Driftwood Key.
- Captain: Samuel Mensah. He lets you finish counting before he names his price.
- Route: Driftwood Key, Whalebone, Gullhaven, Driftwood Key.
- Trade: she carries smoked mullet and dried fish, and buys curing salt, ice and net twine.
- Alongside: she smells of smoke, and her fish boxes are stacked with the handles facing out.

**1.3 The sloop Grey Rain**
- Home: Palm Ring.
- Captain: Lucía Vidal. She speaks softly and measures time by what the tide has covered.
- Route: Palm Ring, Stillwater Rock, Gullhaven, Palm Ring.
- Trade: she carries coconuts, plaited palm matting and coir cord, and buys glazed jars and iron tools.
- Alongside: she has a shallow cargo hatch covered with a clean palm mat.

**1.4 The ketch St Anne**
- Home: Emberpeak.
- Captain: Bess Hart. She likes plain figures and will show you the bruised side of a piece of fruit.
- Route: Emberpeak, Gullhaven, Lantern Cays, Emberpeak.
- Trade: she carries coffee, limes and ginger, and buys salt, sailcloth and iron tools.
- Alongside: she has lime baskets wedged under her aft bench, with a folded cloth between each basket and the boards.

**1.5 The junk-rigged trader Ebb Tern**
- Home: Tangle Isles.
- Captain: Rafael Soto. He tells you where his boat touched bottom before he tells you where she floated.
- Route: Tangle Isles, Palm Ring, Driftwood Key, Tangle Isles.
- Trade: she carries cane baskets, hardwood poles and mangrove honey, and buys salt, oil and iron fittings.
- Alongside: she has spare sail battens tied flat under her rail.

**1.6 The cutter White Squall**
- Home: Lantern Cays.
- Captain: Awa Diop. She speaks in short lines and keeps her oil account separate from the rest of her cargo.
- Route: Lantern Cays, Stillwater Rock, Gullhaven, Lantern Cays.
- Trade: she carries coarse salt and dried sprats, and buys lamp oil, flat wick and clear lamp glass.
- Alongside: she has salt whitening the seams of her hatch cover.

**1.7 The brigantine Exe**
- Home: Stillwater Rock.
- Captain: Nora Finch. She leaves a pause after each instruction so you have time to do it.
- Route: Stillwater Rock, Whalebone, Emberpeak, Stillwater Rock.
- Trade: she carries dressed stone, glazed jars and fired tiles, and buys sound timber, coffee and smoked fish.
- Alongside: she sits low, with straw showing between the jars in her deck rack.

**1.8 The lugger Three Sisters**
- Home: Whalebone.
- Captain: Femi Adebayo. He looks at the sky before he gives you a delivery day.
- Route: Whalebone, Driftwood Key, Gullhaven, Whalebone.
- Trade: she carries sawn timber, ash oar blanks and dried kelp, and buys sailcloth, iron fastenings and lamp oil.
- Alongside: she has pale oar blanks over her stern, each end wrapped in sacking.

## 2. Captain hails

**Tressa**
- Greeting: "Come up on the lee side. The deck cleat there is clear."
- Trade: "Buy sailcloth in Gullhaven before the loft starts cutting for the next fit-out."
- Parting: "Take smoked mullet to the cays. The keeper's been asking after it."

**Samuel**
- Greeting: "Keep your bow into the swell until I have your line."
- Trade: "Driftwood Key has smoked fish to spare. Bring salt if you want a good exchange."
- Parting: "Snapper are feeding over the sand beside Whalebone's kelp on the flood."

**Lucía**
- Greeting: "Come alongside from the lagoon side. There's coral under the other rail."
- Trade: "Palm Ring has coconuts to spare. The potter at Stillwater Rock will take the sound ones."
- Parting: "Wait for the flood if you're leaving the lagoon. The pale bar is still showing."

**Bess**
- Greeting: "Bring a basket if you're buying limes. The loose ones will roll straight through your scuppers."
- Trade: "Emberpeak's coffee is plentiful this week. Gullhaven will take dry sacks."
- Parting: "Shorten sail before you round Emberpeak. The gusts are coming off the slope."

**Rafael**
- Greeting: "Follow my wake through the bend. There's a branch just under the outside bank."
- Trade: "Iron hinges sell well in the Tangle Isles. The damp has finished off a good many."
- Parting: "Fish the mouth of the channel on the ebb. The small fish come out with the brown water."

**Awa**
- Greeting: "Stay outside my stern until the sand goes dark. There's a bar between us."
- Trade: "Lamp oil gets a better price at the cays than at Gullhaven this week."
- Parting: "Leave the cays on the flood if you need water over the inside bar."

**Nora**
- Greeting: "Keep your fender level with my rail. The stone has brought her low."
- Trade: "Glazed jars are cheap at Stillwater Rock. Take lidded ones to Palm Ring."
- Parting: "Use the inner berth at Whalebone. The outer steps take the wash on this tide."

**Femi**
- Greeting: "Come to my bow. The oar blanks hang past the stern."
- Trade: "Ash is cheap at Whalebone after a fresh cutting. Gullhaven pays well for straight blanks."
- Parting: "If Whalebone's west point goes grey, get your wet coat out before you cross."

## 3. Ship jobs

**Skylark**
- Deliver 30 metres of sailcloth to Driftwood Key before the sailmaker cuts the ferry's new sail. Reward: 720 coins.
- Collect the lamp oil from Elowen and deliver it to the Lantern Cays light before dusk. Reward: 580 coins.

**Good Measure**
- Bring 40 kg of coarse salt from the Lantern Cays to the Driftwood Key smokehouse before the next catch comes in. Reward: 840 coins.
- Take 25 kg of smoked mullet from Driftwood Key to the Gull and Anchor before the evening meal. Reward: 640 coins.

**Grey Rain**
- Carry the palm matting from Palm Ring to Stillwater Rock under a dry cover for the potter's packing bench. Reward: 480 coins.
- Bring six glazed water jars from Stillwater Rock to Palm Ring to replace the ones broken at the landing. Reward: 660 coins.

**St Anne**
- Deliver 60 kg of dry coffee from Emberpeak to the Gullhaven market before the stalls close. Reward: 1,280 coins.
- Bring 40 kg of curing salt from the Lantern Cays to Emberpeak before the fish are split for drying. Reward: 920 coins.

**Ebb Tern**
- Carry the cane baskets from the Tangle Isles to Palm Ring before the coconut boats unload. Reward: 420 coins.
- Bring Gullhaven hinges and nails to the Tangle Isles for the store shutters before the next spring tide. Reward: 970 coins.

**White Squall**
- Take 50 kg of coarse salt to Stillwater Rock for the fish curer before the next landing of sprats. Reward: 880 coins.
- Deliver a fitted lamp pane and flat wick from Gullhaven to the Lantern Cays light before the evening watch. Reward: 760 coins.

**Exe**
- Carry 180 kg of dressed stone from Stillwater Rock to Emberpeak for the damaged landing step on the next flood. Reward: 1,780 coins.
- Bring sound planks from Whalebone to Stillwater Rock to replace the cracked shelves in the pottery store. Reward: 1,140 coins.

**Three Sisters**
- Deliver six straight ash blanks from Whalebone to Piran in Gullhaven before he fits out the ferry. Reward: 960 coins.
- Bring the sawn boards from Whalebone to Driftwood Key for the wet end of the jetty. Reward: 1,320 coins.

## 4. Barter lines

- **Tressa:** accepts with "I'll take the smoked mullet for the sailcloth." Declines with "That twine is too fine for the net I'm fitting."
- **Samuel:** accepts with "That sack of dry salt will do for the box of smoked fish." Declines with "Your salt has taken water. I'd pay for the sack and carry half of it home wet."
- **Lucía:** accepts with "The jar holds water. You can have the matting." Declines with "That pot has a crack under the lip. It'll leak when we lash it down."
- **Bess:** accepts with "I'll take the sound sailcloth for the coffee." Declines with "I've ginger under both benches already."
- **Rafael:** accepts with "Those hinges will fit the store shutters. Take the baskets." Declines with "I need straight nails. Those will split the wood when I drive them."
- **Awa:** accepts with "That wick fits the lamp. Take a sack of salt." Declines with "I can see water at the bottom of that oil flask."
- **Nora:** accepts with "Those planks will hold the shelves. You can take the glazed jars." Declines with "The timber's twisted. I'd lose too much of it to the plane."
- **Femi:** accepts with "I'll take the iron fastenings for the ash blanks." Declines with "That canvas has gone thin at the fold. It won't last on a working sail."

## 5. Island markets

| Island | Cheap | Pays well for | Why |
|---|---|---|---|
| Driftwood Key | Smoked mullet, dried reef fish, small fresh catch | Curing salt, ice, net twine | The village lands more fish than it can eat fresh, and keeping the surplus takes salt, ice and sound nets. |
| Gullhaven | Sailcloth, iron tools, hooks | Coffee, straight oar blanks, lamp glass | The loft and smithy keep the shelves stocked, while the quay shops depend on arrivals for coffee, glass and sound ash. |
| Palm Ring | Coconuts, coir cord, palm matting | Glazed water jars, iron tools, lamp oil | The palms supply fruit and fibre, and the low cays have little room for kilns or smithies. |
| Emberpeak | Coffee, limes, ginger | Curing salt, heavy sailcloth, iron tools | The sheltered volcanic slopes grow good crops, but exposed landings wear out cloth and gear and leave little flat ground for salt pans. |
| Tangle Isles | Cane baskets, hardwood poles, mangrove honey | Iron hinges, lamp oil, coarse salt | The channels provide cane and timber, while wet weather eats through hinges and makes it hard to dry salt. |
| Lantern Cays | Coarse salt, dried sprats | Lamp oil, flat wick, clear lamp glass | Shallow pans dry quickly in the sun, and the light needs a steady supply of oil and sound glass. |
| Stillwater Rock | Dressed stone, glazed jars, fired tiles | Sound timber, smoked fish, coffee | The quarry and kilns keep cargo moving, but the bare rock has little land for trees or crops. |
| Whalebone | Sawn timber, ash oar blanks, dried kelp | Sailcloth, iron fastenings, lamp oil | The sawyard and sheltered drying racks turn out steady cargo, while the boats and sheds use up supplies brought from Gullhaven. |

## 6. Trader rumours

1. "The Lantern Cays pans are dry right across. Salt should come down once the sacks reach Gullhaven."
2. "The schooner Skylark was due in Gullhaven on the flood. Look for her in the lee of Driftwood Key if the wind held her there."
3. "There are mackerel outside Palm Ring's pass. The terns have been dropping into the same strip of water since dawn."
4. "A bank of rain is building beyond Emberpeak. I'd take the inside landing while it's clear."
5. "Driftwood Key is down to the twine on the mender's bench. Take a sound coil if you're going that way."
6. "Stillwater Rock has jars stacked under the kiln roof. The potter says she'll take less for them when the next firing cools."
7. "The ash came down from the sawyard at Whalebone this morning. Buy the straight blanks before the Gullhaven boats get there."
8. "Fresh water's running out of the Tangle Isles. Fish the clear edge of it on the ebb."
9. "A heavy sea broke a pane at the Lantern Cays light. The keeper has the spare in and wants another on the shelf."
10. "The first coffee sacks are ashore at Gullhaven. The stall keeper says another boat is bringing more before the week's out."

## 7. Traders after dark

1. A hooded oil lamp lights the schooner Skylark's stern rail while her crew draw a damp canvas cover over the bales.
2. The lugger Good Measure shows an amber light over her fish boxes while a deckhand scrapes salt off the hatch cover.
3. On the sloop Grey Rain, a low lantern shines through the palm matting while her crew ease a creaking jar rack away from the rail.
4. The ketch St Anne has a warm square of light at her hatch while someone below spoons supper into tin bowls.
5. An oil lantern throws bars of light across the junk-rigged trader Ebb Tern's deck while her watch taps a loose batten back into place.
6. The cutter White Squall shows a narrow light astern while her crew pass wick tins below, their lids rattling as she rolls.
