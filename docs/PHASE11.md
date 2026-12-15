# Phase 11: the world gets bigger, build plan

Written 15 December 2026 from docs/PHASES.md, docs/TECH.md (sections 5, 6, 11, 13) and the code on main. Two rules hold
through every task:
- Phase 10 (early access) merges before Phase 11 starts; this plan builds on its save-migrate.js ladder;
- the home sea becomes region 0 without a change to atlas.js, islands/ or islands-extra/;
- `tests/ship/trace.mjs new --no-gust` prints the string IDENTICAL after every merge. The gate is that string, not the
  exit code: the script exits 0 for any difference under 1e-9 (trace.mjs:80), which would let a small drift through.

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
- **Saves:** `SAVE_VERSION = 1` on main (state.js:8). Phase 10 raises it to 2 and adds save-migrate.js with a `STEPS` ladder.
  index.html `state.writeWorld` stores `g.world.boat/player` in world metres. map.js keeps
  `g.explored` (a 50 m fog grid over ±8 km).
- **Co-op:** remote-players.js `pl.x/y/z` are world metres; net.js clamps untrusted numbers to 1e6. Other world-metre
  payloads ride the wire too: crew.js:803, weather.js:507-508 (rogue and spout snapshots), index.html:686 and 817
  (`sharedW`), shipyard.js:649 (flares), birding.js:573, coophome.js:227 and rescues.js:502.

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
  warm(),                                                    // the package's hidden materials, for prewarm.js
  approaches: [{ id, x, z, name }],                          // harbours a voyage aims for
  systems: () => import('./systems.js') }                    // install(ctx) -> { update, hide, dispose }
