# Phase 11: the world gets bigger, build plan

Written 15 December 2026 from docs/PHASES.md, docs/TECH.md (sections 5, 6, 11, 13) and the code on main. Two rules hold
through every task:
- the home sea becomes region 0 without a change to atlas.js, islands/ or islands-extra/;
- `tests/ship/trace.mjs new --no-gust` prints IDENTICAL after every merge.

## 0. The code today
- **Layout:** atlas.js is one 16 km sea (`WORLD_HALF`, `ISLANDS`, `ZONES`, `CLIMATE`). 53 modules import it, and about
  30 keep a module-level copy (`ISL` in guides.js and quests.js, `GULL` in town.js, `KZ` in kelpforest.js, `PLACES` in
  travel.js).
- **Building:** world.js `createWorld` builds Driftwood Key once and hides it past `HOME_HIDE`. `class Islands` streams
  one atlas island at a time (`LOAD_AT 1200`, `UNLOAD_AT 1500`, generator steps inside `islands.budget()`,
  `onIslandLoad`/`onIslandUnload`).
- **Terrain:** terrain.js `createTerrainTiles` is a quadtree whose vertex buffers hold absolute metres.
- **Streaming budgets:** lod.js `FRAME_WORK`/`sliceMs` takes world.js's time off the slices of corals.js, town.js and
  landproxy.js. guides.js (`clockFor`), island-life.js (`LOAD_AT 650`, `newPace`) and landproxy.js (`REACH 6500`) each
  stream on their own.
- **Sea:** ocean.js snaps the water mesh to the focus (`GRID_SNAP 8`). The Gerstner set (`WAVES`, `STORM_WAVES`) has
  phase `k·(d·p) − ωt` in absolute coordinates, both on the CPU (`solveSource`, `heightAt`) and in GLSL. gusts.js hashes
  200 m cells by place. weather.js `cellAt` runs fronts across `WORLD_HALF`.
- **Saves:** `SAVE_VERSION = 1`. index.html `state.writeWorld` stores `g.world.boat/player` in world metres. map.js keeps
  `g.explored` (a 50 m fog grid over ±8 km).
- **Co-op:** remote-players.js `pl.x/y/z` are world metres; net.js clamps untrusted numbers to 1e6.

