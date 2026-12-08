# Draft content: campfire stories and beachcombing finds (corrected)

Corrected against the code in this clone and docs/WRITING.md, docs/STORY-RUINS.md, docs/PROGRESSION.md and
docs/COOKING-TRADE.md. Every name is checked against docs/drafts/NAMES.md. Not in the game yet: nothing here is
implemented (there is no campfire storytelling code and no beachcombing code; see "Needs building"). The original text is
kept in "Changes" at the end.

Writing check run on every line below (a script, then by eye): no exclamation marks, no contractions (the townsfolk lines in
`town.js:46-58` use none), British spelling (harbour, learnt, grey, metres), sentence case, no magic. Stories are 2 to 3
sentences; the ones that point at a real place are rumours and are 2 sentences of 100 to 140 characters (WRITING.md section 4 asks for about 120; stories run to about 220).

## Campfire stories and rumours

| # | Teller | Text | Kind |
|---|---|---|---|
| 1 | Jago | The old flying boat west of Driftwood Key lies in about nine metres of water. On a calm morning you can see her pale shape from the boat. | rumour |
| 2 | Loveday | My father kept the good tea in a tin under his bait bench. He reckoned the shopkeeper gave him a better price when the tin smelt of pilchards. The shopkeeper's sister told me she only felt sorry for him. | story |
| 3 | Lowen | Brown water runs out of the Tangle Isles canals after a hard rain, with sticks in it thick enough to stop an oar. Off Muddy Mouth I wait for the tide to bring clear water back. | story |
| 4 | Morwenna (harbour master) | The cave under the white cliffs is dry only at low water. The sea shuts the mouth twice a day, so go in as it falls. | rumour |
| 5 | Tressa | My aunt used to hang her wet apron on the harbour rail. A gull took it once with a sardine still in the pocket. She found the apron on the net loft roof the following spring. | story |
| 6 | Old Tam | A north wind puts a wrinkle on the water outside the harbour mouth. In the lee of the quay you will never feel it. When I was your age I learnt to look past the mouth before I put up a sail. | story |
| 7 | Pasco | Take the spur off Heron Run to the Still Pool. I have taken snook in the bend there on the last of the flood. | rumour |
| 8 | Kerensa | The keeper at Kestrel Light set his bread to rise beside the stair. On rough nights the dough came out with a lean to it. He moved the bowl downstairs after one loaf rose into the handrail. | story |
| 9 | Tamsyn | If Emberpeak has a smooth cap of cloud, I bring the washing in. The hill can wear that same cap all morning. By supper the rain is usually running off the back step. | story |
| 10 | Senara | At the eastern tip of the Lantern Cays sandbar a line of cut stone runs out into five metres of clear water. It is an old quay. | rumour |
| 11 | Meraud | The boatbuilder before Piran kept a chalk mark for each of her children on the shed door. When the youngest passed her mark, she asked for an oar of her own. Her mother gave her a plane and a length of ash. | story |
| 12 | Wenna | The sand goes dark first where the rain comes up from the south, from Whalebone. You can watch the wet edge cross the beach. If it reaches the dock before I have folded my sail, I leave the sail loose and get under cover. | story |
| 13 | Steren | Watch for the gannets over Gannet Ledge, south-east of Driftwood Key. On a falling tide the mackerel push small fish against the lip. | rumour |
| 14 | Demelza (fisher) | My brother hung a spoon above his bunk after a rough crossing. When it taps the boards, the swell has reached the harbour, so check your moorings. They say he did it in his socks. | story |
| 15 | Gwenno | The woman who sold eels on the Gullhaven quay used to mend her boots with sail thread. She left a loop at the heel so she could pull them on with cold hands. I still put loops on mine. | story |

Which tellers are existing people: Morwenna, Old Tam and Demelza are the harbour master, the retired whaler and the fisher
in `town.js:46-58`; their stories were rewritten to their voices (see Changes). Every other teller is a plain Cornish name
that is not used anywhere in the code or docs (checked against NAMES.md): Jago, Loveday, Lowen, Tressa, Pasco, Kerensa,
Tamsyn, Senara, Meraud, Wenna, Steren, Gwenno.

## Beachcombing finds (name, description, rarity, coins)

