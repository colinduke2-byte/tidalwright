# Gullhaven: hand-over (duet, 22 December 2026)
Branch `wip/duet-gullhaven` (from `demo/v47-before-the-plan`, 55dfb3a), pushed.
Main untouched, no pull request, nothing published. This is the final version of the night's work. **Nothing here has been seen in the real game.** Shapes and light were judged in a rough software renderer only.

## What changed
- **Night** (town-light.js, town.js updateLights, town-kit.js): lamplight baked onto streets, walls, steps, props and quay, blocked by houses, dimmed by haze and rain, gone by 740 m; 195 windows each with their own hours (lit: dusk 113, 21:00 100, 23:00 51, 3:00 1, 6:00 45, noon 0; far town follows the same hours); 8 door lanterns; the borrowed lamp slots ease from lamp to lamp and one lights the water; lamps come on dimmer in a dark storm by day.
- **Gardens, walls, lanes** (town-yards.js): 12 walled cottage gardens, terraces, allotment, orchard, school yard, step handrails. Every wall has a collision box; every garden has a way in.
- **Trees and shore** (town-green.js): 45 or more wind-bent trees, hedgebanks, ivy, a boat park, net boxes, washing. Near and far versions match.
- **Buildings and quay** (town-dress.js): gutters, slate-hung walls, corner stones, outside stair, creepers; hand crane, scale, nets, fenders, four steps to the shore; chimney smoke by the hour. Dormer backs that were open are closed.
- **Streets and square** (town-kit.js, town.js): a lamp stood in the middle of the combe street, now on the verge; kerbs and grass no longer cut across the square and junctions; the square has a design; flags face up.
- **Townsfolk** (town-day.js, folk-acts.js, town.js): a plan for the day with work, midday meals, talk and evenings; everyone indoors in a storm within about a minute; they glance, nod, wave; react to a big fish, a sale, your boat coming in. No new words. The contact shadows never drew (count 0, and wound face down): both fixed, so people on Driftwood Key get them too.
- **Night, second pass**: lamps come on in turn at dusk; five more lamps, job board and stall lanterns, riding lights on the moored crabbers; missing lantern glass fixed; the haze now dims lamplight by distance at each point, so a lamp beside you stays bright in fog.
- **Things you could walk through** now stop you (tables, carts, benches, steps); the cradle is off the street; the slip has a ramp.
- **People stand on the paving**, 5 cm up, with their shadows, not in it. The square's compass star faces up.
- **Lighter to draw** (town-lod.js): the near town is drawn in areas, so what is behind you is skipped.
- **Speed**: streets and slip build in small steps; an unloaded town's meshes (about 20 MB) are no longer kept.

## Numbers
| | base | now |
|---|---|---|
| Near town, triangles (tests' count) | 92,821 | 177,984 |
| Lamplight mesh, night only | 0 | under its 38,000 cap |
| Draw calls | | day about -2, night +2, people up to +3, areas up to +8 |
| Updates to build the town from nothing | 126 to 146 | about 245 to 315 on this machine |
Older saved figures put the fullest Gullhaven harbour view at 1.31 M triangles and 293 calls; this would add about 83 k by day and 125 k at night, so about 1.44 M before the areas, which took about 9% off the town's own share of the harbour view in our estimate. The home-islands work adds to the same views: measure them together (views.mjs).

## Tests (node, all pass unless said)
New: tests/town/night-node, yards-node, dress-node, green-node, streets-node, folk-day-node, cost-node, clash-node, lod-node. Also plan-node, folk-acts, builders-node, near-node, lights-node, layout checks and fixes, place-node, milestones, people, barks, living, sell-rules, coophome rules, walk-slope, ledger, frame-grant, static-matrix, instup, uploads-c, both lints. After the last merge the town tests, plan-node, folk-acts, builders-node, near-node, lights-node and both lints were run again; the others last ran on the 1:33 AM version.
- **Fails:** `tests/region/town-steps.mjs`, the 30 ms row: one townsperson's rig (character.js) takes 22 to 57 ms on this machine (24 ms, a pass, in one quiet run); the untouched base fails it too.
- **Fails:** `tests/region/module-table.mjs`: the six new modules need a line each in regions/modules.js (not my file), below.
- **Test edits to know about:** town-steps' pinned triangle count renewed (the old pin was already stale at base: 93,788 against 92,821); lights-node's "steep street" row reads treads from the mesh instead of spying on boxes, same limits; dress-node's kit pin skips the new door lantern; cost-node's ground-lookup limit went from 62,000 to 66,000 after the trees came in.
- **Not run:** anything that opens a browser.

## Look at on screen
1. Night from the quay, tavern and combe street: brightness, shimmer of the lamplight at distance, water glitter, bloom.
2. Three shaders have never been compiled: the smoke, the lamps' dusk order, and the haze on lamplight. Check the console.
3. The harbour from 1.5 km, 750 m (near and far swap) and the helm; frame rate and any hitch on arrival.
4. Walking: gates, lane, the steps off the quay, boarding at the berth; the foot camera near garden walls.
5. People: shadows (on Driftwood Key as well), midday tables, a storm, landing a big fish on the quay.
6. Run views.mjs, folk-props, town-test, night, coop-town, eloop.

## Risks
- `parts.mesh` and `parts.lampMesh` no longer stand in the scene. What is drawn is in `parts.lod.chunks` and `parts.lampParts`; count triangles by drawRange.
- The patch of light from an open door hangs about 2 s while the door swings shut.
- "Talk to" is off while people shelter, so a favour or a story step can wait out a storm. The written storm lines will rarely be heard now.
- Greetings, reactions and exact positions are each player's own in co-op; the day plan is shared.

## Wanted in other people's files
- regions/modules.js, after `'town-kit.js'`:
```
  'town-light.js': ['home-bound', 'Gullhaven lights'],
  'town-yards.js': ['home-bound', 'Gullhaven gardens and walls'],
  'town-green.js': ['home-bound', 'Gullhaven trees and shore'],
  'town-dress.js': ['home-bound', 'Gullhaven buildings, quay and smoke'],
  'town-day.js': ['home-bound', 'Gullhaven townsfolk day'],
  'town-lod.js': ['home-bound', 'Gullhaven drawn by areas'],
```
- Home islands: trees and hedges just behind the town (v = -81 on the west, behind loft1 and loft2) would close the bare strip above the roofs.
- docs/BACKLOG.md: the folk shadow item is done. Gullhaven's floating pebbles were already fixed (BACKLOG line 972).
- villagers.js was not touched. No wording needs approval.
