# Tidewright: the phased plan from early access on

Written 15 December 2026. This expands docs/ROADMAP.md (Phase 11 and on) and docs/VISION.md. The region list is the
player's pick. The order and contents below are a proposal, to change as early access teaches us.

Updated in draft on 23 December 2026. Anything marked **CHECK:** is not certain and needs a look.

## Where the plan stands
| Phase | State |
|---|---|
| 10: early access on Steam | partly built, not released: the next phase |
| 11: technology for regions | done, then partly replaced by one connected sea |
| 12: the far coral chain | done, since moved close to home |
| 13: the cold north | done, since moved close to home; its standard is being raised now |
| 14: feel and systems | done, some leftovers |
| 15 to 18 | not started |
| Version 1.0 | not started |

Before any of these, the ten-phase plan "one sea, better everywhere" (docs/ROADMAP.md) is **being finished now**. It
improves what is built and adds homesteads and open-water finds. It does not replace any phase from 15 on, and it left
the Steam release out on purpose. Phases 11 to 14 were built ahead of the Phase 10 release, so early access starts with
more in it than first planned.

## What is left, in order
1. Finish the ten-phase plan.
2. Phase 10: early access on Steam.
3. The first updates after launch.
4. Phase 15, then 16, 17 and 18.
5. Version 1.0.

### Now: finishing the ten-phase plan
- **Delivers:** one connected sea with old saves moved across; better water, boats, land, towns, sea life, character,
  fishing, weather, light, sound, screens and co-op; the cold north and coral chain brought up to the home standard; a
  final performance review; full old-save and test runs; the last demo.
- **Depends on:** nothing outside the work itself.
- **Only you can do:** play the demos and send notes; judge frame rate, sounds and controller on your own machines; try
  co-op with a second player; approve any new wording.
- CHECK: words not yet approved (the second set of homestead lines about drying, and the next "What's new" entry).

## Phase 10: early access on Steam (Windows)
**State: partly built, not released.** Achievements, rich presence, safer saves, first launch, the "What's new" panel, the
trailer camera mode and draft store text are built. No Steam app id is set in the desktop app.

**Still to deliver:**
- the Windows build, tested as an app;
- the store page: text, screenshots, capsule art and trailer;
- docs/STEAM-PAGE.md and docs/EARLY-ACCESS.md brought up to date (they still describe a 16 km home sea, fifteen boats and
  regions reached by long voyages);
- the achievement list matched to the 61 in the game, with any changed text;
- the minimum system requirements, from a test on a weak PC;
- beta testing, if wanted, and then the release.

**Depends on:** the ten-phase plan being finished.

**Only you can do:**
- the Steamworks account and fee, the app id, the Steam Cloud settings and entering the achievements;
- the store page itself, price, Early Access length and release date;
- recording the trailer and taking the screenshots on your PC;
- the Windows build check, a 4K run, a weak-PC run, the sounds and controllers on a real machine;
- co-op between two PCs with two Steam accounts;
- the beta reports repository and your word before anything goes to testers.

The original plan (docs/PHASE10.md):
- **Wave 1:** Steam achievements, Steam friends status and safer saves. Built and waiting to merge.
- **Wave 2:** first impressions.
- **Wave 3:** store material.
- **Wave 4:** the "What's new" panel and the update plan.

Ends when the game is on sale in Early Access (your call).

## The first updates after launch (docs/EARLY-ACCESS.md)
- **Update 1, settling in:** what players report first, plus the small known faults. CHECK: which of the listed faults the
  ten-phase plan already fixed.
- **Update 2, the ship of the line:** on hold until you say.
- **Update 3, beyond the horizon:** already built (Phases 11 and 12 and the connected sea). It needs a new idea or can be
  dropped; that is your choice.
- **Depends on:** Phase 10 released.
- **Only you can do:** the word on each update and its notes, checks on your PC, and the two-player check.

## Phase 11: the world gets bigger (the technology for regions)
**State: done** (docs/PHASE11.md). The ten-phase plan then joined the regions into one sea, so loading screens and long
separate crossings are gone, and the travel rules made for long voyages are being retuned for short ones. The WebGPU
page is built. **Only you can do:** run it on your desktop and MacBook.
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
**State: done** (docs/PHASE12.md). It now lies about 9 km east of home on the same sea. The ten-phase plan is raising its
reefs, and then checking it against the home standard.
Remote atolls and the clearest water in the game:
- giant reefs and drop-offs, manta cleaning stations, whale sharks, a lagoon village with its own boats and trades;
- new species, recipes, music discs, a wreck and a story thread;
- the first region reached by a real voyage.

