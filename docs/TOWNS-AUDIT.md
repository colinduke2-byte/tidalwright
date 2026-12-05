# Towns and islands audit (Phase A)

The player: "the towns and islands in this demo are rough." This is the audit and the build plan. Nothing is fixed here.

Method: read the code that builds every place, took 90-odd screenshots at day (11:00), dusk (19:12) and night (23:00) from
the helm on approach, at anchor, walking on the quay or dock and from a distance (plus Gullhaven at night in a squall, as in the
player's shot), looked at every one, and measured the town and island views with `tests/perf/views.mjs`.
Shots: `node --import ./tests/zone/on-index.mjs tests/towns/shots.mjs [places] [--hours=11,19.2,23] [--rain]` writes
`p4shots/towns/<place>-<spot>-<hour>.png` (gitignored; the list is at the end). The player's own shot is
`images/25.webp` (Gullhaven at night in rain, from the helm).

Out of scope, noted only: the radial streak pattern on the hillside behind Gullhaven (the haze agent has it); the thick, glowing
shore foam and the white shallow-water patches (the water agent has them).

Sizes: S = under half a day for one agent, M = about a day, L = several days. Costs are for the view that sees the most of it,
main pass plus shadow pass; "pass" means an extra render pass (none of the fixes below needs one).

## Where everything is built

| Place | What | Files |
|---|---|---|
| Gullhaven (cliffs, the only real town) | land shape, chalk cliffs, sea stacks, uplands, the old wooden dock and two fishermen's sheds at the bay head, grass, gorse, trees, boulders | `islands/cliffs.js` |
| | the town: stone quay, cobbled street, 13 buildings (harbour office, Gull and Anchor tavern, chandlery, slip shed, two net lofts, six cottages), all from one `house()` function; lamps, signs, notice board, tavern terrace, net racks, slip and half-built hull, lookout, trail props, buoys, doors, lit windows, townsfolk | `town.js` (`house()` lines 240-277, `buildGen()` 355-497, layout 98-229, lights 707-766) |
| | sea arches, tide-gate cave, lookout trail carve | `islands-extra/gullhaven.js`, `islands-extra/places.js` |
| Driftwood Key (home) | terrain, dock, hut on stilts, campfire, rowboat, palms | `world.js` (`addHut` 269, `buildProps` 316, layout 529-586) |
| | shore dressing (swash, rocks, wrack, dune grass) | `islands/home.js` |
| | fish market stall | `market.js` |
| | shipwright's bench (the yard) | `shipyard.js` (panel; the bench sits on the home dock) |
| Lantern Cays | islets, rubble, keeper's cottage walls, palms, small dock | `islands/cays.js` |
| | the lighthouse tower, lamp room, beam | `lighthouse.js` |
| Emberpeak (volcano) | cone, crater, coves, lava coast, jungle | `islands/volcano.js` |
| | trail, crater lake, springs, eruption | `islands-extra/emberpeak.js` |
| Tangle Isles (mangroves) | islets, mud, reeds, palms | `islands/mangrove.js` |
| | mangrove forest, canopy, canals | `mangroves.js` |
| Palm Ring (atoll), Stillwater Rock, Whalebone | land, shore, vegetation | `islands/atoll.js`, `islands/kelprock.js`, `islands/whalebone.js` |
| Shared | prop library (rocks, palms, shrubs, grasses, trees), ground painter, cliff faces, swash, docks, far islands, scatter | `shore.js` |
| | island shape maths (noise, profiles, edge blend, waterline) | `islands/common.js` |
| | streamed terrain tiles (64 x 64 cells, quadtree, vertex colours), island streaming (near at 1200 m, unload at 1500 m) | `terrain.js`, `world.js` (`LOAD_AT` 694) |
| | land proxies for the mirror and far shadow passes | `landproxy.js` |
| | instanced chunk LOD | `lod.js` |

Gullhaven is the only town. Everything else is a single hut, a stall, a ruined cottage or nothing: there are no other harbours.

## Top 10, worst first

1. **Gullhaven sits at the foot of a V-shaped slot canyon.** The bay head in `islands/cliffs.js` `height()` mixes the cliff
   profile and the "vale" profile by the bay weight; where the bay narrows the two meet in a knife-edge grey gash 40 to 50 m deep
   directly behind the town. It is the first thing you see from the helm, at anchor and in the player's night shot (the "odd
   hillside"). Shots: `gull-helm-approach-*`, `gull-anchorage-*`, `gull-aerial-11`.
2. **Houses are single boxes on tall stone pedestals.** One `house()` for all 13 buildings: a box, two roof slabs, flat gable
   triangles, a 0.7 m square chimney, windows that are 6 cm slabs stuck on the wall with a 4 cm frame, no eaves overhang worth the
   name, no sills, no shutters, no dormers, no porches, no lean-tos, no weathering. Every building sits on a stone plinth that is
   1 to 2 m high on the downhill side with a block staircase, so the street reads as a row of boxes on pedestals.
   Shots: `gull-quay-walk-11`, `gull-tavern-close-11`, player shot 25.
3. **The whole town floor is one flat grey colour.** Shingle paint (`#ddd0b4` toon-shaded) covers the street, the beach and the
   ground between houses; the "cobbles" are 2.2 m flat slabs; no kerb, no grass verges, no gardens, walls or fences, no worn path.
   The quay is a single pale slab. Shots: `gull-street-walk-11`, `gull-quay-walk-11`, `gull-aerial-11`.
4. **The harbour is empty of life.** Four crates and barrels on the quay, a rope coil, three tavern tables, two net racks,
   four buoys. No moored boats (the only boats are far-off trading sails), no stacked lobster pots, fish boxes, nets on the quay,
   carts, washing lines, rowing boats pulled up, moorings with chain, signs over doors beyond the four shop boards.
   Shots: `gull-anchorage-11`, `gull-street-walk-11`.
5. **The low-tide flats strand the jetty and make the harbour a mud field.** The old wooden dock from `islands/cliffs.js`
   (built before the town, at the bay head) runs 30 m across dry shingle at low tide; the inlet head is a wide flat with water
   only at the far end. The town's own stone quay is a second, separate pier. Two piers, one useless. Shots: `gull-street-walk-19_2`
   (low water) vs `gull-tavern-close-23` (high water).
6. **Emberpeak is a perfect cone.** `islands/volcano.js` `cone()` is `PEAK * f^1.45` of distance from the centre with weak
   ridges; from every bearing it is the same symmetric triangle on a flat green skirt that ends in a level 5 m rim at the sea.
   Shots: `volcano-helm-300m-11`, `volcano-distance-11`, player shot 12.
7. **Gullhaven's coast is a pancake with saw teeth.** The plateau is flat (26 to 54 m) all round; the near cliff faces
   (`shore.js` `cliffMesh`, `jag 1.6`) end in rows of triangular spikes where the steep test starts and stops, beside the bay;
   from a distance the far version is a different, banded wall. Shots: `gull-distance-11`, `gull-helm-approach-11` (right side).
8. **Ground blending is by height only.** `shore.js` `makePainter`: wet to sand by height (0 to 0.55 m), sand to grass by
   height (`sandTop` plus noise, 1.2 m wide), rock by slope. So the beach line follows a contour exactly (a hard ring round every
   islet, the cays and the atoll), grass runs to the edge of cliffs, hillsides are one green with blurred dark blobs, and there is
   no wet-sand line that follows the tide. Shots: `home-beach-walk-11`, `cays-helm-light-11`, `gull-anchorage-11`.
9. **Vegetation is too sparse and too even.** Gullhaven (r = 650 m) has 90 trees, 650 shrubs and 1900 grass tufts in total:
   one tuft per ~700 m². The uplands read as bare lawn. Mangrove canopy is one height, a flat green slab from the sea; atoll
   palms are one size in a line; Emberpeak's jungle is a uniform fur that stops at a contour. Shots: `gull-helm-approach-11`,
   `mangrove-helm-shore-11`, `atoll-helm-shore-11`, `volcano-helm-shore-11`, player shots 9 and 16.
10. **The town pops in and has no far version.** `town.js` builds Gullhaven only when the focus is within 1.6 km and drops it
    beyond 2 km; the island itself is visible from 5 km. Sailing in, the houses appear all at once. At night there is nothing to
    see from afar: no windows, no lamps until the build. Also floating details: the tavern benches are boxes 0.45 m up with no legs;
    trees and shrubs are sunk only 5 cm so they float on slopes over 0.3 (`shore.js` `scatterLand`).

## Punch list by place

### Gullhaven: terrain

| # | What is wrong | Fix | Cost | Size |
|---|---|---|---|---|
| G1 | V-shaped slot canyon behind the town (cliff and vale profiles meet in a knife edge where the bay narrows). | Replace the bay-head blend with a proper valley: a wide U-shaped combe whose floor rises in two or three terraces to the downs, side slopes under 0.6, with a stream bed down its axis. Keep the cliff profile only seaward of the bay mouth. Rebuild must keep the town's site search (`town.js` `layoutGen`) finding flat ground: run `tests/town/town-test.mjs`. | 0 tris (height field); tiles rebuild once | M, Opus |
| G2 | Flat plateau all round, island reads as a pancake from sea. | Add two or three rounded hills (downs) of 70 to 110 m inland, a lower saddle, and let the cliff height follow them (60 m headlands, 25 m low sections); break the coast with two small coves. | 0 tris | M, Opus |
| G3 | Cliff faces end in triangular spikes beside the bay and at every gap (cliffMesh `jag` and `steep` test switching on and off). | Taper `out` and `top` to zero over the last 4 to 6 columns of each run; lower `jag` to 0.8 and add horizontal ledges (strata) instead of per-row zig-zag. | 0 extra | S |
| G4 | Near cliffs (jagged grey) and far cliffs (smooth white bands) look different; visible switch at 1200 m. | Draw the far cliff band from the same contour with the same band colours, or bake the near mesh at low resolution for the far version. | ~4k tris far | S |
| G5 | Grass runs to the cliff lip; no erosion. | Paint a 2 to 4 m chalk-scree and thin-turf rim along cliff tops (by distance to the cliff contour), add slump scars and fallen blocks at the cliff foot. | ~10k tris rocks instanced, 2 calls | S |
| G6 | Low-tide flat at the bay head is huge and featureless. | Steepen the beach to the quay: shingle bank 1:8 near the town, sand flat only in the inner corner; add a stream channel across it and weed-covered rocks. | 0 tris + ~3k rocks | S, Opus (with G1) |
| G7 | The old cliffs.js wooden dock and two sheds at the bay head predate the town and now strand on dry ground. | Remove them (`islands/cliffs.js` build, "harbour" step) or move the dock to the deep side as a fishermen's staging on piles; the town quay is the harbour. | -2k tris | S |
| G8 | Boulders on the shingle are smooth white eggs, all one shape. | Use chalk blocks (flat-topped, fractured) and flints; vary scale; sink them 30 to 40 percent. | same | S |

### Gullhaven: buildings

| # | What is wrong | Fix | Cost | Size |
|---|---|---|---|---|
| B1 | Every building is one box with two roof slabs and a 6 cm window slab. No eaves, sills, shutters, frames with depth, dormers, porches. | A house kit in a new `town-kit.js`: walls with a 10 cm stone or render plinth band, corner quoins, roof slabs with 35 to 50 cm overhang at eaves and verges, bargeboards, a ridge cap, recessed windows (wall hole faked by a dark reveal 12 cm deep plus frame, sill and lintel), shutters on some, a door canopy or porch on some, dormers and lean-to sheds on some, chimney with a cap and pots. Five or six silhouettes (cottage, two-up two-down, long net loft with loading door and hoist beam, tavern with bay window and hanging sign, office with clock turret, shed with lean-to) and per-house seeded variation. | about 1.2k to 2k tris per house, 13 houses: +20k tris; still one merged mesh (1 call + 1 shadow call); glass stays one mesh | M, Sonnet |
| B2 | Houses sit on 1 to 2 m stone pedestals with block staircases. | Terrace the plots: cut the ground to the floor height on the uphill side (retaining wall) and fill the downhill side with a garden wall and steps along the street, so the house meets the ground. If the terrain cannot be cut, step the plinth to follow the ground and make it a rubble wall, not a smooth block. | +2k tris walls | S |
| B3 | Colours: white or cream walls, slate roofs, every house the same values. | A palette per town: harbour colour-wash (ochre, pale blue, pink, green, white) on half the cottages, tarred black net lofts, slate and red pantile roofs; vertex-colour weathering (darker at the plinth, streaks under the sills, lichen on roofs). | 0 tris | S |
| B4 | Lit windows: most windows stay dark at 23:00; lit ones are flat yellow squares with no frame bars, no curtains, no light on the ground. | Glazing bars (two quads per window), a warm-to-dim gradient in the glass colour, curtains drawn on some; a soft additive quad on the ground below lit windows and door; keep more windows lit in the evening (family cottages 19:00 to 22:30). | +2 tris per window, 1 extra call for the ground glow quads | S |
| B5 | Signs are flat textured planes hung on the wall. | Hanging boards on iron brackets for the tavern and chandlery, painted lettering boards over the office door. | +200 tris, same calls | S |
| B6 | Tavern benches float (boxes 0.45 m up, no legs). | Give them legs. | +100 tris | S |

### Gullhaven: harbour, quay and street

| # | What is wrong | Fix | Cost | Size |
|---|---|---|---|---|
| H1 | Quay is one pale slab with a dark stripe; stone courses are a few boxes. | Coursed stone face (vertex-coloured blocks in rows, darker and weedy below the tide line), granite coping with joints, iron rings, two ladders, steps down to the water, a fender row of timbers on the sea face. | +6k tris merged | S |
| H2 | Bollards are flat-topped T boxes. | Lathe bollards (8 sides) with a cap; rope from a moored boat round one. | +1k | S |
| H3 | No boats in the harbour. | 4 to 6 moored small craft (punts, a crabber, a gig) on mooring buoys with a chain, two rowing boats pulled up on the shingle, one on the slip. Reuse the rowboat from `world.js` `addRowboat` and simple hull lathe shapes; bob on the swell with one instanced mesh. | ~1.5k tris each, about 9k total, 1 instanced call + shadow | M, Sonnet |
| H4 | Clutter: almost none. | Lobster pots stacked, fish boxes, nets heaped and draped over the quay edge, coiled ropes, barrels, a hand cart, oars against walls, a capstan, washing lines between cottages, flower tubs, a bench by the tavern, a water pump. Instanced props from one library, placed by rules along the quay, doors and street. | about 25k tris total, 3 to 5 instanced calls (+ shadows near only) | M, Sonnet |
| H5 | Street is 2.2 m flat slabs on flat grey ground. | A cobble band with a kerb, grass verges and small front gardens with low walls; worn earth paths between houses. Paint the ground per zone (cobble, path, garden, shingle) from the town layout into the terrain colour, or lay a thin decal mesh. | +8k tris decal mesh, 1 call | M |
| H6 | Lamp posts are a pole and a box; the lamp head is a cube. | A lantern with a cap, four glass panes and a bracket; some on walls instead of posts. | +100 tris each | S |
| H7 | Jetties: plank strips with round piles and nothing else. | Cross bracing on the piles, a walkway rail on one side, cleats, a ladder, weed on the piles below the high-tide line, planks of uneven length at the edge. Same for the home dock (`shore.js` `addDock`). | +1k per jetty | S |

### Gullhaven: lights and LOD

| # | What is wrong | Fix | Cost | Size |
|---|---|---|---|---|
| L1 | Town pops in at 1.6 km, invisible before. | A far town: one merged mesh of the 13 house shells (box plus roof, about 40 tris each) and the quay, always present while the near town is not, with window glow at night. Cross-fade or swap when the near build finishes. | ~1k tris, 1 call | S, Sonnet |
| L2 | Only 3 lamp pools (borrowed from the home island's slots) light the ground at night. | Keep the 3 real lights for the nearest lamps; for the rest, additive ground-glow quads (one instanced mesh). | 1 call, ~60 tris | S |

### Driftwood Key (home)

| # | What is wrong | Fix | Cost | Size |
|---|---|---|---|---|
| D1 | Sand to grass is a blurred smear that follows the height contour; the beach is one tan colour with a hard white wet line. | Same painter fix as T1. | 0 | (T1) |
| D2 | The big shrub by the dock is a faceted green boulder. | Shrubs from several clustered lobes with leaf cards or a noise-displaced shell; vary size. | same tris | S |
| D3 | The hut, stall, dock and campfire are decent; the campfire is an orange cone. | Flame as two crossed animated cards with an additive core; stones round it. | +50 tris, 1 call | S |
| D4 | Home dock: plain plank strip (see H7). | (H7) | | |

### Lantern Cays

| # | What is wrong | Fix | Cost | Size |
|---|---|---|---|---|
| C1 | Each islet is a flat disc with a ring of sand and a steep edge; silhouettes are pancakes. | Dunes 2 to 4 m with blown sand, a spit, a rocky end on the weather side; vary islet height. | 0 tris | S, Opus (terrain) |
| C2 | Keeper's cottage is four low wall boxes and scattered red blocks. | A roofed (or half-roofed) cottage with a door and two windows, a store shed, a walled yard, a path to the tower door. | +3k | S |
| C3 | The small dock on the north islet leads nowhere. | A path from it to the lighthouse, or remove it. | | S |

### Emberpeak

| # | What is wrong | Fix | Cost | Size |
|---|---|---|---|---|
| E1 | Perfect cone from every side. | Asymmetric volcano: offset the summit, a collapsed flank (sector collapse) on one side, a parasitic cone, deep radial gullies (ridged noise by angle, not by position), a lava delta. | 0 tris | M, Opus |
| E2 | Jungle skirt ends in a level 5 m rim above the sea. | Vary the coastal rim height 1 to 15 m; black-sand coves cut back into the slope; sea cliffs of columnar basalt in places. | ~8k tris cliff mesh | M, Opus |
| E3 | Jungle is a uniform fur that stops at a contour; ash band above is a clean line. | Jungle denser in gullies, thinner on ridges; treeline breaks up with altitude and noise; dead trees and scree in the transition. | ±0 (redistribution) | S |

### Tangle Isles (mangroves)

| # | What is wrong | Fix | Cost | Size |
|---|---|---|---|---|
| M1 | From sea the canopy is one height: a flat green slab. | Height variation 4 to 12 m per tree and per islet core (taller inside), emergent trees, gaps; lighter new growth on top. | ±0 | S |
| M2 | Canopy puffs are large faceted blobs, flat dark at night (player shot 16). | Smaller, more numerous leaf clusters with normals bent outward (so they shade softly), a little translucency colour at the rim; keep the instanced chunks. | +20 to 40k tris near, same calls | M, Sonnet |

### Palm Ring (atoll), Stillwater Rock, Whalebone

| # | What is wrong | Fix | Cost | Size |
|---|---|---|---|---|
| A1 | Atoll motus are flat sandbars with palms of one size in a row. | Palm size and lean variation (3 sizes, lean toward the sea), coconut litter, beach scrub under them; motu dunes 1 to 3 m. | ±0 | S |
| K1 | Stillwater Rock is a smooth brown dome with grey dots (rocks) on it, symmetric from every side. | Granite tors and a split summit, a steep weather side with ledges and a sloping lee, boulder aprons at the waterline. | ~6k tris rocks | S, Opus (shape) |
| W1 | Whalebone is a long flat table with one even green and a sand band all round; from sea it reads as a strip. | A spine of low hills along its length (the "whale's back"), one headland with cliffs, darker heath on the tops, a lagoon or bay to break the line. | 0 tris | S, Opus (shape) |

### Every island (shared code)

| # | What is wrong | Fix | Cost | Size |
|---|---|---|---|---|
| T1 | Ground colour by height only: the beach and grass lines are contours, hard and regular. | In `makePainter`: drive sand to grass by distance to the waterline plus slope plus large noise (dunes, scrub patches), not height alone; a dark wet band that follows the tide height (`tides.js`, already a uniform), seaweed and pebble bands at the high-water mark; grass darker in hollows, paler on crests (curvature from the height field). | 0 tris; tile rebuild cost unchanged | M, Opus |
| T2 | Trees and shrubs float on slopes (sunk 5 cm). | In `scatterLand`, sink by `slope * radius` (or sample the lowest of four footprint points); tilt shrubs to the slope. | 0 | S |
| T3 | Props snap between tile LODs: shape height vs coarse tile mesh, so far props float or sink a little at range. | Place by `world.groundAt` of the tile LOD that is drawn near them, or sink far props a bit more. | 0 | S |
| T4 | Rocks are one family of smooth blobs, flat-shaded, every island alike. | Per-island rock kits: chalk blocks (Gullhaven), basalt columns and scoria (Emberpeak), coral rag (atoll, cays), granite (Stillwater Rock); half buried. | same tris | M, Sonnet |
| T5 | Far islands: the far version is coarse land plus a surf ring; vegetation is cones (palms) and icosahedra (trees). | Bake a far "fur" from the near vegetation density (coloured bumps on the far land mesh); keep cones for palms but vary size. | ~5k tris per island, 0 extra calls | S |

## Clipping and floating, found in the shots

- Tavern terrace benches float (no legs): `gull-street-walk-11`, `gull-tavern-close-*` (B6).
- The bay-head wooden dock crosses dry ground at low water (G7).
- Trees on the Gullhaven slopes stand a little proud of the ground downhill (T2); visible from the anchorage at dusk.
- No other clipping found: houses, lamps and quay sit on their surfaces; folk walk round props (the town's own tests cover this).

## How each place differs in character (now, and what it should be)

| Place | Now | Aim |
|---|---|---|
| Gullhaven | white cliffs, green plateau, one grey street of white boxes | a working Cornish fishing harbour: colour-washed cottages stacked up a combe, tarred net lofts, a busy quay, boats on moorings, washing and pots, smoke from chimneys, lit windows climbing the hill at night |
| Driftwood Key | a low palm island with a stilt hut and a market stall | stays the small lived-in camp; a few more personal touches (drying fish rack, hammock, lanterns on the dock) |
| Lantern Cays | flat sand discs and a lighthouse | wind-scoured dunes, the keeper's cottage and store, a path of white stones, a beacon you see from afar |
| Emberpeak | a cone | a broken, lopsided volcano with a collapse scar, black coves and dense gully jungle |
| Tangle Isles | a flat green slab | a ragged, layered forest with emergent trees and dark water channels |
| Palm Ring | flat sandbars with equal palms | low motus with leaning palms of all sizes and coral rubble beaches |

## Current performance (`tests/perf/views.mjs towns-audit --detail`)

Measured on main at bf39cce, 1280 x 720, 11:00, swiftshader (triangle and call counts are exact; step times are on a loaded
shared machine, not frame times). Totals include the shadow pass, the mirror pass and the far shadow layer.
Budget: 2.5 M triangles and 400 calls per view. No console errors.

| View | Triangles | Calls | Main | Shadow | Mirror | Far shadow |
|---|---|---|---|---|---|---|
| home-helm | 1,235,575 | 353 | 1046k / 283 | 171k / 57 | 13k / 11 | 5k / 2 |
| home-dock-walk | 1,207,365 | 305 | 1022k / 240 | 163k / 56 | 17k / 7 | 5k / 2 |
| gullhaven-harbour-helm | 1,297,874 | 230 | 1141k / 175 | 127k / 45 | 20k / 9 | 10k / 1 |
| gullhaven-quay-walk | 940,254 | 175 | 789k / 124 | 130k / 46 | 11k / 4 | 10k / 1 |
| cliffs-300m (Gullhaven from sea) | 1,014,325 | 172 | 951k / 148 | 39k / 15 | 14k / 8 | 10k / 1 |
| emberpeak-summit-walk | 941,783 | 213 | 805k / 159 | 96k / 46 | 29k / 7 | 12k / 1 |
| volcano-300m | 996,343 | 157 | 929k / 133 | 39k / 15 | 16k / 8 | 12k / 1 |
| mangrove-300m | 1,008,842 | 274 | 958k / 250 | 39k / 15 | 9k / 8 | 4k / 1 |
| atoll-300m | 899,662 | 176 | 841k / 149 | 46k / 17 | 7k / 8 | 5k / 2 |
| cays-300m | 587,582 | 171 | 537k / 145 | 44k / 16 | 6k / 9 | 1k / 1 |
| kestrel-light-helm | 626,622 | 142 | 573k / 120 | 36k / 14 | 18k / 8 | 0k / 0 |
| kelprock-300m | 920,673 | 167 | 883k / 141 | 23k / 17 | 10k / 8 | 5k / 1 |
| whalebone-300m | 988,536 | 166 | 921k / 143 | 36k / 14 | 18k / 8 | 13k / 1 |

What the town and island views spend:
- Gullhaven: terrain tiles 123k to 298k tris (25 to 49 calls), water 134k, upland vegetation (tussock 77k, gorse 65k, heath 42k,
  ferns 27k, three rock kinds 82k), all single instanced calls. The town itself (buildings, glass, doors, signs, folk) is not in
  the top 12 of either Gullhaven view: every town mesh is under 24k triangles. The houses are cheap; they can afford 5 to 10 times
  the detail.
- Mangroves: the crown is 30 chunk calls and 133k tris; roots far 30 calls. The mangrove view is the island view with the most
  calls (274).
- Emberpeak: shrubs and ferns are 211k of its vegetation.
- Home views are the busiest (353 and 305 calls) because of the reef, fish and seagrass, not the island.

Headroom for this work, keeping the boats' priority on the extra budget (rules: spend the raise on the boats, not elsewhere):
Job 1 at most +60k tris and +6 calls in Gullhaven views; Job 2 zero triangles for the height-field work, at most +20k for cliff
and rock meshes per island; Job 3 at most +40k near the camera per island and no new calls except one per new instanced key
(merge into existing keys where possible), and must not raise the home views' 353 calls by more than 10.
No item needs an extra render pass. Shader cost: the new painter (T1) is build-time vertex colour only.

## Build jobs (Phase B)

Three jobs, no file in two jobs.

### Job 1: Gullhaven town (Sonnet can do it, with this list as the spec)
Items: B1 to B6, H1 to H7 (H7 only for the town's quay and a new jetty helper; the home dock's `shore.js addDock` is Job 3's),
L1, L2, the harbour boats (H3) and clutter (H4).
Files: `town.js`, new `town-kit.js` (house kit, prop library, boats), `tests/town/*` (add a test: house count, tris and calls
budget, no prop inside a building, benches on the ground). Budget: Gullhaven views +60k tris and +6 calls at most.
Depends on Job 2 only through the terrain under the town; `town.js` finds its sites at run time, so it works on either terrain.
Must re-run `tests/town/town-test.mjs`, `night.mjs`, `coop-town.mjs`.

### Job 2: terrain shape and ground (needs Opus-level judgment)
Items: G1 to G8, T1, C1, E1 to E3, K1, W1, D1, D3, the dunes of A1, and the vegetation density and placement inside each island
file it owns (item 9 for Gullhaven, E3 for Emberpeak), using the prop keys Job 3 adds.
Files: `islands/cliffs.js`, `islands/volcano.js`, `islands/cays.js`, `islands/atoll.js`, `islands/kelprock.js`,
`islands/whalebone.js`, `islands/common.js`, `world.js` (home terrain paint and the campfire only), `islands-extra/gullhaven.js`
and `islands-extra/emberpeak.js` (the arches, cave and trail must follow the new shapes), and two new files: `ground-paint.js`
(the new painter, T1; the islands switch from `S.makePainter` to it) and `cliff-kit.js` (a cliff face builder without the end
spikes and with strata, G3 to G5; the islands switch from `S.cliffMesh`). It does not edit `shore.js`.
Risk: the town site, the trail, the arches and the cave are all found from this shape; every change must re-run
`tests/town/town-test.mjs`, `tests/town/trail-walk.mjs`, the isle4 arch and cave tests and `tests/ship/clip.mjs`. Height-field
changes cost no triangles; T1 changes tile build time a little (measure `W.stats.tiles.buildMs`).

### Job 3: vegetation, rocks and shared props (Sonnet can do it)
Items: T2, T3, T4, T5, M1, M2, A1 (palm sizes and lean), D2, the home dock and the shared jetty (H7 via `addDock`), and new
prop keys for Job 2 (chalk blocks, basalt, coral rag, granite; two more palm sizes; jungle clumps; heath).
Files: `shore.js` (prop library, `scatterLand` sinking and tilt, `addDock`, `farIsland` and `farProps`), `mangroves.js`,
`islands/mangrove.js`, `islands/home.js`.
Order: Job 3's new keys should land first (they are additive), or Job 2 uses existing keys and switches later in one line each.

Coordination: all three jobs touch disjoint files. Jobs 1 and 2 meet only at the ground under Gullhaven, which `town.js`
reads at run time; whoever merges second re-runs the town tests.

## Shots list

95 shots in `p4shots/towns/` (gitignored), made by `tests/towns/shots.mjs` (committed). Suffix `-11`, `-19_2`, `-23` is the
game hour; `-23-rain` is night in a squall. Kelp rock and Whalebone have day and night only.

| Place | Spots |
|---|---|
| Gullhaven | `gull-helm-approach` (320 m out along the inlet), `gull-helm-inlet` (170 m), `gull-anchorage` (95 m, as the player's shot), `gull-quay-walk`, `gull-street-walk`, `gull-tavern-close`, `gull-distance` (camera 700 m out, 60 m up), `gull-aerial` (70 m over the inlet); night in rain: `gull-*-23-rain` (all eight spots) |
| Driftwood Key | `home-helm-spawn`, `home-helm-approach` (160 m off the dock), `home-dock-walk`, `home-beach-walk`, `home-distance` (700 m) |
| Lantern Cays | `cays-helm-approach`, `cays-helm-light` (150 m off the lighthouse), `cays-cottage-walk` |
| Emberpeak, Tangle Isles, Palm Ring, Stillwater Rock, Whalebone | `<id>-helm-300m` (300 m off the island radius, facing home side), `<id>-helm-shore` (90 m off the radius), `<id>-distance` (1.1 km off, 25 m up) |

Not covered: the Emberpeak trail and crater (`emberpeak-summit-walk` perf view only), inside the mangrove canals (the mangrove
agent's `tests/mangrove` shots cover them), the lookout trail (`tests/town/shots5.mjs trail`).
