# Layout review (Phase 8, December 2026)

A review of the island and town layouts against what the docs say they should be: where the named places sit, how
the towns are laid out, whether docks reach water, whether buildings sit on the ground, and whether each region reads
as its own place. It ends with a build plan for a wave of agents and the conflicts with the Phase 8 agents.

Coordinates are world metres: x east, z south (north is -z, as on the compass and the map). "LAT" is the lowest
spring tide, 1.15 m below mean sea level. Draughts used: skiff 0.5, dinghy 0.8, sloop and cutter 1.65, schooner 1.8,
smack 1.9, three-master 1.95, yacht 2.65 m.

## How this was checked

The game's own code builds the ground and the layouts in node, so every number here is what the game computes.

| Tool | What it does |
|---|---|
| `tests/layout/world-node.mjs` | Builds the whole world in node (every island kind plus ruins, landmarks, seafloor and discovery ground mods). |
| `tests/layout/collect-node.mjs` | Gathers every placed thing: islands, island docks and landmarks, the home dock, hut and fire, the Gullhaven town layout (`createTown`), home and settler plots, outposts, landmarks, ruins, carvings, dive marks, the lighthouse, event spots and the seafloor layout. |
| `tests/layout/checks-node.mjs` | Ground under every footprint (buried walls, tall plinths), overlaps between buildings, clashes with fixed objects, street and trail grades, water at each dock head at LAT, outpost sites, dive landings, carvings, lamps and island spacing. |
| `tests/layout/maps-node.mjs` and `tests/layout/sheet.mjs` | Top-down maps from the real ground and paint, with labels, footprints, docks and lines drawn over. |
| `tests/layout/shots.mjs` | In-game screenshots at 11:00, 1280 x 720 (see the screenshot section for what was captured). |
| `tests/layout/fixes-node.mjs` | Regression test for the fixes made in this review (see "Fixes made"). |

Run them with `node --import ./tests/reef/register.mjs tests/layout/<file>` (the node tools) or
`node --import ./tests/zone/on-index.mjs tests/layout/shots.mjs` (the browser shots).

## The sea as a whole

Map: `p8shots/layout/map-sea.png` (16 m per pixel).

- Eight islands at 2.3 to 3.6 km centre to centre, with 1.7 to 2.8 km of open water between their shelves. That is
  20 to 40 minutes under sail in the game's boats: believable for a home sea, and nothing is crowded.
- The named places sit where the docs put them: Gullhaven north-west of home, Palm Ring north-east, Lantern Cays far
  east, Emberpeak south-west, Tangle Isles south-east, Stillwater Rock far west, Whalebone far south with the trench
  beyond it.
- **Problem (regions, high):** every island shelf and every zone is a perfect circle or ellipse when seen from above.
  On the sea map the shelves look stamped out with a compass. Real shelves follow the island: longer down-wind and
  down-current, cut by channels, joined by banks between near islands. This is the biggest single thing that makes
  the regions look artificial from the air and on the in-game map.
- Text and compass words were checked against real bearings (all event spots, landmark notes and rumours, story
  sites, discoveries and the lighthouse log). Five were wrong and are fixed (see "Fixes made").

## Per island

### Driftwood Key (home), centre (0, 0)

Maps: `p8shots/layout/map-isle-home.png`, `p8shots/layout/map-town-driftwood.png` (0.2 m per pixel).

Verdict: **works, but crowded and unconnected.** 12 home plots and 11 settler plots on about 110 x 90 m of land.

- Jetty from (0.5, -23.8), 27 m long: 2.3 m of water at LAT at the head. Every boat fits but the yacht (2.65 m) at the
  lowest springs. Good.
- Campfire and hut on the north-west beach, clear of everything. Good.
- **Problem (high): settler plots face the middle of the Key with their backs to the sea** (p1 to p11). Fisher
  families build facing the water and the landing. Turned the other way they also present blank backs to anyone
  arriving by boat.
- **Problem (high): tall plinths.** Floors stand 1.6 to 2.2 m over the low side of the ground on the trophy room
  (-10, -10), garden (-11, 15), workshop (27, 3), boatshed (53, 23) and settler plots p1 (34, -21), p6 (-28, 25),
  p7 (-18, 31), p8 (-6, 31), p10 (-27, 8), p11 (25, 13). From the beach they read as boxes on stilts of rock. They need
  terracing (cut the uphill side, step the floor) or to move to flatter ground.
