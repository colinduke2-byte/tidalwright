# Tidewright roadmap (kept up to date by the lead)

The player sends ideas as they come; the lead files each one here under a phase and gives it to an agent. Status:
**running** (an agent is on it), **queued** (brief written, waits for a free agent slot), **later** (planned for a
later phase), **done** (in a demo). Anything marked **CHECK:** is not certain and needs a look.

## Where things stand (24 December 2026)
The game today:
- **One connected sea.** The home islands, the far coral chain (about 9 km east) and the cold north (about 11 km north)
  are on one sea and one map. There are no separate region maps to load between.
- **16 boats**, quests (the first ten and 26 written ones), homesteads, village stalls and 61 achievements.
- Co-op for up to 4 players, the desktop app code and the closed-beta tools. Nothing is on Steam yet.

The ten-phase plan "one sea, better everywhere" (started 22 December) reviews and improves what is already built. Its
parts are numbered 1 to 10. Those numbers are not the phase numbers of this roadmap.

| Part of that plan | State |
|---|---|
| 1. Baseline | done |
| 2. One connected world | done |
| 3. Water and sailing physics | done |
| 4. Boats | done |
| 5. Land and layout | done |
| 6. Towns, shops and homesteads | done |
| 7. Reefs, fish, wildlife and open water | done |
| 8. Character, fishing and progress | done |
| 9. Weather, light and sound | done |
| 10. Co-op, screens, controls and final pass | done |

Demo version 74 is the version that ends that plan. Inside it: the cold north and the coral chain brought up to the
standard of the rest of the world, tides and tidal streams, storms with swell to match, homesteads, a shipyard in every
town and on the larger islands, quests 11 to 36, finds in the open sea, a final performance round, and full old-save and
test runs. What only the player can judge is still open: frame rate, sounds, controller, and co-op between two people.

The plan left these out on purpose: the Steam release, a move to another graphics engine, and new boats, islands,
species, wrecks, caves and town interiors. The open-water finds, homesteads and home sea fill-ins were its only additions.

## What is left to the end of development, in order
Details, dependencies and what only the player can do are in docs/PHASES.md.
1. The improvements the player picks from the list made at the end of the ten-phase plan, if any.
2. Phase 10: early access on Steam for Windows.
3. The first updates after launch (docs/EARLY-ACCESS.md).
4. Phase 15: the mangrove delta.
5. Phase 16: the deep ocean crossing.
6. Phase 17: the drowned capital.
7. Phase 18: the Fire Coast and the Pearl Banks.
8. Version 1.0: leave Early Access.

Phases 11 to 14 are already built (docs/PHASES.md).

## The showcase (player's direction, applies to every phase)
The boats, the ocean and the base mechanics (sailing, swimming, diving, fishing, spearfishing, walking) are the
showcase of the game and come before new content. Each phase starts with them: the horizon and sky, the water and the
hull reacting to each other, boat models at one high standard with nothing clipping, natural animal movement, the
swimming overhaul, a speargun that works like a real gun. New features must not make them worse: the sailing feel
test, the clipping test and the performance budget are checked before every demo.

## Visual overhaul (player's ask: truly impressive visuals in the ocean, the lighting, the land and everything between)
A track that runs through every phase, in the richer stylised art direction, measured against the performance budget
and checked at dawn, noon, dusk, night, fog, rain and storm, above and below the water.
- Phase 5, light and water: a physically based sky and sun with atmosphere and haze, soft shadows that reach the
  horizon, sky light that colours shadows, a filmic look (tone mapping, colour grading per time of day and weather,
  gentle bloom on the sun, lanterns and glitter), light shafts in the air and the water, reflections of sky, sun,
  islands and boats in the sea, refraction and depth colour in clear water, foam and spray with life, caustics,
  clouds with shape and depth that light up at sunset.
- Phase 6, materials and people: richer materials (wood grain, wet and dry, worn paint, rope, canvas, metal),
  ambient occlusion so things sit in the world, better characters and faces, cloth that moves.
- Phase 8, land: terrain that blends rock, soil, sand and grass with detail up close; dense plants that sway in the
  wind with layers (canopy, shrubs, ground cover, grass); wet sand and rock at the waterline; mist in valleys; islands
  that look as good on the horizon as up close; weather on the land (rain darkening, puddles, wind in the trees).
