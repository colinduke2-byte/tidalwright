# Tidewright Phase 1: the core loop (contract for all agents)

Goal of Demo 1, "a day on the water": sail out, fish (rod from boat, dock, beach or any shore you can walk; spear while diving),
come back, sell at the market, buy upgrades, go again. Day and night, save and load, main menu. About 30 minutes of play.
Also: walking, swimming, spear fishing and rod fishing must feel as good as sailing (the player said sailing is great and
those four need work). Do NOT change how sailing feels.

Stack: three.js r160 ES modules, import map, no build. Folder: this one (`demo/`). Ignore
/home/user/Paper-Trading-App/CLAUDE.md (unrelated project). No git.

## Ownership (edit only your files; anything else = exact code in your report)
| Agent | Owns |
|---|---|
| Fable: feel of walking, swimming, diving, spear | player.js |
| Opus: rod fishing feel + shore fishing | fishing.js |
| Opus: day and night | new sky.js, ocean.js (also add `boat.driveMult`), shared.js (additive only) |
| Sonnet: inventory, hotbar, catch flow, HUD money and clock | new inventory-ui.js, catch.js |
| Sonnet: market, upgrade shop, sleeping in the hut | new market.js |
| Sonnet: title screen, pause menu, save and load UI | new menu.js |
| Lead | index.html, state.js, world.js, sealife.js, settings.js, integration |

index.html is the lead's. To test, copy it ONCE at the start to `index-<yourtag>.html` and wire your module into the copy.
Report the exact wiring code for the real index.html. Use your own port: fable 8761, opus-fish 8762, opus-sky 8763,
sonnet-inv 8764, sonnet-market 8765, sonnet-menu 8766 (`python3 -m http.server <port>` in this folder, background).
Screenshots: `node shot.mjs <port> <out.png> "<query>" <waitMs>` (edit a copy to load your page). Put your shots in
`p1shots/<yourtag>/`. `window.__tw.advance(seconds)` runs the sim in fixed steps for scripted tests.
Zero console errors. No per-frame allocations in hot loops. Target: 4K on a decent GPU.

## state.js (read it; do not edit; ask the lead for changes)
`const state = createGameState()` is created in index.html and passed to every module.
- `state.g` = save data: money, day, time, upgrades, bag[], hold[], stats.
- `state.stat(name)`: castRange, lineStrength, reelSpeed, spearRange, spearSpeed, swimSpeed, breathSeconds,
  sailDrive, holdKg, bagSlots. Read stats live (upgrades change mid-game).
- `state.addCatch(entry, {nearBoat})` -> 'bag' | 'hold' | null (no room; emits 'message').
- `state.moveFish(ids, from, to)`, `state.removeFish(ids)`, `state.freshness(item)`, `state.holdKgUsed()`, `state.bagFull()`.
- Money: `state.addMoney(n)`. Upgrades: `state.UPGRADES`, `state.nextUpgrade(k)`, `state.buyUpgrade(k)` -> {ok, reason}.
- Time: `state.hour()`, `state.clockText()`, `state.isNight()`, `state.sleep()`. The lead calls `state.advanceTime(dt)`.
- Events: `state.on(ev, fn)`: 'change', 'catch'(item, where), 'money', 'upgrade'(k, level), 'time'(hour), 'load', 'message'(text), 'saved'.
- `state.paused`: menus set it; the main loop stops simulating (keep rendering) while true.
- Interactables (use with E): `state.addInteractable({id, x, z, r, label, enabled?, use})`, `state.nearestInteractable(x, z)`.
- Save: `state.save()`, `state.load()`, `state.hasSave()`, `state.newGame()`, `state.deleteSave()`.

## Wiring the lead will do (code against these)
- player.js: `createPlayer(scene, ocean, world, boat, life, log, camera, domElement, state)`. E priority: boat actions
  (step ashore, board, jump overboard) first, else `state.nearestInteractable(x, z)?.use()`. Expose `player.prompt`
  (short text like "E open the market", '' if none) for the HUD. Spear catches call `log.add(entry)` as now.
- catch.js: `createCatchLog(state, { nearBoat: () => bool })`; `log.add(entry)` -> calls `state.addCatch`, shows the toast,
  returns where it went (or null = released, toast says why).
- fishing.js: `createFishing({ scene, ocean, world, life, log, camera, state })`. ctx unchanged. The lead enables the rod
  whenever the player is walking anywhere (beach, rocks, dock) or at the helm with the boat slow.
- sky.js: `createSky({ scene, renderer, camera, sun, hemi, ocean, world, state })` -> `{ update(dt, focus) }`; called every frame
  after `state.advanceTime(dt)`. The lead keeps moving `sun.position` with the focus; sky.js sets `SHARED.sunDir`, sun and
  hemi colours and intensities, background, fog, ocean colours, night lights.
- boat: index.html sets `boat.driveMult = state.stat('sailDrive')` each frame.
- inventory-ui.js: `createInventoryUI({ state, player, boat, log })` -> `{ update(dt) }`. Owns the hotbar (1 spear, 2 rod:
  keep `player.tool` as the source of truth), money and clock in the HUD, bag/hold/catch-log panel (Tab or I).
- market.js: `createMarket({ scene, world, state, camera, boat })` -> `{ update(dt, player) }`. Builds the stall, registers
  interactables (market, hut bed), owns prices.
- menu.js: `createMenu({ state, settings, renderer, canOpen: () => bool })` -> `{ update(dt), isOpen }`. Esc or P opens the
  pause menu only if `canOpen()` (the lead returns false while a fishing line is out or a spear is charging, since Esc reels in).

## Shared style
Panels rgba(8,30,46,0.72), text #eaf7ff, quiet #a9cbe0, accent #ffd27a, radius 10px, system-ui 12.5-14px. Sentence case,
plain words, error messages name the real cause. Respect env(safe-area-inset-*). Keys in use: WASD/arrows, Shift, Space,
C, E, 1, 2, Tab, I, Esc, P, F3, mouse left (action), right-drag (orbit), wheel (zoom). Don't add others without saying so.