- **Problem (medium): no paths.** Nothing links the plots to each other, to the jetty or to the hut. A Key with 23
  buildings needs a shore path and two or three footpaths up the hill.
- Fixed: the Pointers stone stood inside settler plot p3 and the Twins stone 1.2 m behind p1's back wall.
- Info: the atlas note says the home reef lies "south-east"; the reef is north-east of the Key. Left for the writer
  pass (it is player-facing text in `atlas.js`, owned by nobody this wave).

### Gullhaven, centre (-1600, -3300), radius 650

Maps: `p8shots/layout/map-isle-cliffs.png` (2 m per pixel), `p8shots/layout/map-town-gullhaven.png` (0.25 m per pixel).

Verdict for the island: **the right island in the right place, but too round and too even.** Chalk cliffs, downs,
the Stacks to the north, Gannet Arch east, the Keyhole west, Tide-gate cave north-west. All named places are where the
docs and NAMES.md put them. The coast is a near-circle with even cliffs all the way round; the drafts ask for
headlands and coves.

Verdict for the town: **too small and laid out as a single ribbon; it does not read as the only real town of the sea.**

- The harbour is a narrow inlet on the south-east side, facing home and sheltered from the north-west. Right side.
- The quay at (-1543, -3056.5) runs 29 m east into 3.1 m of water at LAT: every boat fits, yacht included. Good.
- The slip at (-1479.8, -3146) to (-1496.9, -3137.7) is 3 m from the second net loft: tight but workable.
- **Problem (high): 13 small buildings in one row along a single shore lane** round the head of the inlet (office,
  second loft, cottage 2, chandlery, tavern, cottages 0 and 4 on the west bank facing east; cottage 1, first loft, slip
  shed and cottages 3 and 5 on the east bank facing south-west). There is no second street, no square, nothing up the
  combe behind. The street itself is fine (20 points, steepest 2.1 %).
- **Problem (high): places the text names are not built.** The cannery, the fish market, the school on the hill, the
  harbour museum, the aquarium and the ice house all appear in dialogue, jobs or notes and have no building.
- **Problem (medium): cottage 2 is in a second row** 12.6 m back from the street, facing the back of the second loft,
  with no way to its door.
- **Problem (medium): cottages 4 (-1553.7, -3062.4) and 5 (-1441.4, -3105.7)** have 0.3 m of ground above the
  floor on the uphill side: the back walls are buried.
- **Problem (medium): stale keep-clear rules in `town.js`.** The wooden dock and two sheds that `cliffs.js` used to
  build at the head of the inlet are gone (TOWNS-AUDIT G7), but the town layout still keeps clear of them, so the
  best flat ground at the head of the inlet is left empty.
- **Problem (low): the head of the inlet is a wide tidal flat**, so at low water the town looks out on mud on one side.
  Fine for a fishing town if it is meant; it should then carry the slip and the hard, not empty space.
- The Scorpion stone stands 6.6 m from the end of the street. Good.

### Palm Ring, centre (1900, -1300), radius 420

Map: `p8shots/layout/map-isle-atoll.png` (1 m per pixel).

Verdict: **reads as an atoll; too regular.** Ring of motus with one boat pass on the south-west, lagoon 5 to 8 m deep,
the sunken town in the lagoon, the reef edge hut on the north motu.

- **Problem (high): the dock is too short.** The dock at (1826.7, -1087.6) is 14 m long and has 1.5 m of water at LAT:
  dinghy and skiff only. The lagoon reaches 5 to 8 m a short way out; about 20 m more would take every boat but the
  yacht.
- **Problem (medium): the ring is compass-regular.** Motus evenly spaced around an almost perfect ellipse. Real atolls
  are lopsided: wider and with bigger motus on the windward side, gaps and a broken reef flat on the lee.
- The Reef edge hut has 1.0 m of water at its jetty at LAT. Acceptable for an outpost reached by dinghy; say so in
  the outpost text or lengthen it.

### Lantern Cays, centre (4300, -300), radius 360

Map: `p8shots/layout/map-isle-cays.png` (1 m per pixel).

Verdict: **the cays themselves look right; the seabed round them does not, and the keeper's jetty is dry.**

- **Problem (high): the keeper's jetty is dry at low water.** 29 m from (4280.4, -276.4), 0.4 m of water at the head
  at LAT: nothing floats there. The sand bar round the cays is only 1.15 m deep.
