# Tidewright Phase 4: life in the sea (contract for all agents)

Species target: 250+ catchable and observable creatures (fish, sharks, rays, crustaceans, molluscs, echinoderms, cephalopods, turtles, mammals), added in data batches after A's format lands.

Goal of Demo 4, "Demo 3, but the ocean feels alive": the player keeps finding new things. 100+ species through a
data-driven pipeline, schools and bait balls, day and night fish, rare and legendary fish, sharks as fun danger, wreck
interiors with loot, a fish encyclopedia. Plus the player's notes on Demo 3: swimming needs work, and the shore has an
edge you often cannot walk up. See `docs/BACKLOG.md`.

Stack and rules as before: three.js r160 ES modules, import map, no build. Repo root `/home/user/tidalwright`; do NOT
commit or push, the lead does. Ignore any CLAUDE.md about a paper trading app. Read `docs/PHASE1.md`, `PHASE2.md`,
`PHASE3.md` (all rules still apply: zero console errors, no per-frame allocations in hot loops, plain sentence-case
text, safe areas, `makeToonMaterial`, solo play unchanged when nobody hosts, co-op keeps working).

Things the player loves, do not regress: the sailing feel (bit-identical: `node tests/ship/trace.mjs new`), seeing
ahead, the third-person mouse-look camera, the living reefs, the dive camera, co-op.

Performance budget (counted with the shadow pass, see `tests/perf/views.mjs`): every typical view <= 1.5 M triangles
and <= 400 draw calls; it is now 0.5 to 1.44 M. New content must stay inside it: instancing, LOD, culling, streaming.
Run `node tests/perf/views.mjs <label>` before and after and report the numbers.