Prices are re-set against what the game pays now. Anchors used (all current code):
- The start is 25 coins (`state.js:33`). A typical fresh fish: sardine about 4 (`market.js:18`), clownfish 8, regal blue tang 11,
  Atlantic mackerel 6, red snapper 30 (`market.js:20`, `species/reef.js:33`). Hand-gathered shells: Blue mussel 1, Bay scallop 3,
  Pacific oyster 4, Tiger cowrie 8, Red sea urchin 12, Queen conch 21 (`species/batch3.js:212,227,242,272,456`,
  `species/misc.js:164`).
- Existing finds: Sea glass 35, Pearl 45, Clay oil lamp 55, Ship's lantern 60, Painted jar 80, Whale tooth 75, Gold ring 120,
  Bronze fishhooks 130 (`catch.js:158-194`). Ember idol 1,500.
- Income (docs/PROGRESSION.md section 2): about 250 to 500 coins an hour at hour 1, 800 to 1,200 at hour 5, 2,000 to 3,000 at
  hour 20 and 4,000 to 6,000 at hour 50. Fishing the home reef pays 520 to 750 an hour (PROGRESSION.md section 1.1).
- Bands set: common finds 1 to 8 coins (never above a common fish: the cheapest common fish sells for 2 to 4); uncommon 8 to
  32; rare 45 to 110 (under the 120 coin first rod, `state.js:11`, so one lucky find is a quarter-hour of early income, not a
  shortcut past the first purchase). A beach walk of ten finds is worth about 40 to 80 coins: a side income, well under fishing.