JavaScript and three.js's model-view matrices are float64. Precision is lost only where world positions reach the GPU as
float32: tile vertex buffers, instance matrices (birds.js, schools.js, lod.js) and shaders reading world position (the
ocean's `wp`, `applyWaterTint`). At 100 to 200 km a float32 step is 7.8 mm, enough to make fish and wave shading shimmer.

## 1. Region packages
One folder per region, loaded with dynamic `import()`:
```
regions/<id>/region.js  export default {
  id, name, version, at: { x, z } /* global m, multiple of 4096 */, half: 8000,
  atlas: { islands, zones, climate, wrecks },                // the shapes of atlas.js and zones.js
  kinds: { [kind]: () => import('./islands/<kind>.js') },    // the islands/ contract: build, buildFar, shape
  seabed(x, z) /* optional */, look: { tint, haze, sky, landfall },
  life: { species, birds, pelagicSpots, schools }, people, story, discs, recipes,
  approaches: [{ id, x, z, name }],                          // harbours a voyage aims for
  systems: () => import('./systems.js') }                    // install(ctx) -> { update, hide, dispose }
```
- **Region 0 (`regions/home/region.js`):** a wrapper with `at {0,0}`. Its `atlas` holds the same array objects as
  atlas.js, its `kinds` are index.html's `isleKinds`, and its `systems` are the home modules index.html already
  creates. None of those files change.
- **region.js (new):** the current region. It exposes `REGION.id`, `isHome()`, `onRegionChange(fn)`, `islands()`,
  `zones()` and `zoneAt()`.
- **Module classes:** every module is one of three kinds.
  - *Generic* modules read region.js: ocean, weather, birds, sealife, schools, pelagic, fishing, map, travel, encounters,
    sharks, critters and terrain.
  - *Home-bound* modules are gated: the main loop skips their `update` and calls `hide()` away from home. They keep
    atlas.js. They include town, villagers, guides, quests, tavaren, lighthouse, kelpforest and glowbays.
  - *Global* modules ignore regions: state, journal, achievements, settings and net.
  Task 1.2 writes the full table and adds the lint `tests/region/atlas-imports.mjs`.
- **Proving ground (`regions/test/`):** a dev-only region (`?region=test`) at `at {98304, −40960}`, about 106 km out.
  It has two islands from existing generators (`atoll`, `kelprock`) at new seeds. Phase 11 ships no content region.

## 2. Loading
`regions/loader.js` provides `createRegionLoader({ world, ocean, landproxy, weather, prewarm })`, which returns
`{ want(id), update(dt, focus), state }`. Its states are `home`, `sea`, `fetching`, `warming`, `arriving` and the
region's id.
1. **Fetch (no frame cost):** the loader calls `import()` on the package, its `kinds` and its `systems` when a planned
   destination is within 40 km.
2. **Warm:** prewarm.js dry-draws the package's hidden materials, one a frame, still at sea.
   `tests/perf/hitch-path.mjs` gains a crossing leg in which no program may compile after warming.
3. **Arrive:** at `half + 4000` m from the region centre (beyond the haze and the landproxy `REACH`), the loader calls
   `origin.shiftTo(pkg.at)` and then `world.setRegion(pkg)`. That rebuilds `Islands.list` and `createField` from the
   package and sends the old tile roots to a dispose queue. The existing `tiles.update` and `islands.update` build the
   new region in their usual slices. landproxy.js, map.js and weather.js hear `onRegionChange`.
4. **Leave:** the loader calls `world.setRegion(OPEN)`. `regions/open/` has no islands, a deep floor and the `deep`
   tint. The dispose queue runs 1 ms a frame, one island `dispose()` a step. Driftwood Key stays built and hidden, as
   past `HOME_HIDE` today; task 4.3 measures its memory.

**Fitting the time-sliced builders:** task 1.4 turns `FRAME_WORK` into one ledger. `frameBudget.begin(6)` runs at the top
of the frame, then each builder calls `frameBudget.take(ownMs)`: world.js, corals.js, kelpforest.js, landproxy.js,
town.js, guides.js and island-life.js. The loader is one more taker (1 ms) and waits while `islands.stats.loading` is
set. This also closes BACKLOG's "one shared build budget".

## 3. Moving origin
**origin.js (new):** `ORIGIN = { x, z, seq }` (float64), with `toGlobal()`, `shift(dx, dz)` and `onShift(fn)`.
- Local equals global minus ORIGIN. Every system stays in local metres, as today.
- ORIGIN is always a multiple of 4096 m. So are region `at` values, so arrival lands the boat in the package's own atlas
  coordinates. Home has ORIGIN 0.
- On the open sea only, when the focus is more than 6144 m from local zero on an axis, the origin shifts by the nearest
  multiple of 4096. The shift runs at the top of the frame, before `weather.update` and `boat.update`.
- Anything that stores a position subtracts the shift. Anything hashed by place (gusts, pelagic cells, weather fronts)
  reads global coordinates, because 4096 is not a multiple of their 200 m cells.

**Spike (node, scratchpad):**
- over 10⁶ positions within 200 km, `(abs − O) + O === abs` every time;
- waves at 100 km taken as local plus a per-wave phase differ from absolute by 4·10⁻¹¹ m;
- 150 s integrated locally rather than at 131 km drifts 1·10⁻⁹ m.

| System | Holds | Re-centres by |
|---|---|---|
| Physics (ocean.js `createBoat`) | `group.position`, `createWake` samples, `createLongWake`, spray, `HULLX` | `boat.shift(dx,dz)`. Heading, speed and seaway are relative |
| Waves | phase from position | `w.ph = (w.k·(d·ORIGIN)) mod 2π` in float64, added in `solveSource`, `heightAt` and `normalAt`, and as uniform `uWavePh` in GLSL. Exactly +0 at ORIGIN 0 |
| Sea surface | `ROGUE.x/z`, mesh snap, `createDepthMap` rect | subtract (4096 is a multiple of `GRID_SNAP`), depth maps re-bake |
| Wind | gusts.js, weather.js cells | sample at `x + ORIGIN.x`; voyage fronts stored global |
| Player, camera, crew | positions, boom target | `player.shift`, `cam.shift`, shipsboat.js, tow.js; crew seats follow the boat |
| AI | avoid.js threats, sharks.js, critters.js, encounters.js | subtract; threats rebuilt next frame |
| Birds | birds.js agents and flock centres | subtract (instance matrices are rewritten each frame) |
| Fish | schools.js, sealife.js, pelagic.js boids and bait balls | subtract; pelagic cells hash globally |
| Traders | traders.js, trader-boat.js | home-bound (absent at sea); the voyage trader (3.4) subtracts |
| Co-op | remote-players.js buffers | subtract; the wire carries the origin (section 6) |
| Terrain | absolute float32 tiles | nothing above −200 m at sea: roots disposed and re-made |
| Map | waypoint, fog | region map is local; world chart global; waypoint `{ region, x, z }` |
| Saves | boat, player | region id, origin in 4096 steps, local position (section 7) |

**The trace stays IDENTICAL** for four reasons:
- it runs `createBoat` at ORIGIN 0 and never shifts;
- every new term there is an exact `+0` (`w.ph`, `x + ORIGIN.x`);
- physics keeps its own float64 local integration, unchanged;
- passage mode (section 4) skips `boat.update` and does not alter it.

**A second test (`tests/region/origin-trace.mjs`):** it runs the trace script from global (131072, −40960) twice.
- **Run A** is unshifted, at 140 km.
- **Run B** is local, with a 4096 m shift at t = 60 s.
- With ORIGIN added back, they must agree within 1·10⁻⁶ m and 1·10⁻⁹ rad. Bit-identity across a shift is impossible:
  local values round more finely, which is the point.

## 4. The open-sea voyage
- **The sea between regions:**
  - **Water:** `regions/open/` has deep-blue water and no seabed drawn; the depth reads "over 200 m".
  - **Swell:** the voyage weather holds `WX.wave` at 1.1 to 1.4, so the calm-day default stays exact elsewhere.
  - **Life:** pelagic.js life thins with distance from land, and shearwaters and albatross replace gulls.
  - **Navigation:** the stars lead (starnav.js).
  - **Landfall:** the destination's `look.landfall` cumulus stands over its islands from 40 km before landproxy.js land
    rises at 6.5 km.
- **Weather fronts:** weather.js `routeFronts(voyage)` places one to three fronts per 100 km leg. They are seeded by
  voyage and day, held in global coordinates and drift with the region's `climate.prevailingDir`. Each brings a veer,
  rain and a sea state through the existing cell outputs. The barometer (`glassNote`) and the planner forecast them. Co-op
  guests already apply the host's `snapshot()`.
- **Supplies:** `g.voyage.stores = { water, food }` in crew-days.
  - **Capacity:** modes.js `litresFor`/`caskExtra`, parts2.js casks and the hold.
  - **Food:** salted, smoked or dried catch (cooking.js), topped up by fishing on the way.
  - **Running short:** in Normal it costs morale and buffs, never the boat. Survival uses modes.js thirst and hunger.
- **Encounters:** encounters.js gets an open-sea table: a whale pod, a becalmed trader selling water, a derelict with
  salvage (wrecks.js lift bags), a castaway raft (rescues.js), a squall line or waterspout, birds pointing to land
  (wayfinder.js), and a bottle with a story note.
- **Travel tools:**
  - **Autopilot:** the existing wind vane and course keeper (travel.js `vaneRudder`).
  - **Stand a watch (voyage.js):** passage mode. It needs the autopilot on, land more than 3 km off and no storm. While
    it runs, `boat.update` is not called. The boat advances along her heading at `polar(tier, twa, tws) × 30`, and the
    game clock runs 30×. An encounter, a front, land within 3 km, low stores or a player pressing E ends it.
  - **Polars:** `voyage-polars.json` is measured by `tests/voyage/polars.mjs`, which runs `createBoat` headless like
    trace.mjs. It fails if the table is more than 3% off the physics.
  - **Pace:** 100 km at 6 kn is about 16 real minutes and one game day.
  - **Sleep at sea:** a new sea anchor lets `travel.sleep` work at sea; today it needs the anchor down, a mooring or
    land.
  - **Skippers:** they may stand watches on a voyage already sailed, because `travel.routes()` gains region legs.
  - **Fast travel:** it stays inside a region.
- **Gear ladder:** casks, food stores, the sea anchor, a log line (dead reckoning), a chronometer (longitude with the
  sextant) and a long-voyage hold.

## 5. World chart and voyage planning
worldchart.js (new) is a second tab of the M map, in global kilometres. map.js stays the region chart.
- **What it shows:** regions as named discs once heard of (tavern rumours, charts) or seen, your track, forecast fronts
  and friends elsewhere.
- **Route log (`g.chart.log`):** a point every 500 m at sea, delta-coded in 64 m units and capped at 4,000 points. It
  also records days, stores used and encounters, and the journal shows it.
- **Planner:** choose a destination approach to see distance, bearing, ETA (polars and climates), the stores needed
  against those aboard, and the forecast. It sets `g.waypoint = { region, x, z }`. The compass points at the waypoint
  once the origin makes it local. In Wayfinder mode the planner gives only a bearing and starvoyage.js `clueAt`.

## 6. Co-op across regions
**Proposed: one region, or one voyage, per session: the host's.**
- A page holds one region in memory.
- Weather, missions and traders are host-authoritative.
- Four players in four regions would mean four loaders (TECH section 11).
- Separate regions can come later if early access asks.

**Wire:** `pl` gains `rg` (region id or `'sea'`) and integer `ox, oz` (ORIGIN ÷ 4096); `pl.x/z` stay local. Conversion is
exact: `local = theirLocal + (theirO − myO) × 4096`. Peers in another region show only on the world chart.

**Fleet rule:**
- Only the host starts a watch. Guests aboard or within 1 km confirm with E, and their boats move with the same vector.
- A guest sailing out alone is turned back at the region edge with: "Your host is still in the home sea. Voyages start
  from the host's boat."
- A guest left behind after the host's arrival gets "Join the fleet", which places them beside the host and charges
  their stores for the days.

## 7. Saves
- **Version:** `SAVE_VERSION = 2`, as a step in Phase 10's migration ladder.
- **World position:** `g.world` gains `region: 'home'` and `origin: { ix, iz }` in 4096 m steps. The boat and player
  stay local.
- **New fields:** `g.voyage = null | { from, to, seed, day0, stores, legKm }` and `g.chart = { regions, log }`.
- **Fog:** each region keeps its own fog in `g.chart.regions[id].explored`. `g.explored` stays region 0's.
- **Waypoint:** `g.waypoint` gains `region`.
- **Migration v1 → v2:** add `region 'home'`, origin 0 and `waypoint.region`; nothing else changes.
- **Loading:** `applyWorld` loads the package before placing the boat. If the package is missing (an older build), the
  boat waits at that region's approach with: "This save was made in <region>, which this build cannot load. Your boat
  is at its edge."
- **Fixtures:** `v1-home.json` and `v2-sea.json` (mid-voyage, 60 km out) in tests/saves.

## 8. The WebGPU spike (TECH section 13, item 8)
A separate page, `tools/webgpu-spike/`, on the current three.js. It runs in Electron and Chrome on Colin's Windows
desktop and on the MacBook Air M5, with each scene drawn by `WebGLRenderer` and then `WebGPURenderer`:
1. 400, 800 and 1,600 toon meshes with shadows on;
2. the open sea (the Gerstner surface ported to TSL), one island, and 2,000, 5,000 and 10,000 instanced fish, with CPU
   steering against compute steering;
3. a region crossing: a 300-mesh island group loaded and unloaded five times.

**It measures** the average frame and 1% low, CPU submit time around `render`, GPU time (timer queries), pipelines
compiled and first-draw stalls, and the JS heap after each cycle.

Results go in `tests/perf/out/webgpu-*.json`, with the verdict in TECH.md section 5. **The bar, fixed before the run:**
port only if the heaviest scene's frame time falls by a third or more on the MacBook. Otherwise stay on WebGL and move
fish steering to a Web Worker.

## 9. Waves of tasks
S is under half a day, M about one day and L two or more. Up to 5 agents run per wave. ⚠ marks a risky task.

**Wave 1: foundations (all five in parallel)**
| # | Size | Task | Files | Tests |
|---|---|---|---|---|
| 1.1 ⚠ | L | origin.js, `w.ph`, global gust and weather sampling, `boat.shift` | origin.js, ocean.js, gusts.js, weather.js | trace IDENTICAL; tests/region/origin-trace.mjs; tests/wx |
| 1.2 | M | region.js, `regions/home/`, the module table, the lint | region.js, regions/home/, this file | tests/region/home-same.mjs (same atlas objects; `field.groundAt` hash on a 64 × 64 grid unchanged); atlas-imports.mjs |
| 1.3 | S | Save v2 and migration | state.js, index.html (`writeWorld`, `applyWorld`) | tests/saves/saves-node.mjs with both fixtures |
| 1.4 | M | One frame-build ledger | lod.js, world.js, corals.js, kelpforest.js, landproxy.js, town.js, guides.js, island-life.js | node budget check; hitch-path on Colin's PC |
| 1.5 | M | WebGPU spike page | tools/webgpu-spike/ | Colin's PC |

**Wave 2: the loader (2.1 first, then the other four in parallel)**
| # | Size | Task | Files | Tests |
|---|---|---|---|---|
| 2.1 ⚠ | L | `world.setRegion`, regions/loader.js, dispose queue, `regions/open/` | world.js, terrain.js, regions/ | tests/region/loader.mjs; one short browser crossing |
| 2.2 ⚠ | M | Region gate in the main loop; `hide()` on home-bound modules | index.html, those modules | tests/region/gate.mjs |
| 2.3 | M | Shift subscribers (the table's rows) | player.js, camera.js, crew.js, shipsboat.js, tow.js, avoid.js, birds.js, schools.js, sealife.js, pelagic.js, sharks.js, critters.js, remote-players.js | tests/region/shift-scene.mjs: every stored position moves by exactly −4096 |
| 2.4 | M | Proving-ground region | regions/test/ | tests/region/test-region.mjs builds both islands headless |
| 2.5 | S | Generic modules read region.js | zones.js, map.js, sealife.js, ocean.js tint | the 1.2 lint |

**Wave 3: the voyage (all five in parallel)**
| # | Size | Task | Files | Tests |
|---|---|---|---|---|
| 3.1 ⚠ | L | Passage mode and polars | voyage.js, travel.js, voyage-polars.json | tests/voyage/polars.mjs; interrupts; trace IDENTICAL |
| 3.2 | M | Route fronts and ocean swell | weather.js | tests/wx: home calm unchanged; fronts deterministic |
| 3.3 | M | Stores, sea anchor, log line, chronometer, hold | voyage.js, parts2.js, modes.js, travel.js, shipyard.js | tests/voyage/stores.mjs |
| 3.4 | M | Open-sea encounters, voyage trader | encounters.js, trader-boat.js, rescues.js | tests/voyage/encounters.mjs |
| 3.5 | M | World chart, route log, planner | worldchart.js, map.js, journal.js | tests/voyage/chart.mjs (log round trip, ETA) |

**Wave 4: together and measured (all four in parallel)**
| # | Size | Task | Files | Tests |
|---|---|---|---|---|
| 4.1 ⚠ | M | Co-op `rg/ox/oz`, the fleet rule, Join the fleet | remote-players.js, net.js, voyage.js | tests/coop: exact conversion; two-page BroadcastChannel voyage |
| 4.2 | M | Headless voyage: home, test region, home, with a save at sea | tests/region/voyage-e2e.mjs | itself, no console errors |
| 4.3 | S | Per-region budgets; memory after five crossings | tests/perf/views.mjs | itself |
| 4.4 | S | TESTING.md map, player guide page, BACKLOG | docs/ | tests/lint |

**Why the marked tasks are risky:**
- **1.1 and 3.1** sit on the sailing path. They must be inert at ORIGIN 0 and outside passage. Merge 1.1 alone and
  rerun the trace before anything builds on it.
- **2.1** breaks world.js's one-region assumptions.
- **2.2** edits the shared index.html.
- **4.1** needs real two-machine co-op.

## Needs Colin
**Checks on your PC:**
- the WebGPU spike, on the desktop and the MacBook;
- a crossing on the MacBook, with no hitch at arrival (1% low above 45);
- two-PC co-op through a voyage.

**Choices:**
- the fleet rule;
- fast travel between regions after a first crossing (proposed: no);
- the passage speed (30×);
- where Phase 12's coral chain sits on the world chart.