- Phase 9, the technology step: WebGPU and the desktop build for more of all of the above (longer view distance,
  more plants and fish, higher shadow and reflection quality), with quality presets so mid-range PCs still run well.

## Phase 4: life in the sea (done, Demo 4)
Agents and their briefs: `docs/PHASE4.md`.

| Idea from the player | Who | Status |
|---|---|---|
| Swimming needs work | F | not finished in Demo 4: carried to Phase 5 |
| Shore edge you can't walk up | G | done (stuck rate on beaches 0%) |
| Remove the ground arrow | lead | done |
| Ocean alive: landmarks, things to explore, lots of creatures | J, C | built: 13 sea landmarks (the Needle, Kestrel Light, Mareth bell buoy, the Drifter raft, White Horses, Smoke Water, the Crown seamount, the Whale Fall, the Fan Garden, the Clam Bank and more), open-water life that gathers at them, schools and bait balls; longest empty stretch between islands about 640 m; in Demo 4 |
| More impressive character, neutral face | I | done |
| Deep boat upgrades: bigger boats, more sails, many upgrades | K | built: sloop, cutter, schooner and three-masted schooner (2 to 6 sails, up to 4x the hold); 15 upgrades you can see on deck (keel, rudder, copper bottom, winches, wind vane, fish finder, rod holders for trolling, livewell, ice chest, dive platform, salvage crane, lanterns, bunk, signal flare, crow's nest); paint, sail patterns, figurehead, flag and name; in Demo 4 |
| Hydrothermal vents, blue hole, whirlpool | J | built: the Chimneys, the Blue Hole (38 m chest, dark to 96 m), the Turning whirlpool; in Demo 4 |
| Kelp forests that hide things; blue-water dives over the abyss | O | in Demo 4 |
| Ruins of a lost civilisation with a story; a sunken town | M | done (in Demo 4) |
| Wrecks from different eras with stories; plane; submarine | D | built: galleon, smugglers schooner, steamer in two halves, 2000-year-old trader, seaplane, lost submarine, each with a story, loot, air pockets and lift-bag salvage; in Demo 4 |
| The wall, canyons, shifting dunes, volcanic floor, lava tubes, brine waterfall, arches, pinnacles | L | built: the Whalebone Wall and the Ember Drop, the Cleft canyon with the Span arch, the Shifting Ground dunes with 16 buried finds, the Pillow Fields with undersea eruptions, the Hollow Tooth sea cave and the Ember Bore lava tube with air, the Brine Falls and its mirror lake, the Sentinel spire, Cinder Arch and the Organ Pipes; in Demo 4 |
| Hermit crabs, octopus, seahorses, eels, buried rays, cleaners, curious fish, animals that remember you, animal-led secret spots | N | done (in Demo 4) |
| Many types of coral and reefs | P | built: 31 coral kinds that sway and glow at night, 8 reef types (fringing, barrier, patch, pinnacle, lagoon garden, deep, spur-and-groove, cave) at 8 reef spots; in Demo 4 |
| Hundreds of creatures to catch and explore (target 250+) | A, batches 1-6 | done in data: see validator count; in Demo 4 |
| Ocean colours fade smoothly, no hard edges | lead (first pass), Q | built: shelf edges blurred, zone colours blend in space, softer horizon; in Demo 4 |
| Beautiful waves and water | Q | built: sun and moon glitter path, light through crests, whitecaps and wind streaks that follow the wind, glassy calm patches, a foam lip on the real waterline, caustics in shallows, glowing sparks in night whitecaps, warm cloudy water after eruptions; in Demo 4 (wake spray and rain rings: Phase 7) |
| More lures and bait | R | done (in Demo 4) |
| Birds | S | built: 31 native species across the islands and at sea, nesting colonies, working flocks over bait balls, birds that follow the boat and dive on lures, dusk flights to land, a bird journal page; in Demo 4 |
| Emberpeak: trail to a crater lake, hot springs, obsidian and sulphur, eruption nights, warm cloudy sea | T (land, sky), L (seafloor) | T built: switchback trail with a rope bridge, crater lake with four lake fish, three hot springs that heal, sulphur and obsidian, eruption nights about 1 in 13; L built the Pillow Fields and Ember Bore |
| Gullhaven: sea-stack arches to sail through, tide-gate cave open at low tide; tides | T | built: Gannet Arch and the Keyhole (every boat size fits), tide-gate cave with a chest, spring and neap tides on the HUD; in Demo 4 |
| Palm Ring lagoon as a calm dive and spear spot | P | built: a bommie garden of 33 coral heads with white sand channels; in Demo 4 (spearable fish around the heads added by the lead) |
| Mangrove forests and rowing at slow speed | U | built: canals Heron Run, Eel Cut, Firefly Reach, two hidden pools, nursery, fiddler crabs, oars on O; in Demo 4 |
| Gullhaven harbour town: orders board, tavern rumours and co-op meetups, shipyard, clifftop telescope | V (town), K (shipyard) | V built: quay, harbour office, Gull and Anchor tavern (rumours, catch board, co-op voyage marker), chandlery, shipwright's slip, seven townsfolk with daily routines, clifftop telescope that spots sails, landmarks, bait balls and weather, six trading sails; K built (the slip opens the shipyard) |
| More fishing spots and fishing events | W | built: 22 named spots, tuna runs, squid nights, spawning, tarpon, sardine runs, mahi, red tide, jellyfish bloom, the Gullhaven contest; in Demo 4 |
| Aurora and meteor nights seen from the open sea | W | built (also eclipse nights, synced in co-op); in Demo 4 |
| Mission board for extra money: daily jobs (deliver 3 kg of snapper, one live lionfish, salvage, surveys, courier runs, co-op jobs), reputation unlocks; boards at Gullhaven and home | V | built: 14 job types in 3 tiers, deadlines, reputation with rewards, event jobs, the lighthouse job chain, shared in co-op; in Demo 4 |
| Better spearfishing: gear progression (pole spear, sling, band guns, tips, float line), hunting craft (stillness, approach, shot placement), feel and feedback | Y | built: pole spear, Hawaiian sling, band speargun and pneumatic gun that each feel different; flopper, paralyser and slip tips; float line; shot placement; big fish that fight, tow you or tear free; stalking, lying still and scratching the bottom (G) to draw fish in; sounds, bubble trail, stringer and personal bests; spear lobsters, octopus and flounder; in Demo 4 |
| Lower sailing camera; let go of the helm and walk the deck with E instead of jumping off | HC | done: the view from the player's screenshot (horizon 23% down, boat 62%), looks further ahead at speed; E stands you up on deck, the boat sails on, E at the tiller to steer again, Space over the side |
| Space view at the helm looks straight down; dive mode looks clear and blue instead of brown | HC (camera), Q (look) | done: Space looks straight down from about 36 m; turquoise to deep blue by depth, no brown at noon or dusk |
| Fishing status panel off the boat; nicer reel and drag sound | lead | done (in Demo 4) |
| Lantern Cays lighthouse: find the missing parts, relight it, the beam guides boats at night | X | built: climbable tower, six parts hidden around the sea with rumours and map hints, two-flash beam seen 14 km off, reef lights and a safe lane; in Demo 4 |

## Phase 4 leftovers (carried forward)
Co-op sight of a friend's speargun (they show a pole spear today; needs the gear in the presence data). Wake and bow spray, rain rings on the water, the underside of the surface when diving (water); gaff rigs, a dinghy, crew
stations per mast, per-sail sync in co-op (boats); co-op sight of spear guns, floats and stringers; hiding behind rocks, octopus ink on a near miss (spearfishing); wet sand and tide pools that show at low tide;
townsfolk going indoors at night and a path to the Gullhaven lookout; rowing bigger boats through the mangroves.
From the overnight work (sky, stars, guns, boats): the clip test (tests/ship/clip.mjs) still finds 3 clashes, the
sloop's jib lying over the bow lifelines, the cutter's luffing boom dipping onto the helmsman at one sheet setting, and
the schooners' aftmost sail touching its lower shrouds when deeply reefed on a broad reach (a finer cloth grid in
ocean.js near the luff); the shallow and deep seabed seam (seabed shading); wake and lantern glow on the water.