| # | Name | Description | Rarity | Coins (was) | Reason or comparable (file:line) |
|---|---|---|---|---|---|
| 1 | Forked driftwood | Two smooth prongs meet where salt has whitened the grain. | common | 2 (4) | A stick is worth less than a sardine (4, `market.js:18`). No driftwood item exists; only scenery (`shore.js:730`). |
| 2 | Cedar slat | A split cedar slat still smells faintly sweet when wet. | common | 3 (6) | Sawn timber, a little more than a stick. |
| 3 | Driftwood knot | The softer wood has worn away around this hard knot. | common | 3 (5) | As 2. Also the "hardwood" for Hester's rope gauge (rescued-crew.md). |
| 4 | Grey root | Sand still clings between the branches of this bleached root. | common | 2 (3) | As 1. |
| 5 | Green sea glass | One edge keeps the curve of a thick bottle shoulder. | common | 4 (5) | A chip. The existing "Sea glass" is a single 35 coin find from the drowned lighthouse (`catch.js:194`, `landmarks.js:46`); chips stay far below it. Same kind of thing, different grade. |
| 6 | Brown sea glass | A flat brown chip with corners rounded by the surf. | common | 3 (3) | As 5. |
| 7 | Clear sea glass | The glass looks white until a little water clears it. | common | 3 (4) | As 5. |
| 8 | Blue bottle lip | A deep blue rim with a seam still visible inside. | uncommon | 18 (24) | Worked glass, under the 35 coin Sea glass (`catch.js:194`). |
| 9 | Glass stopper | A milky stopper with a narrow neck and a rounded head. | uncommon | 25 (35) | The best loose glass; kept under the 35 coin Sea glass so nothing loose outsells it. |
| 10 | Bottle base | A thick disc of green glass with a shallow dimple underneath. | uncommon | 14 (22) | As 8. |
| 11 | Cockle shell | Fine ridges run from the hinge to the chipped edge. | common | 2 (2) | Blue mussel 1, Pacific oyster 4 whole and alive (`species/batch3.js:212,227`); an empty shell sits between. |
| 12 | Pink scallop shell | The colour is strongest in the hollows between the ribs. | common | 3 (7) | Bay scallop 3 (`species/batch3.js:242`). The game's scallop is the Bay scallop. |
| 13 | Limpet shell | A small limpet shell with a hole through its point. | common | 1 (2) | Smaller than a mussel shell. |
| 14 | Whelk shell | The outer whorl is worn down to a pale spiral. | common | 3 (6) | Queen conch is 21 alive (`species/misc.js:164`); a worn whelk is a fraction of it. |
| 15 | Cowrie shell | Two rows of blunt teeth line the narrow opening underneath. | uncommon | 8 (28) | Overlap: the game already has a Tiger cowrie you can gather, 8 coins (`species/batch3.js:272`). Same price; the shell stays uncommon because beaches give fewer than the seabed. |
| 16 | Sea urchin shell | The green shell is bare of spines and nearly whole. | uncommon | 10 (32) | Overlap with the urchin species: Long-spined urchin 6, Red sea urchin 12 (`species/misc.js:180`, `batch3.js:456`). An empty shell is worth about one live urchin. |
| 17 | Cuttlebone | This chalky strip leaves white dust on a dry thumb. | common | 3 (4) | Common cuttlefish is 11 whole (`species/batch3.js:379`); the bone is a fraction. |
| 18 | Mangrove seedling | A green shoot has begun to split the long seed case. | common | 3 (5) | Plant matter; no comparable. |
| 19 | Pumice stone | This thumb-sized stone floats with one dark face above water. | common | 3 (8) | Plain stone. Ember glass (volcanic glass, 90) is a gem, not pumice (`catch.js:166`). |
| 20 | Crab moult | The empty claw still opens when you press the joint. | common | 2 (3) | Sally lightfoot crab 2 to 3 whole (`species/batch3.js:39`). |
| 21 | Sea bean | The hard brown seed is polished along its raised seam. | uncommon | 12 (25) | A curiosity. Sits under the Pearl (45, `catch.js:158`). |
| 22 | Tubeworm stone | Brittle white tubes cover one face of a flat pebble. | common | 2 (6) | A pebble. |
| 23 | Sponge fragment | The dry sponge holds coarse sand deep in its pores. | common | 3 (4) | docs/COOKING-TRADE.md says sponges are "sold to town"; no sponge price exists in the code. |
| 24 | Giant triton shell | The lip is chipped but the long spiral is sound. | rare | 55 (110) | Renamed from "Large triton shell" to match the game's species "Giant triton" (`species/batch3.js`, tritontrumpet). That animal is protected, so only an empty shell may be sold. Sits between Queen conch 21 and Abalone shells 70 (`catch.js:190`). |
| 25 | Cork net float | A groove circles the cork where the line wore into it. | common | 4 (9) | Cheaper than the cheapest cut bait pack, 8 (`tackle.js:48-205`). |
| 26 | Net needle | A short length of twine is still wound around the tongue. | common | 6 (12) | Small tool; as 25. |
| 27 | Handline winder | Two deep notches hold a few turns of tarred line. | common | 5 (10) | As 25. |
| 28 | Lead sinker | The eye is flattened where it caught against a rock. | common | 4 (8) | As 25. |
| 29 | Brass swivel | The centre still turns after the salt has been rinsed away. | uncommon | 14 (23) | Small brass; Ship's lantern is 60 (`catch.js:165`), Brass pressure gauge 90 (`catch.js:206`). |
| 30 | Bone fishhook | The point is ground thin and the shank has two grooves. | uncommon | 22 (45) | One hook. The Tavari Bronze fishhooks, a set, are 130 (`catch.js:182`). |
| 31 | Wooden trolling lure | A small strip of shell is pinned to one flank. | uncommon | 20 (38) | A worn lure sells below the cheapest new lure, Sabiki 25 (`tackle.js:97`). |
| 32 | Creel latch | Salt has stiffened the hinge on this small brass latch. | uncommon | 14 (26) | As 29. |
| 33 | Glass net float | The green globe still wears a tight net of tarred cord. | rare | 75 (140) | A classic beach prize. Equal to the Whale tooth, 75 (`catch.js:175`); far under the Black pearl 140. |
| 34 | Brass reel spool | A few turns of linen line remain beneath the bent flange. | rare | 60 (120) | Equal to the Ship's lantern, 60 (`catch.js:165`). |
| 35 | Tavari jar rim | A thumbprint shows in the clay on the inside lip. | uncommon | 24 (48) | A rim is a fraction of the whole Painted jar, 80 (`catch.js:179`). Draft said "beneath the glaze"; the code never says the Tavari glazed pottery (`ruins.js:38`), so the glaze is gone. |
| 36 | Tavari pot handle | Three finger hollows show where the clay was pressed into shape. | uncommon | 20 (42) | As 35. |
| 37 | Tavari painted sherd | A red stripe runs across the grey clay and stops at the break. | uncommon | 32 (60) | Painted pottery: 40 per cent of the Painted jar, 80. |
| 38 | Tavari carved float | This pumice float has two cut channels where the cord once held it. | rare | 85 (180) | Now pumice, so it survives; wood would not last thousands of years. Below the metal Bronze fishhooks, 130 (`catch.js:182`). |
| 39 | Tavari sounding weight | A shallow hollow under the stone once held tallow to bring up the sand. | rare | 110 (240) | Stone, so under the Bronze fishhooks 130 and far under the Bronze mirror 220 (`catch.js:183`). The draft's tallow cannot survive; the line now says what the hollow was for. |
| 40 | Tavari bowl foot | The broken base keeps its full ring of pierced clay. | rare | 45 (155) | Clay oil lamp is 55 whole (`catch.js:180`); a foot is less. |

