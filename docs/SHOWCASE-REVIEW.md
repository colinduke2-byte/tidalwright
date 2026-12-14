# Showcase review: water, reefs and wildlife

Review and build plan only. No game code was changed. Boats are reviewed separately in `docs/BOATS-REVIEW.md`.

Reviewed at main `382b8be` on 9 December. The yardstick is the real Caribbean at about 20 N (Bahamas banks,
Caymans, Bonaire, Belize barrier reef) and the best water and reefs in shipped games (Sea of Thieves and
Assassin's Creed Black Flag for the surface, Subnautica and Abzu for underwater, Dave the Diver and Endless Ocean
for reef life). The game keeps its flat-shaded toon style; "best in class" here means best stylised, not
photoreal.

## Evidence and its limits

- 28 fresh screenshots, 1280 x 720, taken by `tests/showcase/shots.mjs` with software rendering:
  `p8shots/showcase/w01..w16` (water), `r01..r11` (home reef), `l01` (wildlife).
  **The PNG files are not committed** (`*.png` is git-ignored). Two contact sheets are committed:
  `p8shots/showcase/sheet-water.jpg` and `p8shots/showcase/sheet-reef.jpg`. `shots.jsonl` beside them records
  each scene's position, depth, wind and camera.
- The run was stopped early on the lead's instruction. **Not captured:** night without a moon, rain, wake from
  astern, far island, deep-blue dives, every atoll, cays, flats and kelp scene, and the staged wildlife scenes
  (dolphins, whale, mantas, whale shark, bait ball, birds). For those I used older pictures already on disk
  (`p2shots/life`, `p3shots/dive`, `p4shots/{coral,shark,school,critter,species,birds,anim,ency,under5}`,
  `p6shots/birding`, `usershots/`, 3 to 9 December). `corals.js` and `reef.js` have hardly changed since then, so
  those are fair for reefs and animals. `ocean.js` has had 54 commits since, so I judged the water only from
  the fresh shots. Statements about rain, the far reefs seen from the boat, and night without a moon are from
  reading the code, and are marked "code only".
- Three shots have a camera fault of mine and prove nothing: `r06` (camera above the surface), `r09` (camera
  inside rock), `w09` (camera ended under the dock). In the staged dives the life systems had only a few
  seconds to populate, so "few fish" is partly my staging; the older `p2shots/life/01-reef` shows more.
- `shots.jsonl` contains some stale error lines from runs that crashed (the machine was out of memory). The
  last line per name is the good one. The `calls` and `tris` fields in it are meaningless (they count the post
  pass); budgets below come from `tests/perf/out/now.json`.
- No tests were run for this commit on the lead's instruction. It adds only a document, two images and three
  files under `tests/showcase/`, so the sailing trace cannot have changed, but that was not re-measured.

## Top ten problems overall

1. **Underwater is swimming-pool green, not Caribbean blue** (`w10`, `w11`, `r05`, `r07`, `r08`). At 15 m the
   whole frame is emerald. `sky.js` palettes (`uwShallow #38c9c0`), `dive.js` fog and volume.
2. **Corals are oversized candy-coloured blobs of the wrong ocean** (`r05`, `r07`, `p4shots/coral`). Aquarium
   palette (`corals.js` `PAL`), brightened again by `recipeColour`, with Indo-Pacific table corals, leather
   corals, clownfish anemones and giant clams, and fans taller than the diver.
3. **The home reef has no zonation and crowds the beach** (`r01`, `r02`, `r03`). One colony every 3 m2 spread
   evenly over about 104 x 70 m from 25 m off the sand, plus 5,200 seagrass clumps and kelp ribbons. This is the
   user's "too bright and crowded right up to the beach".
4. **The sea has no shape.** At 14 kn it is nearly flat (`w01`, `w02`); in a storm the waves are smooth satin
   dunes with no chop and no breaking crests (`w05`, `w06`). `ocean.js` `WAVES`, `WATER_FRAG`.
5. **Foam everywhere is flat white sheets and blobs**: whitecaps, shore foam, storm streaks drawn as ruler
   lines, and they stay pure white at sunset (`w05`, `w08`, `w12`, `w13`). `WATER_FRAG` whitecap and shoreline
   blocks.
6. **Shallow water from above is pale washed mint, with the seabed showing through at full colour** (`w07`,
   `w08`, `r03`). Real shallows are saturated turquoise over sand and dark over reef and grass. `WATER_FRAG`
   refraction block (`sigma`, `body`).
