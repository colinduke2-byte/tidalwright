# Home islands' land: hand-over
Branch `wip/duet-home-islands`, from `demo/v47-before-the-plan` (55dfb3a), pushed. `docs/HOME-ISLANDS.md` in the branch says what is where. **Final version**, 22 December, 2:40 AM ET.

## What changed
- **Gullhaven:** two farms, about 39 plots with walls, hedges and gates, sheds, a sheepfold, copses, and a walk round the cliffs that joins the lookout trail, the arches and the town's streets.
- **Emberpeak:** walled gardens and a cane ground, a shore walk, lava flows and slips on the cone, two new lava benches. The rope bridge now meets its trail (it stood in a ditch).
- **Whalebone:** a ruined station with lost fields, a goat pen, paths, and two basalt points that end the round outline.
- **Palm Ring and Lantern Cays:** a copra yard, a keeper's garden, groves, paths; ragged lee motus.
- **Tangle Isles:** worn banks, forking creeks, five huts with garden beds.
- **Stillwater Rock:** two worn ways and a windbreak.
- **Last pieces:** Gannet Arch, the Keyhole and the Tide-gate cave as bedded chalk; granite tors on Stillwater Rock and a summit that keeps its shape from afar; Whalebone's moor, columns and whale skeleton; beachrock, rubble and sandy ground on Palm Ring and the Cays; the six places a diver visits.
- **Old saves:** a boat saved where land has grown is set in the nearest water, and one saved at anchor is anchored again there (`save-place.js` floatFree, tested with the game's own boat).
- **Lighthouse and the sea landmarks:** stonework, weathering and matching far versions. Collisions, places, light and words as before.
- **Plants and animals:** eleven plant models rebuilt, woods with edges instead of dots, animals that use the farms.

## Joining the branches: read this first
Tried in a throwaway checkout: this branch + `wip/duet-ground` + `wip/duet-gullhaven`.
1. **trails.js clashes with wip/duet-ground, nowhere else.** Ground draws the trodden ways in the ground's shader (`ground-ways.js`). Keep this branch's block in `buildFootpaths`, but gather a path's mesh only `if (T.mesh)`, and make the `isle-footpaths` mesh only when `pos.length` is above 0: it then holds just the cut steps' timbers. The joined file is `join/trails.js`. Ground gives each island one path colour, taken from its first path.
2. **Gullhaven's new gardens stand on six of this branch's paths** where they come down to the town (hill, garden, headland, cove, terrace and foot path). Git shows no clash, but walkers are blocked. `join/town-yards.patch` (two lines in `town-yards.js`: gardens and trees keep off the island's paths) cures it. With it, town-join, yards, green, clash, plan and streets tests all pass.
3. `regions/modules.js` still needs Gullhaven's own new modules (its report lists them).

## Cost (worked out in node, on top of the browser numbers in BACKLOG)
- Gullhaven harbour: about 1.44 M triangles and 291 calls with this branch alone (was 1.34 M, 270). `wip/duet-gullhaven` adds about 83 k by day and 125 k by night there, so **together about 1.52 to 1.57 M** of the 1.7 M allowed. Keep further Gullhaven additions small.
- From a ship in the harbour: about 1.51 M with this branch alone, so **together about 1.60 to 1.64 M**. That is the tightest view: measure it first.
- On foot in Gullhaven: at most about 1.41 M, 236 calls, this branch alone.
- Whalebone's near group grew 7.5 % in the last round, a little over the 6 % aimed for.

## Tests on the final version
Pass: farmland, far, arches, sea landmarks, town-join, view-cost (Gullhaven, Whalebone, Stillwater, Palm Ring), flora, flora regions (all seven), walk-slope, landforms, landforms14, layout float and fixes, dock depths 32/32, saves place, float-free, farm animals, landlife rules, builders, build-steps, twin-material, module table, modules lint. No existing test was loosened. layout/float-node, which failed before this work, now passes.
Whole node suite, this branch against its base (100 s limit a test, busy machine): 302 pass here, 300 on the base; most of the rest need a browser and fail on both. 27 timed out on both and say nothing.
**One test is newly failing:** coral/region-node, "the home coral reefs are as on main". 223 of 13,787 colonies at Palm Ring sit up to 6 cm higher or lower, because the sea bed there changed a little; none moved sideways. The expected number was left alone: if you accept it, set the hash to 6bb9be86.
Fail here and on the base: region/atlas-imports, region/systems-ctx, region/gate, coop/wire-frame.
`outposts-sites.js` was written again with builders-node `--write`: all six sites are the same to the bit, only the probe heights near them changed.

## Not seen on screen: please look at
1. Gullhaven from the harbour, then a walk from the school to the hill farm and round the cliff path: wall look in toon light, crops, paths appearing at 320 m, frame rate (tests/perf/views.mjs).
2. Emberpeak's rope bridge on foot (tests/isle4/trail.mjs) and the cone's colours.
3. The lighthouse inside and out by night; the Needle and Kestrel at the far to near swap.
4. The Tangle Isles' creeks at low water and sailing the channels.
5. The shift from far to near on each island at about 1.2 km.
6. An old save with the boat, at anchor, off Whalebone's north beach.
7. The diver's fan garden: its new sea fan shader (key `lm-fan`) has never been compiled.
8. Stillwater Rock's summit mesh switching on at 330 m, and the Tide-gate stand-in at 320 m.

## Words needing Colin's OK
None. No player-read text was added or changed.

## Wanted in others' files
- `shore.js`: `dressShore` leaves a collider where a rock was refused (invisible bumps); push it only when something was placed. A far model for `windtree`. The field walls' shadows could use their far model (one line, ready in our notes).
- `mangroves.js` about line 409: trees taken out by CLEARINGS keep their trunk colliders.
- `islands/cliffs.js`: the far cliffs' grass lip is about three times too deep; some of the island's stones lie on the quay street.
- Gullhaven's arch pillars in the height field poke past the new rock a little from 150 m on; a slimmer pillar changes collision.
- `shared.js` twCausticUw: the light pattern on the sea bed stretches into streaks far from the origin, because its scale changes with depth.
- The lamp room's clockwork, low beachrock and some of Stillwater's slabs have no collider.
- `birds.js`: Gullhaven, Palm Ring and Tangle have farm perches and no bird using them.