```
- **Region 0 (`regions/home/region.js`):** a wrapper with `at {0,0}`. Its `atlas` holds the same array objects as
  atlas.js, its `kinds` are index.html's `isleKinds`, and its `systems` are the home modules index.html already
  creates. None of those files change.
- **region.js (new):** the current region. It exposes `REGION.id`, `isHome()`, `onRegionChange(fn)`, `islands()`,
  `zones()` and `zoneAt()`.
- **Module classes (audited in task 1.2):** every runtime module is one of three kinds. The table is `regions/modules.js`
  (270 modules the page loads: 24 generic, 67 home-bound, 179 global). Each was sorted by what it imports from atlas.js, which
  island ids and coordinates it names, and which `world.*` anchors it reads, not by its name.
  - *Generic* modules read the sea's layout the same way for any region, and move to region.js in 2.5. The audit found 24:
    terrain, zones, world (split: it also builds the Key), landproxy, map, weather, waterspouts, tides, horizon, schools,
    sealife, birds, sharks, encounters, critters, fishing, fly, damage, steam-presence, reef-life, rarity, activities, travel
    and wayfinder. Several are split: the generic loop is region-neutral, but a constant inside it names a home island
    (sharks' `WHALEBONE`, rarity's whalebone legend, encounters' Stillwater fallback); the notes in the table name each one.
  - *Home-bound* modules hold the home sea's content (Driftwood Key, or a named island, ship, story or place) and are gated
    by region: the main loop skips their `update` and calls `hide()` away from home, but `hide()` alone is not enough (see
    "The hidden home" below). They keep atlas.js. The audit found 67: the plan's first eight (town, villagers, guides,
    quests, tavaren, lighthouse, kelpforest, glowbays) plus the Key's own modules (home, home-look, keyplan, market, crafting,
    coophome, integrate, settlers), every module that looks islands up by id (ruins, story, streams, carvings, discoveries,
    discs, charts, trails, outposts, island-life, landlife, corals, reef, lagoons, seacaves, seafloor), the economy and ships
    (economy, econ-wire, trade-ui, traders, regatta, seasons), and the island generators with extras (islands/home, cliffs,
    volcano, cays, islands-extra/*).
  - *Global* modules ignore regions: state, journal, achievements, settings, net, and everything that is a boat, a person,
    a sound, a menu or a pure rule. 179 modules, including the 19 species files. Three globals read atlas.js on purpose
    (journal and achievements for tallies, ownership for names), and the lint names them.
  - **What the audit changed from the plan's first sort:** ocean and pelagic read no atlas data (the ocean's zone tint arrives
    through `setZoneTint` from zones.js), so they are global, not generic. The plan counted 53 importers of atlas.js and 11
    generic ones; the count today is 56 importers (54 in the root, two in islands-extra/), 24 of them generic and 29
    home-bound. And 29 modules read the Key's anchors (`world.dock`, `dockDeck`, `hut`, `fire`, `palms`, `boxes`) whatever
    their class: sky, player, docking, fishing, birds, damage, shipyard and modes among them. Away from home those are the Key's
    local coordinates, so 2.2 gates them as well; the list is `KEY_ANCHOR_READERS` in the table file, and the lint keeps it exact.
  - **The lint:** `tests/region/module-table.mjs` fails when a module the page loads is missing from the table;
    `tests/region/atlas-imports.mjs` lists the importers of atlas.js by class and fails on a new one that nobody sorted.
- **Proving ground (`regions/test/`):** a dev-only region (`?region=test`) at `at {98304, −40960}`, about 106 km out.
  It has two islands from existing generators (`atoll`, `kelprock`) at new seeds. Phase 11 ships no content region.

## 2. Loading
`regions/loader.js` provides `createRegionLoader({ world, ocean, landproxy, weather, prewarm })`, which returns
`{ want(id), update(dt, focus), state }`. Its states are `home`, `sea`, `fetching`, `warming`, `arriving` and the
region's id.
1. **Fetch (no frame cost):** the loader calls `import()` on the package, its `kinds` and its `systems` when a planned
   destination is within 40 km.
2. **Warm:** prewarm.js is a one-shot `prewarmGame` today (prewarm.js:39), and island materials exist only after an island
   builds (world.js:766). The package contract gains `warm()`, and prewarm.js gains a call that dry-draws it, one material
   a frame, still at sea. `tests/perf/hitch-path.mjs` gains a crossing leg in which no program may compile after warming.
3. **Arrive:** at the package's largest island edge plus 7500 m from the region centre, the loader calls
   `origin.shiftTo(pkg.at)` and then `world.setRegion(pkg)`. That rebuilds `Islands.list` and `createField` from the
   package and sends the old tile roots to a dispose queue. The ring follows the island edge, not `half`: Whalebone's edge is
   6203 m, landproxy `REACH` is 6500 (landproxy.js:17) and `buildFar` runs inside 7000 (world.js:750), so 7500 clears all
   three. The existing `tiles.update` and `islands.update` build the new region in their usual slices. landproxy.js, map.js and weather.js hear `onRegionChange`.
4. **Leave:** the loader calls `world.setRegion(OPEN)`. `regions/open/` has no islands, a deep floor and the `deep`
   tint. The dispose queue runs 1 ms a frame, one island `dispose()` a step. Driftwood Key stays built and hidden, as
   past `HOME_HIDE` today; task 4.3 measures its memory.

**The hidden home (task 2.2):** Driftwood Key stays built, so it must stop acting as the world while the boat is away.
- world.js:649 hides the Key by distance from local zero, so after an arrival it would reappear at the region centre. The
  test becomes "region is home and the focus is near the Key".
- `groundAt` (world.js:105) keeps `REEF_PLAN` and still answers home heights. It switches with the region.
- About 20 interactable modules and 13 map-place and obstacle sites hold home coordinates. 2.1 and 2.2 gate them by
  region; `hide()` is only the visual half. The gate test fails on any home-bound module still answering away from home.

**Fitting the time-sliced builders:** task 1.4 turns `FRAME_WORK` into one ledger.
- **Shape:** `frameBudget.begin(6)` runs at the top of the frame (so it touches index.html), then each builder calls
  `frameBudget.take(ownMs)`. The loader is one more taker (1 ms) and waits while `islands.stats.loading` is set. This also
  closes BACKLOG's "one shared build budget".
- **Limits:** slices are not pre-emptive: a step cannot be interrupted (world.js:775; corals.js:1492 runs 5 ms steps), and
  `sliceMs` floors at 1 ms (lod.js:83). So the ledger records the actual spend per taker, not the grant. Takers run in a
  fixed priority order, and one starved for 30 frames goes first (the starvation rule).
- **Takers:** world.js, corals.js, kelpforest.js, landproxy.js, town.js, guides.js (closure clock `clockFor`, guides.js:443),
  island-life.js (`newPace`, island-life.js:1648), and the slicers the first list missed: reef.js:1733, zones.js:274 and
  :1095, reef-life.js:2131 and :2168, map.js:251, critters.js:1711, terrain.js:809 and shore.js:593.

## 3. Moving origin
**origin.js (new):** `ORIGIN = { x, z, seq }` (float64), with `toGlobal()`, `shift(dx, dz)` and `onShift(fn)`.
- Local equals global minus ORIGIN. Every system stays in local metres, as today.
- ORIGIN is always a multiple of 4096 m. So are region `at` values, so arrival lands the boat in the package's own atlas
  coordinates. Home has ORIGIN 0.
- On the open sea only, when the focus is more than 6144 m from local zero on an axis, the origin shifts by the nearest
  multiple of 4096. The shift runs at the top of the frame, before `weather.update` and `boat.update`.
- Anything that stores a position subtracts the shift. Anything hashed by place (gusts, pelagic cells, weather fronts)
  reads global coordinates, because 4096 is not a multiple of their 200 m cells.
- Weather cells run within ±11 km of global zero (weather.js:38, :57). Cells sample region-local; only voyage fronts are
  global.
- **Wave-texture noise:** `twNoise` (ocean.js:308-311, used to ocean.js:973) is an aperiodic hash of world `p`, and its
  texture scale 538 is fractional at 4096. dive.js:105 and surf.js:166 and :202 duplicate the wave phase with no
  `uWavePh`. Task 1.1 gives all of them `uWavePh`, scales texture frequencies as k/4096, wraps the `twNoise` lattice, and
  checks a before/after-shift screenshot.

**Spike (node, scratchpad):**
- over 10⁶ positions within 200 km, `(abs − O) + O === abs` every time;
- waves at 100 km taken as local plus a per-wave phase differ from absolute by 4·10⁻¹¹ m;
- 150 s integrated locally rather than at 131 km drifts 1·10⁻⁹ m.

| System | Holds | Re-centres by |
|---|---|---|
| Physics (ocean.js `createBoat`) | `group.position`, `createWake` samples, `createLongWake`, spray, `HULLX` | `boat.shift(dx,dz)`. Heading, speed and seaway are relative |
| Waves | phase from position | `w.ph = (w.k·(d·ORIGIN)) mod 2π` in float64, added in `solveSource`, `heightAt` and `normalAt`, and as uniform `uWavePh` in GLSL. Exactly +0 at ORIGIN 0 |
| Sea surface | `ROGUE.x/z`, mesh snap, `createDepthMap` rect | subtract (4096 is a multiple of `GRID_SNAP`), depth maps re-bake |
| Rogue waves | rogue.js `R.x/z` (:178), `way` (:183) | subtract |
| Waterspouts | waterspouts.js pool, `hand`, `thr` (:316-319) | subtract |
| Lightning | weather.js `L.x/z` (:391) | subtract |
| Ripples | ripples.js `X/Z` Float32Arrays (:68) | subtract |
| Fishing | fishing.js bob, tip, hand (:660) | subtract |
| Sky | sky.js `lastFocus` (:418-420) | subtract, or the focus-speed term spikes |
| Camera | camera.js pivot, camPos, lead, want (:96) | subtract, and zero the velocity term for the frame |
| Wind | gusts.js, weather.js cells | sample at `x + ORIGIN.x`; voyage fronts stored global |
| Player, camera, crew | positions, boom target | `player.shift`, `cam.shift`, shipsboat.js, tow.js; crew seats follow the boat |
| AI | avoid.js threats, sharks.js, critters.js, encounters.js | subtract; threats rebuilt next frame |
| Birds | birds.js agents and flock centres | subtract (instance matrices are rewritten each frame) |
| Fish | schools.js, sealife.js, pelagic.js boids and bait balls | subtract; pelagic cells hash globally |
| Traders | traders.js, trader-boat.js | home-bound (absent at sea); the voyage trader (3.4) subtracts |
| Co-op | remote-players.js buffers, crew snaps, flares, birding, coophome, rescues | subtract; the wire carries one origin (section 6) |
| Saved positions | shipsboat.js:20, trails.js:24 | saved with region and origin (section 7) |
| Terrain | absolute float32 tiles | nothing above −200 m at sea: roots disposed and re-made |
| Map | waypoint, fog | region map is local; world chart global; waypoint `{ region, x, z }` |
| Saves | boat, player | region id, origin in 4096 steps, local position (section 7) |

**The trace stays IDENTICAL** (the string, per the rule at the top) for four reasons:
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
    game clock runs at normal speed (lead decision, task 3.3: a 100 km leg is about 0.9 of a game day; stores, sea days, the
    forecast's days and weather.js `FRONTS.pace` all count game days of `DAY_SECONDS`). An encounter, a front, land within 3 km, low stores or a player pressing E ends it.
  - **Polars:** `voyage-polars.json` is measured by `tests/voyage/polars.mjs`, which runs `createBoat` headless like
    trace.mjs. It fails if the table is more than 3% off the physics.
    The physics also depends on `driveMult` (index.html:726, up to 1.22), the reef, damage and sea state, which a
    tier/TWA/TWS table does not hold. Either the table gains those dimensions, or passage scales the speed at run time
    by a drive, a damage and a sea-state factor; the test covers an upgraded and a damaged boat.
  - **Pace:** 100 km at 6 kn is about 18 real minutes and, with the clock at normal speed, about 0.9 of a game day.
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

**Wire:** origins differ per client, so every world-metre value in a presence packet is wrong for a peer after a shift,
not only `pl.x/z`. Presence gains one top-level `rg` (region id or `'sea'`) and integer `ox, oz` (ORIGIN ÷ 4096), and
net.js converts every world-metre key in one place on receipt (`pl`, crew snaps, flares, birding, coophome and rescues
payloads, and the weather and encounter shares listed in section 0). Conversion is exact:
`local = theirLocal + (theirO − myO) × 4096`. Peers in another region show only on the world chart.

**Fleet rule:**
- Only the host starts a watch. Guests aboard or within 1 km confirm with E, and their boats move with the same vector.
- A guest sailing out alone is turned back at the region edge with: "Your host is still in the home sea. Voyages start
  from the host's boat."
- A guest left behind after the host's arrival gets "Join the fleet", which places them beside the host and charges
  their stores for the days.

## 7. Saves
- **Version:** Phase 10 sets `SAVE_VERSION = 2` (save-migrate.js:19). Phase 11 is **v3**, added as `STEPS[2]` on that
  ladder. Phase 10 merges first.
- **World position:** `g.world` gains `region: 'home'` and `origin: { ix, iz }` in 4096 m steps. The boat and player
  stay local.
- **New fields:** `g.voyage = null | { from, to, seed, day0, stores, legKm }` and `g.chart = { regions, log }`.
- **Fog:** each region keeps its own fog in `g.chart.regions[id].explored`. `g.explored` stays region 0's.
- **Waypoint:** `g.waypoint` gains `region`.
- **Other saved positions:** `g.shipsBoat` (shipsboat.js:20) and `g.trails.pos` (trails.js:24) hold world metres with no
  region. The step marks them `region: 'home'`; afterwards they save region and local position.
- **Migration v2 → v3:** add `region 'home'`, origin 0, `waypoint.region` and the marks above; nothing else changes.
- **Loading:** `applyWorld` loads the package before placing the boat. If the package is missing (an older build), the
  boat waits at that region's approach with: "This save was made in <region>, which this build cannot load. Your boat
  is at its edge."
- **Fixtures and checks:** `v2-home.json` and `v3-sea.json` (mid-voyage, 60 km out) in `tests/saves/fixtures/history/`.
  The checks go in `tests/saves/migrate-node.mjs`.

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
S is under half a day, M about one day and L two or more. Up to 5 agents run per wave. ⚠ marks a risky task. Phase 10
has merged before wave 1 starts.

**Wave 1: foundations (all five in parallel)**
| # | Size | Task | Files | Tests | Done |
|---|---|---|---|---|---|
| 1.1 ⚠ | L | origin.js, `w.ph`, global gust sampling, region-local weather cells, `boat.shift`, wave-texture noise | origin.js, ocean.js, dive.js, surf.js, gusts.js, weather.js | trace IDENTICAL; tests/region/origin-trace.mjs; tests/wx; before/after-shift screenshot of the sea | Done: 63a78ff, d0dfca9 |
| 1.2 | M | region.js, `regions/home/`, the module table, the lint | region.js, regions/home/, this file | tests/region/home-same.mjs (same atlas objects; `field.groundAt` hash on a 64 × 64 grid unchanged); atlas-imports.mjs | Done: 0efb304 |
| 1.3 | S | Save v3 as `STEPS[2]` of Phase 10's ladder | save-migrate.js, state.js, index.html (`writeWorld`, `applyWorld`), shipsboat.js, trails.js | tests/saves/migrate-node.mjs and saves-node.mjs with fixtures in tests/saves/fixtures/history/ | Done: e774736 |
| 1.4 | L | One frame-build ledger | lod.js, index.html (`begin`), world.js, corals.js, kelpforest.js, landproxy.js, town.js, guides.js, island-life.js, reef.js, zones.js, reef-life.js, map.js, critters.js, terrain.js, shore.js | node check of the ledger (actual spend, priority, starvation); hitch-path on Colin's PC | Done: 850c3d5, 3d8bcc1, 078fc29 |
| 1.5 | M | WebGPU spike page | tools/webgpu-spike/ | Colin's PC | Done: 54959ec, 978e315 (built and fixed against the real 0.171 build; the run on Colin's PC is still to do) |

1.4 touches 15 files, so it is L. 1.3 and 1.4 both edit index.html, in different functions; merge 1.3 first.

**Wave 2: the loader (2.1 first, then 2.2 and 2.3 and 2.4 in parallel, 2.5 after 2.1)**
| # | Size | Task | Files | Tests | Done |
|---|---|---|---|---|---|
| 2.1 ⚠ | L | `world.setRegion`, regions/loader.js, dispose queue, `regions/open/`, package `warm()` | world.js, terrain.js, prewarm.js, regions/ | tests/region/loader.mjs; one short browser crossing | Done: db78dbf |
| 2.2 ⚠ | L | Region gate: main loop, hidden-home test, `groundAt`, about 20 home interactables and 13 place/obstacle sites | index.html, world.js, those modules | tests/region/gate.mjs: no home-bound module answers away from home | Done: c00bfce |
| 2.3 | M | Shift subscribers (every row of the table) | player.js, camera.js, crew.js, shipsboat.js, tow.js, avoid.js, birds.js, schools.js, sealife.js, pelagic.js, sharks.js, critters.js, encounters.js, rogue.js, waterspouts.js, weather.js, ripples.js, fishing.js, sky.js, remote-players.js | tests/region/shift-scene.mjs: every stored position moves by exactly −4096, and it fails on any position-holding module not registered; camera velocity does not spike | Done: 6fbf7a9 |
| 2.4 | M | Proving-ground region | regions/test/ | tests/region/test-region.mjs builds both islands headless | Done: 646a11e |
| 2.5 ⚠ | L | Generic modules read region.js (24 import atlas.js, see the table; zones.js and terrain.js caches rebuilt per region) | zones.js, terrain.js, map.js, sealife.js, ocean.js tint, and the other generic modules | the 1.2 lint; `home-same.mjs` still passes | Done: 31327bb |

2.5 follows 2.1, which also edits terrain.js. 2.2 follows 2.1 for world.js.

**Wave 3: the voyage (all five in parallel)**
| # | Size | Task | Files | Tests | Done |
|---|---|---|---|---|---|
| 3.1 ⚠ | L | Passage mode and polars (with `driveMult`, damage and sea-state scaling) | voyage.js, travel.js, voyage-polars.json | tests/voyage/polars.mjs (upgraded and damaged boat); interrupts; trace IDENTICAL | Done: 7c1b531, 9a16ff4 |
| 3.2 | M | Route fronts and ocean swell | weather.js | tests/wx: home calm unchanged; fronts deterministic | Done: 8babe06 |
| 3.3 | M | Stores, sea anchor, log line, chronometer, hold | voyage.js, parts2.js, modes.js, travel.js, shipyard.js | tests/voyage/stores.mjs | Done: a270604, 6343117, 9929579 |
| 3.4 | M | Open-sea encounters, voyage trader | encounters.js, trader-boat.js, rescues.js | tests/voyage/encounters.mjs | Done: df19bed, 6a633cf |
| 3.5 | M | World chart, route log, planner | worldchart.js, map.js, journal.js | tests/voyage/chart.mjs (log round trip, ETA) | Done: aa06619, 92de24a |

**Wave 4: together and measured (all four in parallel)**
| # | Size | Task | Files | Tests | Done |
|---|---|---|---|---|---|
| 4.1 ⚠ | L | Co-op: one presence origin `rg/ox/oz` converted in net.js for every world-metre key, the fleet rule, Join the fleet | net.js, remote-players.js, crew.js, weather.js, shipyard.js, birding.js, coophome.js, rescues.js, index.html, voyage.js | tests/coop: exact conversion for every key; two-page BroadcastChannel voyage | Done: 5ed0996 |
| 4.2 | M | Headless voyage: home, test region, home, with a save at sea | tests/region/voyage-e2e.mjs | itself, no console errors | Done: a8a58d5, 615f156 |
| 4.3 | S | Per-region budgets; memory after five crossings | tests/perf/views.mjs | itself | Done: 9e16d52 |
| 4.4 | S | TESTING.md map, player guide page, BACKLOG | docs/ | tests/lint | Done: wip/p11-docs (this change) |

**Why the marked tasks are risky:**
- **1.1 and 3.1** sit on the sailing path. They must be inert at ORIGIN 0 and outside passage. Merge 1.1 alone and
  rerun the trace before anything builds on it.
- **2.1** breaks world.js's one-region assumptions.
- **2.2** edits the shared index.html and about 20 modules; a missed home interactable answers from the wrong place.
- **2.5** touches the 24 generic modules of the 1.2 table (about a third are split with home constants) and the zones.js and terrain.js caches.
- **4.1** needs real two-machine co-op, and touches every module that sends world metres.

## Deviations from this plan (as built, 15 December 2026)
Every task above is done. Where the code differs from what the plan said, the code is right and this is the list:
- **The 1× clock on a watch.** The plan had the game clock and the boat both run 30 times faster. A watch moves the boat 30 times
  faster and the game clock stays at normal speed (1736dc0, a lead decision made in task 3.3). So 100 km at 6 kn is 18 real
  minutes and about 0.9 of a game day, and stores, the planner's sea days, the forecast's days and weather.js `FRONTS.pace` all
  count game days (the route fronts move at about 93 m a game second, not 100 km a day). `travel.js` `pace` still counts a route
  stood on watch in boat seconds; that is left for the lead to confirm.
- **The fleet rule.** The plan proposed one region or one voyage per session, the host's, with the host's crossings leading
  alone. Built (5ed0996, voyage.js `fleetCross`): the host crosses with its guests; a guest crosses only toward the host's region
  and one heading out alone is put back at the ring with "Your host is still in the home sea. Voyages start from the host's boat.";
  only the host stands a watch, friends aboard or within 1 km agree with E (30 s to answer), and a guest left behind can use Join
  the fleet. Until 4.1 the loader let only solo play cross. The rule is still one of the choices for Colin.
- **Organ Pipes moved.** Not in the plan, and the home sea was meant to stay as it was: the sea-floor test found the Organ Pipes
  under dry land since the volcano's flank collapse, so they moved along the Ember Drop's plateau from u = -70 to u = 118 and the
  Drop's push-out now repeats until clear (dd2c40d). The other deliberate home changes are in docs/BACKLOG.md ("Home changes
  beyond the plan").
- **A passage is started from the pause menu.** The plan listed the autopilot, distance from land and weather as the conditions
  and "a player pressing E" as one way a watch ends. Built (7c1b531): "Stand a watch" in the pause menu (or `voyage.start()`)
  starts it, the same entry reads "End the watch" while it runs, and any key but the menu keys, steering or trimming ends it, not E
  alone. It also needs deep water ahead and a boat that is not at anchor.
- **Smaller ones.** The proving ground has Tern Cay and Grey Skerry, new generators of its own, not the plan's atoll and
  kelprock (their outline comes from the bearing alone and kelprock imports a home-bound module). Landfall (a voyage ends at an
  island of a content region) and the saves of a voyage at sea were not in sections 4 and 7; they were added in 4.2 (615f156).
  Phase 10's `STEPS[2]` is save version 3 as planned.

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

## Review changes (fa4367a to this revision)
Applied from a read-only review of the plan against the code:
- **Saves:** v3 as `STEPS[2]` on Phase 10's ladder, fixtures in tests/saves/fixtures/history/, checks in migrate-node.mjs,
  Phase 10 merges first; shipsboat.js and trails.js positions are migrated (1.3, section 7).
- **Co-op:** one top-level presence origin converted in net.js for every world-metre key; the other senders are listed;
  task 4.1 is L (sections 0 and 6).
- **Hidden home:** gating by region, not `hide()`; the world.js:649 and `groundAt` problems; 2.2 is L (section 2).
- **Shift table:** rows for rogue.js, waterspouts.js, lightning, ripples.js, fishing.js, sky.js and the camera velocity;
  encounters.js added to 2.3; shift-scene.mjs fails on any unregistered module.
- **Wave noise:** `twNoise`, texture scales and the dive.js and surf.js phase copies are in 1.1.
- **Ledger:** actual spend, priority order, starvation rule, the unlisted slicers and index.html; 1.4 is L.
- **Warm-up:** `warm()` in the package contract; prewarm.js in 2.1.
- **Weather cells:** region-local; only voyage fronts are global.
- **2.5:** L, after 2.1.
- **Polars:** drive, damage and sea-state scaling.
- **Arrival ring:** largest island edge plus 7500 m.
- **Trace gate:** the string IDENTICAL, not the exit code.
