# Phase 7 settlers, houses, village events and the relit light (draft, ChatGPT)

Supplied by the player from ChatGPT, checked by the lead. For ROADMAP.md Phase 7 "Moved from Phase 6": settlers who
move in, take jobs and need homes, and the relit lighthouse as a village landmark. Builds on home.js (buildings, the
garden crops) and villagers.js (the rescued crew: Cadan is the existing boatwright, named here by Sennen).

Notes for the build:
- The game counts days, not weekdays ("Day 1"). The notice board's Friday, Monday and so on need either a week in the
  calendar or rewording to "every fifth day" style. A week is the more natural fix and helps markets too.
- 4.8 is a spoken toast, not an on-screen message. Suggested on-screen toast for the night the light is first seen from
  the Key: "The Lantern Cays light shows from Driftwood Key."
- Prices on the board (bread 6 coins, a lidded jar 18) must be checked against cooking.js and docs/PROGRESSION.md.
- Each settler's job needs a real game effect (a stall, a recipe, cheaper repairs, a bigger store); the draft gives one
  per settler.

---

1. Settlers

1.1. Endellion, 36 — Gullhaven
Why — She wants a wheel of her own and enough yard to dry pots without moving them every time a cart comes through.
Job — Potter. She turns clay into lidded jars for the galley and broad dishes for the gardens.
Home — Medium, with a sheltered yard for drying pots.
Arriving — “Put the drying boards under the eaves. A shower can undo a morning’s work.”
At work — “Bring me clay without roots in it. I can sift out the small stones.”
Quiet evening — “You can hear the lids settle as the pots cool.”
Request — Bring a sack of clean sand from above the wash at Palm Ring for her drying boards.
Thank-you gift — A glazed jar with a fitted lid.
1.2. Sennen, 19 — Gullhaven
Why — He wants to learn how a boat goes together and has heard that Cadan will let him work on more than loose boards.
Job — Boatbuilder’s apprentice. He prepares patches and replacement planks at the boat shed.
Home — Small, within sight of the slip.
Arriving — “Leave room beside the slip for the planks. The long ones won’t go round a corner.”
At work — “Lay the old board on the new one. You can take the curve straight off it.”
Quiet evening — “Cadan let me mark the cut today. He only looked over it once.”
Request — Bring three straight pine offcuts from Whalebone for his first set of patches.
Thank-you gift — A fitted pine repair patch.
1.3. Wilmet, 48 — Gullhaven
Why — She wants somewhere quieter than the quay to teach children their letters.
Job — Schoolteacher. She runs lessons that unlock a set of reading and chart-marking exercises for the player.
Home — Large, with a front room for a bench and a slate board.
Arriving — “Put the lesson bench by the window. The letters show better in side light.”
At work — “Write the island’s name beside its outline before you fold the chart.”
Quiet evening — “Someone drew the smokehouse with more windows than it has. It looked quite cheerful.”
Request — Bring a flat piece of slate from Stillwater Rock for her lesson board.
Thank-you gift — A waxed cloth sleeve for charts.
1.4. Beatriz Costa, 43 — A passing fruit sloop
Why — She wants to put down roots somewhere she can keep a breadfruit tree and bake without watching the galley pan slide.
Job — Baker. She adds tin bread and breadfruit cakes to the village food stall.
Home — Medium, with a sunny patch for a breadfruit tree.
Arriving — “Plant the tree away from the roof. You’ll want room to pick the fruit.”
At work — “Use the soft breadfruit in cakes. Keep the firm ones for roasting.”
Quiet evening — “The bread’s under a cloth. You can take an end while it’s warm.”
Request — Bring dry flour from Gullhaven for her first bake.
Thank-you gift — A loaf of bread and her breadfruit cake recipe.
1.5. Osei Grant, 32 — Tangle Isles
Why — He wants a long, straight piece of ground where his rope can dry clear of mud.
Job — Ropemaker. He turns coir fibre and hemp into mooring lines and pot ropes.
Home — Small, near a level path for the ropewalk.
Arriving — “Leave the path clear to the far post. I need its full length to lay a line.”
At work — “Keep the old rope if the middle is sound. I can splice a fresh eye onto it.”
Quiet evening — “The line’s dry at the far end. It can hang till morning.”
Request — Bring a bundle of dry coir from Palm Ring for his first mooring line.
Thank-you gift — A coir mooring line with a spliced eye.
1.6. Dorcas Reed, 54 — Whalebone
Why — She wants to live near the smoking racks, where the fishers can find her before they sail again.
Job — Fish curer. She adds salted and dried fish to the smokehouse’s work.
Home — Medium, close to the smokehouse and upwind of its chimney.
Arriving — “Put the salting bench under cover. Wet salt runs straight off the fish.”
At work — “Bring the catch in cool. I can dress it as soon as the boards are clear.”
Quiet evening — “I’ve left the lightest pieces on the rack. They can come down in the morning.”
Request — Bring a sack of coarse salt from the Lantern Cays for her curing bench.
Thank-you gift — A wrapped bundle of salt-cured mullet.
1.7. Merrick Shaw, 27 — Stillwater Rock
Why — He wants work where he can see the boats that use the fittings he makes.
Job — Smith. He supplies replacement hinges, oarlocks and boat fastenings from the workshop hearth.
Home — Small, with a clear view of the landing.
Arriving — “Keep a dry shelf for the spare fastenings. They’ll rust in a wet box.”
At work — “Bring the old hinge with you. I can match the holes and spare you some drilling.”
Quiet evening — “I watched a boat come in with one of my oarlocks. It sounded as it should.”
Request — Bring a bundle of sound iron offcuts from the Gullhaven smithy.
Thank-you gift — A matched pair of forged oarlocks.
1.8. Salome King, 39 — Emberpeak
Why — She wants a garden she can work through the dry months and neighbours close enough to ask for herbs.
Job — Garden keeper. She raises seedlings and supplies the market with herbs, peppers and ginger.
Home — Medium, with a garden plot and a rain barrel beside the door.
Arriving — “Give the mint its own pot. It’ll take the chives’ bed if you let it.”
At work — “Pick the peppers with a bit of stalk. You’ll do less harm to the branch.”
Quiet evening — “There’s ginger by the step. You can take a piece for the pot.”
Request — Bring a glazed crock from Stillwater Rock for her mint.
Thank-you gift — A tray of pepper and tomato seedlings.
1.9. Jonah Pike, 24 — A passing salt cutter
Why — He has had enough of rolling oil jars from one hold to another and wants a shelf that stays level.
Job — Stores keeper. He stocks lamp oil, wick and spare twine at the village supply stall.
Home — Small, on a dry path between the docks and the store.
Arriving — “Keep the oil upright by the door. We can carry it straight to the store from there.”
At work — “Bring the old wick when you need another. I stock both widths.”
Quiet evening — “The shelves are full for once. I’ll see how long that lasts.”
Request — Bring two lidded oil jars from Stillwater Rock for the supply stall.
Thank-you gift — A stoppered flask filled with lamp oil.
1.10. Esther Vale, 61 — Palm Ring
Why — She wants a quiet room near the landing so people can reach her when the boats stop running.
Job — Midwife. She tends village families and stocks clean linen and soap at the care shelf.
Home — Large, with a quiet room away from the boat shed.
Arriving — “Leave the path to my door clear. Someone may come looking for it in the dark.”
At work — “Put the clean linen in the top drawer. Keep the work rags below.”
Quiet evening — “You can sit on the step. I’ve finished putting things away.”
Request — Bring a bolt of plain linen from Gullhaven for her care shelf.
Thank-you gift — A stitched linen cradle blanket.