Totals after the change: 21 common finds at 1 to 6 coins, 13 uncommon at 8 to 32, 6 rare at 45 to 110 (Giant triton 55, Brass
reel spool 60, Glass net float 75, Tavari carved float 85, Tavari sounding weight 110, Tavari bowl foot 45).

Bag slots (a real constraint): every found item takes one bag slot, like loot (docs/PROGRESSION.md section 1.1; bag 6 slots
at the start, `state.js:27`), but a 2 coin find takes the same slot as a 30 coin fish. Left as it is, the commons are not worth
picking up. See "Needs building".

## Needs building

1. The campfire itself: only the home campfire exists (`world.js:320`, marker `map.js:115`). No code lets a person tell a story,
   hear a rumour at a fire, or save one in the journal. Campfires "on any beach" are planned (docs/COOKING-TRADE.md).
2. Beachcombing: nothing spawns finds on beaches. Needs a spawner that drops the 40 items on wrack lines after storms
   (weather.js has storm state; `shore.js:730-744` already draws a wrack line of seaweed, driftwood, shells and coconuts as
   scenery), 40 entries in `LOOT_PRICES` (`catch.js:157`) as `loot-<id>`, and names and sizes in a loot table.
3. A way to carry small finds: a "pocket" stack or a shore basket, or the commons are not worth a bag slot (bag 6 slots,
   `state.js:27`). Proposal: stack identical commons, 10 to a slot.
4. Story 9 (Tamsyn): a cap of cloud on Emberpeak before rain. Nothing in `weather.js` or `sky.js` links a cloud cap to rain;
   the story is folk weather lore and the game does not make it true. Either build it or treat the line as colour.
5. Story 8 (Kerensa): a keeper, a bowl of dough and a stair at Kestrel Light are told, not built. The tower leans
   (`landmarks.js:62,336`) and "stairs broke off inside above the landing" (`landmarks.js:385`); the story fits. The keeper has no
   name and no family in the code.
6. Story 10 (Senara): the Last Landing is meant to be found through the star disc (docs/STORY-RUINS.md, "The reveal"). A
   campfire rumour that gives its place early skips that. Gate the story until fragment 15 is read, or accept the spoiler.
7. Story 4 (Morwenna): the Tide-gate cave exists (`islands-extra/gullhaven.js:28,426`). The mussels across its mouth in the
   draft are not built and the line was dropped.

