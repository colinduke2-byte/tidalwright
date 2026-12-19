# Tidewright: the phased plan from early access on

Written 15 December 2026. This expands docs/ROADMAP.md (Phase 11 and on) and docs/VISION.md. The region list is the
player's pick. The order and contents below are a proposal, to change as early access teaches us.

## Phase 10: early access on Steam (Windows)
Plan in docs/PHASE10.md:
- **Wave 1:** Steam achievements, Steam friends status and safer saves. Built and waiting to merge.
- **Wave 2:** first impressions.
- **Wave 3:** store material.
- **Wave 4:** the "What's new" panel and the update plan.

Ends when the game is on sale in Early Access (Colin's call).

## Phase 11: the world gets bigger (the technology for regions)
Every region after this depends on it, so it comes first.
- **Region loader:** each region is its own package of terrain, islands, life, people and story, loaded when you sail
  towards it and unloaded behind you. The home sea becomes region 0.
- **Moving origin:** the world re-centres on the player, so a 100 km voyage keeps its precision (the boat physics must
  still match the trace).
- **Open-sea voyage:** the long crossing between regions, with weather fronts, the travel tools from Phase 6 (sleep,
  autopilot, skippers), supplies that run down, and things to meet on the way.
- **Charts:** a world chart that grows as you explore, with voyage planning and a route log.
- **WebGPU spike:** measure three.js on WebGPU against WebGL on a real PC. Port the shaders only if it clearly wins
  (docs/TECH.md decision 6).
- **Gear ladder for far voyages:** water and food stores, a sea anchor, navigation instruments, and a hold for long trips.

## Phase 12: the far coral chain (first new region)
Remote atolls and the clearest water in the game:
- giant reefs and drop-offs, manta cleaning stations, whale sharks, a lagoon village with its own boats and trades;
- new species, recipes, music discs, a wreck and a story thread;
- the first region reached by a real voyage.

## Phase 13: the cold north
- Fjords, icebergs and kelp, with orcas, humpbacks and puffins.
- Drysuit diving with cold limits, and northern lights.
- A fishing town with northern boat types (a lapstrake boat).
- Harder weather and sea ice.

## Phase 14: feel and systems (added 19 December 2026)
Before more regions, make what is already there feel right and work every time. The regions move back one phase each.
- **Systems audit:** every system checked against the player guide, with one list of findings fixed in order of harm:
  sailing, rowing, docking and anchoring, fishing, diving, cooking, trading, crafting, the shipyard, crew, pets, saves,
  co-op, voyages and the region loader, achievements. Does each do what the guide says, does every prompt lead somewhere,
  and are there dead ends or states you cannot get out of?
- **Feel:** how the controls and camera respond; walking, swimming and climbing on and off boats; boat handling at the helm;
  sound and feedback for hits, catches and sales; how clear the menus and prompts are; the first hour for a new player.
- **Known leftovers from the backlog:** memory that grows each voyage, saves that resume at the helm or with the diver out of
  the water, warm-water life showing in the north, Puffin Stack photos named after the Skerries, the quay's walking surface
  before the town builds, the barque's binnacle, the lowering boat's oars and a gate at the pilot ladders.
- **Hitches and performance:** the 34 to 48 ms frame when a town's boats are built, load times, and memory over a long session.
- **Your playtest notes** from 0.9.8.
- **Proof:** one scripted run of a single save that uses every system, solo and in co-op, plus the full demo-check.

Done when a full session, from a new game through a voyage north and home, has no broken system, no dead end and no
hitch you notice.

## Phase 15: the mangrove delta
- A vast river delta with mangrove mazes, crocodiles, stilt villages and river trade.
- Rowing and poling, shallow-draft boats, and tide that rules the channels.
- Fish behaviour and movement, in every region: more lifelike swimming (body bends, turns, bursts and glides), schools that split and re-form, fish that feed, rest, hide and patrol, react to divers, boats and predators, and predators that really hunt (bait balls, ambush from cover). A hooked fish fights to match what you see it do.

## Phase 16: the deep ocean crossing
- Seamounts in mid-ocean, the abyss seen from a submersible or a deep cage, and giant squid legends.
- The biggest storms in the game.
- The voyage itself is the content: a ship needs to be ready for it.

## Phase 17: the drowned capital
- The lost people's great sunken city and the found story's last chapter.
- The deepest dives, ruins to map, and an ending you can reach. Free play goes on after it.

## Phase 18: the Fire Coast and the Pearl Banks
- **Fire Coast:** black sand, lava meeting the sea and hot vents.
- **Pearl Banks:** pearl-diving villages and free-diving challenges.
- They could be two smaller updates or one, depending on how early access goes.

## Version 1.0
Leave Early Access when the home sea and at least four regions are finished, the story has its ending, and co-op is
solid. Mac and Steam Deck are decided then (docs/TECH.md: Windows first).

## Threads that run through every phase
- **Boats:** every region adds its local boat types. The first-rate ship of the line (in the style of the Santísima
  Trinidad) fits Phase 11 or 16 as the ship for the longest voyages; it is on hold until you say.
- **Quality:**
  - The sailing trace stays IDENTICAL unless a change to the sailing is agreed.
  - No console errors.
  - Each view stays within the triangle and draw-call budget.
  - The boat clash test stays clean.
- **Co-op:** up to 4 players in every region.
- **Your PC:** every phase ends with a short list of checks only a real GPU, Windows or two players can do.