## Ownership
| Agent | Owns | Job |
|---|---|---|
| A, Opus: species pipeline | new `species/` folder (data files), new `fishrig.js` (modular bodies, fins, patterns, palette variants -> instanced geometry); the SPECIES table and geometry builders in `sealife.js` | One data format for every species; convert all current species; generate good-looking fish from data; document the format in `species/README.md` so batch agents can add species without code |
| B, Fable: sharks | new `sharks.js`, new `danger.js` (player health/fear model, black-out) | Sharks as fun danger, not annoyance |
| C, Opus: schools and rarity | spawning and behaviour code in `sealife.js` (not the SPECIES table or geometry), new `schools.js`, new `rarity.js` | Bait balls with hunting predators, schools that react, day/night routines, rarity tiers and legendary fish |
| D, Opus: wreck dives | new `wrecks.js` (interiors), wreck sections of `zones.js` | Swim inside wrecks; loot, salvage, hazards |
| E, Sonnet: encyclopedia | `journal.js` | The journal becomes a fish encyclopedia |
| F, Fable: swimming | the swim/dive movement and animation code in `player.js` and `character.js`, swim camera in `camera.js` (surface swim only; the underwater dive rig is done, keep it) | Swimming that feels as good as sailing |
| G, Opus: shore walking | the ground-following/step-up code in `player.js`; shore profiles in `islands/*.js`, `shore.js`, home terrain in `world.js`/`terrain.js` | Walk out of the water onto every beach smoothly |
| H, Opus: leftovers | `state.js` save fields, `ocean.js` mainsail shape (sail section only), `encounters.js`, `weather.js` lightning sync | Fixes from the backlog |
| I, Fable: character | the model builders in `character.js` (body, face, hair, clothes, palettes; NOT the animation clips, F owns those) | A more detailed, impressive character with a calm neutral face instead of the big cartoon smile |
| J, Opus: sea landmarks | new `landmarks.js`, new `pelagic.js` | Unique landmarks across the open sea (surface and underwater) and open-water creatures around them so no stretch of sea feels empty |
| K, Fable: shipyard | new `shipyard.js` (upgrade data, shipyard UI, boat tiers), the hull/rig builders in `ship.js`, a per-tier physics parameter hook in `ocean.js` (the base boat stays bit-identical) | Deep boat upgrades: larger hulls with more masts and sails, and many functional and cosmetic upgrades |
| L, Fable: seafloor geology | new `seafloor.js` (terrain features), the one `addGroundMod(fn)` hook in `terrain.js` | The wall and canyons, shifting sand dunes that reveal buried items, volcanic floor with pillow lava and eruptions, a brine waterfall into the trench, lava tubes and sea caves with air pockets, arches and pinnacles |
| M, Opus: lost civilisation | new `ruins.js`, new `story.js` | Sunken ruins and a sunken town from a lost coastal people, with a story pieced together from finds |
| N, Opus: critters and animal memory | new `critters.js`, new `guides.js` | Hermit crabs, octopus camouflage, seahorses, eels, buried rays, cleaner stations, curious followers, animals that remember you, animals that lead you to secret spots |
| O, Opus: kelp and blue water | new `kelpforest.js`, new `bluewater.js`, kelp sections of `zones.js` | Kelp forests you swim through that hide things; open-ocean blue-water dives over the abyss |
| P, Opus: corals and reef types | new `corals.js`, the coral/reef dressing in `reef-life.js` (not its fish) | Many coral species and distinct reef types (fringing, barrier, patch, pinnacle, atoll lagoon, deep mesophotic) so every reef looks different |
| Q, Fable: water | the water look in `ocean.js` (surface shader, foam, shore, depth colour, spray visuals; NOT boat physics or the wave height function the boat reads) and the underwater surface/fog look in `dive.js` with care | Beautiful waves and water; smooth colour fades between shallows, zones and deep water |
| R, Opus: tackle | new `tackle.js` (lure and bait data), the tackle/bait sections of `fishing.js`, tackle items in `market.js` | Many more lures and baits, each with a look, action and target species |
| S, Opus: birds | new `birds.js`, the bird sections of `island-life.js` | Many native birds per island and at sea, better flight, birds as clues to bait and land |
| T, Opus: island places | new `islands-extra/` (Emberpeak, Gullhaven), new `tides.js`; small hooks in `islands/volcano.js`, `islands/cliffs.js` | Emberpeak trail, crater lake, hot springs, crystals, eruption nights, warm cloudy sea; Gullhaven sea-stack arches and the tide-gate cave; a tide clock |
| U, Opus: mangroves and rowing (queued) | `islands/mangrove.js` dressing, new mangrove module; a rowing force in `ocean.js` beside K's hook | Mangrove forests with canals; rowing at slow speed |
| V, Opus: Gullhaven town (queued) | new `town.js`; small hook in `islands/cliffs.js` | Harbour town, orders board, tavern rumours and co-op meetups, clifftop telescope, distant NPC sails |
| W, Opus: events (queued) | new `events.js` | Named fishing spots, fishing events (runs, squid nights, spawning, contests), aurora, meteor and eclipse nights |
| Lead | `index.html`, `atlas.js`, `menu.js`, integration, publishing | |

Shared files (`sealife.js`, `player.js`, `ocean.js`, `zones.js`, `state.js`, `catch.js`, `market.js`): re-read right before
each edit, keep edits small and inside your own section, never reformat code you do not own, list every edit outside
your own files in your report. F and G both work in `player.js`: F owns swim/dive movement and animation, G owns walking
ground contact (step-up, slope, water-to-land transition on foot); coordinate by keeping your changes in separate
functions.

## Interfaces
- **Species data (A).** `species/<group>.js` each `export default [ {...}, ... ]`. Required fields (A finalises and
  documents): `id, name, latin?, zones: [...], depth: [min, max] m, time: 'day'|'night'|'dusk'|'any', rarity:
  'common'|'uncommon'|'rare'|'legendary', size: [min, max] m, weightK (kg = weightK * L^3), price per kg, catch:
  {spear, rod, lures: [...]}, school: {size: [min,max]} | null, behaviour key, protected?, body (rig description: body
  plan, fins, pattern, colours, variants), facts: [2 or 3 short plain sentences]`. `sealife.js` keeps exporting `SPECIES`
  (now built from the data) so fishing.js, journal.js, catch.js and encounters keep working.
