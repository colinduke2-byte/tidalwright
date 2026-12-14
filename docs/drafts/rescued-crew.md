# Rescued characters (12), corrected

Checked against the code in this clone, docs/drafts/NAMES.md and docs/WRITING.md. The rescue system is not built: it is planned
(docs/ROADMAP.md "Rescues (player's ask)": ships in trouble with people to rescue, who join the crew and "come to live on
your island, becoming the villagers"; docs/VISION.md "People"; docs/BOATS.md section 1c "Hired hands, including people you rescue,
sail with you: they trim the sails, keep lookout and take the helm"). Nothing below exists in code. Where a fact is not in the
code, this page says so.

## What the game has for these characters

Crew roles that exist as stations (`crew.js:1-40`): helm, sails, lookout ("look", the bow station on the cutter and bigger
boats) and rod ("rod", the stern rail with a rod out). So the roles Helm, Sails, Lookout and Fishing can be used as drafted.
"Cooking" and "Repairs" have no station: cooking is planned (the galley stove and deck grill are fitted but cold,
`galley.js:44-46`) and repair is the shipwright's job today (`shipyard.js:858-861`). Mark both as new roles.

Driftwood Key today has a dock, a hut, a market stall and a campfire (`world.js:269-333`). The Driftwood Key jobs below are
planned villagers ("Settlers who move in, take jobs and need homes", ROADMAP.md:193). Smokehouse, workshop, boat shed and
gardens are listed there too, so Smoker, Cooper and Boatbuilder have a workplace to be planned; Sailmaker, Basket maker,
Ferry skipper, Baker, Bait seller, Ropemaker, Lamp keeper, Landing keeper and Net mender are not in any list yet.

## The characters

Names changed where they clashed or came too close (see the table at the end). Dialogue: contractions are expanded, because every
townsperson line in `town.js:46-58` is written without them.

### 1. Hedra, 24 (was Merryn)
- Rescue: A squall drove the Sprat onto the rocks off Whalebone's bluff.
- Aboard: Sails. She trims well in light wind and leaves too much sail up when it freshens.
- Driftwood Key job: Sailmaker.
- Backstory: Hedra learnt to sew on the floor of a net loft in Gullhaven. She still puts three red stitches in each corner so she can pick out her own work from the quay.
- On rescue: "Pass me the rope. I can still grip."
- At work: "There is wind enough if we let the sheet out."
- On the island: "Leave the sail here. I will mark the tear while it is dry."
- Request: Bring her a skein of red wool from the chandlery.

### 2. Agnes, 57 (was Nessa)
- Rescue: The Tern lost her anchor in a squall and drifted into the Tangle Isles canals.
- Aboard: Lookout. She reads shoals by the colour of the water and struggles to judge distance after dark.
- Driftwood Key job: Basket maker.
- Backstory: Agnes used to ferry the cottage children from the harbour to the school on the hill. She kept a basket of dry socks under their bench.
- On rescue: "Mind the branch over your head."
- At work: "That pale streak is sand. Keep it to port."
- On the island: "Pick a basket up by the rim until I have fitted its handle."
- Request: Pick up six long, straight driftwood sticks from the tideline at the Tangle Isles.

### 3. Bram, 38
- Rescue: The rudder pintle sheared on the Alder, leaving her adrift off Emberpeak.
- Aboard: Helm. He holds a steady course in a following sea and takes corners too close under sail.
- Driftwood Key job: Ferry skipper.
- Backstory: Bram used to bring the flour boat into Gullhaven under sail. He could lay her alongside the quay with the sacks still stacked. He mentions this whenever the wind is right for doing it again.
- On rescue: "Take us both in tow if you can. She is still sound."
- At work: "You can set your mug down. I will hold her here."
- On the island: "I leave on the flood. I will have you there dry."
- Request: Fetch the brass ferry bell he left with Piran at the slip.

### 4. Maud, 33 (was Ruth)
- Rescue: The Little Linnet flooded through her open hatch in a storm and sank off Kestrel Light.
- Aboard: Cooking. She can make supper on a rolling boat and puts too much salt in the broth.
- Driftwood Key job: Baker.
- Backstory: Maud worked the ovens at a mill town across the sea. She took a berth aboard the Little Linnet because the skipper agreed to carry her old bread tins.
- On rescue: "There is one more of us on the hatch cover."
- At work: "Put a wet cloth under your bowl. It will stay there."
- On the island: "The flat loaves are ready. Give the big ones a little longer."
- Request: Bring her a smooth, flat stone to weigh down the oven door.

### 5. Ansel, 19
- Rescue: The Dunlin (was the Eel) grounded on a falling tide and rolled onto her side in the Tangle Isles canals.
- Aboard: Fishing. He can work a handline among roots and cuts his bait too large for small hooks.
- Driftwood Key job: Bait seller.
- Backstory: Ansel learnt to fish from the bank behind his mother's house. He likes to keep the shore in sight because deep water makes his hands shake.
- On rescue: "Could you bring the boat a little closer?"
- At work: "I will fish this side. I can see the bottom here."
- On the island: "I have put the small shrimp aside for your little hooks."
- Request: Spear him a striped mullet on the Tangle Isles flats, so he can try salting strips of it for bait.

### 6. Cadan, 66
- Rescue: The Flint struck a rock off Whalebone's bluff and filled faster than her pump could clear her.
- Aboard: Repairs. He can fit a patch over a split plank and has trouble threading a needle in poor light.
- Driftwood Key job: Boatbuilder.
- Backstory: Cadan swept the floor of the Gullhaven net loft before he learnt to build boats. He taught Hedra to wax her thread on a scrap of sailcloth.
- On rescue: "My leg will take my weight if you give me your arm."
- At work: "Hold the lamp lower. I need to see the edge of the split."
- On the island: "Bring the boat up while there is water under her."
- Request: Bring him a straight length of sound driftwood, long enough for a tiller.

### 7. Hester, 46 (was Elsie)
- Rescue: The Petrel lost her mast in a squall and drifted clear of Kestrel Light.
- Aboard: Sails. She can reef a wet sail in a hurry and pulls knots tighter than she needs to.
- Driftwood Key job: Ropemaker.
- Backstory: Hester grew up beside a ropewalk on the mainland. She used to help her father turn the ropewalk wheel before breakfast.
- On rescue: "Cut that loose line before it catches your rudder."
- At work: "Ease it a hand's width. I can get the reef in now."
- On the island: "Let the new line dry loose before you coil it."
- Request: Find her a palm-sized piece of hardwood for a rope gauge (a Driftwood knot from the beach will do).

### 8. Iwan, 29
- Rescue: Fog hid White Horses until the Curlew (was the Knot) was already in the breakers.
- Aboard: Lookout. He can pick out a bell through fog and waits a little too long to call a doubtful sighting.
- Driftwood Key job: Lamp keeper.
- Backstory: As a boy Iwan helped Old Ada clean the lamp glass at the Lantern Cays light. She made him walk down to the jetty each evening to see how far the light carried.
- On rescue: "I heard your oars before I saw you."
- At work: "That is the Mareth bell off the bow. Give it a moment."
- On the island: "I have turned the landing lamp towards the channel."
- Request: Fetch him a spare lamp wick from the chandlery.

### 9. Nell, 52
- Rescue: The Brindle broke a steering oar and went broadside onto the home reef off Driftwood Key.
- Aboard: Helm. She can back a boat into a narrow berth and sometimes forgets to tell the crew when she is about to turn.
- Driftwood Key job: Landing keeper.
- Backstory: Nell spent twenty years rowing passengers across a tidal river. She still counts the people aboard by touching a finger to the rail for each one.
- On rescue: "I can step across when the boats come level."
- At work: "Keep the stern line in your hand. I will bring us round."
- On the island: "Use the lower ring at this tide. The upper one will chafe your line."
- Request: Find a flat piece of slate from the fallen roof of the keeper's cottage on Lantern Cays, for her to chalk the tide times on.

### 10. Tilda, 41 (was Mina)
- Rescue: The Sedge dragged her mooring in a storm and lodged against a fallen trunk in the Tangle Isles canals.
- Aboard: Cooking. She makes a good fish stew from small fish and cuts her potatoes too thick.
- Driftwood Key job: Fish smoker.
- Backstory: Tilda and her sister used to smoke fish behind a shop in Gullhaven. On wet days they strung the racks under the kitchen window to keep them dry.
- On rescue: "Let me put the knife down first."
- At work: "Leave the little fish with me. They will do for supper."
- On the island: "The fish on the top rack can come down now."
- Request: Catch her two mackerel of much the same size for her first batch.

### 11. Peter, 62
- Rescue: A wave stove in the stern boards of the Darter, and she sank off Whalebone.
- Aboard: Fishing. He knows where to set a line for sheepshead and takes a while to untangle fine line with cold fingers.
- Driftwood Key job: Net mender.
- Backstory: Peter used to fish from the end of the Gullhaven quay. He kept a folded sack under him because the stone was hard on his knees.
- On rescue: "Across the shoulders, please. I cannot feel my fingers."
- At work: "Lower the line till you feel the lead touch bottom."
- On the island: "Spread the net on the sand. I will find the torn mesh."
- Request: Bring him three cork floats of the same size for a short net (the beach finds called Cork net float will do).

### 12. Rosa, 35
- Rescue: The Sandpiper split a seam on the lava rocks off Emberpeak and settled in the shallows.
- Aboard: Repairs. She clears a fouled pump quickly and often has to go back for the tool she has just put down.
- Driftwood Key job: Cooper.
- Backstory: Rosa learnt to make barrels in a port where drinking water came by boat. Her first barrel leaked into the yard until she drove the bottom hoop a little further down.
- On rescue: "I am on the rocks. Put your bow where the water is clear."
- At work: "Try the pump now. There was a fish scale under the flap."
- On the island: "Fill that barrel halfway first. The staves need time to swell."
- Request: Bring her a strip of copper wide enough to patch her rain barrel.

## Checks

### Names

| Draft | Result | Why |
|---|---|---|
| Merryn | Hedra | Too close to Morwenna and Mara (WRITING.md 3.2 rule 12). |
| Nessa | Agnes | Near-twin of Senara (a campfire teller) and of Nell. |
| Ruth | Maud | Ruth is the woman Sam writes to in the seaplane letter (`wrecks.js:95`). |
| Elsie | Hester | Near-twin of Elowen. |
| Mina | Tilda | Near-twin of Morwenna and Meraud. |
| Bram, Ansel, Cadan, Iwan, Nell, Peter, Rosa | kept | Not used in code or docs and no near-twin among the campfire tellers (Jago, Loveday, Lowen, Tressa, Pasco, Kerensa, Tamsyn, Senara, Meraud, Wenna, Steren, Gwenno). Peter and Rosa are not Cornish: the crew come from "the mainland", "a mill town across the sea" and "a port", so WRITING.md rule 11 (plain English or Spanish names for travellers) allows them. |

Boat names (all the rescue boats): Sprat, Tern, Alder, Little Linnet, Flint, Petrel, Brindle, Sedge, Darter, Sandpiper kept.
"Eel" became Dunlin (it sat next to the mangrove channel Eel Cut, `islands/mangrove.js:31`). "Knot" became Curlew (the turning knot is the
Tavari mystery, STORY-RUINS.md). None clashes with a boat type, wreck or ship in NAMES.md. Tern, Petrel and Sandpiper are
also bird names in the game (`birds.js:54,72`, `island-life.js:311`): fine for a boat, as Kittiwake is. Little Linnet shares
"Little" with the Tavari toy boat Little Tide.

### Places

| Draft | Real? | What the code has |
|---|---|---|
| Whalebone's outer reef | No | Whalebone has a bluff with rocks off it (`islands/whalebone.js:51`) and no reef zone (`atlas.js:33-40`). Now "the rocks off Whalebone's bluff". |
| Emberpeak's black ledge | No | Emberpeak has a lava-rock coast, Ember beach and a Black sand cove (`islands/volcano.js:2,166`). Now "the lava rocks off Emberpeak". |
| The reef below Kestrel Light | No | Kestrel Light stands on a sandbank, 7 m down at its base (`landmarks.js:336`). The breaking reef is White Horses (`landmarks.js:70`, a reef that breaks the surface). Iwan now hits that. |
| Mangrove canals | Yes | Heron Run, Eel Cut, Firefly Reach (`islands/mangrove.js:19-32`). Rowed, not sailed. "A fallen trunk" is not built. |
| Home reef off Driftwood Key | Yes | `atlas.js:20` (reef-home r 420). |
| The Gullhaven sail loft | No | Gullhaven has two net lofts (`town.js:179-180`), no sail loft. Now "a net loft". The sailmaker in `missions.js:57` is unnamed and has no building. |
| The Gullhaven smith | No | No smith exists. The ferry bell goes to Piran, who works at the slip. |
| The Gullhaven quay and steps | Quay yes, steps unknown | One quay with a root and an end (`town.js:219`). Steps below it are not in the code; Peter now sits at the end of the quay. |
| The school on the hill | Named only | `missions.js:72,84`. No building. |
| The mainland, a mill town, a port, a tidal river | Told, not built | The word "mainland" is in `lighthouse.js:62`. |
| Driftwood Key lower and upper rings | Not built | The home dock has bollards (`world.js:644`); mooring rings at two heights for the tide do not exist (`tides.js` has a tide). Needs building. |

### Species and items

- Sheepshead is in the game (flats and wreck, common, `species/batch4.js:398`). Bream is not. Striped mullet is flats only and
  spear only (`species/batch4.js:332-335`: rod false), so the request says "spear". Atlantic mackerel is kelp only since Phase 9 (was open water and kelp), common
  (`species/batch2.js:137`). Shrimp: Giant tiger prawn (`species/batch3.js:179`) and the bait pack "Live shrimp" (`tackle.js:57`) both exist.
- Existing links: Ada Marrow (`lighthouse.js:61`) kept the Lantern Cays light for thirty years, so Iwan helping her as a boy is
  new lore, not a contradiction; the keeper of Kestrel Light has no name and no children in the code (`landmarks.js:51`), so
  Nessa ferrying "the Kestrel Light keeper's children" could not stand; Agnes now ferries the cottage children to the school on
  the hill. Iwan's uncle as the keeper also could not stand, for the same reason. The Mareth bell buoy rings and you hear it before you see it
  (`landmarks.js:64`), which suits a lookout picking out a bell in fog.
- Gullhaven roles used: Piran (the shipwright) holds the bell; the chandlery (Elowen) would sell wool and wicks.
  Elowen sells only a bait bucket and lamp oil today (`town.js:746-751`).
- Jory is Gullhaven's net mender (`town.js:50`). Peter as the Driftwood Key net mender is a second one: fine as two towns, but they should not
  share lines. Hedra's three red stitches and Cadan's thread-waxing both happen in a net loft where Jory works; neither names him.
- "Mrs Penhale's smokery" (`missions.js:66`) is a smokery in Gullhaven. Tilda's sister smoking fish "behind a shop" could be Mrs Penhale; the
  draft does not say, and this page does not decide it.
- The roles Cooking and Repairs have no station (above). Bram's Helm, Hedra's and Hester's Sails, Agnes's and Iwan's Lookout
  and Ansel's and Peter's Fishing have a station each.

### New items needed, with a fair price and a reward

Reward rule: pay at least 30 coins, and 1.5 times the market value of what is asked, rounded to 5; a trip beyond the home sea adds
to it. This follows `missions.js:97` (reward 1.5 times the market value of the same catch at tier 1) and the 15 coin floor of
`missions.js:378`. Compare: a tier 1 count job pays 80 to 200 (docs/PROGRESSION.md 1.1), a courier leg to the Lantern Cays 258
(`missions.js:232`: 50 + 4.31 km x 42 x 1.15). A favour for a new neighbour is meant to pay less than a job.

| For | Item | Exists? | Where from | Fair price | Reward |
|---|---|---|---|---|---|
| Hedra | Red wool (a skein) | No | chandlery shelf (Elowen) | 10 | 30 |
| Agnes | Straight driftwood stick, six | No (driftwood is scenery, `shore.js:730`) | beach wrack at the Tangle Isles | 2 each | 30 |
| Bram | Brass ferry bell | No (the Ship's bell, 380, is a wreck item and too heavy: `wrecks.js:46`) | Piran at the slip | 35 | 55 |
| Maud | Flat stone | No | beach | 1 | 30 |
| Ansel | Striped mullet, speared | Yes | Tangle Isles flats | about 6 | 30 |
| Cadan | Tiller blank (sound driftwood) | No | beach wrack | 15 | 30 |
| Hester | Hardwood block (Driftwood knot, find 3) | Planned in this batch's neighbour draft | beach | 3 | 30 |
| Iwan | Lamp wick | No | chandlery shelf | 6 | 30 |
| Nell | Slate | No (slate exists as scenery on the keeper's cottage floor, `islands-extra/keeper.js:7`) | Lantern Cays, 4.3 km | 2 | 60 |
| Tilda | Atlantic mackerel, two of one size | Yes | kelp only (Phase 9) | 6 each | 30 |
| Peter | Cork net float, three (find 25) | Planned in the beachcombing draft | beach | 4 each | 30 |
| Rosa | Copper strip | No (Copper sheathing, 1,500, is a whole-hull upgrade, `shipyard.js:75`) | Piran's offcuts | 25 | 50 |

### Dialogue against WRITING.md

- Every line is one or two plain sentences, first person, no exclamation marks, no magic. All contractions are expanded.
- Dry touch: one per person at most. Kept: "He mentions this whenever the wind is right" (Bram), "often has to go back for the tool
  she has just put down" (Rosa), "cuts her potatoes too thick" (Tilda).
- "You" is the player. No "traveller" or "stranger".
- Weaknesses are colour only: no game rule exists yet for them.

### Unsure

- Whether rescued crew are a feature of the first release: rescue is only planned.
- Whether Iwan helping Old Ada is wanted lore. It makes Iwan the natural keeper of the relit light.
- Rewards are proposals by a rule, not from code.

## Changes: the original draft

#### Raw draft (12)

1. Merryn, 24
Rescue — A squall drove the Sprat onto Whalebone's outer reef.
Aboard — Sails. She trims well in light wind and leaves too much sail up when it freshens.
Driftwood Key job — Sailmaker.
Backstory — Merryn learnt to sew on the sail loft floor in Gullhaven. She still puts three red stitches in each corner so she can pick out her own work from the quay.
On rescue — "Pass me the rope. I can still grip."
At work — "There's wind enough if we let the sheet out."
On the island — "Leave the sail here. I'll mark the tear while it's dry."
Request — Bring her a length of red wool from the Gullhaven sail loft.

2. Nessa, 57
Rescue — The Tern lost its anchor in a squall and drifted into the mangrove canals.
Aboard — Lookout. She reads shoals by the colour of the water and struggles to judge distance after dark.
Driftwood Key job — Basket maker.
Backstory — Nessa used to ferry the Kestrel Light keeper's children to school. She kept a basket of dry socks under their bench.
On rescue — "Mind the branch over your head."
At work — "That pale streak is sand. Keep it to port."
On the island — "Pick a basket up by the rim until I've fitted its handle."
Request — Cut her six straight cane stems from the bank above the mangrove canals.

3. Bram, 38
Rescue — The rudder pintle sheared on the Alder, leaving her adrift off Emberpeak.
Aboard — Helm. He holds a steady course in a following sea and takes corners too close under sail.
Driftwood Key job — Ferry skipper.
Backstory — Bram used to bring the flour boat into Gullhaven under sail. He could lay it alongside with the mill sacks still stacked. He mentions this whenever the wind is right for doing it again.
On rescue — "Take us both in tow if you can. She's still sound."
At work — "You can set your mug down. I'll hold her here."
On the island — "I leave on the flood. I'll have you there dry."
Request — Find the brass ferry bell he left with the Gullhaven smith.

4. Ruth, 33
Rescue — The Little Linnet flooded through its open hatch in a storm and sank off Kestrel Light.
Aboard — Cooking. She can make supper on a rolling boat and puts too much salt in the broth.
Driftwood Key job — Baker.
Backstory — Ruth worked the ovens at a mill town across the sea. She took a berth aboard the Little Linnet because the skipper agreed to carry her old bread tins.
On rescue — "There's one more of us on the hatch cover."
At work — "Put a wet cloth under your bowl. It'll stay there."
On the island — "The flat loaves are ready. Give the big ones a little longer."
Request — Bring her a smooth, flat stone to weigh down the oven door.

5. Ansel, 19
Rescue — The Eel grounded on a falling tide and rolled onto its side in the mangrove canals.
Aboard — Fishing. He can work a handline among roots and cuts his bait too large for small hooks.
Driftwood Key job — Bait seller.
Backstory — Ansel learnt to fish from the bank behind his mother's house. He likes to keep the shore in sight because deep water makes his hands shake.
On rescue — "Could you bring the boat a little closer?"
At work — "I'll fish this side. I can see the bottom here."
On the island — "I've put the small shrimp aside for your little hooks."
Request — Catch him a mullet so he can try salting strips of it for bait.

6. Cadan, 66
Rescue — The Flint struck a submerged rock off Whalebone and filled faster than its pump could clear it.
Aboard — Repairs. He can fit a patch over a split plank and has trouble threading a needle in poor light.
Driftwood Key job — Boatbuilder.
Backstory — Cadan swept the Gullhaven sail loft before he learnt to build boats. He taught Merryn to wax her thread on a scrap of sailcloth.
On rescue — "My leg will take my weight if you give me your arm."
At work — "Hold the lamp lower. I need to see the edge of the split."
On the island — "Bring the boat up while there's water under her."
Request — Bring him a straight piece of ash long enough for a tiller.

7. Elsie, 46
Rescue — The Petrel lost its mast in a squall and drifted clear of Kestrel Light.
Aboard — Sails. She can reef a wet sail in a hurry and pulls knots tighter than she needs to.
Driftwood Key job — Ropemaker.
Backstory — Elsie grew up beside a ropewalk on the mainland. She used to help her father turn the ropewalk wheel before breakfast.
On rescue — "Cut that loose line before it catches your rudder."
At work — "Ease it a hand's width. I can get the reef in now."
On the island — "Let the new line dry loose before you coil it."
Request — Find her a palm-sized piece of hardwood for a rope gauge.

8. Iwan, 29
Rescue — Fog hid the reef below Kestrel Light until the Knot was already in the breakers.
Aboard — Lookout. He can pick out a bell through fog and waits a little too long to call a doubtful sighting.
Driftwood Key job — Lamp keeper.
Backstory — Iwan helped his uncle clean the lamp glass at Kestrel Light. His uncle made him walk down to the landing each evening to see how far the light carried.
On rescue — "I heard your oars before I saw you."
At work — "I heard a bell off the bow. Give it a moment."
On the island — "I've turned the landing lamp towards the channel."
Request — Fetch him a spare wick from the keeper at Kestrel Light.

9. Nell, 52
Rescue — The Brindle broke a steering oar and went broadside onto a reef off Driftwood Key.
Aboard — Helm. She can back a boat into a narrow berth and sometimes forgets to tell the crew when she's about to turn.
Driftwood Key job — Landing keeper.
Backstory — Nell spent twenty years rowing passengers across a tidal river. She still counts the people aboard by touching a finger to the rail for each one.
On rescue — "I can step across when the boats come level."
At work — "Keep the stern line in your hand. I'll bring us round."
On the island — "Use the lower ring at this tide. The upper one will chafe your line."
Request — Find a flat piece of slate for her to chalk the tide times on.

10. Mina, 41
Rescue — The Sedge dragged its mooring in a storm and lodged against a fallen trunk in the mangrove canals.
Aboard — Cooking. She makes a good fish stew from small fish and cuts her potatoes too thick.
Driftwood Key job — Fish smoker.
Backstory — Mina and her sister used to smoke fish behind their shop in Gullhaven. On wet days they strung the racks under the kitchen window to keep them dry.
On rescue — "Let me put the knife down first."
At work — "Leave the little fish with me. They'll do for supper."
On the island — "The fish on the top rack can come down now."
Request — Catch her two mackerel of much the same size for her first batch.

11. Peter, 62
Rescue — A wave stove in the stern boards of the Darter, and she sank off Whalebone.
Aboard — Fishing. He knows where to set a line for bream and takes a while to untangle fine line with cold fingers.
Driftwood Key job — Net mender.
Backstory — Peter used to fish from the stone steps below the Gullhaven quay. He kept a folded sack on the second step because the stone was hard on his knees.
On rescue — "Across the shoulders, please. I can't feel my fingers."
At work — "Lower the line till you feel the lead touch bottom."
On the island — "Spread the net on the sand. I'll find the torn mesh."
Request — Bring him three cork floats of the same size for a short net.

12. Rosa, 35
Rescue — The Sandpiper split a seam on Emberpeak's black ledge and settled in the shallows.
Aboard — Repairs. She clears a fouled pump quickly and often has to go back for the tool she's just put down.
Driftwood Key job — Cooper.
Backstory — Rosa learnt to make barrels in a port where drinking water came by boat. Her first barrel leaked into the yard until she drove the bottom hoop a little further down.
On rescue — "I'm on the ledge. Put your bow where the water's clear."
At work — "Try the pump now. There was a fish scale under the flap."
On the island — "Fill that barrel halfway first. The staves need time to swell."
Request — Bring her a strip of copper wide enough to patch her rain barrel.
