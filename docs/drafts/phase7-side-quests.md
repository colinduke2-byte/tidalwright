# Phase 7–8 draft: 36 side quests

Source: ChatGPT, checked by the lead on 8 December 2026. Content only; nothing here is built yet. Uses the places,
people and systems already in the game and the earlier drafts (the Tavari, Stick lagoon, Ravine steps, the relit light,
first rains, contest release class).

## Lead's check and build notes
- The brief is met: every activity appears at least three times; six two-part chains (quay, home, wall, light, fork,
  lee); four Tavari quests (13, 14, 16, 20) that record finds in place and never give away the found story's ending;
  three co-op quests (4, 26, 32); two night-only (20, 24); two seasonal (17 first rains, 34 dry months).
- Every quest has a choice that changes the ending and the reward, and each step is something the game can check
  (a place reached, a photo with stars, a catch logged, a build placed, cargo delivered).
- Facts checked: French grunts leave the reef to feed at night; mangrove cuckoos stay hidden while calling; sooty
  terns breed in colonies and feed at sea; brown pelicans nest on mangrove stick platforms; young schoolmaster use
  mangrove nurseries; lionfish spines stay venomous after death (spearing lionfish for food is encouraged in the real
  Caribbean, an invasive species); escape ties let animals out of lost pots; humpbacks calve in Caribbean winter waters.
- Catch rule kept: whales are watched from the cliff; endangered birds are photographed; the release choices use the
  contest's release class.
- Rewards are 180 to 650 coins plus a non-coin reward. That is deliberately modest (hour 20 income is above target);
  the non-coin rewards (recipes, marks, furnishings, pots, plates) are the point.
- Bram and Peter are rescued crew (people-data.js) who work away from the Key; Bram's Whalebone quests fit his role as
  a helm. Captain Hale appears at Palm Ring for the wall quests.
- Quest 14's choice (share the site record with Quayle, or an unlocated copy for the public ledger) and quest 20's
  (leave the Tavari notch out of the sailing notice) follow UNESCO's in-place principle: finds are recorded, not taken.
- New systems needed: a soundings tool (lead line) for quest 1, a quest board and log, chart marks the player can place,
  and a release log. Everything else uses what the game has.