- **Rarity (C).** `rarity.js`: `spawnWeight(sp, ctx)` with ctx `{zone, depth, hour, weather, moon, x, z}`; legendary
  fish have conditions (e.g. a specific place and time) and a one-time toast when first seen. `state.g.moon` or a moon
  phase from the day count.
- **Danger (B).** `danger.js`: `player.health` 0..1 shown only when hurt, regenerates out of the water; at 0 the player
  blacks out and wakes on the boat or beach having lost the bag's fish (never money, gear or the hold). Sharks can steal
  a fish off the spear or stringer, bump, and bite only after clear warnings (circling closer, a fin, a sound cue);
  the spear jab or facing them down deters them. Rare near home, common at the cays, trench and wrecks.
- **Wrecks (D).** Interiors stream with the wreck field (zones.js wrecks). Pickups reuse `state.addLoot` and the
  discoveries pickup style (E to take), saved in `state.g.found`. Collision via a `collide(p, r)` the lead chains into
  `world.reefCollide`, and camera solids via a function the lead chains into `cam.solidAt`.
- **Encyclopedia (E).** Reads SPECIES (A's fields: facts, rarity, time, depth, zones, size) and state records (biggest
  caught, first seen, count). Silhouettes for unknown species.

## Keys
Taken: WASD, Space, Shift, E, C, I, M, P, J, L, T, F, R, X, O (oars at the helm, agent U), G (under water: scratch the bottom, agent Y; at the helm: next sail group, agent K), V (wind vane, K), B (flare, K), Z (sleep aboard, K), Tab, 1, 2. Ask the lead for any new key.

## Testing (every agent)
- Serve the repo root with your own port: A 8801, B 8802, C 8803, D 8804, E 8805, F 8806, G 8807, H 8808, I 8809, J 8810, K 8811, L 8812, M 8813, N 8814, O 8815, P 8816, Q 8817, R 8818, S 8819, T 8820, U 8821, V 8822, W 8823
  (`python3 -m http.server <port>`; if starting a server is blocked, serve through Playwright routing like
  `tests/zone/harness.mjs`). Copy `index.html` once to `index-<tag>.html` (tags: species, shark, school, wreck, ency,
  swim, shore, fix, char, mark, yard, geo, ruins, critter, kelp, coral, water, tackle, birds, isle4, mangrove, town, events), wire your module there; never edit `index.html`. Screenshots in `p4shots/<tag>/` (git-ignored).
- `?play=1` skips the title; `window.__tw` has everything (advance, freeze, noRender, teleport via `__twTeleport(x, z,
  mode)`). Headless is software GL at 1-2 fps: test numerically, look at your screenshots critically.
- Before reporting: zero console errors on your page and on `index.html?play=1`; `node tests/zone/eloop.mjs` (core
  loop) passes; `node tests/dive/spear-main.mjs` (spear) passes if you touched fish, player or camera;
  `node tests/coop/coop-main.mjs <port>` passes if you touched player, character, sealife, state or anything synced;
  `node tests/ship/trace.mjs new` if you touched ocean.js.
- Report: what you built, verification numbers, perf numbers before/after, screenshots, every edit outside your files,
  exact `index.html` wiring, known problems. Do not ship a guess.

## Seabed changes (L owns the seam)
Anything that changes the seabed height goes through `terrain.addGroundMod(fn)` (added by L): `fn(x, z, h) -> h`, cheap,
returning h unchanged far from its feature (check a bounding box first). The ocean depth map, sea life, the boat and the
player all read `groundAt`, so mods must be pure functions of position (and of a slow, saved world time for shifting
dunes or eruptions, changed in steps, not per frame). J, M and O use the same hook.