7. **No surf anywhere.** No breaking line on the reef crest, no swash on the beach; the waterline is a faint
   film (`r02`, `r04`, `w09`). `WATER_FRAG` shoreline block; nothing in `reef.js` marks the crest.
8. **Reef fish are generic "tiny fish" in aqua, orange and pink**, 1,820 of them, not recognisable Caribbean
   species, and the reef at night has no animals at all (`r05`, `r07`, `r11`). `reef-life.js` `createSwarms`.
9. **The surface seen from below is a blurred aurora** with no Snell's window, no facets and a white blob for
   the sun (`w10`). `dive.js` underside surface.
10. **Sun glint and night sparkle are chunky confetti**: white ovals by day, orange flakes at sunset, white
    salt at night, and there is no moon path on the water (`w03`, `w13`, `w15`). The sea also shows a regular
    lattice of pale dashes from the air (`r01`, `w01`). `WATER_FRAG` glint and toon bands.

Also a question for the user, not a defect to fix quietly: the world has a kelp forest, sea lions, puffins,
kittiwakes, skuas and macaws in what is otherwise a 20 N Caribbean sea. Either the far zones are meant to be
other climates (then say so on the chart) or they should become Caribbean equivalents. Whatever the answer,
the 520 kelp ribbons on the tropical home reef (`world.js` scenery scatter, `scn-kelp`) should go.

## 1. Water

**Verdict: good at its calmest, weak everywhere else. About 5 out of 10 against the target.** The glass-calm
sea at sea level (`w04`), hull reflections, the sky and clouds, the dawn and sunset palettes (`w12`, `w14`),
the bow spray in a storm, caustics on sand (`w07`) and the light shafts are already good. The surface under
wind, all foam, the shallows from above and the whole underwater look are not.

### Problems, ranked

| # | Problem | Seen in | Where |
|---|---|---|---|
| W1 | Underwater colour is emerald green to at least 15 m; visibility reads as a green fog wall. Clear Caribbean water is blue, turning cyan only in the top two metres over sand | w10, w11, r05, r07, r08 | `sky.js` palettes `uwShallow`/`uwDeep` (all six); `dive.js` water volume and `FOG_GLSL`; `shared.js` fog uniforms |
| W2 | No wave shape. Five Gerstner waves from 58 m down to 6.5 m and nothing shorter, so 14 kn looks like a pond and a 27 kn storm looks like rolling satin. No sharp crests, no chop, no breaking | w01, w02, w05, w06 | `ocean.js` `WAVES`, `STORM_WAVES`, `WATER_VERT`; normals in `WATER_FRAG` |
| W3 | Foam is flat, hard-edged and pure white: whitecap sheets, arcs of blobs, storm wind-streaks as thin parallel ruler lines. It never fades, has no lace or bubbles, and ignores sun colour | w05, w08, w12, w13 | `WATER_FRAG` whitecap block (`crest`, `foam`, `lace`, streak lanes `sk`) |
| W4 | Shallows from above: pale mint, low contrast, with rocks and grass at full saturation through the water as if through glass | w07, w08, r03, r01 | `WATER_FRAG` refraction block (`sigma` 0.12/0.078/0.066 per metre, `body` from `uUwShallow`); `post.js` bloom and grade |
| W5 | No surf. Shore foam is a thin film that follows the depth contour as a sine roll; nothing breaks on the reef crest; the beach has no swash, wet sand or run-up | r02, r04, w09 | `WATER_FRAG` shoreline block (`roll`, `shore`, `film`) |
| W6 | Surface from below: soft cyan and green ribbons, no Snell's window, no dark total-reflection ring, sun as a white blob | w10 | `dive.js` underside surface (`tw-dive-surface`) |
| W7 | Glint is large confetti ovals with a hard threshold, present even in a flat calm; at night the same pattern becomes white salt across the whole sea | w03, w13, w15, w16 | `WATER_FRAG` glint (`smoothstep(0.49, 0.52, ...)`) |
| W8 | From the air and the helm a regular lattice of pale dashes tiles the sea out to the horizon | r01, w01, w13 | `WATER_FRAG` toon bands (`b1`, `b2`, `bd`) |
| W9 | Night: no moon path. The moon is a small dot and the water gets no glitter road; cyan blotches of bioluminescence show in open water away from the boat | w15, w16 | `WATER_FRAG` glint and bioluminescence terms; `sky.js` moon |
| W10 | Reflections of clouds and sky are low-detail blobs with visible contour lines close to the camera | w14, w16 | `reflect.js`; reflection sampling in `WATER_FRAG` |
| W11 | The wake is a short white sheet with no V of diverging waves and no long fading trail (fresh astern shot not captured; judged from w13, w14) | w13, w14 | `ocean.js` `createWake` |
| W12 | Rain on water and far-reef colour from the boat were not captured | code only | `WATER_FRAG`, `spray.js` |