## Quest index
| # | Quest | Island | Giver | Activity | Limit | Reward | Flags |
|---|---|---|---|---|---|---|---|
| 1 | Soundings at the quay | Gullhaven | Morwenna | Sail and sound | Any | 180 and an approach mark | Quay chain 1 |
| 2 | First load through | Gullhaven | Morwenna | Cargo | Any | 420 and priority unloading | Quay chain 2 |
| 3 | A corner of canvas | Gullhaven | Elowen | Trade or barter | Any | 220 and a cover or patch kit | |
| 4 | A tiller in two | Gullhaven | Piran | Rescue | Any | 540 and a tow block or boarding rope | Co-op |
| 5 | The fish on the slate | Gullhaven | Demelza | Rod fishing | Any | 300 and a burgee or recipe | |
| 6 | A clear cast | Gullhaven | Old Tam | Cast net | Any | 210 and a net needle or practice mark | |
| 7 | Room for the beds | Driftwood Key | Maud | Build and garden | Any | 240 and seedlings | Home chain 1 |
| 8 | A side bench for Tilda | Driftwood Key | Tilda | Build and cure fish | Any | 360 and a bench or rack | Home chain 2 |
| 9 | Supper off the flat | Driftwood Key | Maud | Fish and cook | Any | 260 and the recipe | |
| 10 | The pot by the roots | Driftwood Key | Peter | Pots and release | Any | 250 and a mark or marker line | |
| 11 | A quiet side of the glass | Driftwood Key | Dr Quayle | Build and photograph | Any | 340 and an aquarium furnishing | |
| 12 | Fish from the sand | Driftwood Key | Demelza | Spear or photograph | Any | 280 and a recipe or print | |
| 13 | The straight wall | Palm Ring | Captain Hale | Dive and survey | Any | 290 and a bearing or dive mark | Wall chain 1, Tavari |
| 14 | The cuts above the wash | Palm Ring | Captain Hale | Walk and photograph | Any | 350 and a folio or print | Wall chain 2, Tavari |
| 15 | Sticks in the lagoon | Palm Ring | Dr Quayle | Birding | Any | 260 and a plate or flyway mark | |
| 16 | The jar beside the quay | Palm Ring | Captain Hale | Dive and record | Any | 310 and a chart mark or drawing | Tavari |
| 17 | The path after rain | Palm Ring | Dr Quayle | Walk and photograph | First rains | 300 and a crossing marker or trail | Seasonal |
| 18 | Supper at the inner landing | Palm Ring | Demelza | Spear and cook | Any | 320 and the recipe | |
| 19 | Oil under cover | Lantern Cays | Ada Marrow | Trade and cargo | Any | 440 and a cargo cover or lamp | Light chain 1 |
| 20 | The light from the water | Lantern Cays | Ada Marrow | Row and photograph | Night, light relit | 360 and a mark or night chart | Light chain 2, Tavari |
| 21 | The stranded sprat boat | Lantern Cays | Ada Marrow | Rescue | Any | 520 and a ladder or tow berth | |
| 22 | The tern watch | Lantern Cays | Dr Quayle | Bird survey | Any | 260 and a watch mark | |
| 23 | A school at the bar | Lantern Cays | Demelza | Cast net | Any | 240 and a recipe or mark | |
| 24 | Grunts after dark | Lantern Cays | Demelza | Rod fishing | Night | 290 and a mark or recipe | |
| 25 | A row through the fork | Tangle Isles | Bram | Rowing | Any | 270 and a shortcut or tie-up mark | Fork chain 1 |
| 26 | Fish between the roots | Tangle Isles | Dr Quayle | Row and identify fish | Any | 360 and a plate or count station | Fork chain 2, co-op |
| 27 | The pot at the outer bend | Tangle Isles | Peter | Pots and release | Any | 280 and the repaired pot | |
| 28 | A call behind the leaves | Tangle Isles | Dr Quayle | Birding | Any | 250 and a plate or listening stop | |
| 29 | Mullet on the open flat | Tangle Isles | Demelza | Row and cast net | Any | 270 and a recipe or mark | |
| 30 | A float still showing | Tangle Isles | Peter | Recover a pot | Any | 320 and a spare pot or corks | |
| 31 | A berth out of the wash | Whalebone | Bram | Walk and sail a survey | Any | 310 and a landing mark | Lee chain 1 |
| 32 | One boat still out | Whalebone | Bram | Rescue | Any | 650 and a tow bridle or handrail | Lee chain 2, co-op |
| 33 | A clean fillet | Whalebone | Demelza | Spear and cook (lionfish) | Any | 380 and the recipe | |
| 34 | Two blows off Whalebone | Whalebone | Dr Quayle | Whale watch from shore | Dry months | 420 and a plate or shorewatch chart | Seasonal |
| 35 | The dry sacks | Emberpeak | Elowen | Trade and cargo | Any | 430 and a sack cover or spice bins | |
| 36 | Above the ravine | Emberpeak | Dr Quayle | Walk and identify | Any | 290 and a plate or habitat markers | |

Each chain's second part unlocks after either ending of the first.

## The quests
Format: why · start line · steps · choice (in step 3 unless noted) · reward · closings · what you learn.

**1. Soundings at the quay (Morwenna).** A swell moved sand across the entrance. "Take the lead line out to the quay marks and tell me which side still has water." Sail to the inner and outer quay marks; record a sounding at each; choose a marked route for shallow boats or a deeper one for loaded traders; sail it and file the track. 180 and the approach on your chart. Shallow: "I'll post that for the skiffs. They can come in without waiting for the quay to clear." Deep: "That gives the laden boats a way in. I'll put it on the board." Learn: tidal height changes the depth over a shoal (NOAA).

**2. First load through (Morwenna).** "Take a load through your approach before I send the market boats after you." Load the office cargo at the outer buoy; follow your approach in; choose planks for the damaged quay or dry provisions for the market store; deliver to its berth. 420 and priority unloading. Planks: "Put them beside the broken boards. We can open that berth again." Provisions: "The cook's already sent for a sack. You've saved her a walk round town." Learn: a loaded boat draws more water (Transport Canada).