- **Problem (high): the Cay landing outpost sits on the keeper's jetty.** Its jetty starts at (4280.3, -274.8), the
  same root as the keeper's, at 37 degrees to it, and its hut at (4289.8, -287) stands on Ada's path, 21 m from the
  tower. With the keeper's ground excluded, the outpost site search finds no other site on the Cays. The outpost
  should become "repair and lengthen the keeper's jetty" instead of a second jetty.
- **Problem (high): the cays stand on a rectangular bench.** On the map the shelf round them has straight edges and
  square corners at 30 to 40 m depth (`islands/cays.js`, the bench drop and width). It is the clearest single shape
  error in the sea.

### Emberpeak, centre (-2700, 1500), radius 520

Map: `p8shots/layout/map-isle-volcano.png` (1.5 m per pixel).

Verdict: **a strong volcano; the coast is too round and the ridges too regular.** Crater lake, steam vent, hot
springs, black sand cove west, Ember beach east, the trail, rope bridge and two lava arches all sit where the docs say.

- **Problem (medium): the coast is a near-circle and the lava ridges run out from the crater at even angles**, like
  spokes. Real cones have a breached side, lava deltas and gullies of different lengths.
- **Problem (low): the lava bench seafloor patch (`seafloor.js` BENCH) has a blocky outline** north-west of the island.
- Cinder shelter outpost: 3.1 m of water at LAT. Good.

### Tangle Isles, centre (2300, 2500), radius 380

Map: `p8shots/layout/map-isle-mangrove.png` (1 m per pixel).

Verdict: **reads as a mangrove maze from the boat; from above it is a city grid.**

- **Problem (high): the channels are ruler-straight** and cross at near right angles, so the islets look like city
  blocks. Mangrove creeks meander and branch like a river delta, narrowing as they go in.
- **Problem (medium): the Root landing outpost** (jetty from (2157.1, 2417.5)) stands 20 m from the hidden Still Pool
  (2181, 2430) with a lit beacon. It gives the hidden place away. Move it at least 80 m off, out of sight of the pool.
- Grandmother Tree, Still Pool and Root Bridge dive are where the docs put them.

### Stillwater Rock, centre (-4300, -1900), radius 200

Map: `p8shots/layout/map-isle-kelprock.png` (1 m per pixel).

Verdict: **right.** A small steep rock with the cairn on top, seal ledges south and the Kelp steps outpost on the
west (1.7 m at LAT). The kelp shelf round it is a perfect circle (the general shelf problem above).

### Whalebone, centre (700, 5700), radius 460

Map: `p8shots/layout/map-isle-whalebone.png` (1.5 m per pixel).

Verdict: **right in substance, round in shape.** Whale skeleton and the broken old jetty on the north beach, the Lee
berth outpost on the west (2.3 m at LAT), Long Face dive on the east, the Cleft canyon cut into the north shelf and
the Whalebone Wall dropping to the trench in the south.

- The old jetty, 44 m from (566.8, 5407.4), has 1.0 m at LAT (skiff only). It is broken by design; fine.
- **Problem (medium): the island is a round blob** with one bump on the south-east. The drafts describe basalt
  bluffs on the far side and coves; the coves sit at angles 1.95 and -0.2 rad in `islands/whalebone.js` but barely
  show at this scale.

## Ranked problems

| # | Severity | Problem | Where | Owner this wave |
|---|---|---|---|---|
| 1 | High | Gullhaven is one row of 13 buildings; named buildings missing (cannery, fish market, school, museum, aquarium, ice house) | `town.js` layout, around (-1530, -3080) | harbour (W1) |
| 2 | High | Island shelves and zones are perfect circles and ellipses | `atlas.js` shelf radii, `world.js` / `terrain.js` shelf | shores (Phase 8) and shelves (W4) |
| 3 | High | Lantern Cays keeper jetty dry at LAT (0.4 m); Cay landing outpost duplicates it | `islands/cays.js`, `lighthouse.js`, `outposts.js`, (4280, -276) | docks (W3) |
| 4 | High | Lantern Cays rectangular seabed bench | `islands/cays.js` bench | landforms (Phase 8) |
| 5 | High | Tangle Isles channels ruler-straight | `islands/mangrove.js` | landforms (Phase 8) |
| 6 | High | Driftwood Key: settler plots face inland; 10 buildings on 1.6 to 2.2 m plinths; no paths | `settlers.js`, `home.js` PLOTS | key (W2) |
| 7 | High | Palm Ring dock 1.5 m at LAT | `islands/atoll.js`, (1826.7, -1087.6) | docks (W3) after landforms |
| 8 | Medium | Root landing outpost beside the hidden Still Pool | `outposts.js`, (2157, 2417) | docks (W3) |
| 9 | Medium | Gullhaven: stale keep-clear rules; cottage 2 has no access; cottages 4 and 5 buried uphill | `town.js` | harbour (W1) |
| 10 | Medium | Emberpeak round coast and spoke ridges; Palm Ring compass-regular; Whalebone and Gullhaven round | `islands/volcano.js`, `atoll.js`, `whalebone.js`, `cliffs.js` | landforms (Phase 8) |
| 11 | Low | Lava bench patch blocky | `seafloor.js` BENCH | W4 |
| 12 | Low | Leftover wording: atlas zone id `deep-north` is the southern trench; `wrecks.js` line 820 comment says the submarine lies north of Whalebone (she lies south); discovery "Wren north of Whalebone"; two places called "The Blue Hole" (landmarks.js at (-1900, -500) and the discovery carve in Palm Ring lagoon); atlas note "south-east" for the home reef | `atlas.js`, `wrecks.js`, `discoveries.js`, `landmarks.js` | words (W5) |
| 13 | Info | Dive marks The Ladder, Blue Bowl and Sand Notch close at the lowest springs (3.2 to 4.3 m of water, need 4.0 to 4.9 m) | `cliffdive.js` | by design; keep |

