# Tidewright: the first three updates after launch

Written 15 December 2026 (docs/PHASE10.md, wave 4). A proposal for Colin to change. It draws on docs/PHASES.md (the phased
plan), docs/BACKLOG.md (the "Left" lines) and what a first week of players is likely to tell us. Every update gets its notes
in whatsnew.js, so the in-game "What's new" panel shows them once per version.

Rules for every update (the same as the phases): the sailing trace stays IDENTICAL unless a change to the sailing is agreed,
no console errors, each view inside the triangle and draw-call budget, the boat clash test clean, co-op for up to 4 players,
and a short list of checks only Colin's PC can do. An update goes out only on Colin's word.

## Update 1: Settling in (about 3 to 5 weeks after launch)
Goal: the first week's problems fixed, and the game feels finished at its edges.
- **Whatever players report first.** The beta reports and Steam discussions come first; this list is a placeholder for them.
  Send feedback reports (beta.js) and the error log make the crashes easy to find.
- **The small things already on file**, none of them large:
  - traders are moved by a waterspout; forcing calm no longer removes a live spout in one frame (BACKLOG, "Rogue waves
    and waterspouts");
  - sail cloth wear (BACKLOG, "Boat rebuild"), so a hard-used sail shows its age;
  - resident mid-sized reef fish (hamlets, hogfish, a resident grouper, trumpetfish: SHOWCASE-REVIEW L2) and the cays
    reef (R1);
  - the tug's sideways slide while it turns a ship, and "Sail clear first" showing for an anchorage that does not fit.
- **Early-access polish:** the graphics preset choice from the first-launch benchmark, tuned with real frame times from
  testers' reports; the lowest-spec message once Colin has run a weak PC.
- **Needs from Colin:** the Windows build, a short check on two PCs in co-op, and his word on the update notes.
- **Why first:** it costs the least, and a fast first update shows early-access players that reports are read.

## Update 2: The ship of the line (about 2 to 3 months after launch)
Goal: a flagship to work towards, bigger than the four-masted barque.
- **The first-rate ship of the line**, in the style of the Santísima Trinidad: three decks, a tall painted hull with the
  gunport stripes (for show: no combat, the game only simulates sailing and trade), square sails on all masts and a stern
  gallery. A candidate, and **on hold until Colin says**. It is also the ship docs/PHASES.md has in mind for the longest
  voyages, so Update 3 is what makes her worth owning.
- **What it takes**, by the pattern of the barque (barque.js, docs/BOATS.md): the hull, rig and decks as a yard tier; the
  crew stations and helm seats; cabins; sail handling for the larger crew; a price and a progression step after the barque;
  the sound of a large wooden hull; the sailing feel test and the boat clash test; the triangle budget (she will need the
  lowest level of detail early).
- **Alongside:** the barque and brigantine fixes players ask for, and the ships' boats (shipsboat.js) for the new hull.
- **Risks:** the largest model the game has had; the budget is the question, not the sailing. Decide the budget first.
- **Needs from Colin:** the yes, the look (a painted or plain hull), and a run on a mid-range PC for frame rate.
- **If Colin says no:** swap in "Update 2b": the far coral chain's first half (below), moved up.

## Update 3: Beyond the horizon (about 5 to 6 months after launch)
Goal: the first voyage that leaves the home sea. This is Phase 11 in docs/PHASES.md, cut to what players can feel.
- **The region loader and the moving origin**, so a long voyage keeps its precision and the home sea becomes region 0.
  The boat physics must still match the trace.
- **The open-sea voyage:** the long crossing with weather fronts, the travel tools from Phase 6 (sleep, autopilot,
  skippers), supplies that run down and things to meet on the way.
- **The world chart** that grows as you explore, with voyage planning and a route log.
- **A first destination:** the far coral chain (Phase 12) as a small first region: the clearest water in the game, one
  big reef with a drop-off and manta cleaning stations, and a lagoon village. The full region follows in a later update.
- **Gear for far voyages:** water and food stores, a sea anchor and a hold for long trips. The ship of the line is the
  boat for this.
- **Risks:** the most technical of the three. The WebGPU spike (docs/TECH.md decision 6) is measured here and the shaders
  ported only if it clearly wins. Saves must migrate (the save version rule), and co-op must keep every player in the
  same region.
- **Needs from Colin:** a long real-time run on a real GPU and a two-PC co-op voyage.

## What is not in the first three
The cold north, the mangrove delta, the deep ocean crossing, the drowned capital, the Fire Coast and the Pearl Banks
(Phases 13 to 17), Mac and Steam Deck, and any price change. They wait for what early access teaches us. The first
three updates also leave room: if players ask loudly for one thing, it moves into Update 1.

## How a player hears about it
- A "What's new" panel in the game, once per version, and from the pause menu any time.
- A Steam news post per update, using the event art sizes in docs/STEAM-ART.md.
- The version string in beta-rules.js (and desktop/package.json, which a test keeps the same) changes with each update.
