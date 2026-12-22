# Tidewright far islands and towns: hand-over (branch wip/duet-far-islands)

Base: demo/v47-before-the-plan (55dfb3a). Main untouched, no pull request, demo not published, 2:15 AM plan untouched.
Pushed. Merges cleanly with wip/duet-ground, -gullhaven, -driftwood and -home-islands (git merge-tree, 06:36 UTC).

## What changed
| Place | What a player notices | Files |
|---|---|---|
| Brightwater | The bare green is now clover and grass cushions, trodden sand, a ring of coral stones, mats, a sea almond with a seat, drums, a drying frame, planted beds. Crushed-coral paths join jetty, green, stall, shed, houses and the ocean beach. Five kinds of yard, four outriggers drawn up, nets on poles. Tall swept roof on the meeting house. Path lanterns, lagoon windows on the stilt houses | regions/coral/village.js, village-green.js (new), village-lights.js, people.js (one person's evening place, one watch place) |
| Ringwater | Lobed ring, uneven shallow channels, storm ridges, hollows, hooked spits, leaning palms; a footpath to both tips with a well, log seat, old outrigger, hearth, fish weir | regions/coral/islands/ringatoll.js, plan.js |
| Shearwater | Two peaks round one valley, headlands and bays, banded basalt cliffs, black coves, a stream, a path from the landing to the summit | regions/coral/islands/highisle.js |
| Ravenhithe | Hall with stepped roofs and a spire, back row raised so it shows, dry-stone street walls with gates, drain, paved green with well and mast, tall cod frame, beach boats, footpaths, hay racks, sheepfold; 15 lanterns that show at sea all night | regions/north/town.js, town-parts.js (new), lights.js |
| Longfjord (I-13, outer coast only) | Coves with shingle, small bays, sea cliffs, off-lying rocks, a 68 m landfall stack, gullies that wander, plateau drifts and knolls | regions/north/islands/fjordland.js, layout.js, ice.js |
| The Skerries | Every rock its own shape, ice-smoothed one side and broken the other; two cobble landings; Puffin Stack with two tops and a notch | regions/north/islands/skerries.js |

Older faults fixed on the way: the village path ran through the stall counter, the shed path through its back wall, the lookout path under the meeting house (you now stand on its floor), fish-rack colliders a quarter turn off, canoes with no collision, a crate blocking the jetty neck, a Ravenhithe path through the boat shed.

## Second round (merged after the first version)
- **Daily life in both towns** (regions/coral/folk-life.js, new): people go in when a squall or gale comes and come back out after; stall keepers stay at their covered stalls, so trading goes on. They turn to look at you, your boat or a big catch, a few at a time. Some meet at noon and in the evening. Nobody shares a spot any more. Derived only from the shared weather clock and hour, nothing saved, no new words.
- **Two old bugs:** Ravenhithe's people never got their tools, work poses or foot shadows (one missing link), and stood 0.3 m deep in the hall floor. Both fixed.
- **Story stones and Longfjord's cairns** remade, each different, in the same places with the same text, and now solid.
- **Shearwater:** basalt columns on the summit, a falling spring, a landing and seats at the bird cliff.
- **Longfjord:** the merged props mesh is built in slices, so its last build step is under 6 ms (was 31 to 34).
- **Taken back out:** new shapes for Longfjord's inner walls (commits efeae76 and 578df2a, reverted by a32d4ee and ba3b4e4). They looked better, but a review found ways to climb them. A flood fill confirms today's walls hold a walker at 2 m in the places that failed. To bring them back, keep a band steeper than 1.25 over every debris cone and test with a flood fill, not a straight climb.

## Decisions for the lead
1. The Ravenhithe tools fix adds up to 13 draw calls by day (about 5 in the evening) and roughly 0.1 to 0.5 ms a frame in node. The last recorded town view was 133 of 320 calls. To undo it, remove the `V.pr = {...}` line in regions/north/town.js.
2. Three test limits were RAISED for the remade stones and cairns: 1,000 to 8,000 triangles in coral-story.mjs and structures-d-node.mjs, 6,000 to 8,000 in north-story.mjs. They now draw 7,350 and 6,542 triangles, still one draw call each. If you don't accept that, revert 17879d2.

## Cost (node counts; near group unless said)
| | Before | After | Calls |
|---|---|---|---|
| Ringwater with Brightwater | 243,976 | 243,829 (cap 250,000) | 38 to 35 |
| Shearwater, with plants | 240,311 | 247,725 (cap 250,000) | 47 to 48 |
| Longfjord with Ravenhithe | 264,960 | 267,623 (cap 275,000) | +2 near, +1 far |
| Skerries | 68,338 | about 84,000 | 33 to 35 |
| Story stones / cairns | 984 / 4,488 | 7,350 / 6,542 | 1 each, unchanged |
height(): Ringwater 0.25 to 0.6x, Shearwater about 0.4x, Longfjord 0.5x in the channel, 0.8x in the ice field, up to 1.3x on its south-east coast and mouth, 1.4x in shallow water off it.
Estimate for the north's tightest view (fjordboat-helm-full, 1.25 M before, cap 1.3 M): 1.26 to 1.275 M. NOT measured: it needs tests/perf/views.mjs in a browser.

## I-13: what was held back
- Height cost: solved in the north-ice field (cheaper than v47 there). The missing plateau rock pile: flora scatters rocks in sequence, so any shore change moved them; three piles now have fixed places.
- Left out: the side arms (their shores aren't dressed) and the bend (it moves water where a saved boat may lie).

## Please look at, in this order
1. tests/perf/views.mjs --regions (north and Skerries views), then the arrival at both regions for hitches.
2. Old saves: the new rocks and stack off Longfjord's outer coast fill about 2.7 ha of water 40 to 145 m offshore. A boat saved exactly there loads inside rock. (Later the same night: `floatFree` on wip/duet-home-islands covers this, see README.md.) Suggested guard for index.html:605, untested, right after boat.position.set(...): if outside home and world.groundAt(boat) > -0.5, step outward in a spiral until it is deeper than 3 m.
3. Brightwater and Ravenhithe at night from 600 m and 2 km: lantern strength and far points.
4. Walk: Brightwater's green to the ocean beach, Shearwater's path to the summit, both Skerries landings, Ravenhithe's street.
5. Watch both towns through a squall, and trade at a stall during it.
6. Sail Longfjord's south-east coast to the stack; dive one of the off-lying rocks.
Nothing here was seen in the real game: no browser runs in this workspace. Pictures, kept outside the repository, are flat-lit drawings of the real shapes and colours.

## Wanted in others' files
- docs/TESTING.md and docs/BACKLOG.md: rows for the new tests and for I-13.
- If the region moves by changing AT, local shapes stay the same. Shifting the ISLANDS records changes them, as at v47, because noise reads world positions.

## Wording needing approval
None: no player-read text was added or changed.

## Tests (node, final code 689d01c)
75 test files and the test lint were run. All pass but six files, and each of those also fails at 55dfb3a on this machine: layout/float-node (Stillwater blowhole), region/coral-life (home encounter hash), region/north-life (same hash, and the 30 ms colony step), region/north-boats (step timings under load; passed when run alone), region/atlas-imports and region/systems-ctx (index.html wiring).
New tests: region/coral-green-node, coral-ringwater-land-node, north-town-street-node, story-stones-node, town-days-node, land/isles-node, p14/longfjord-coast-node. The three raised limits are listed above. Two other checks were adapted: north-town-p14 counts the hall's five new panes, coral-village-p14 waits for lights that are now built in slices.
Not run: every browser test (views, gate, tour, walk, voyage, demo-check).