Places retargeted to what exists, so nothing else is needed for them: Jago (the patrol seaplane, `wrecks.js:814-819`); Lowen
(Muddy Mouth, `events.js:100`); Pasco (Heron Run and the Still Pool, `islands/mangrove.js:29,45`); Steren (Gannet Ledge,
`events.js:82-84`); Wenna (the home dock and Whalebone's storm climate, `atlas.js:20,38`).

## Unsure

- Jago: "you can see her pale shape from the boat" at 7.5 to 10 m of water. The code does not say the plane is visible from
  the surface. Her exact position is found at run time (`wrecks.js:814-819`, fallback (-420, -120)); "west of Driftwood Key" is true
  for the search directions and for the fallback.
- Loveday: "pilchards" is the common name for Sardina pilchardus, the latin name of the game's Sardine (`species/open.js:4`). True.
- Kerensa and Steren: two sentences each about winds and tides are plausible but not checked against `tides.js` timings.
- The word "Tavari" in find names appears before the player has met the people. The code names them in the journal only after
  fragments are read. Keep the names if the journal names them early; otherwise call them "Old clay jar rim" and so on.

## Changes (the original draft, kept as it was, with what changed)

What changed and why, in short:
- Tellers: Piran was the shipwright (never talks of aprons); story 5 now belongs to Tressa. Elowen's story (the wind) went to
  Old Tam, whose subject is weather. Morwenna's story became a harbour master's rule about the tide-gate cave. Demelza keeps her
  story, rewritten as a rule of thumb with "they say".
- Places: Whalebone wreck line, Driftwood Key south-shore cave, Emberpeak quay, Kestrel Light gully, beach capstan, "bream" and
  "fish shed" are not in the game; each was replaced by a real spot (see the tables above).
- Species: bream replaced by snook (flats, Muddy Mouth and Heron Run are snook water, `events.js:100-102`).
- Prices: all 40 re-set (see the table). Names changed: "Large triton shell" is "Giant triton shell". Descriptions changed:
  #35, #38, #39.

### The original text

#### Campfire stories and rumours

1. **Jago.** Whalebone's west point has a white rock with a notch in it. Line the notch up with Kestrel Light and look down for a wreck with its ribs showing. On a calm morning you can see it from the boat.
2. **Loveday.** My father kept the good tea in a tin under his bait bench. He reckoned the shopkeeper gave him a better price when the tin smelt of pilchards. The shopkeeper's sister told me she just felt sorry for him.
3. **Lowen.** Grey water runs out of the mangrove canals after a hard rain. That water carries sticks thick enough to stop an oar. I wait for the tide to bring clear water back.
4. **Morwenna.** There's a cave under the pale shelf on Driftwood Key's south shore. From the beach you'll see a line of mussels across the mouth at half tide. At low water you can walk in over the shingle.
5. **Piran.** My aunt used to hang her wet apron on the harbour rail. A gull took it once with a sardine still in the pocket. She found the apron on the fish shed roof the following spring.
6. **Elowen.** A north wind puts a wrinkle on the water outside Gullhaven. You can sit in the lee of the quay and never feel it. I look at the water beyond the harbour mouth before I put up the sail.
7. **Pasco.** Past the fork in the mangrove canals, take the branch with the fallen trunk. There's a deep bend where the roots hang clear of the mud. I've taken bream there on the last of the flood.
8. **Kerensa.** The keeper at Kestrel Light used to set his bread to rise beside the lamp room stairs. On rough nights the dough came out with a lean to it. He moved the bowl downstairs after one loaf rose into the handrail.
9. **Tamsyn.** If Emberpeak has a smooth cap of cloud, I bring the washing in. The hill can wear that same cap all morning. By supper the rain is usually running off the back step.
10. **Senara.** Off Emberpeak's east shore there's a black ledge with a pale strip across it. That strip is the top of a Tavari quay. On a clear day you can follow the steps down to the sand.
11. **Meraud.** The boatbuilder in Gullhaven kept a chalk mark for each of her children on the shed door. When the youngest passed her mark, she asked for an oar of her own. Her mother gave her a plane and a length of ash.
12. **Wenna.** The sand goes dark first where the rain comes in from Whalebone. You can watch the wet edge cross the beach. If it reaches the old capstan before I've folded my sail, I leave the sail loose and get under cover.
13. **Steren.** Kestrel Light has a strip of clean sand just below its north landing. At the far end of that strip, the sand drops into a gully. Mackerel push small fish against the lip on a rising tide.
14. **Demelza.** My brother hung a spoon above his bunk after a rough crossing. When it began tapping the boards, he knew the swell had reached the harbour. He used to get up and check his moorings in his socks.
15. **Gwenno.** The woman who sold eels at Gullhaven used to mend her boots with sail thread. She left a loop at the heel so she could pull them on with cold hands. I still put loops on mine.

#### Beachcombing finds (name, description, rarity, coins)

| # | Name | Description | Rarity | Coins |
|---|---|---|---|---|
| 1 | Forked driftwood | Two smooth prongs meet where salt has whitened the grain. | common | 4 |
| 2 | Cedar slat | A split cedar slat still smells faintly sweet when wet. | common | 6 |
| 3 | Driftwood knot | The softer wood has worn away around this hard knot. | common | 5 |
| 4 | Grey root | Sand still clings between the branches of this bleached root. | common | 3 |
| 5 | Green sea glass | One edge keeps the curve of a thick bottle shoulder. | common | 5 |
| 6 | Brown sea glass | A flat brown chip with corners rounded by the surf. | common | 3 |
| 7 | Clear sea glass | The glass looks white until a little water clears it. | common | 4 |
| 8 | Blue bottle lip | A deep blue rim with a seam still visible inside. | uncommon | 24 |
| 9 | Glass stopper | A milky stopper with a narrow neck and a rounded head. | uncommon | 35 |
| 10 | Bottle base | A thick disc of green glass with a shallow dimple underneath. | uncommon | 22 |
| 11 | Cockle shell | Fine ridges run from the hinge to the chipped edge. | common | 2 |
| 12 | Pink scallop shell | The colour is strongest in the hollows between the ribs. | common | 7 |
| 13 | Limpet shell | A small limpet shell with a hole through its point. | common | 2 |
| 14 | Whelk shell | The outer whorl is worn down to a pale spiral. | common | 6 |
| 15 | Cowrie shell | Two rows of blunt teeth line the narrow opening underneath. | uncommon | 28 |
| 16 | Sea urchin shell | The green shell is bare of spines and nearly whole. | uncommon | 32 |
| 17 | Cuttlebone | This chalky strip leaves white dust on a dry thumb. | common | 4 |
| 18 | Mangrove seedling | A green shoot has begun to split the long seed case. | common | 5 |
| 19 | Pumice stone | This thumb-sized stone floats with one dark face above water. | common | 8 |
| 20 | Crab moult | The empty claw still opens when you press the joint. | common | 3 |
| 21 | Sea bean | The hard brown seed is polished along its raised seam. | uncommon | 25 |
| 22 | Tubeworm stone | Brittle white tubes cover one face of a flat pebble. | common | 6 |
| 23 | Sponge fragment | The dry sponge holds coarse sand deep in its pores. | common | 4 |
| 24 | Large triton shell | The lip is chipped but the long spiral is sound. | rare | 110 |
| 25 | Cork net float | A groove circles the cork where the line wore into it. | common | 9 |
| 26 | Net needle | A short length of twine is still wound around the tongue. | common | 12 |
| 27 | Handline winder | Two deep notches hold a few turns of tarred line. | common | 10 |
| 28 | Lead sinker | The eye is flattened where it caught against a rock. | common | 8 |
| 29 | Brass swivel | The centre still turns after the salt has been rinsed away. | uncommon | 23 |
| 30 | Bone fishhook | The point is ground thin and the shank has two grooves. | uncommon | 45 |
| 31 | Wooden trolling lure | A small strip of shell is pinned to one flank. | uncommon | 38 |
| 32 | Creel latch | Salt has stiffened the hinge on this small brass latch. | uncommon | 26 |
| 33 | Glass net float | The green globe still wears a tight net of tarred cord. | rare | 140 |
| 34 | Brass reel spool | A few turns of linen line remain beneath the bent flange. | rare | 120 |
| 35 | Tavari jar rim | A thumbprint shows beneath the glaze on the inside lip. | uncommon | 48 |
| 36 | Tavari pot handle | Three finger hollows show where the clay was pressed into shape. | uncommon | 42 |
| 37 | Tavari painted sherd | A red stripe runs across the grey clay and stops at the break. | uncommon | 60 |
| 38 | Tavari carved float | Two cut channels cross where the cord once held the float. | rare | 180 |
| 39 | Tavari sounding weight | Old tallow still fills a shallow hollow under the stone. | rare | 240 |
| 40 | Tavari bowl foot | The broken base keeps its full ring of pierced clay. | rare | 155 |

#### Review notes (lead)

- Voice: fits WRITING.md (plain, warm, dry, British, sentence case, no exclamation marks, no magic).
- Names already used by Gullhaven townsfolk in town.js: Demelza, Elowen, Morwenna, Piran. Their stories must fit those
  characters as written there, or the tellers get new names.
- Senara: the Tavari quay in the lore is The Last Landing on the Lantern Cays sandbar (STORY-RUINS.md), not Emberpeak.
  Move the story there.
- Pasco: there are no bream in the species list. Use a mangrove species the game has.
- Wenna: "the old capstan" is not on any beach yet; add one or change the landmark.
- Stories that point to places (Jago's Whalebone wreck, Morwenna's Driftwood Key cave, Steren's Kestrel Light gully)
  need those places built, or retargeting to existing wrecks and caves, before they ship.
- Prices: check against docs/PROGRESSION.md when the economy is tuned; rare finds at 110 to 240 coins are large next to
  the 25 coins a new game starts with.