## Phase 5: the showcase (Demo 5)
**Now: done.** The boats, water, sky and interface named here have since been built or rebuilt, and the ten-phase plan
is taking them further. The status below is the old record of 4 December.
CHECK: soft shadows to the horizon and the swimming overhaul were listed as not started on 4 December; confirm on screen
that both are now as wanted.

**Status, 4 December (Demo 5 so far, on main and in the demo link).**
- Done:
  - horizon, sky and real stars, star charts, the sextant fix and the starlit voyage;
  - the dive light;
  - bow spray, the filmic grade with gentle bloom, deeper clouds, and underwater light shafts;
  - wet sand and tide pools, island animals, townsfolk at night, and the Gullhaven lookout trail;
  - rowing in the mangroves, buying any boat and owning several, and fleet-wide paint;
  - spearfishing: fish hiding behind coral heads, octopus ink;
  - the interface pass (display, bag and journal in one style);
  - the sound review, original music with found discs, and boat sounds.
- Built on branches, held for checks:
  - the seaway (riding real waves and gusts);
  - the classic gaff three-master;
  - customising;
  - the wet line and hull foam;
  - crew stations with sail sync;
  - the dinghy and flats skiff;
  - walk-in cabins;
  - light damage and repair kits (branch `damage`).
- Not started:
  - the swimming overhaul;
  - reflections of islands and boats;
  - soft shadows to the horizon.

