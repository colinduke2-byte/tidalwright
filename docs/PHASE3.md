# Tidewright Phase 3: the big world (contract for all agents)

Goal of Demo 3, "a long voyage between islands through changing weather": a 16 km by 16 km sea with 8 islands, distinct
sea zones (reef, kelp forest, open ocean, deep trench, wreck field, seagrass flats), a map that fills in as you explore,
a compass, charts, and weather that changes from calm to storm, with big waves that can knock a player overboard. On top
of that the player asked for clearly better: the character, the ship, the fishing rod and fishing mechanics, and the
land and shore of every island.

Stack: three.js r160 ES modules, import map, no build. Folder: the repo root `/home/user/tidalwright` (git repo; do NOT
commit or push, the lead does). Ignore any CLAUDE.md from other projects (a paper trading app); it does not apply here.
Read `docs/PHASE1.md` and `docs/PHASE2.md` for the modules, style rules and co-op protocol; they still apply:
zero console errors, no per-frame allocations in hot loops, 4K target (budget below), plain sentence-case text, safe
areas, `makeToonMaterial` (shared.js) for lit surfaces so underwater tint and caustics stay consistent, solo play must
work exactly as before when nobody hosts.

## Things the player loves: do not regress
- The sailing feel (ocean.js boat physics: acceleration, turning, heel, the way it carries speed). Improve looks, add
  features, but a calm-day sail must feel the same. If you touch the physics, A/B it numerically against the old code.
- Seeing ahead while navigating, the third-person mouse-look camera, the living reef, the co-op flow.

## The world layout: `atlas.js` (lead owns it; read it first)
`ISLANDS` (8 islands with id, name, kind, centre x/z, radius r, seed, note), `ZONES` (sea zones), `CLIMATE` (prevailing
wind and storminess), and helpers `zoneAt(x, z)`, `inShape`, `islandNear(x, z, pad)`. Coordinates are metres; home is at
the origin; the world spans -8000..8000 on x and z. If you need a layout change, ask the lead in your report rather than
editing atlas.js (small additive fields are fine; say so).

## Performance budget (4K, mid-range GPU)
Whole frame: about 1.5 M triangles and 400 draw calls at most with everything visible. Only build detail near the
player: full island detail within about 1.2 km, a cheap far version (a few thousand triangles per island, shared
materials) beyond that so islands are visible on the horizon, nothing beyond fog. Build work must be spread over frames
(no hitch longer than about 8 ms when an island streams in), and anything streamed out must be disposed (geometry,
materials you created, textures). Measure with `renderer.info` and report numbers.

