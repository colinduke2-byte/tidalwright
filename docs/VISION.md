# Tidewright: the vision (from the player's answers)

## What the game is
An original open-sea sailing, fishing, diving and trading game that grows into a huge world at AA quality. The boats,
the ocean and the base mechanics (sailing, swimming, diving, fishing, spearfishing, walking) are the showcase and
always come first. Every boat, part and place must be excellent; nothing half-finished ships.

## Decisions so far
- **Phase order:** the showcase first (Phase 5), then home and life at sea, then trade, fleet and story, then the home
  sea completed to AA standard. A technology review, polish and a closed beta follow, then early access on Steam, and
  after that the huge world in regions. Full list in docs/ROADMAP.md.
- **Story:** a light story you find and piece together from discoveries: the lost people, the lighthouse keeper, Captain
  Hale and the lost submarine. It has an ending you can reach, and free play goes on after it. Later regions add their
  own threads; the drowned capital of the lost people is a natural last chapter.
- **What keeps you playing:** all four goals.
  - Collections: species, wrecks, landmarks, music discs, star charts, trophies.
  - A dream fleet and a home island that grows into a village.
  - Legendary challenges: legendary fish, the deepest dives, record catches, regattas and contests.
  - Far voyages to new regions.
- **World:** the current 16 km sea stays as the home region and is finished first. New regions come later, reached by
  long voyages, until the world is huge.
- **Regions** (player's picks): the far coral chain, the cold north, the mangrove delta, the deep ocean crossing, the
  drowned capital of the lost people (the story's last chapter), the Fire Coast (black sand, lava meeting the sea, hot
  vents) and the Pearl Banks (pearl-diving villages and free-diving challenges). Not chosen: the Mistbanks and the
  Sargasso drift.
- **Getting there:** better boats and gear make far places practical (bigger boats, cold-water suits, deeper dive gear,
  better navigation, the stars). Nothing is hard-locked: anyone who dares can try; danger and supplies are the limit.
- **Danger:** cosy with real thrills. No permanent losses, but storms, sharks and the deep are tense and exciting, with
  small setbacks. Boats take light damage and never sink for good. An optional survival mode (eat, drink, rest) is
  chosen at a new game.
- **Art direction:** a richer version of today's stylised look. It keeps the painterly toon style and the colours, and
  adds much more detail, lighting, materials and animation. It is upgraded step by step, starting with the boats and
  the water in Phase 5.
- **Visuals:** truly impressive, from the ocean and the lighting to the land and everything between. A visual
  overhaul track runs through every phase (light and water first, then materials and people, then the land, then the
  technology step to WebGPU), always inside the performance budget with quality presets.
- **Co-op:** up to 4 players.
- **Fishing is a highlight** (player's direction): every fishing mechanic gets much better, to the same standard as
  sailing: casting, lures and bait, bites, hooking, the fight, landing, the rod and line, the sounds, and fish that
  behave like the real species. Fly fishing is added: wading the flats and river mouths, casting a fly line.
- **Player character:** full customisation (face, body, hair, skin, clothes) at the start and later; clothes and gear
  that are bought, found or earned, some with small uses (warmth, breath); skills that grow with practice (breath,
  swimming, sailing, fishing, diving).
- **People:** a cast of named characters with personalities and small stories (the shipwright, the scientist, the
  keeper, traders and more). People you rescue from wrecked and sinking ships can join you: as crew on your boats and
  as the islanders who make your home island a village.
- **Seasons:** a year of in-game seasons with whale and turtle migrations, spawning runs, a storm season, festivals in
  town, and fish that move with the water temperature.
- **Animals beyond catching:** photography and research for the encyclopedia and the scientist (rare shots earn
  rewards); rescue and care (free tangled turtles and whales, nurse injured animals and release them, a rescue log); an
  aquarium at home that visitors pay to see.
- **Co-op together:** a shared home island and fleet with crew stations on big boats; friendly competition (contests,
  races, catch boards); trading and gifting items and boat parts and a shared stall; and each player keeps their own
  world, with co-op as visiting a friend's world.
- **Cadence:** one published demo link per phase, with smaller fix updates in between when the player sends
  screenshots.
- **Music:** calm acoustic sea music (guitar, strings, ukulele, folk) that changes with place, weather and time of
  day, plus the music discs you find, with music on or off in the settings.
- **Game modes** at a new game: Normal; Survival (eat, drink, rest); Creative sandbox (every boat and part, free money,
  build anything); Wayfinder (no compass or map markers: stars, landmarks, swells and birds).
- **Story ending:** a big discovery. You find out what happened to the lost people and open the way to their drowned
  capital, which becomes a new region to explore.
- **Accessibility:** controls (rebindable keys, controller support, hold or toggle, mouse sensitivity) and difficulty
  helpers (aim assist, easier fish fights, longer breath, auto-trim sails).
- **Gaps filled (player's picks):** a progression map and economy (hour 1, 5, 20 and 50); an interface pass with a
  clean, hideable display; travel tools for long voyages (sleep, autopilot, a skipper, fast travel between outposts);
  hired crew who trim, keep lookout and steer; a writing guide; original music only.
- **Fleet:** 10 to 12 high-quality boats, if not more, with lots of upgrades and customising: 12 core boats
  (docs/BOATS.md), each with its own job and feel, built over Phases 5 to 8; more only if each meets the bar.
- **Platforms:** Steam on PC, with a playable browser link kept alive.
- **Technology:** web now, decide later. Stay on three.js for quick demo links, then move to WebGPU and a desktop
  wrapper for Steam. In Phase 9 a technology review decides, with measurements, whether the huge world stays on the
  web code or moves to a full engine.
- **Business model:** to decide later.

## Standing rules
- Every demo checks:
  - the sailing feel test (a calm sail must feel the same unless the player asks for a change)
  - the boat clipping test
  - the performance budget
  - zero console errors
  - co-op
- Each boat, part, island and creature is finished to the standard of the best one before it goes in.
- Ideas from the player go into docs/ROADMAP.md marked "(player's ask)" or "(player's pick)". Designs live in
  docs/BOATS.md, docs/COOKING-TRADE.md and this file.

## Still open
- The player's idea for the home island (mentioned once, not yet described).
- Business model.
- Exact numbers (prices, speeds, spoil rates), tuned in play.