### Best in class here

- Three clear water colours you can navigate by, as on a real chart: white-turquoise over sand at 1 to 3 m,
  strong turquoise to 8 m, cobalt then ink blue off the drop-off, with reef and seagrass showing as dark
  brown-green patches. A sailor should be able to read depth from the helm.
- A sea with shape at every wind: ripples and cat's paws in a calm, short steep chop with scattered small
  whitecaps at 15 kn, long swells carrying chop, spindrift and breaking crests in a storm.
- Foam that is born at a crest, stretches into lace and fades over several seconds, lit by the sky.
- A white line of surf on the reef crest visible from a mile off, and swash that runs up the beach and leaves
  wet sand.
- Underwater: blue, 30 m and more of visibility over sand, a bright Snell's window overhead with the boat's
  hull in it, shafts and caustics (already good), colour draining with depth so reds go first.
- Night: a moon road on the water, stars only reflected in a calm, bioluminescence only where something moves.

### Constraint

`WAVES` and `heightAt` are shared by the shader and the sailing physics. Changing them changes the trace. Every
item below must be visual only: extra detail goes into the fragment shader (normals, foam, colour) or into a
vertex displacement that `heightAt` does not see and that is zero under the hull. The trace must stay IDENTICAL.

## 2. Reefs

**Verdict: a colourful aquarium, not a Caribbean reef. About 3 out of 10.** There is plenty of content (30
coral kinds, 8 named reef sites, caves, arches, a wall), and the night fluorescence is pretty (`r11`). But the
structure, species, scale and colour are wrong, and the home reef is the weakest because it is the first one
every player sees.

### Problems, ranked

| # | Problem | Seen in | Where |
|---|---|---|---|
| R1 | No zonation at home. The `home-fringe` site sprinkles corals evenly from s = -8 to 61 m across +/-52 m, starting about 25 m from the waterline in 2 m of water, with no bare sand, no lagoon and no halo. Add 5,200 seagrass clumps from 1.3 m depth and 520 kelp ribbons | r01, r02, r03, r04 | `corals.js` `REEF_SPOTS` (home-fringe), `buildSiteGen` fringing branch and `grow()`; `world.js` scenery scatter, `seagrassMask`, `reefMask` |
| R2 | Candy colours. Staghorn in orange, purple and teal, table corals in turquoise and violet, then every colour multiplied by 1.15 to 1.40. Real Caribbean reef is ochre, tan, olive and mustard with accents (purple fans, yellow tube sponges, red rope sponges, blue vase sponges) | r05, r07, p4shots/coral | `corals.js` `PAL`, `recipeColour`, `THEMES`; the same in `reef.js` |
| R3 | Wrong ocean. Table coral, leather coral, tree soft coral, bubble and mushroom coral, host and carpet anemones with clownfish, giant clams and feather-star forms are Indo-Pacific. Missing: elkhorn, real staghorn thickets, boulder star coral buttresses, pillar coral, lettuce coral, fire coral, sea rods and plumes, barrel, tube and rope sponges, long-spined urchins, queen conch | r05, r07, ency list | `corals.js` `CORAL_KINDS`, `reefRecipe`, `zoneWeights`; `reef.js` own kit (`giantClam`, `tableCoral`, ...) |
| R4 | Scale and form. Colonies are chunky low-poly blobs, many taller than the diver, each standing alone like a garden ornament. No surface pattern, no encrusting cover, no rubble | r05, r07, r08 | `corals.js` kind builders, `dressDome`; `reef.js` builders |
| R5 | No reef framework. Corals stand on smooth sand dunes; rock is huge flat untextured triangles; spur and groove barely reads; the "wall" ends at 15 m; the whole profile is squeezed into about 100 m | r07, r08, r02 | `reef.js` `planReef`, `buildReef`; `world.js` `seaProfile`, `paint()` |
| R6 | The fringing crest is a chain of identical grey domes every 3.6 m, which reads from the boat and the beach as a scalloped line or a sea serpent | r02, r03, r04 | `corals.js` `buildSiteGen` fringing branch (`rocks.add ... ceil: -1.25`) |
| R7 | From the boat the reef reads as confetti, not as dark patches against turquoise sand, so it cannot be used for pilotage and does not look like a reef | r01, r03, w08 | combination of R1, R2 and W4 |
| R8 | Random recipes: each site picks three random dominant kinds and a random colour theme (vivid, pastel, jewel, sunset...), so sites differ by colour scheme and not by habitat | p4shots/coral | `corals.js` `reefRecipe`, `THEMES` |
| R9 | Two coral kits. `reef.js` and `corals.js` each build their own corals with different looks and budgets | code | `reef.js`, `corals.js` |
| R10 | Wrecks carry little growth and few resident fish; they read as clean props (one fresh shot only) | r10 | `wrecks.js`, `reef-life.js` |
| R11 | Atoll, cays, flats and kelp sites not re-shot; the older pictures show the same palette and scale faults | p4shots/coral, p4shots/under5 | as above |