**3. A corner of canvas (Elowen).** The chandlery's stall cover is torn. "Bring me canvas with a sound edge. I can work round a hole in the middle." Inspect the cover; buy new canvas in Gullhaven or barter used canvas from the trader off Driftwood Key; deliver it; fit the new cover or help stitch the reclaimed one. 220 and a deck cover or patch kit. New: "That'll cover the whole table. I can leave the twine out when it rains." Reclaimed: "The old seam's in a useful place. I'll show you how I kept it." Learn: sailmakers joined panels with sewn seams (Antigua dockyard).

**4. A tiller in two (Piran).** A customer drifts off the headland with a broken tiller. "You'll see her broadside to the water. Take the people off if she's rolling too hard to tow." Sail out; check in with her skipper; tow in settled water, or take the crew aboard and mark her drift; return. Co-op: the second player handles the towline or helps the passengers across. 540 and a tow block or boarding rope. Tow: "She's at the slip. Put the tiller on my bench and I'll see where it went." Transfer: "They're all ashore. Show me where you last saw the boat." Learn: waves broadside cause a strong roll (MCA).

**5. The fish on the slate (Demelza).** "You can put a fish on the slate without putting it in the kitchen." Register; catch a white grunt on rod and line outside the harbour; log its length in the water and release it, or keep it for the contest supper; submit. 300 and a release-class burgee or her grunt broth recipe. Release: "The length is plain on the slate. I saw it swim off well enough." Supper: "Leave it with the cook. I'll put your name by the bowl." Learn: keeping a fish in the water cuts handling stress (NOAA).

**6. A clear cast (Old Tam).** "Wait till they come over the clean sand, where you can see what the net will fall on." Find the mullet by the quay; cast over the marked bare sand; release unwanted catch and keep two mullet or release all; bring the fish or the tally. 210 and a net needle or practice mark. Supper: "Those will do. Leave the net spread while we eat." Release: "A clean cast is worth seeing even when the basket comes back empty." Learn: striped mullet school in shallow coastal water (Florida Museum).

**7. Room for the beds (Maud).** Part of the garden washes out in rain. "Give me a bed I can reach with a bowl when the path's wet." Survey the two plots; build a raised bed at the kitchen wall or above the washout; plant chives or peppers; bring the first picking. 240 and seedlings. Kitchen: "These can go straight in the pot. You've saved me the walk." Upper: "Those peppers stayed clear of the wash. We'll use that bed again." Learn: raised beds drain wet ground (University of Florida).

**8. A side bench for Tilda (Tilda).** "I could do with a bench the rain can't reach through the door." Bring planks from the boathouse; build a covered salting bench or a sheltered hanging rack; deliver a dressed mullet; collect the first cured batch. 360 and the bench or rack. Bench: "The salt stayed dry. I can dress the next fish while the rack's full." Rack: "There's room between the fish now. I can get at the ones in the back." Learn: salting draws water out of fish and slows spoilage (FAO).

**9. Supper off the flat (Maud).** "There's breadfruit enough for the table if you bring me a fish for the pan." Catch a white grunt; harvest a breadfruit; cook grunt broth or grilled grunt with breadfruit; serve. 260 and the recipe. Broth: "Leave it on the stove. The last crew can have theirs hot." Grill: "You've left the breadfruit soft in the middle. Put the board where everyone can reach it." Learn: breadfruit is a starchy crop roasted or boiled (FAO).

**10. The pot by the roots (Peter).** "Try the marked patches of mud and tell me which one lets the pot come up clean." Set a pot on the outer mud; raise it and release the blue crab; test the second patch, or move the marker off the roots and lift again; bring both haul records. 250 and a pot-ground mark or quick-release marker line. Second patch: "That's another place to set when the first one's crowded." Moved: "Leave the mark there. I'd sooner have a clean haul than a short row." Learn: blue crabs swim with paddle-shaped rear legs (Smithsonian).

