# Phase 10: early access on Steam (PC), plan

Written 14 December 2026, after Phase 9 (Demo 9.4, closed beta 0.9.4).

## Goal
The home sea as the early-access game on Steam for Windows, with co-op for up to 4 players. The browser link stays
playable. Decisions already made (docs/TECH.md section 15): three.js and WebGL in Electron, Windows first, co-op
through Steam lobbies only, no CI.

## Already done in Phase 9
- The desktop app (desktop/): saves as files with Steam Cloud, Steam co-op through invites, a crash dialog.
- The closed-beta build: a version label, an error log and Send feedback.
- Steam page text and an art list (drafts).
- All 50 achievements can be earned in the game.
- Controller support, rebinding, difficulty helpers, photo mode and the first-hour tutorial.

## Wave 1: a game that is ready for Steam (buildable here)
1. **Steam achievements:** map the game's 50 achievements to Steamworks names and unlock them through desktop/steam.js.
   They do nothing on the web link. Add a stats sync for the counting ones (fish caught, miles sailed).
2. **Rich presence:** the Steam friends list shows what you are doing ("Sailing the brigantine off Gullhaven",
   "Diving at Palm Ring").
3. **First launch:** choose the graphics preset from a short benchmark, pause when the window loses focus, and give a clear
   message when Steam is not running.
4. **Saves you can trust:** a save version and migration for every older save, a rolling backup of the last three saves,
   and a test that loads every saved format the game has ever written.

## Wave 2: first impressions
1. **First hour:** a scripted headless play-through that runs the tutorial from a new game to the first sale, with
   fixes for every step that stalls or reads unclearly.
2. **Phase 9 leftovers:**
   - in co-op, each sail stays in sync, and a friend's floats and fish stringer are visible;
   - the seam between shallow and deep seabed;
   - lantern glow on the water;
   - waterspout seasons.
3. **Controller gaps:** rebinding controller buttons, photo mode on a controller, and typing names with a controller.
4. **Difficulty helper gaps:** spear-line fights eased, and the "Breath now" line follows the longer-breath helper.

## Wave 3: store material
1. **Screenshot script:** set camera shots of the best views (boats under sail, reef, night sky, Gullhaven) at
   1920 × 1080, rendered on your PC at full quality.
2. **Trailer camera paths:** a "trailer mode" that plays smooth set camera moves so you can record them with OBS on your
   PC.
3. **Capsule art list:** keep docs/STEAM-ART.md up to date with the pictures we have.

## Wave 4: living in early access
1. **Update notes:** an in-game "What's new" panel, read from a notes file, shown once per version.
2. **Update plan:** docs/EARLY-ACCESS.md lists the first three updates. A candidate for one of them is the first-rate
   ship of the line (the ship in the style of the Santísima Trinidad, on hold for now).

## Needs you (Colin)
- **Steam setup:** a Steamworks account, the app ID, Steam Cloud settings, and the achievements entered on the Steamworks
  site (I will write the list).
- **Price, Early Access length and minimum spec:** the minimum spec needs a run on a weak PC.
- **Checks only your PC can do:**
  - the Windows build;
  - real co-op between two PCs and two Steam accounts;
  - a 4K run on a real graphics card;
  - the listen-through for the sounds.
- **Beta testers:** the private beta-reports repository, and your word before anything goes to testers.

## How we work
- Each wave goes on its own branch, with node tests where possible and headless Chromium for the rest.
- The sailing trace must stay IDENTICAL.
- Every step is recorded in docs/BACKLOG.md.
- Agent use is kept lean: one or two at a time, Sonnet for well-specified work.