### Best in class here

A reef you can read from the masthead and swim through as a place. For Driftwood Key, from the beach outward:

1. Beach and 15 to 25 m of clean white sand in 0 to 1.5 m. Nothing but ripples, a few conch and starfish.
2. Back-reef lagoon, 1.5 to 3 m: turtle-grass meadows in soft-edged patches with bare sand halos, a few small
   patch reefs (one boulder coral, a few sea rods, a cloud of grunts), each with a pale sand ring.
3. Rubble and reef flat, 0.5 to 1 m, ochre and tan, with the crest just awash and a line of surf on it.
4. Fore reef, 3 to 12 m: elkhorn at the top (broad golden-brown antlers), then spurs of boulder star and brain
   coral with white sand grooves between them running downslope, sea fans and sea rods on the spur tops all
   leaning with the surge.
5. Drop-off at 15 to 20 m into blue: plate corals, big barrel sponges, rope and tube sponges, black coral
   whips, and nothing below 35 m but blue.

Cover should be about 30 to 40 percent of the hard bottom, in clumps, with real bare sand between. Colour
budget: 80 percent earth tones, 20 percent accents. No colony taller than 1.5 m except sea rods, pillar coral
and barrel sponges. The same vocabulary then gives the atoll (lagoon bommies, barrier, wall) and the cays
(spurs, patch reefs, pinnacles) their own character through habitat, not through a random theme.

## 3. Wildlife

Moray eels and dens are being fixed on `wip/p8-eels` and are left out here.

**Verdict: the big animals are the best thing in the game after the boats; the everyday reef fish are the
weakest. About 6 out of 10.** There are about 270 species in the data and the journal, the sharks, turtle,
dolphins, humpback, whale shark and manta are well modelled and well animated in the older test pictures
(`p4shots/shark`, `p4shots/anim`), the bait ball reads well (`p4shots/school`), and the newest species models
(blue parrotfish, French angelfish, hogfish) are accurate and charming. The problem is what a diver actually
sees in the first minute on the reef.

### Problems, ranked

| # | Problem | Seen in | Where |
|---|---|---|---|
| L1 | The reef's ambient fish are 1,820 generic "tiny fish" in aqua, orange, pink and purple (109 k triangles at home). None is a recognisable species. A Caribbean reef is defined by blue chromis and creole wrasse above the reef, sergeant majors, schools of grunts and snappers under ledges, parrotfish and tangs grazing | r05, r07, p2shots/life | `reef-life.js` `createSwarms`, `PROFILES` |
| L2 | The 270 catalogued species are mostly met on a fishing line or in the journal, not swimming on the reef. In the fresh dives the mid-sized fish are sparse (partly my staging) | r05, r07, r08, l01 | `sealife.js` spawn and placement; `species/` habitat data |
| L3 | Night reef has no animals: no sleeping parrotfish, no hunting octopus or lobster walking, no squirrelfish | r11 | `reef-life.js` day and night handling |
| L4 | Clownfish with host anemones, and giant clams, are Indo-Pacific. The journal's second card on a Caribbean reef is a clownfish | ency list | `reef-life.js` clownfish system; `species/` |
| L5 | Fish and the diver hardly react to each other in the fresh shots: no parting school, no curious approach, no flight to cover. Sharks staged 15 m away were out of frame and did not circle | l01 | `reef-life.js` swarm steering; `sealife.js`; `sharks.js` |
| L6 | Cold-water animals in a tropical sea: sea lions, grey seals, puffins, kittiwakes, skuas, albatross (see the question above) | p4shots/birds, p4shots/anim | `encounters.js` `MAKERS`, `birds.js`, `wildlife.js` |
| L7 | Birds at sea: frigatebirds, boobies, tropicbirds and pelicans plunge-diving over bait balls are the Caribbean signature. The older shots show terns on a cay and an albatross; a working flock over feeding fish was not shown | p4shots/birds, p6shots/birding | `birds.js`, `schools.js` |
| L8 | Flamingos stand in open fog with no reflection and no wading ripples | p6shots/birding | `birds.js`; water shader |
| L9 | Surface life seen from the boat is thin: no flying fish from the bow wave, no turtle heads, no rays over the sand seen from the deck, few fins | w01 to w16 | `pelagic.js`, `critters.js`, `sealife.js` |
| L10 | Staged scenes for dolphins, whale, mantas, whale shark, bait ball and night were not re-shot; judged from 4 to 9 December pictures | older shots | `encounters.js`, `schools.js` |