**11. A quiet side of the glass (Dr Quayle).** Visitors cast shadows on the aquarium. "You can see the fish well from here until someone stands in the light." Record an obstructed view; build a side screen or a recessed viewing bench; photograph a royal gramma leaving its shelter; show Quayle the photo from the new spot. 340 and the furnishing. Screen: "The shadow stays on our side now. Leave the screen there." Bench: "I can sit here and see right under the ledge. So can a child." Learn: royal grammas shelter in crevices and overhangs (FishBase).

**12. Fish from the sand (Demelza).** "Look over the bare sand first. The one against the coral can stay there." Swim to the sand outside the reef; identify a peacock flounder; spear it over open sand, or photograph it; deliver. 280 and a recipe or aquarium print. Catch: "That's supper. Lay it flat on the board while I fetch the pan." Photo: "I can see the rings once I know where to look. Leave the sand in the print." Learn: peacock flounders change pattern to match the bottom (Reef Fish Foundation).

**13. The straight wall (Captain Hale).** Hale's old sketch of the lagoon wall stops matching the stones. "Take a picture at each end of the straight run, where the blocks are still in line." Collect the sketch; dive the outer face and photograph both ends; mark the wall as a route reference or an observation site; deliver the chart note. 290 and a bearing or quiet dive mark. Route: "That's a line I can lay a ruler on. I'll keep it clear of the soundings." Observation: "I'll leave it off the sailing chart. The photograph gives me the line I needed." Learn: recording remains in place keeps their context (UNESCO).

**14. The cuts above the wash (Captain Hale).** "You'll find the cuts above the straight run, where the water darkens the lower stone." Walk to the old steps; photograph the cuts with the waterline in frame; share the full site record with Quayle or give Hale an unlocated copy for the public ledger; file it. 350 and a research folio or unlocated print. Research: "Quayle will put the position beside the picture. That's where it belongs." Ledger: "The cuts are clear enough in the copy. The stone can stay where it is." Learn: a fixed reference in a photo lets later visitors compare (UNESCO).

**15. Sticks in the lagoon (Dr Quayle).** "You can see the nest from the far bank if you take the path above the sand." Walk to the shore hide; identify a brown pelican through binoculars; photograph a nest from the hide or count adults arriving with sticks; submit. 260 and a pelican plate or flyway mark. Photo: "The feet are on the rim. I can see where the bird put the stick." Count: "The arrivals came from the same gap. I'll watch there on the next visit." Learn: brown pelicans nest on mangrove stick platforms (Cornell Lab).

**16. The jar beside the quay (Captain Hale).** "Give me a picture with the jar and the nearest course of stone together." Dive the drowned quay; photograph the jar without moving it; map the sand approach or draw the jar and stones in the dive notebook; deliver. 310 and a chart mark or framed drawing. Route: "That way in leaves the stones alone. I'll keep it in the dive notes." Drawing: "There's the course I was missing. You can see where the jar came to rest." Learn: an object's position tells more than its shape (UNESCO).

**17. The path after rain (Dr Quayle), first rains only.** "Walk above the wash and mark where you see the crabs come through." Walk the beach path in the first rains; photograph a black land crab from the path; mark a quiet crossing or plot an inland detour; place the marker. 300 and a seasonal marker or signed trail. Crossing: "The crabs have a gap here. I'll ask people to leave it clear." Detour: "That keeps boots off the crossing altogether. Put the sign at the fork." Learn: female land crabs release larvae into the sea (Heriot-Watt study).

**18. Supper at the inner landing (Demelza).** "Take a flounder over the sand and bring it back while we've still got coals." Spear a peacock flounder over bare sand; buy or pick a lime; grilled flounder for the early crew or broth for everyone later; cook and serve. 320 and the recipe. Grill: "They're eating it while the boat's still dripping. That was the right dish to put on." Broth: "Leave the ladle in. The last boat's only just come through the cut." Learn: peacock flounders rest on sand or rubble near reefs.

**19. Oil under cover (Ada Marrow).** "Ask Elowen for the stoppered cans and leave room beside them for a dry roll of cloth." Buy oil and sailcloth in Gullhaven; unload the oil at the cays; use the cloth on the oil store awning or the landing lamp's cover; fit it. 440 and a waxed cargo cover or hooded landing lamp. Store: "That will keep the can tops dry. Set the empties beside the door." Lamp: "I can get at the wick without taking the whole cover off now." Learn: oil lighthouse lamps burned wicks fed from a reservoir (NPS).