## Fixes made in this review

Each is covered by `tests/layout/fixes-node.mjs` (stones on dry ground, at least 2 m from every home and settler
plot, no obstacle within 2.2 m; every compass word in event spots, landmark notes and rumours, story sites,
discoveries and the lighthouse log within 67.5 degrees of the real bearing).

| File | Change |
|---|---|
| `carvings.js` | The Pointers stone moved from (-34, -16) (inside settler plot p3) to (-32.5, -21.5). The Twins stone moved from (38, -22) (1.2 m behind p1's back wall) to (41.5, -20.5). |
| `story.js` | The Watcher: "on the shelf north of Whalebone" (it was "south"); rumour "on the shelf north of the bone island, looking home." |
| `ruins.js` | Comment to match: "shelf north of Whalebone (the side toward home)". |
| `lighthouse.js` | Lens log: the wrecks lie "north-east of Palm Ring" (the wreck field is at (3100, -3200)). |
| `events.js` | Gullhaven Shelf: "north-east of Gullhaven"; Trench Lip: "trench south of Whalebone". |
| `discs.js` | Palm Ring disc where and hint: "north of Palm Ring". |
| `docs/STORY-RUINS.md`, `docs/WRITING.md`, `docs/drafts/NAMES.md` | The same Watcher wording; WRITING.md notes the repaired hint. |

## Build plan: the layout wave

Five agents. Each owns whole files or whole functions; none edits a function a Phase 8 agent owns. They start after
the Phase 8 merges they depend on (column "After").

| Agent | Owns | Job | After |
|---|---|---|---|
| W1 harbour | the layout part of `town.js` (`computeLayout` and the building table), new `town-plan.js` for the plan data | Rebuild Gullhaven as a real small port: a quay street along the west bank, a second street up the combe with a little square, the missing buildings that the text names (cannery and fish market on the quay, ice house by the slip, school up the hill, harbour museum and aquarium on the square), every door on a street, nothing buried. Drop the stale keep-clear rules for the removed cliffs.js dock and sheds. Keep the quay and slip where they are. Add a node test for footprints, grades and door access (reuse `tests/layout/checks-node.mjs`). | seasons (its two lines in `town.js`), regatta (Harbour float at (-1413, -2913) must stay clear) |
| W2 key | `settlers.js` PLOTS and placement, `home.js` PLOTS (positions and floor heights only) | Turn the settler plots to face the sea or a path; terrace or move every plot with more than 1 m of plinth; add a shore path and footpaths from the jetty to the hut, the house and the settler row (as data for `trails.js`, through the plants agent's hook). Keep plot ids and save fields. | plants (trails.js hook) |
| W3 docks | `outposts.js`, `lighthouse.js` (keeper jetty), the dock records in `islands/atoll.js` and `islands/cays.js` (dock lines only) | Lengthen the Palm Ring dock to 3 m at LAT; lengthen the keeper's jetty across the bar or dredge a berth to 2 m at LAT; turn the Cay landing outpost into "repair the keeper's jetty"; move the Root landing outpost away from the Still Pool. Test: every dock head deep enough for what the text says can berth there. | landforms (owns the island files) |
| W4 shelves | the shelf and zone outline code (`atlas.js` shelf radii and a new `shelves.js` outline function used by `world.js` and the map) and `seafloor.js` BENCH outline | Shelves that follow the island: longer down-wind, channels, banks between near islands; zone edges that wander. Keep the far-view look in step with shores. The trace must stay IDENTICAL. | shores (far views and shore band) |
| W5 words | `discoveries.js` names, `wrecks.js` comments, the atlas notes, a save-safe alias for the zone id `deep-north` | Fix the leftover wording in row 12 of the table; rename the duplicate Blue Hole using NAMES.md (no invented names). | any |

The island shape problems (rows 4, 5 and 10) belong to the Phase 8 landforms agent, who owns the island files: the
Cays bench, mangrove creeks that meander, a lopsided atoll, a breached cone and gullies on Emberpeak, coves and
headlands on Gullhaven and Whalebone. If landforms has already merged, give them to a follow-up landforms agent with
the same ownership rather than to the layout wave.

## Conflicts with the Phase 8 agents

- **landforms and the towns.** The landforms keep list (`islands/landform.js` on wt-landforms) has no entry for the
  Gullhaven town, harbour and combe, the arches, the lookout trail, the Emberpeak trail, arches, springs and vent, the
  Palm Ring dock or the keeper's place on the Cays. Gullhaven is currently changed by paint only (strata); if its shape
  changes, the town ground needs a keep entry or the town will be buried or left on a plinth.
- **landforms and Whalebone.** The coves at 1.95 and -0.2 rad and the valleys must stay where the old jetty, the
  whale skeleton and the Lee berth outpost are.
- **plants and the settlers.** `veg-kit.js` HOME_CLEAR copies only the `home.js` PLOTS (and the claim), not the
  `settlers.js` PLOTS. Plants and trails (the Garden ridge trail) can run over the settler plots. The carvings are not
  kept clear either. The fix is a small hook that exports one list of kept-clear footprints.
- **caves.** The Shell passage at (2131.2, -1118.5) is a boat cave through Palm Ring's ring into the Pale basin. The
  docs say the atoll has one boat passage; either the cave is too low for boats at the ring, or the docs change. The
  Stick lagoon at (4505, -215) is mangrove-fringed on the Lantern Cays; mangroves are Tangle's character. The White
  arch at Gullhaven (-2045.9, -3303.3) is close to the Keyhole (-2077, -3121); check they do not read as two of the
  same.
- **glow.** The Sand bowl at atoll local (150, 172), about (2050, -1128), is about 80 m from the Shell passage; fine if
  intended. The Oar bay at mangrove local (42, -92) is fine.
- **regatta.** "The marked beach" at (4049, -392) is 11 m from the Sand Notch dive platform (4039, -387): move one of
  them. The Harbour float at (-1413, -2913) is clear of the quay and slip.
- **seasons** touches two lines of `town.js` and the event list; W1 merges after it.

## Screenshots

The repository ignores `*.png`, so the images are not committed. They are rebuilt by the tools above:
`node --import ./tests/reef/register.mjs tests/layout/maps-node.mjs` then
`node --import ./tests/zone/on-index.mjs tests/layout/sheet.mjs` for the labelled maps, and
`node --import ./tests/zone/on-index.mjs tests/layout/shots.mjs [spot,...]` for the in-game shots.

Labelled maps (`p8shots/layout/`): `map-sea.png`, `map-isle-home.png`, `map-isle-atoll.png`, `map-isle-volcano.png`,
`map-isle-mangrove.png`, `map-isle-cliffs.png`, `map-isle-cays.png`, `map-isle-kelprock.png`, `map-isle-whalebone.png`,
`map-town-gullhaven.png`, `map-town-driftwood.png`. Raw rasters and the placed-object data: `p8shots/layout/maps/`.

In-game shot spots (`p8shots/layout/<spot>.png`): gull-approach, gull-harbour, gull-quay, gull-street, gull-slip,
gull-aerial, home-approach, home-aerial, home-pointers, cays-jetty, cays-aerial, atoll-dock, atoll-approach,
whalebone-jetty, whalebone-approach, volcano-approach, volcano-beach, mangrove-approach, mangrove-outpost,
kelprock-approach.

The in-game shots were not captured in this review. The browser page crashed ("Target crashed") before the first
spot, with the machine short of memory (about 2 GB free, load near 100). The verdicts above come from the node checks
and the top-down maps. Run `tests/layout/shots.mjs` on a quieter machine to get the in-game views.