2. House styles

2.1. Palm-roof houses

* Small — Thatch hut. Timber, palm thatch and cane. A low roof hangs over a single shutter and a narrow doorstep.
* Medium — Palm cottage. Timber, palm thatch and lime plaster. White walls sit under deep eaves with space for a bench.
* Large — Palm veranda house. Timber, stone footings and palm thatch. A broad shaded veranda runs past the front rooms.

2.2. Shingled houses

* Small — Shingle cabin. Timber, wooden shingles and stone piers. A steep roof sits over a short flight of steps.
* Medium — Boarded cottage. Timber, wooden shingles and lime plaster. Wide boards frame a plastered doorway with a small porch.
* Large — Shingle house. Timber, wooden shingles and stone footings. The main roof runs down over a side room with its own door.

2.3. Stone houses

* Small — Limewashed hut. Fieldstone, lime plaster and palm thatch. The whitewashed walls have a deep window opening and a broad sill.
* Medium — Stone cottage. Fieldstone, lime plaster and timber shingles. A timber lintel spans the door beneath a short shingled hood.
* Large — Courtyard house. Fieldstone, reclaimed coral rag, lime plaster and timber shingles. Low white rooms look onto a paved yard sheltered from the wind.

3. Village events

3.1. The first wedding
The couple say their vows beneath the dock awning after the last boat ties up. The guests carry the benches to the beach for supper.
“Leave the awning up until the bread’s cut. There’s still rain out by Whalebone.”
3.2. A birth
Esther leaves the house at dawn and tells the waiting neighbours that the parent and baby are resting. By evening there is bread on the doorstep and the landing path has been swept.
“Leave the loaf on the bench. They’ve just got some sleep.”
3.3. A boat launch
Cadan and Sennen lower a new boat down the slip on the flood. The boat floats clear and Sennen walks beside her with the bow line.
“Keep hold of the line till she’s clear of the ways.”
3.4. Harvest supper
Salome brings tomatoes, peppers and breadfruit from the gardens. Beatriz sets a long board under the eaves for the crew coming off the water.
“Take the breadfruit while it’s hot. The tomatoes will wait.”
3.5. Storm night
The villagers move the small boats to the inner berth and carry the loose baskets indoors. When the wind eases, the landing keeper checks the steps before anyone goes down.
“Bring your wet coat in. The boats can wait till we can see the boards.”
3.6. A trader’s market day
A cutter unloads oil, jars and cloth at the dock, and the villagers set clean boards across spare casks for stalls. Fishers bring smoked mullet down from the racks to barter before she sails.
“Try the jar lid before you take it home. Some fit better than others.”