**20. The light from the water (Ada Marrow), night, light relit.** "Go out after dark and tell me where the lamp first comes clear of the old notch." Row to the observation float; photograph the light and the carved Tavari landing notch from the sightline; publish the bearing or keep it on Ada's maintenance card; return. 360 and an approach mark or night chart. Published: "I'll give the line to Morwenna. Leave the notch out of the sailing notice." Maintenance: "I'll check it from your mark after I next clean the glass." Learn: two aligned marks give a bearing (NOAA Chart No. 1).

**21. The stranded sprat boat (Ada Marrow).** "She's still upright on the bar, and there are hands waving from the stern." Sail to her deep side; hail and inspect; ferry the crew ashore, or stand by until she floats and tow; report. 520 and a boarding ladder or tow berth. Transfer: "That's everybody. Put the kettle on while I send word for the boat." Tow: "She's floating clear of the steps. I'll leave the lamp turned towards her." Learn: a grounded boat can refloat on the rising tide (NOAA).

**22. The tern watch (Dr Quayle).** "Take the screened path and watch which birds carry a fish all the way in." Walk to the screen; identify a sooty tern; photograph birds returning with prey or count birds passing seaward without; record flight direction. 260 and a colony or seaward watch mark. Returning: "That fish is still in the bill. I can tell where the bird was going." Seaward: "Good. I'll count them apart from the ones coming in over the sand." Learn: sooty terns breed in island colonies and feed at sea (BirdsCaribbean).

**23. A school at the bar (Demelza).** "Cast when the whole edge of the school is over water deep enough for the net." Find sardines inside the bar; cast over the open-water edge; release bycatch and land a small supper or release the school and mark the ground; deliver. 240 and a recipe or mark. Supper: "That's enough for the pan. Spread the net where it can drain." Release: "I'll try your mark when there are more mouths to feed." Learn: a cast net sinks by its weighted edge and closes on retrieval (FAO).

**24. Grunts after dark (Demelza), night only.** "Try the sand beyond the ledge and tell me what takes the shrimp." Row to the sand patch at night; catch a French grunt; log and release or keep it; return. 290 and a night feeding mark or fried grunt with lime. Release: "Put the sand patch in your notes. That's where I'll try on the next quiet night." Supper: "Set it down here. There's enough heat left in the pan." Learn: French grunts leave reef shelter at dusk to feed (Florida Museum).

**25. A row through the fork (Bram).** "Take the little boat through and tell me where you can still get an oar in." Row the fork; record the blocked reach; mark the clear branch for dinghies or the outer tie-up for big boats; place the marker. 270 and a mark. Shortcut: "That's a fair way through in a small boat. I'll keep the heavy loads outside." Tie-up: "We can land the sacks there and walk them round. Leave the marker high." Learn: a falling tide uncovers hidden obstacles (NOAA).

**26. Fish between the roots (Dr Quayle).** "Row slowly enough to see the small snappers between the roots." Follow the marked reach; identify a young schoolmaster; photograph at the root fringe or count over open sand; file it. Co-op: one rows and holds the dinghy, the other photographs. 360 and a nursery plate or count station. Roots: "The young fish is clear behind the root. Keep the whole root in the print." Sand: "We have a count for the open ground now. I'll put it beside the next one." Learn: young schoolmaster use mangrove nurseries (UWI).

**27. The pot at the outer bend (Peter).** "Set it on the outer sand and bring it straight up on your next pass." Set the test pot outside the channel; haul and release any spiny lobster; replace the funnel or fit a new escape flap; stow the repaired pot. 280 and the pot. Funnel: "The new funnel sits square. Put the old one on the bench and I'll strip the cord." Flap: "That tie will part if the pot's lost. The old one would have held too long." Learn: a degradable escape tie frees animals from a lost pot (VIMS).