## Phase 13: the cold north
**State: done** (docs/PHASE13.md). It now lies about 11 km north of home on the same sea. Bringing it up to the standard
of the rest of the world is **being finished now**.
- Fjords, icebergs and kelp, with orcas, humpbacks and puffins.
- Drysuit diving with cold limits, and northern lights.
- A fishing town with northern boat types (a lapstrake boat).
- Harder weather and sea ice.

## Phase 14: feel and systems (added 19 December 2026)
**State: done.** The ten-phase plan has since gone over the same ground again.
CHECK: leftovers recorded after this phase: a rougher Longfjord coast held back for its cost, a few short hitches, game
fish prices, and whether the Key market should pause the clock. Some may now be settled.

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
**State: not started.** The mangroves at Tangle Isles are not this region. The fish behaviour item below is partly covered
ahead of time by the ten-phase plan (CHECK: what is still missing).
- **Depends on:** Phase 10 released (proposed order); a decision on how it joins the connected sea; a tide that can rule
  the channels (CHECK: whether the sea now rises and falls after the water work).
- **Only you can do:** choose where it sits and how hard it is, approve names and wording, test on your PC and with a
  second player.

What it delivers:
- A vast river delta with mangrove mazes, crocodiles, stilt villages and river trade.
- Rowing and poling, shallow-draft boats, and tide that rules the channels.
- Fish behaviour and movement, in every region: more lifelike swimming (body bends, turns, bursts and glides), schools that split and re-form, fish that feed, rest, hide and patrol, react to divers, boats and predators, and predators that really hunt (bait balls, ambush from cover). A hooked fish fights to match what you see it do.

## Phase 16: the deep ocean crossing
**State: not started.**
- **Depends on:** Phase 15 (proposed order); how a long crossing works now that the sea is connected and close together
  (CHECK).
- **Only you can do:** the same choices, wording and real-machine checks; whether the ship of the line is built for it.

What it delivers:
- Seamounts in mid-ocean, the abyss seen from a submersible or a deep cage, and giant squid legends.
- The biggest storms in the game.
- The voyage itself is the content: a ship needs to be ready for it.

## Phase 17: the drowned capital
**State: not started.** The found story and the way towards this city are already in the game.
- **Depends on:** Phase 16 (proposed order) and the deep diving it brings.
- **Only you can do:** approve the last chapter's story and wording, and the same real-machine checks.

What it delivers:
- The lost people's great sunken city and the found story's last chapter.
- The deepest dives, ruins to map, and an ending you can reach. Free play goes on after it.

## Phase 18: the Fire Coast and the Pearl Banks
**State: not started.** Emberpeak's lava and Brightwater's village are not these regions.
- **Depends on:** Phase 17 (proposed order) and how early access goes.
- **Only you can do:** decide one update or two, approve wording, and the same real-machine checks.

What it delivers:
- **Fire Coast:** black sand, lava meeting the sea and hot vents.
- **Pearl Banks:** pearl-diving villages and free-diving challenges.
- They could be two smaller updates or one, depending on how early access goes.

## Version 1.0
Leave Early Access when the home sea and at least four regions are finished, the story has its ending, and co-op is
solid. Mac and Steam Deck are decided then (docs/TECH.md: Windows first).
- **State: not started.** The home sea, coral chain and north make three of the areas built (CHECK: whether home counts as
  one of the four).
- **Depends on:** Phases 10 and 15 to 17 at least.
- **Only you can do:** the release call, price, and the Mac and Steam Deck choice.

## Threads that run through every phase
- **Boats:** every region adds its local boat types. The first-rate ship of the line (in the style of the Santísima
  Trinidad) fits Phase 16 as the ship for the longest voyages; it is on hold until you say. There are 16 boats today.
- **Quality:**
  - The sailing trace stays IDENTICAL unless a change to the sailing is agreed.
  - No console errors.
  - Each view stays within the triangle and draw-call budget.
  - The boat clash test stays clean.
- **Co-op:** up to 4 players in every region.
- **Your PC:** every phase ends with a short list of checks only a real GPU, Windows or two players can do.