The boats, the ocean and the base mechanics at the standard of the whole game. Order: horizon and sky first, then water and ship, then boats, swimming and animals. Also in this phase: the speargun that works like a real gun (started in Phase 4), the swimming overhaul (carried from Phase 4), and the first step of the richer stylised art direction on the boats and water.
Interface pass (player's pick): redesign the on-screen display, menus, journal and inventory in one consistent style.
Today four or five panels stack on the right (sounder, sail info, lookout, coins); bring them into a clean layout that
shows only what matters now, with an option to hide the display entirely. Original music only (player's pick): all
music, including the found discs, is written for the game, so there are no licensing problems.
Music (player's pick): calm acoustic sea music that changes with place, weather and time of day, with the found
discs and a music on/off setting (part of the audio review).
Dive light fix (player's ask, from a screenshot at 51 m): the lamp floats above the diver's head instead of being
on the diver (a head lamp or a torch in the free hand), and the beam has a hard straight edge where its lower half is
cut off; make the beam soft from every angle, start it from the lamp, and light the seabed, reef and fish in a clear
pool with falloff.

Horizon fix (player's ask, first job of the phase, from the player's dusk screenshot): the sea must run all the way
to the sky with no visible edge. (1) The ocean surface stops short and its wavy outer edge shows against the sky:
extend it to the true horizon with a flat far ring, waves fading out with distance. (2) Sky and sea meet in a hard
line because the haze on the water and the sky near the horizon are different colours: drive both from one horizon
colour, with a soft haze band. (3) The far sea looks dull grey-brown: reflect the sky at low angles so it takes the
sunset colour, with a glitter path under a low sun. (4) A hard straight seam in the water colour (where the shallow
and deep colours meet): blend it smoothly. (5) A sunset sky that grades from the sun's glow to darker overhead
instead of one flat colour. (6) The night sky (from the player's midnight screenshot): today the sky is one flat
navy colour with no stars or moon in it (stars only show as faint reflections on the water). Add a real night sky:
stars and the Milky Way, a moon you can see with its phases (the moon already lights the scene), the moon's path on
the water, a faint glow at the horizon so sky and sea still part at night. (7) The night wake glow is a hard teal wedge
and the lantern light on the water is a blotchy patch: make the glow follow the real wake foam and fade softly, and
make lantern light a soft pool that breaks up on the ripples. (8) Real stars you can navigate by (player's ask): the
real night sky from a real star catalogue (the brightest few thousand stars, true positions and brightness, with
the real constellations), turning through the night with the planets and the Milky Way. The Pole Star sits due
north and its height above the horizon tells how far north you are; stars rise and set at the same points every
night, so a star rising on your bow keeps you on course (the way island navigators sailed). Star chart pages in the
journal teach the constellations as you find them (from the lighthouse keeper, ruins and the tavern), a sextant from
the chandlery measures a star's height for a position fix on the map, and a starlit voyage between islands with
no compass becomes a challenge. Clouds, fog and storms hide the stars. Check at dawn, noon, dusk, night, fog and storm, from the helm, the deck and the
lighthouse; keep the sailing feel and the performance budget.

Water and ship as the highlight of the game (player's ask, from the player's night screenshot; a main goal of Phase 5,
built with the horizon fix): (1) Spray and glow particles (the teal night sparks at the bow) draw through the hull:
keep them outside the hull shape and hide the parts behind it. (2) No water inside the boat: mask the sea surface,
foam and glow under the deck so it never shows through the hull or cockpit. (3) The hull and the water touch
properly: a wet line and a thin foam ring where the hull meets the surface, moving with every wave. (4) The boat makes
the water move: a bow wave and a pressure wave along the sides that grow with speed, a stern wave and a churned wake,
a heeled hull that pushes water up on the low side, spray thrown when the bow slams into a wave, ripples when she
stops or turns at rest. (5) The water moves the boat: the hull rides the actual wave surface at bow, stern and both
sides (pitch and roll from the real waves, not a guess), surfing down big following seas, slowed by steep waves on
the bow, gusts you can see coming as dark patches on the water that heel her when they hit. (6) Sound that follows it:
water rushing past louder with speed, slaps on the hull, creaks under load. The rule that does not change: a calm day
sail must feel the same as now (checked with tests/ship/trace.mjs); everything new is tuned in rough water and at
speed, A/B tested numerically, every boat size checked, and kept inside the performance budget.

Boats and upgrades (player's ask, design in docs/BOATS.md; the player wants 10 to 12 high-quality boats, if not more,
with lots of upgrades and customising): the dinghy and the flats skiff; the sloop, cutter and schooner finished to one
standard and each tuned at the helm; the three-master resized to a classic 48 ft with a gaff rig; slots per boat and
parts you can move between boats; upgrade tiers (basic, good, best) for every part; walk-in cabins with bunks,
captain's cabin, galley, grill, smoker, ice room and livewell tanks; light damage and repair kits; buy any boat any
time and own several; first customising (hull paint per band, varnish, sail cloth and colour, rope colours).

Natural animal movement (player's ask), for every fish and creature: bodies that bend and flex as they swim instead of
sliding as rigid shapes (spine waves sized to each body plan, tail beats that speed up with speed, bursts and glides,
fin and gill motion, turns that bend the body, schools that ripple), most of all for whales, dolphins, sharks, mantas, turtles and other large animals: spine and tail
waves, fluke strokes, breathing and blowing at the surface, breaches, rolls and spy-hops, dolphins bow-riding and
leaping, pectoral fins and flippers that steer, mouths and gills that move, smooth turns with banking.

Full audio review (player's ask): go through every sound in the game for immersion and quality (sea and wind by
weather, hull and rig, the reel, splashes, animals, birds, the town, underwater ambience, the dive), replace harsh
synthesized sounds, mix levels and distance falloff, and add audio settings. Music you find (player's ask): music
discs hidden across the world (wrecks, ruins, landmarks, the tavern, rare finds) that you collect and play on a
player aboard or at home, with an option for music on or off. Open: the player's "home island" idea, still to hear.

## Phase 6: home and life at sea (Demo 7)
**Now: done.** The house, outposts, settlers, stalls, docking, cooking, crew, pets and trophies are in the game. The
ten-phase plan added homesteads on other islands (its part 6).
Your island becomes a home, the boat becomes a place you live on, and every catch is useful.
Fleet (docs/BOATS.md): the pearl lugger, the fishing smack and the catamaran; deck customising (teak or painted,
rails, fittings, awnings), boat lights (lantern style, string lights, cabin glow) and furnishing the cabins.
Progression map and economy (player's pick): write down what a player does, owns and earns at hour 1, 5, 20 and 50
(docs/PROGRESSION.md), set prices, earnings and rewards to match, and tune them at every demo with the test coins off.
Travel tools (player's pick): sleep aboard to skip time; sail on autopilot with the wind vane while you fish; hire a
skipper for routes you have already sailed; fast travel between your outposts for a price. Hired crew (player's
pick): hire hands, including people you rescue, who trim the sails, keep lookout and take the helm, so the big boats
work when you sail alone. Writing guide (player's pick): a tone and style guide for names, dialogue and lore
(docs/WRITING.md) so the cast and the story feel like one world.
Game modes (player's picks): Normal and Survival at a new game; Wayfinder (no compass or markers) once the star
navigation is in; Creative sandbox once the fleet and building are in (Phase 7).
Animals beyond catching (player's picks): photography and research for the encyclopedia and the scientist, rescue
and care of tangled or injured animals with a rescue log, and the home aquarium visitors pay to see. Co-op: a shared
home island and fleet, crew stations on big boats (one steers, one trims, one fishes).
Fishing as a highlight (player's direction): rework every fishing mechanic to the sailing standard: the cast (arc, wind,
accuracy), lures and bait that swim and act like the real thing, bites and strikes that differ by species, hooking,
a fight with runs, jumps, line tension and drag that feels like a real fish, landing with net or gaff, a rod and line
that bend and sing, much better sound; plus fly fishing (wading the flats and river mouths with a fly line).
Rescues (player's ask): ships in trouble (wrecked on reefs, sinking in storms, adrift) with people to rescue; rescued
people can join your crew and come to live on your island, becoming the villagers. Named characters with their own
stories. Character customisation, found and bought clothes and gear, and skills that grow with practice.

Claim Driftwood Key and build on it: a house, smokehouse, workshop, boat shed, longer docks, gardens. Crafting: lures,
nets, crab and lobster pots, spear tips, lift bags. Cooking: fish recipes that give breath, warmth or health. An aquarium
for live catches. Home island buildings (player's picks): a boathouse with a dry dock where your boats are lifted out
to repaint, repair and swap; a trophy wall that mounts your biggest fish with size, weight and the date caught; a
lookout tower to spot weather fronts, birds over bait balls and passing ships from home. Settlers who move in, take jobs and need homes. The relit lighthouse as a village landmark. Build
together in co-op.

Docking (player's ask): moor the boat alongside any dock, jetty or the Gullhaven quay: come in slowly, E to throw
the lines, the boat is held by bow and stern lines and fenders and rides the swell; E to cast off. Saved, shared in
co-op. Outposts (player's ask): build small outposts on other islands: a jetty to dock at, a hut to sleep and save,
a trading stall to sell the catch on the spot, storage, later a smokehouse and a beacon. Built from materials and coins,
upgraded in steps, shown on the map and used as fast places to rest on long voyages.

Cooking and trading system (player's ask): make every animal and find useful. Design in docs/COOKING-TRADE.md: recipes with island ingredients, buffs in normal mode, an optional survival mode (eat, drink, rest), freshness with ice, salting, smoking and drying, larger livewells for the bigger boats, crafting uses for every animal (Phase 5); island markets with moving prices, orders and barter, reputation, traders, co-op trade (Phase 6). Dive lights (player's ask): the dive light already
sells for 250 coins (market dive gear, key L); add better ones to buy: a brighter wide-beam torch, a long-throw
torch, a blue torch that makes coral and some fish glow, and a head lamp that keeps both hands free.

Shipboard cooking (player's pick): a grill on deck to cook fresh catch at sea for a buff (longer breath, warmth in
cold water, faster healing, better luck), with recipes by species.

Night fishing with lights (player's pick): hang a lamp over the side at night to draw squid and baitfish into the
glow, then predators after them; lamp upgrades. A pet (player's pick): a ship's cat, a parrot or a dog that rides
on the boat, reacts to catches, birds and storms, and can be fed and named.

Things to do in the world (player's picks): crab and lobster pots set on the bottom with a buoy and checked next day;
rock pooling at low tide (flip rocks for crabs, starfish, small octopus); fish frenzies boiling at the surface that
you race to; floating logs and debris with small fish, mahi or a turtle under them; old mooring buoys with lost
lobster pots on the line; tired seabirds that land on the rail and ride along; a whale fall that floats, sinks and
becomes a reef over in-game weeks; beachcombing with fresh finds after every storm; cliff diving from marked heights
with style points; climbing to bird nests for photos and feathers (never eggs); shaking trees for coconuts and fruit;
campfire nights on a beach to sleep, cook and hear a story or rumour.

## Phase 7: trade, fleet and the found story (Demo 8)
**Now: done.** Traders, the bigger fleet (16 boats in all), crafting, night fishing, cliff diving, the story and its
ending, and co-op trading are in. Trader prices and earnings were tuned again in the ten-phase plan.
Moved from Phase 6 (player's decision, so Demo 7 is not held up):
- crafting at the workshop: lures, nets, pots, spear tips and lift bags;
- better dive lights: a wide-beam torch, a long-throw torch, a blue torch that makes coral and some fish glow, and a head lamp;
- night fishing with a lamp over the side that draws squid and baitfish, then predators after them, with lamp upgrades
  (the dip net's oil lamp for flying fish and squid is built);
- cliff diving from marked heights with style points, and climbing to bird nests for photos and feathers (never eggs);
- a whale fall that floats, sinks and becomes a reef over in-game weeks;
- settlers who move in, take jobs and need homes (the villagers on the Key are built);
- the relit lighthouse as a village landmark;
- the Wayfinder mode (no compass or markers) and the Creative sandbox.

Markets and traders, the bigger fleet from docs/BOATS.md, and the light story you piece together from finds, with an ending you can reach (free play goes on after it).
Story ending (player's pick): a big discovery: what happened to the lost people, and the way into their drowned
capital, which opens as a region in the huge world.
Co-op trading and gifting (player's pick): trade catches and items, gift boat parts, run a shared stall.

Prices that differ by island and change with supply; trade runs and island requests; the trading sails become real
traders (player's note: up close today they are grey placeholder shapes, a box hull and two flat sails in one colour, unlit at night, not riding the waves; give them real hulls and rigs from the ship builder with a cheap far version, running lights and lit cabins at night, motion on the waves, wakes, steering clear of you, and the option to hail them, trade and take jobs); the racing yacht, the junk-rigged trader and the expedition ketch from docs/BOATS.md with their work rooms; rare parts from wrecks, contests and reputation; second-hand boats; crew stations per mast; a light story tying the lost
civilisation, the lighthouse keeper, Captain Hale and the lost submarine together; deeper dive gear for the trench.

## Phase 8: the home sea complete (Demo 9)
**Now: done, and covered again by the ten-phase plan** (fleet, land, seasons, weather, storms and racing). The home sea
is now one part of the larger connected sea, and there are 16 boats, not 12.
Everything in the current 16 km sea finished to the AA standard before the world grows.
Fleet finishing pass (docs/BOATS.md): carving, gold leaf, nameboards, sail emblems, signal flags and island burgees,
bell, wheel and tiller styles; every option checked on every boat; all 12 boats brought up to the best one. More
boats after that, one at a time, only if each meets the same bar.
Seasons (player's pick): a year of in-game seasons with whale and turtle migrations, spawning runs, a storm season,
town festivals, and fish that follow the water temperature. Friendly competition in co-op: contests, races and catch
boards between friends.

Land rework (player's ask): improve every island and the land and water around it. From a distance islands must look as good as up close: today a far island (Emberpeak from a few km) sits on the sea with a straight cut where land meets water, with no beach, surf line or haze; give far islands a shoreline, surf and distance haze that match the near version. Better shapes and silhouettes
(headlands, bays, coves, cliffs, ridges, valleys), richer ground (soil, rock, sand and grass blending, erosion, rock
strata), much more and better plants per island (jungle layers, palms, ferns, grasses and flowers that sway in the
wind), streams, waterfalls and pools, paths and trails, land caves, rock pools and reefs at the shore, smooth beaches
and surf lines, land animals (crabs, lizards, goats, insects), better far views of every island on the horizon, and
lighting and mist that suit each island. Keep shore walking smooth and the performance budget.

Sea caves you can sail into (player's pick): big caves with headroom for the boat (every shipyard tier checked),
echoing water, light shafts, and hidden lagoons inside with their own reef, beach and finds. Bioluminescent bays
(player's pick): sheltered bays where the water glows blue-green around the hull, oars, swimmers, fish and rain at
night, brighter on dark moonless nights.

Rogue waves and waterspouts (player's pick): rare, dramatic storm dangers. A rogue wave is seen coming as a wall of
water, and you meet it bow-on or get knocked down; waterspouts form under storm cells, wander, and throw boats and
spray; both warned by the sky and the barometer, survivable, synced in co-op.

Racing (player's pick): regattas around buoys at Gullhaven with ghost boats to beat, best times saved, prizes,
and co-op races between friends.

## Phase 9: technology review, polish and closed beta
**Now: done, except what needs the player.** The decision was to stay on the web code with a desktop app (docs/TECH.md).
The beta build and its feedback form are built. CHECK: no record that any tester has been sent a build. The WebGPU
measurement on a real PC is still to run.
Technology review (player's choice: web now, decide later): measure what three.js on WebGPU in a desktop wrapper can do for the huge world (streaming, view distance, water, crowds of fish, 4 players), and decide whether to stay on the web code or port to a full engine before the far regions. The decision and its evidence go in docs/TECH.md. The browser link stays playable either way.
Accessibility (player's picks): rebindable keys, controller support, hold or toggle, mouse sensitivity; difficulty
helpers (aim assist, easier fish fights, longer breath, auto-trim).
Own worlds and visits (player's pick): each player keeps their own world, and co-op means visiting a friend's.

Photo mode (player's pick): pause the game, fly the camera freely, set the time of day, depth of field and
filters, hide the HUD, and save a picture. Music and real sounds; a tutorial; accessibility; controller support; graphics quality settings and real 4K GPU
testing; co-op between real players on the published link; the Phase 4 leftovers above; the Steam page.

Closed beta (wave 5, 14 December 2026): the beta build is marked 0.9.4-beta.1 with an on-screen beta label, an error log
and a Send feedback form on the title screen and pause menu (docs/BETA.md); the Steam page text and art list are drafts in
docs/STEAM-PAGE.md and docs/STEAM-ART.md. Where reports go, sending the build to testers and everything on Steam wait for
the player.

## Phase 10: early access on Steam (PC)
**Now: later. This is the next phase after the ten-phase plan.** The game-side work of its first waves is built; the
Steam side is not set up. The early-access game is now the whole connected sea (home, coral chain and north), not only
the home sea. See docs/PHASES.md.

The home sea as the early-access game, on Steam for PC, with a browser link kept alive. Co-op up to 4 players. Business model still to decide.

A desktop build, Steam co-op and achievements, cloud saves, trailer and store art, an early-access update plan.

## Phase 11 and on: the huge world (player's direction: a huge world, AA quality)
**Now:** the region technology (Phase 11), the far coral chain (12), the cold north (13) and the feel and systems pass
(14) are built. The ten-phase plan then replaced the long separate voyages with one connected sea, a few minutes apart.
The mangrove delta, deep ocean crossing, drowned capital, Fire Coast and Pearl Banks are still to build.
CHECK: whether new regions join the connected sea at a short distance, or are reached by a long voyage as written below.
New regions reached by long voyages from the home sea, one big update each, each with its own islands, sea life,
weather, people, boats, recipes, music discs, wrecks and story threads. The travel tools from Phase 6 (sleep, autopilot, skippers, fast travel between outposts) keep long voyages fun.
Reaching them takes the right boat and gear
(cold-water suits, bigger boats, deeper dive gear, better navigation), but nothing is locked: a player who dares can
try any voyage; danger and supplies are the limit. Details in docs/VISION.md.
- The far coral chain: remote atolls and the clearest water, giant reefs, mantas, whale sharks.
- The cold north: fjords, icebergs, kelp, orcas, humpbacks and puffins, drysuit diving, northern lights.
- The mangrove delta: a vast river delta, mangrove mazes, crocodiles, stilt villages, river trade.
- The deep ocean crossing: seamounts in mid-ocean, the abyss, giant squid legends, the biggest storms.
- The drowned capital: the lost people's great sunken city, the found story's last chapter.
- The Fire Coast: black sand, lava meeting the sea, hot vents.
- The Pearl Banks: pearl-diving villages and free-diving challenges.