### Best in class here

- Drop onto the home reef and within ten seconds see six species you could name from a field guide: a cloud of
  blue chromis over the spur, yellow-and-black sergeant majors at the surface, a school of French grunts
  hanging under an elkhorn, a stoplight parrotfish crunching coral with a puff of sand, a pair of French
  angelfish, a barracuda hanging motionless in the blue.
- Fish that notice you: schools part and close, damselfish defend a patch, a grouper follows, garden eels
  sink, a turtle surfaces to breathe and comes back.
- A clear day and night shift: parrotfish asleep in the coral, octopus, lobsters and squirrelfish out,
  tarpon hunting in the boat's light.
- From the deck: flying fish, a frigatebird overhead, boobies diving on a bait ball with tuna striking from
  below, dolphins on the bow, a ray's shadow over the sand.

## Build plan

One wave of seven agents, to run **after** the Phase 8 branches have merged (several of them touch the same
files with hooks: storms in `ocean.js` and `weather.js`, seasons in `wildlife.js` and `schools.js`, species in
`species/` and `sealife.js` data, shores in `shore.js`, `terrain.js`, `horizon.js`, `landproxy.js`, glow in
`glowbays.js`, caves in `seacaves.js` and `lagoons.js`, critters in `landlife.js`, eels in the moray code of
`reef-life.js`). Two agents never edit the same function. Suggested merge order: A, B, D, E, C, F, G.