## Modules and ownership
| Agent | Owns | Short job |
|---|---|---|
| A, Opus: world streaming | `world.js` (the createWorld plumbing, terrain, groundAt), new `terrain.js` | Global height field from atlas, streamed terrain and seabed tiles with LOD, island streaming and far versions, global colliders and walk surfaces |
| B, Opus: islands, land and shore | new `islands/*.js` (one per kind, including `home.js` for the home island's new dressing), new `shore.js`; the home props code in world.js (`buildProps` and the shore/terrain colouring) | Each island's shape, land, beaches, wet sand, rocks, cliffs, tide pools, vegetation, landmarks; much better shores everywhere |
| C, Opus: sea zones and sea life | new `zones.js`; `sealife.js` (zone spawning, new species), `catch.js` prices for new species | Kelp forest, wreck field, deep trench, flats, open ocean, zone water tint, species per zone |
| D, Fable: weather and storms | new `weather.js`; small hooks in `ocean.js` (wave and wind inputs) and `sky.js` (cloud cover, light) | Changing wind, rain, fog, lightning, storm seas, knock-overboard waves, co-op sync |
| E, Fable: the ship | the boat section of `ocean.js` (`createBoat` and its builders) | Better hull, deck, rigging, sails; anchor; reefing; wake and spray; seaworthiness in big seas |
| F, Fable: the character | `character.js`; the animation and pose code in `player.js` | Better-looking character and much better animation for walk, run, swim, dive, helm, cast, reel, spear |
| G, Opus: fishing | `fishing.js` | Bending rod, line sag, cast animation, bait and lures, zone species tables, trolling, fish jumps, landing big fish |
| H, Sonnet: navigation | `map.js`, new `compass.js`, new `charts.js`; small additive edits to `market.js` | Map with all islands, discovery, waypoints, compass HUD, charts bought at the market |
| Lead | `index.html`, `atlas.js`, `state.js`, `menu.js`, `crew.js` wiring, integration and publishing | |

Shared files (`ocean.js`, `player.js`, `world.js`, `sealife.js`, `sky.js`, `market.js`): several agents may edit them.
Always re-read the file right before an edit, keep each edit small and inside your own section, never reformat or
reorder code you do not own, and list every edit outside your own files in your report.

## Interfaces (code against these; stub the other side in your own test page if it is not there yet)

### World (A)
`createWorld(scene)` keeps its current API (`spawn`, `groundAt`, `walkHeight`, `obstacles`, `boxes`, `dockDeck`,
`island`, `dock`, `reef*`, `wreck`, `hut`, `fire`, `update(t, focus)`) and adds:
- `groundAt(x, z)` valid everywhere in the world (land height above 0, seabed below), cheap (it is sampled by the
  ocean depth map, sea life and the player each frame). Open ocean seabed around -40 to -80 m, deep zones below -200 m,
  island shelves rising to the islands, zone depths as `atlas.js` notes say.
- `world.update(t, focus)` where focus is `{x, z}` of the local player or boat: streams tiles and islands.
- `world.islands`: array per atlas island `{ id, name, kind, x, z, r, loaded (bool), landmarks: [{x, y, z, name}],
  docks: [{x, z, y, heading}] }`.
- `world.obstaclesNear(x, z, r)` and `world.boxesNear(x, z, r)`: colliders near a point from every loaded island
  (the existing `obstacles` and `boxes` arrays stay for the home island so nothing breaks).
- `world.walkHeight(x, z)`: standing height including any dock or deck on any loaded island.
- `world.onIslandLoad(fn)` / `world.onIslandUnload(fn)`: callbacks with the island record (zones and sea life use them).

### Island generators (B), called by the world (A)
Each `islands/<kind>.js` exports:
```js
export function shape(I) -> { height(x, z) }      // pure, fast, no three.js: land and shelf height in WORLD coords
                                                  // inside about I.r * 1.6, or null outside; A blends it into groundAt
export function build(I, ctx) -> { group, far, obstacles, boxes, walk: [{x0,x1,z0,z1,y}], landmarks, docks, anchors,
                                   update(dt, t, focus), dispose() }
// ctx = { groundAt, makeToonMaterial, THREE, rng, shore (shore.js helpers), budget }; `far` is the low-poly distant
// version (A shows it beyond about 1.2 km). build may be a generator function (yield between chunks) so A can spread it.
```
The home island keeps its current land shape (the dock, hut, reef and wreck are placed against it) but gets new shore
dressing through `islands/home.js` (`build` only; A calls it once at start). `shore.js` holds the shared kit: wet sand
band and foam line along the waterline, beach debris, rocks and boulders, tide pools, driftwood, palms, shrubs, grass.

### Zones and sea life (C)
`createZones({ scene, world, ocean, camera })` returns `{ update(dt, t, focus, mode), tintAt(x, z, out) }`; zone set
dressing (kelp forest, wrecks, trench feel) is streamed near the focus. `sealife.js` spawns by zone around the player.
Every `SPECIES` entry gets `zones: [...]` (kinds from atlas: reef, kelp, open, deep, wreck, flats) so fishing can pick
species by zone. New species need prices in `catch.js` and weights in sealife's tables.

### Weather (D)
`createWeather({ scene, camera, ocean, sky, state, boat, player, net })` returns
`{ update(dt, t, focus), snapshot(), apply(snap), state: { wind: {dir, speed}, rain, fog, storm, lightning } , onWave(fn) }`.
Hooks it adds (small, in other files): `ocean.setWeather({ windDir, windSpeed, wave, chop })` (wave scales the Gerstner
amplitude, chop the small detail; default 1), `sky.setWeather({ cloud, rain, fog })`. Big waves call
`boat.knock?.(dirX, dirZ, strength)` (E implements) and `player.knockOverboard?.(dirX, dirZ)` (F implements; it throws
the player into the water from the deck or helm, never while on land). In co-op the host runs the weather and guests
`apply` its `snapshot()` from the host presence field `w.wx` (the lead wires this in index.html; keep the snapshot under
200 bytes). Calm days must stay calm: storms are rare near home and common near Whalebone (atlas `CLIMATE`).

### Ship (E)
Keep every existing boat API field (crew.js and index.html use them). Add: anchor (key X at the helm: drop or raise;
anchored boat swings to the wind and holds position), reef sails (key R at the helm: three steps, less power and heel,
needed to stay upright in a storm), `boat.knock(dx, dz, strength)` for weather waves, wake and bow spray that scale with
speed and sea, better hull, deck, rigging and sail shape. Seaworthiness: in storm seas a boat under full sail heels
hard and can broach; reefed, it is manageable. Never capsize permanently in Demo 3: a knockdown rights itself.

### Character (F)
`character.js` keeps `buildCharacter(opts)` and the pose helpers used by ocean.js and remote-players.js (check them).
Better proportions, face, hair and clothes in the toon style, palettes kept. In `player.js`, smooth blended animation:
idle breathing, walk and run with weight shift, jump and land, turn lean, swim strokes, dive kicks, climbing onto the
dock and boat, helm pose, cast and reel arms that follow the rod (G's rod state), spear charge and throw. Add
`player.knockOverboard(dx, dz)`. Keep movement feel (speeds, collisions) unless it is clearly better and you say so.

### Fishing (G)
Read the zone with `zoneAt` and species from `SPECIES[].zones`. Rod bends with load, line sags and catches the light,
proper cast animation and arc, bait and lures (key T to switch; lures from the market) that change what bites,
trolling from a moving boat, fish that jump and run, landing a big fish at the boat (gaff) without it going into the
bag (big fish go to the hold). Expose rod state for F (`fishing.rodState`: bend, tip position, reel speed, cast phase).

### Navigation (H)
Map shows all 8 islands with names once discovered (`state.g.explored`), fog over unexplored sea, zones once seen,
player and crew markers, waypoint (click) with distance and bearing; discovery toast when first sighting an island
("You found Palm Ring"). `compass.js`: a slim compass strip at the top with heading, waypoint and nearby island
bearings, wind arrow. `charts.js`: charts bought at the market reveal an area of the map. Islands for drawing come from
atlas plus `world.groundAt` sampling (cache it; never sample the whole world on load).

## Keys
Taken: WASD, Space, E, C, I, M, P, 1, 2. New: X anchor, R reef, T bait or lure, F gaff (when a hooked fish is beside
the boat). Anything else: ask the lead.

## Testing (every agent)
- Serve the repo root: `python3 -m http.server <port>` with your own port (A 8781, B 8782, C 8783, D 8784, E 8785,
  F 8786, G 8787, H 8788). Make your own page by copying `index.html` once to `index-<tag>.html` (tags: world, isle,
  zone, wx, ship, char, fish, nav) and wire your module there; never edit `index.html`. The lead copies your wiring.
- `?play=1` skips the title. `window.__tw.advance(seconds)` steps the sim at a fixed rate; `__tw.freeze = true` stops the
  frame loop from stepping; `__tw.noRender = true` skips rendering. Headless Chromium (Playwright, SwiftShader) runs at
  1 to 2 fps, so test numerically and take a few screenshots (see `tests/evalshot.mjs`, `tests/pshot.mjs`); save
  screenshots to `p3shots/<tag>/` (git-ignored). Look at your screenshots; that is how you judge looks.
- Before reporting: zero console errors on your page AND on a plain `index.html?play=1` load, the core loop still works
  (sail out, fish, dive, spear, sell), and `node tests/coop/coop-main.mjs` still passes if you touched ocean.js, player.js,
  crew-facing APIs, character.js or fishing.js.
- Report: what you built, how you verified it (numbers), screenshots paths, every edit outside your own files, the exact
  index.html wiring the lead must add, triangle and draw-call numbers, known problems. Do not ship a guess: if something
  does not work, say so plainly.
