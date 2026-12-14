# Tidewright

A top-down 3D game about the open sea: sail, fish with a rod or spear, dive, trade at the island market and upgrade your gear. Built with three.js (r160 ES modules, no build step).

## Run it
From this folder:

    python3 -m http.server 8000

Then open http://127.0.0.1:8000/index.html. `?play=1` skips the title screen; `?mode=walk|swim|dive` starts on foot or in the water; `?hour=21` sets the time of day.

The Windows desktop app for Steam (Electron) lives in `desktop/`: `cd desktop && npm install && npm start`, or `npm run build:win` for the Steam folder. See docs/DESKTOP.md.

## Layout
- `index.html`: main page, camera, HUD and game loop
- `state.js`: money, time, upgrades, catch, save and load
- `ocean.js`, `sky.js`, `world.js`, `sealife.js`: sea, boat, day and night, island, fish
- `player.js`, `character.js`: walking, swimming, diving, spear, character model
- `fishing.js`, `catch.js`, `market.js`, `inventory-ui.js`, `menu.js`, `settings.js`: game systems and UI
- `tests/`: Playwright scripts that drive the game through `window.__tw.advance(seconds)`
- `docs/PHASE1.md`: the Phase 1 contract for the agent team