| Agent | Branch | Goal | Owns | Must not touch | Triangles and calls | Frame time |
|---|---|---|---|---|---|---|
| A. Sea colour | `wip/p9-seacolour` | W1, W4, W6: blue underwater, saturated shallows with dark reef and grass, Snell's window | `sky.js` water and underwater palette entries only; `dive.js` fog, volume and underside surface; `WATER_FRAG` refraction block; `shared.js` fog uniforms | wave functions, `post.js` except one grade constant, shore band | 0 triangles, 0 calls | under 0.1 ms; shader maths only |
| B. Sea surface | `wip/p9-seasurface` | W2, W3, W7, W8, W9, W10, W11: detail normals and chop, living foam, soft glint and moon road, no lattice, better wake | `WATER_FRAG` glint, toon-band and whitecap blocks; a new `seadetail.js` (scrolling normal and foam textures made in code); `createWake`; `reflect.js` | `WAVES`, `STORM_WAVES`, `heightAt`, `applySea` (trace); refraction and shoreline blocks; storms' hooks | 0 triangles; at most +2 calls (wake ribbons) | 2 to 4 extra texture reads per water pixel, about 0.3 ms at 1080p on the user's machine; give Low quality an off switch |
| C. Surf | `wip/p9-surf` | W5: surf on reef crests, beach swash and wet sand | a new `surf.js` (instanced breaker ribbons placed from the depth map and reef crest lines); `WATER_FRAG` shoreline block | `shore.js`, `terrain.js` (shores agent; ask for a one-line wet-sand hook if needed) | at most 20 k triangles and 3 calls in any view | under 0.2 ms |
| D. Reef structure | `wip/p9-reefplan` | R1, R5, R6, R7, R9: zonation for home, atoll and cays; sand apron and halos; real crest; spur and groove; deeper wall; one coral kit | `reef.js` `planReef`, `buildReef`; `corals.js` `REEF_SPOTS`, `placeSpot`, `buildSiteGen`, `zoneWeights`; `world.js` scenery scatter (seagrass, kelp, rocks) and `reefMask`/`seagrassMask` as a small edit | `seaProfile` depths under the sailing lanes unless the trace stays identical; coral kind builders (agent E) | no increase at home: move triangles from the flat sprinkle into structure. Stay inside `triBudget` 75,000 per site and the current 12 or so reef calls | none; fewer instances near the beach |
| E. Coral kit | `wip/p9-coralkit` | R2, R3, R4, R8: Caribbean species list, earth palette with accents, correct sizes, sway on soft corals, encrusting cover and rubble | `corals.js` `CORAL_KINDS` builders, `PAL`, `recipeColour`, `THEMES`, `reefRecipe`, `dressDome`; the coral builders in `reef.js` (delete in favour of the shared kit once D has switched over) | placement functions (agent D) | same per-kind triangle budgets as now (LOD kept); +3 kinds at most, so at most +3 calls | sway in the vertex shader, under 0.1 ms |
| F. Reef fish | `wip/p9-reeffish` | L1, L2, L3, L4, L5: named Caribbean schooling species replace the generic swarm; resident mid-sized fish from the species data; reactions; night shift | `reef-life.js` `createSwarms`, `PROFILES`, clownfish system (retire or move to a far zone), night handling | moray code (eels), `species/` data (species agent; request rows), `sealife.js` except a spawn hook | reuse the 1,820 instances and 109 k triangles: six species at about 300 each, 40 to 70 triangles per fish; +4 calls at most | steering for 1,800 fish is already paid; reactions add about 0.2 ms; keep the update on a 30 Hz slice |
| G. Life at the surface | `wip/p9-surfacelife` | L7, L8, L9: seabirds working bait balls, frigatebirds and boobies, flying fish, turtle heads, rays over sand from the deck | `birds.js` flock behaviours; `pelagic.js`; `critters.js`; a hook in `schools.js` to tell birds where a bait ball is | seasons hooks in `schools.js` and `wildlife.js`; `landlife.js` | at most 15 k triangles and 4 calls | under 0.2 ms |

Budget check against `tests/perf/out/now.json` (limit 1.7 M triangles and 400 calls per view): the tightest
views are the full-rig helm views at 1.30 to 1.35 M and 355 to 359 calls, and home-helm at 1.252 M and 341.
The wave adds at most about 35 k triangles and 13 calls in the worst case (B 2, C 3, E 3, F 4, G 4, with D
neutral), which lands at about 1.39 M and 372 calls. Every agent must run `tests/perf/views.mjs` before and
after and report both rows. Open sea (0.64 M, 124 calls) has room to spare, so surface life and foam can be
richest there.

Every agent also runs the sailing trace (`node --import ./tests/zone/on-index.mjs tests/ship/trace.mjs new
--no-gust`, must be IDENTICAL) and re-shoots its own scenes with `tests/showcase/shots.mjs --only=<names>` so
before and after can be compared tile for tile.

What I would do first if only two agents can run: A (sea colour) and D with E (reef structure and kit). Those
fix problems 1, 2, 3, 6 and 7 of the top ten, which is everything the user named about the home reef, and
none of it costs frame time.

## Contact sheets

- `p8shots/showcase/sheet-water.jpg` (committed): w01 fair helm, w02 fair low, w03 glass helm, w04 glass low,
  w05 storm helm, w06 storm low, w07 lagoon over sand, w08 lagoon over reef, w09 shore (camera fault), w10
  under looking up, w11 under across sand, w12 dawn, w13 sunset helm, w14 sunset low, w15 night full moon helm,
  w16 night full moon low.
- `p8shots/showcase/sheet-reef.jpg` (committed): r01 home from 200 m up, r02 oblique, r03 helm over shallows,
  r04 from the beach, r05 reef flat dive, r06 (camera fault), r07 fore reef 6 m, r08 drop-off 15 m, r09 (camera
  fault), r10 home wreck, r11 night dive, l01 reef with small tunas.
- Full-size PNGs: `p8shots/showcase/*.png`, not committed.

To re-shoot: `node --import ./tests/zone/on-index.mjs tests/showcase/shots.mjs --skip-done` (about 90 seconds a
scene under software rendering; `--only=w17,w18` picks scenes). The remaining scene list (w17 to w27, r12 to
r22, l02 to l09) is in the script and has not been run.