4. The relit Lantern Cays light

4.1. The beam becomes visible between the outer cays on clear nights at Driftwood Key.
4.2. The lookout records the first evening the light shows from the tower.
4.3. Fishers stay for the dusk bite when the tide is fair, using the light to pick out the cays on the way back.
4.4. Boats waiting for daylight can hold outside the sandbars with the light in sight.
4.5. The landing keeper moves the island lamp to the inner steps so returning crews can distinguish the berth from the light offshore.
4.6. Jonah keeps a jar of lamp oil set aside for Ada’s next supply boat.
4.7. Villagers start walking down to the dock after supper to see whether the light shows through the haze.
4.8. First-light toast — “To Ada, and to the hands that carried the oil.”

5. Driftwood Key notice board

5.1. Fresh tin bread at Beatriz’s bench on Fridays. Six coins a loaf.
5.2. Bring marked nets to the loft on Monday. Small tears go on the near rack.
5.3. Glazed water jars at Endellion’s yard. Eighteen coins with a lid that fits.
5.4. Keep the slip clear on Thursday morning. The new boat goes down on the flood.
5.5. A trader sets out cloth and lamp oil at the dock on Saturday.
5.6. Leave lamp oil for the Lantern Cays at the store by Wednesday evening.
5.7. Harvest supper under the house eaves on Sunday. Bring a bowl and a spoon.
5.8. The outer steps are loose after the storm. Use the inner landing until they’re mended.