**28. A call behind the leaves (Dr Quayle).** "Walk to the quiet bend and wait where the branches part over the channel." Walk to the bend; identify a mangrove cuckoo by call and binoculars; photograph its face or map two calling perches; submit. 250 and a plate or listening stop. Photo: "The dark mask shows, just above the little twig." Calls: "That gap between the perches is worth keeping on the map." Learn: mangrove cuckoos stay hidden while calling (Cornell Lab).

**29. Mullet on the open flat (Demelza).** "Row past the last roots before you cast, where you can see the whole net come down." Row to the bare flat; cast on the mullet; release bycatch and keep a supper portion or release all for a count; deliver. 270 and a recipe or mark. Supper: "That'll feed the crew. Keep the small ones moving next time too." Survey: "The tally tells me enough. We can leave that flat quiet for the rest of the tide." Learn: mullet feed on material mixed with sediment (Florida Museum).

**30. A float still showing (Peter).** "There's a cork with a split through it at the bend, and you'll find the pot beneath it." Find the cork; haul and release the blue crab; retire the frame or mend it with a new marker and escape tie; deliver. 320 and a spare pot or cork markers. Retire: "That frame's done. I'll keep the good cord and take the rest apart." Mend: "I can see the new cork from the steps. That'll make a difference on a rough morning." Learn: lost pots keep trapping until they open or break down (VIMS).

**31. A berth out of the wash (Bram, Whalebone).** "Walk the lee shore with me and see which landing stays dry long enough to put someone ashore." Walk to both overlooks; record the wash at each; choose the sheltered cove for a tender or the inner steps for cargo; mark and test it under sail. 310 and a landing mark. Tender: "You can put people ashore there even when the heavy boat has to wait outside." Cargo: "That gives the sacks a short walk and the boat a clear way back out." Learn: a headland shelters its lee, though swell bends round the point (University of Hawai'i).

**32. One boat still out (Bram, Whalebone).** "Take the crew back by the landing you marked, and leave the boat if she won't tow cleanly." Reach her; hail and count the crew; tow if the check passes, or transfer the crew and tag her position; return by your landing. Co-op: the second player calls the disabled boat's swing. 650 and a tow bridle or handrail. Tow: "She's inside the point. We can mend the steering here." Transfer: "The crew are all on the boards. Show me the tag before you put your coat away." Learn: passengers low and central keep a small boat stable (Transport Canada).

**33. A clean fillet (Demelza, Whalebone).** "Take it over bare ground and bring it straight to my board, where I can deal with the spines." Spear a lionfish over open ground; hand it to Demelza to dress; grill or simmer; serve at camp. 380 and the recipe. Grill: "The pan's empty already. Bring the board in before the dew gets on it." Broth: "Leave the pot covered. The lookout can have theirs when they come down." Learn: lionfish spines stay venomous after death (Florida FWC).

**34. Two blows off Whalebone (Dr Quayle), dry months only.** "Stay on the cliff path and watch for the small blow close beside the larger one." Walk to the lookout; identify humpbacks from shore; photograph the pair or tally surfacing positions over two visits; submit. 420 and a whale plate or shorewatch chart. Photo: "The calf is there beside her. You left enough sea in the print to see the distance between them." Tally: "They came up in much the same stretch. I'll keep both dates together." Learn: North Atlantic humpbacks calve in warm Caribbean water (NOAA Fisheries).

**35. The dry sacks (Elowen, Emberpeak).** "Bring the beans down covered, then decide whether you have room for the ginger." Collect the coffee; coffee only or add the ginger (step 2); sail to Gullhaven; deliver to Elowen first. 430 and a waxed sack cover or spice bins. Coffee: "The sacks are dry at the seams. Put them straight on the upper shelf." Mixed: "The ginger's in good order too. I'll keep it apart from the beans." Learn: Dominica grows coffee and ginger in agroforestry (FAO).

**36. Above the ravine (Dr Quayle, Emberpeak).** "Walk the upper path and look at the trunks where the light first reaches them." Walk Ravine steps to the overlook; identify a Dominican anole; photograph its throat display or log sightings in forest and on rock; submit. 290 and a plate or two habitat markers. Photo: "The throat is fully open. I can still see the bark behind it." Habitat: "You noted the shade as well as the trunk. I can compare the two places now." Learn: Dominican anoles vary in colour by habitat (Dominica field guide).
