# Phase 13: the cold north, build plan

**Status (17 December 2026, main 7baf197):** every task of waves 1 to 3 is on main, with the look passes, the home species fix and the
measured budgets listed under Deviations below. Wave 4 (task 4.1: these docs, demo-check's north checks and the 0.9.8 notes) is on
wip/p13-4.1; its player text (the guide's section on the north and the What's new entry) waits for Colin's reading. The checks on
Colin's PC under "Needs Colin" are all still open. The choices there run on the proposed defaults.

Written 16 December 2026 from docs/PHASES.md (Phase 13 and the threads), docs/PHASE12.md and its Deviations, the "Phase 12: state at
close" section of docs/BACKLOG.md, the Phase 12 test map in docs/TESTING.md and the code on main (2a55537). The proposals marked as
Colin's choices are the working defaults until he says otherwise. Three rules hold through every task, as in Phase 12:
- the home sea and the far coral chain behave as they do today. Any change to either is listed in the task's report and in its BACKLOG
  section under "Home changes" (and "Coral changes");
- `tests/ship/trace.mjs new --no-gust` prints the string IDENTICAL after every merge (the string, not the exit code);
- no package file under `regions/north/` imports a home-bound module (regions/modules.js), and `tests/region/north-gate.mjs` (written
  in wave 1, not at the end) passes after every merge.

## 0. What the player gets
A second far region, about 132 km north of home and the opposite way from the coral chain: a long fjord between snowy walls with a
glacier at its head, bare skerries with a puffin colony at its mouth, a kelp sound, humpbacks feeding on herring and orcas following
them, icebergs drifting down the fjord, pack ice in its inner reach, and northern lights on most clear nights. A fishing town,
Ravenhithe, sits on the outer shore with a stone quay, fish racks, a smokehouse and a boat shed that builds the lapstrake fjord boat.
Cold water is the region's rule: a dive or a swim is short without the drysuit sold in the town, and warming up (aboard by the stove,
in the town's hall, with a hot drink) is part of the day. The weather is harder than anywhere else in the game: snow showers, sea
smoke, gusts falling down the fjord at night and more gales. A wreck on the sill and a story thread lead on toward the drowned capital.

## 1. The code today (what Phase 12 built and what this phase reuses)
- **The region package pattern** is `regions/coral/`: region.js (default export `id, name, version, at, half, atlas, kinds, seabed,
  look, life, people, story, discs, recipes, trade, sites, sights, approaches, systems, warm`) imports one small data file per owner
  (layout.js, seabed.js, life.js, people.js, trade.js, recipes.js, discs.js, story.js, wreck.js), its island generators in `islands/`
  with a pure `islands/plan.js` that the generators and the sites both read, and `systems.js` (`install(ctx) -> { update, hide,
  dispose }`, one function per part, each in a try so one failing part does not stop the others). Phase 13 copies this shape file for
  file. Nothing is generalised out of `regions/coral/` unless a task needs it twice (then it moves to a global kit, listed in the report).
- **The loader** (regions/loader.js) knows regions through `KNOWN`; one line adds the north. It fetches within 40 km, warms one material a
  frame at sea, and arrives at the ring (furthest island edge plus 7500 m). `shared()` already adds the generic modules' programs.
- **The systems ctx** (Phase 12 task 1.3) carries scene, renderer, camera, cam, state, player, boat, ocean, life, weather, sky, net, crew,
  menu, journal, map, inv, photo, dive, sfx, clock and boatKit. `tests/region/systems-ctx.mjs` keeps index.html, the loader's list and what
  a system receives the same. A new key (for example `cold`, task 1.6) is added in one task and that test is updated with it.
- **What already works in any region**: species by region (`life.species`), region wrecks with loot and pages (wrecks.js), the region
  reef hook, region stalls and yards (market.js, trade-ui.js, shipyard.js `regionYard`), region recipes and discs, region sights for the
  camera, `look.water.vis` in dive.js, `look.haze` and `look.landfall`, village people and boats (coral village.js and boats.js through
  global kits and `boatKit`), room aboard (`carries`), `sharedDay` for host-clocked life, the far chart and rumour path of task 3.1, and
  saves in a region (state.g.chart.regions[id] and the v3 fixture pattern).
- **What is home-bound and the north needs**: kelpforest.js (the kelp forest round Stillwater Rock; sealife.js empties the kelp sites
  away from home), events.js (the aurora nights live in its sky part), birding.js. The cold birds (puffin, guillemot and others in
  birds.js, flagged `north`) and the cold species (Atlantic cod, pollack, herring, Atlantic mackerel, golden redfish, lingcod, killer
  whale, humpback) already exist in the catalogue.
- **Diving**: breath comes from `player.breathSeconds()` (discoveries.js GEAR: lungs, fins, the air tank's 150 s extra) and modes.js
  survival penalties. There is no cold, no water temperature and no suit. Underwater colour is home's for every region: shared.js `uwAbs`
  (absorption per metre 0.14, 0.05, 0.016) and dive.js's water volume colour; only the visibility is regional.
- **Weather**: weather.js reads `climate()` per region (severity by place), has rain, fog, squalls, storms, waterspouts and rogue waves,
  but no snow, no sea smoke and no gusts by terrain.
- **Collisions**: a boat meets only the ground (damage.js `bottomTick` through world.groundAt, ocean.js's bounce off rock) and other
  boats. Nothing moving and solid exists, so icebergs and floes need a new obstacle hook.
- **Budgets**: tests/perf/views.mjs `REGION_BUDGET` (open 0.85 M / 160, test 0.85 M / 210, coral 1.2 M / 300) and 1.7 M / 400 per view.

## 2. Lessons from Phase 12, and where each lands
| Lesson | What Phase 13 does | Task |
|---|---|---|
| The region gate came last (3.6) and found leaks (discs.js, fishing.js) | `north-gate.mjs` is written with the package and grows a place with each task; every task's "done when" includes it | 1.1, all |
| Two programs compiled after the warm (a lambert in the lagoon, a toon one for the first near outrigger) | the warm list covers every material from the start: shore kit, kinds, village people's rigs, town boats through boatKit, ice, kelp; `hitch-path --north --check` must pass, not just print | 1.7, 3.6 |
| Near boat builds (65 to 111 ms) and villager rigs (30 to 55 ms each) hitched on arrival | town people and boats are built in the ledger's slices or ahead during the warm at sea, measured per taker | 2.4, 2.7, 3.6 |
| Texture creep from a shared uniform on region change | `region-memory.mjs` gains north trips (home, north, home, coral, home) from wave 1, run again in 3.6 | 1.7, 3.6 |
| Per-region budgets were set late | `REGION_BUDGET.north` and its views are named here and measured as each part lands | 1.1, 3.6 |
| `world.reef` (the Key's reef) still read away from home by birds.js, reef-life.js and sealife.js | gate `reef` in regiongate.js ANCHORS and fix the readers before any north content lands | 1.7 |
| Underwater colour was home's everywhere; the Blue Edge looked dark for reasons of the shared light | `look.water` gains colour and absorption read by dive.js and shared.js, home unchanged by a pixel hash; the north's green-grey water is the first user | 1.3 |
| The coral story is held for Colin's reading | the north's text (story, rumour, barks, talk) goes to Colin as a document in the first days of its task, before code depends on it | 2.6, 2.4, 3.1 |
| The return voyage and the compass's region waypoints were never tested | the voyage task tests the round trip and shows region waypoints on the compass | 3.1 |
| A system's map check was vacuous on a fresh start | the gate finds one island first, so the map check has something to list | 1.1 |

## 3. The region
`regions/north/`, region id `north`, name "The cold north". Proposed `at { x: 16384, z: -131072 }` (4 and −32 times 4096), about 132 km
north of home (north is −z), 122 km from the proving ground and 235 km from the coral chain. Where it sits is Colin's choice, so `at` is one
constant and every test reads it from the package. `half: 8000`, so the 16 km fog grid of map.js still fits.

**Layout (names are proposals, original to Tidewright):**
- **Longfjord** (kind `fjordland`): one large island standing in for a mainland coast, about 9 by 6 km, cut by a fjord about 7 km long and
  600 to 1200 m wide. Walls rise at up to 50 to 60 degrees (the heightfield cannot overhang) to snowy tops of 400 to 700 m. The fjord is
  200 to 260 m deep inside a sill at its mouth about 25 m deep ("the Sill"). At its head a glacier tongue meets the water in an ice front
  about 40 m high ("the Ice Wall"). From the open sea its back reads as a long snowy coast; that it is an island is not visible.
- **Ravenhithe**, the fishing town, on a shelf of flat shore just inside the fjord's mouth on the lee side.
- **The Skerries** (kind `skerries`): a scatter of low bare rock islets off the mouth, the largest a steep stack with the puffin and
  guillemot colony ("Puffin Stack"). Harbour seals haul out on the low ones.
- **Sites:** a kelp forest in the sound between the skerries at 6 to 20 m ("Kelp Sound"); the herring grounds in the outer sound where
  humpbacks feed by day ("the Herring Grounds"); orcas passing through the fjord; icebergs calved from the Ice Wall drifting out on the ebb;
  pack ice in the inner 2 km of the fjord with an open lead to the glacier; a wreck on the Sill at 25 to 35 m.
- **Look:** green-grey water: `look.tint` darker and greener than home, `look.water` { vis 25, colour, absorb, temp 4 } (task 1.3), a
  cold pale haze, snow-capped landfall cloud over the walls, and `look.sky.aurora` (the odds of northern lights on a clear night, 3.2).
- **The seabed meets the open floor** at the ring, as coral's does (within 50 m of −1500 m).

**Data files, one owner each** (as in Phase 12): `layout.js` and `islands/plan.js` (1.1, 1.2), `seabed.js` (1.1), `life.js` (1.4, 2.3),
`kelp.js` (2.1), `ice.js` (2.2, 3.3), `people.js` and `town.js` (2.4), `trade.js` and `recipes.js` (2.5), `story.js`, `wreck.js` and
`discs.js` (2.6), `boats.js` (2.7). Task 1.1 writes each as a stub with its shape documented, so region.js is not touched after wave 1.

## 4. The local boat: the fjord boat
An original design for the north: a double-ended open boat of about 8.5 m, lapstrake (clinker) planked with a high sheer that sweeps up
at both ends, a single mast stepped amidships with one square sail on a yard, a side rudder on the starboard quarter, three pairs of oars,
a small cuddy forward and a fish well amidships. She is dry and kind in a steep sea, fast off the wind, points poorly (a square sail:
about 65 degrees true at best), rows well, carries four and a middling hold.
- **Module:** `fjordboat.js` (her numbers, hull, rig, oars), called by ship.js through the same hooks as outrigger.js and junk.js. The hull
  uses ship.js's existing lapped-plank skin (`lap`, as the dinghy's). `TIERS.push(FJORDBOAT.yard)` in shipyard.js; `tierOf('fjordboat')`
  everywhere, never a bare number. `carries: 4`.
- **Handling:** existing `tune` keys only. The square sail is braced, not sheeted fore and aft; if ship.js's square-rig drawing (the brig,
  the barque) cannot serve one yard on a small boat without a new term, the term must be inert for every other tier and the trace must
  print IDENTICAL.
- **Where:** sold only at Ravenhithe's boat shed (a region yard, task 2.5).
- **Gates, all in her task:** `tests/yard/polars.mjs --tier=<tierOf('fjordboat')>`, her rows in `voyage-polars.json` (tests/voyage/polars.mjs
  within 3 %), `small-clip-node.mjs` (with its sea check) and the browser `clip.mjs` for her, `big-clip-node.mjs 0,...,15 --turns --fine`
  for every tier with no rows (Phase 12 task 3.5 found none with the outrigger, so this is folded in here rather than a task of its own),
  `tests/hulls/hulls-node.mjs`, `tests/deck/deck-node.mjs`, `tests/caves/fit.mjs`, her oars in `ROW_TIERS`, the yard shots, the trace
  IDENTICAL, and a save with her loads.

## 5. Cold, ice and weather (the systems this region adds)
- **Cold water** (task 1.6): a new global module `coldwater.js`. A region's `look.water.temp` (°C) sets how fast a swimmer or diver chills;
  home, the open sea and the coral chain set none, so nothing changes there. Being in the water fills a cold meter shown beside the breath;
  as it fills, breath and swim speed fall (through `breathSeconds` and `swimSpeed`, as survival mode already does), and when it is full the
  player is told plainly and turned for the surface ("You are too cold to stay in. Get out of the water and warm up."). It never kills or
  hurts the save. It empties aboard (faster near the boat's stove or the town hall's fire) and with a hot drink (task 2.5). Proposed numbers
  at 4 °C: about 3 minutes in the water without a suit, about 25 with the drysuit. Per player in co-op; saved.
- **The drysuit** (task 1.6 for the record, 2.5 for the sale): `state.g.upgrades.drysuit`, read by coldwater.js and sold at Ravenhithe.
  discoveries.js's gear panel is home-bound, so the suit is not added there.
- **Region-aware underwater colour** (task 1.3): `look.water` { colour, absorb } read by dive.js and shared.js `uwAbs`.
- **Ice** (tasks 2.2 and 3.3): icebergs calved at the Ice Wall drift down the fjord on a path from the game clock alone (as the village
  boats are placed), so every player sees them alike with no network traffic; each has a near model with its underwater part (diveable)
  and a far model. Pack ice in the inner fjord is a field of floes the boat can push through slowly. Both use a new moving-obstacle hook in
  damage.js (a hit like a reef's: wear, a sentence, never a sinking). Any drag term in ocean.js is inert outside ice and the trace prints
  IDENTICAL.
- **Weather** (task 3.2): snow showers (the rain mesh, slower and white, keyed by the climate's air temperature), sea smoke over cold
  water in still air, gusts falling down the fjord at night (`weather.at` veer and strength by place), and gales more often (climate
  severity, data only). Northern lights: the aurora of events.js's sky made region-aware through `look.sky.aurora`.

## 6. Conflict hotspots
- **index.html:** only task 1.6 edits it (the cold module and its ctx key). Later tasks get what they need through the systems ctx.
- **regions/modules.js:** each task appends its rows at the end in its own block headed `// Phase 13 task N.M`, never editing another row.
- **desktop/game-files.js:** task 1.1 adds `'regions/north'` to `DIRS` once. A new root module ships by itself.
- **regions/loader.js:** task 1.1 adds the `KNOWN` entry; no other task touches the loader.
- **regiongate.js:** only 1.7 (the `reef` anchor).
- **shared.js and dive.js:** only 1.3 in wave 1; 1.6 reads the meter through player.js and draws its bar in its own file.
- **damage.js:** 2.2 adds the moving-obstacle hook; 3.3 uses it without editing it.
- **weather.js:** only 3.2. **events.js:** only 3.2 (the sky split).
- **shipyard.js:** 1.5 adds the tier (wave 1); 2.5 adds the boat shed (wave 2).
- **town.js:** only 3.1 (the rumour at home).
- **docs/BACKLOG.md:** each task appends one section at the end, headed "Phase 13 task N.M"; the lead keeps both on rebase.
- **tests/region/north-gate.mjs:** 1.1 writes it with a table of places; each later task appends rows to that table in its own block.

## 7. Waves of tasks
S is under half a day, M about one day, L two or more. Up to 7 agents per wave; each wave merges before the next starts, in table order
where the notes say so. ⚠ marks a risky task.

**Wave 1: the package, the plumbing, the boat, the cold (all seven in parallel)**
| # | Size | Task | Files | Tests | Done when |
|---|---|---|---|---|---|
| 1.1 | L | The package: layout, seabed with the Sill, the fjord basin and the blend to the open floor, look (tint, haze, `water` stub, landfall cloud), approaches past the skerries, stub data files, `KNOWN` entry (not dev), `DIRS` entry, `REGION_BUDGET.north` in views.mjs; the gate test from the start | regions/north/region.js, layout.js, seabed.js and the stubs, systems.js, regions/loader.js (`KNOWN`), desktop/game-files.js, tests/perf/views.mjs (one row) | new tests/region/north-region.mjs (shape, no home-bound import, depths at each site, approaches in keel water, the Sill's depth, the seabed within 50 m of the open floor at the ring); new tests/region/north-gate.mjs (`?region=north`, its places table, finds one island first so the map check is real) | the package loads headless, its ground answers, and north-gate passes on the empty region |
| 1.2 ⚠ | L | Island generators `fjordland` (the walls, the snow line, the glacier tongue and the Ice Wall, Ravenhithe's shore shelf, the fjord's far model) and `skerries` (low rocks, Puffin Stack, seal ledges) with `islands/plan.js` | regions/north/islands/ | new tests/region/north-islands.mjs: both build headless from inline records, wall slopes, the shelf flat enough for the town, the ice front's height, near and far builds within the frame ledger's slices and the triangle budgets | both build within the ledger's slices; kinds agreed with 1.1 by the names above |
| 1.3 ⚠ | M | Region-aware underwater colour: `look.water` { colour, absorb } read by dive.js (water volume, fog) and shared.js `uwAbs`; `temp` documented for 1.6; home and coral unchanged | dive.js, shared.js | a pixel hash of three home dive frames and the coral wall frame, unchanged; a node check that a package without `colour` or `absorb` gets home's numbers; tests/coral/squares.mjs still passes (run once) | a test region's green water shows at 10 m; home hashes match |
| 1.4 | M | Northern species and birds, data only: about ten new species in `species/north.js` (`NORTH`, out of the default list as `FAR_CORAL` is: for example Atlantic halibut, Atlantic wolffish, lumpfish, saithe, haddock, Arctic char, Greenland halibut, Greenland shark, harbour seal, a red king crab for critters), journal rows, and `life.species` and `life.birds` for the north (puffin, guillemot, kittiwake, gannet, eider, white-tailed eagle; the existing cold species included) | species/north.js, species/index.js (one group), species/journal-notes.js, critters-species.js, regions/north/life.js | `node species/validate.mjs north.js` No errors; lineup shot; tests/species/region-species.mjs (home and coral hashes unchanged, north spawns its list and not the reef fish) | each species looks right beside its nearest look-alike |
| 1.5 ⚠ | L | The fjord boat (section 4), with the full clip rerun | fjordboat.js, ship.js (hooks), shipyard.js (`TIERS.push`), hulls.js, rowing.js, parts2.js fits, voyage-polars.json | every gate of section 4 | all gates pass; IDENTICAL |
| 1.6 ⚠ | L | Cold water and the drysuit (section 5): coldwater.js, the meter beside the breath, warm-up places (a boat's stove, a ctx hook for a region's fires), the drysuit record (`state.g.upgrades.drysuit`), survival mode's share, co-op per player, the save fields with defaults; the one index.html edit (create it, ctx key `cold`) | coldwater.js (new), player.js (read the meter's factors), index.html, regions/loader.js header comment only if the key list lives there | new tests/cold/cold-node.mjs (home, open sea and coral: the meter never moves; at 4 °C the times with and without the suit; warm-up rates; survival mode; a save round trip); tests/region/systems-ctx.mjs with the new key | a swimmer in a test region with `temp: 4` is turned for the surface in about 3 minutes and nothing changes at home |
| 1.7 | M | Home leaks and the warm: gate `world.reef` in regiongate.js ANCHORS and fix its readers (birds.js, reef-life.js, sealife.js findShallow) with KEY_ANCHOR_READERS and the lint; a warm helper so a package's warm list includes the boat kit's and the character rigs' materials; if task 3.4b has not landed, its two late coral programs; `hitch-path --north` and region-memory north trips as skeletons | regiongate.js, birds.js, reef-life.js, sealife.js (the reef reads only), boatkit.js or prewarm.js (the helper), regions/coral/region.js (warm only), tests/perf/hitch-path.mjs, region-memory.mjs | tests/region/gate.mjs, coral-gate.mjs, modules-lint.mjs; `hitch-path --coral --check` passes; home bird and reef-life runs hashed as before | no home anchor answers away from home; `--coral --check` passes |

1.1 merges first (1.2, 1.4 and 1.6's test region read its package). 1.3, 1.5 and 1.7 are independent of it.

**Wave 2: the region's content (all seven in parallel)**
| # | Size | Task | Files | Tests | Done when |
|---|---|---|---|---|---|
| 2.1 ⚠ | L | Kelp Sound: kelpforest.js split so a region can have its own forest (the field from `pkg.life.kelp` and the region's kelp zones); sealife.js kelp sites from the region; Kelp Sound's density, clearings and life | kelpforest.js (region split), sealife.js (kelp sites only), regions/north/kelp.js | the home kelp forest hashed as before (density grid and stipe list); a node check of Kelp Sound's field; a views.mjs kelp dive within budget | you can swim through Kelp Sound and the home forest is unchanged |
| 2.2 ⚠ | L | Icebergs and the Ice Wall: berg paths from the clock (calved at the front, out on the ebb, grounded on the Sill for a while), near model with the underwater part, far model, the calving show at the front (a fall and a wave that knocks a nearby boat), the moving-obstacle hook in damage.js | ice.js (new, global), damage.js (the hook), regions/north/ice.js | new tests/region/north-ice.mjs: paths in water and clear of the walls, two players see each berg alike at four frame rates, a boat that meets one takes a hit and a sentence; damage tests unchanged | a berg drifts past Ravenhithe in a day and you can dive under one |
| 2.3 | M | Big animals: humpbacks bubble-net feeding at the Herring Grounds by day, an orca pod passing through the fjord, harbour seals on the skerries, the puffin and guillemot colony on Puffin Stack, a white-tailed eagle over the walls | encounters.js, birds.js (colony from `pkg.life.birds`), wildlife or sealife data hooks, regions/north/life.js | node checks: each sight only in the north, the odds by place and hour, home and coral rates unchanged (seeded run), co-op alike through `sharedDay` | a humpback feeding is likely in one morning at the Herring Grounds |
| 2.4 | L | Ravenhithe: the quay, 10 to 14 houses, fish racks, the smokehouse, the boat shed, the hall with a fire (a warm-up place for 1.6), 12 to 16 people with days of their own and barks, from global kits; the people's rigs built in slices or during the warm. Barks and talk go to Colin as a document first | regions/north/town.js, people.js, regions/north/islands/ (dressing hooks only) | new tests/region/north-town.mjs (built headless, walkable, every person on land or a deck at every game minute, no home-bound import); one short browser walk | you can walk the town and talk to everyone; no rig build over 30 ms in one frame |
| 2.5 | M | Trade and food: the fish quay stall (buys cod, halibut, herring, the coral chain's pearl shell; sells stockfish, wool, tar, the drysuit), the boat shed as a region yard for the fjord boat, five recipes (fish soup, stockfish, smoked herring, a hot drink that empties the cold meter, one more), taught by townspeople | regions/north/trade.js, recipes.js, cooking.js (RECIPES, PANTRY rows), shipyard.js (`openShipyard('ravenhithe')`) | tests/region/north-trade.mjs (prices, stock, co-op host and guest, the keeper's hours); tests/cook and tests/craft/recipes.mjs pass; home and coral prices and yard lists unchanged | buy the drysuit and the fjord boat at Ravenhithe and sail her in the fjord |
| 2.6 | M | The wreck, the story and the discs: a steam trawler on the Sill at 25 to 35 m with loot and log pages, a thread of cairns on the headlands that points on toward the drowned capital, three discs (town, wreck, Kelp Sound). The text follows docs/WRITING.md and goes to Colin as a document on day one; code waits for his word on it | regions/north/wreck.js, story.js, discs.js | tests/wreck/region-node.mjs-style check for the trawler; tests/story/progress.mjs unchanged at home; a node check each disc is reachable and the home and coral discs are unchanged | the thread can be read start to end in a save |
| 2.7 | M | Town boats: fjord boats fishing off the quay and rowing in calm, one sailing between the town and the skerries, with cheap far models; near builds sliced or done during the warm (the outrigger's lesson) | regions/north/boats.js (uses fjordboat.js and boatKit) | node check of their paths (in water, clear of the walls, the skerries and the ice); near build per frame measured; counted in the views of 3.6 | two to four boats are under way by day and none hitches over 30 ms |

2.4 publishes the stall keeper's and the teachers' ids in people.js on day one for 2.5. 2.6's text and 2.4's barks go to Colin together.

**Wave 3: weather, ice, the voyage, together and measured (all seven in parallel)**
| # | Size | Task | Files | Tests | Done when |
|---|---|---|---|---|---|
| 3.1 | M | The voyage north and back: a Gullhaven tavern rumour and a chart for sale, the planner's approaches, landfall signs on the last day (seabirds, bergy bits, colder water), the compass showing region waypoints (Phase 12 gap), and the first tested return voyage. Rumour text to Colin first | town.js (rumour only), charts.js, worldchart.js, compass.js, encounters.js open-sea table | new tests/region/voyage-north.mjs: home to Ravenhithe on a watch and back home, headless, no console errors; tests/voyage/farsea.mjs and chart.mjs | a new save can hear of the north, plan, arrive and come home |
| 3.2 ⚠ | L | Harder weather and the northern lights: snow showers, sea smoke, night gusts down the fjord, more gales (climate data), aurora odds from `look.sky.aurora` through an events.js sky split; co-op through the existing weather snapshot | weather.js, events.js (sky split), regions/north/layout.js (CLIMATE rows only) | home and coral weather runs hashed as before (seeded days); a node check of the north's snow and gust by place and hour; the aurora's nights at home unchanged | a night in the fjord has a squall, a gust off the walls and the lights |
| 3.3 ⚠ | M | Sea ice: the floe field in the inner fjord, the lead to the glacier, slow going and bumps through 2.2's hook, any drag inert elsewhere | ice.js (floes), regions/north/ice.js, ocean.js only if a drag term is needed | north-ice.mjs extended (floes alike for two players, drag only in ice); trace IDENTICAL; small-clip-node for the fjord boat in ice | you can push the fjord boat up the lead to the Ice Wall |
| 3.4 | M | Save and load in the north: town goodwill, stall stock, story and disc progress, the cold meter; saves in the town, on the Sill dive, aboard the fjord boat and in the ice load where they were made; a save version step only if a field cannot default | state.js, save-migrate.js (only if needed), tests/saves/fixtures/history/v3-north.json | tests/saves/migrate-node.mjs, saves-node.mjs, new north-saves-node.mjs and one short north-saves browser run | quit and Continue in each place puts you back there |
| 3.5 ⚠ | L | Co-op, four players in the north: the fleet crossing, the town and stall host-authoritative, each player's own cold meter, bergs, floes, whales and gusts seen alike, five on the fjord boat refused politely (she takes four) | net.js and remote-players.js only for bugs found; new tests/region/north-coop-node.mjs and north-coop4.mjs | both (the browser one run alone, short); coral-coop-node and fleet tests still pass | four pages cross and play in the region with no desync over 0.05 m and no console errors |
| 3.6 | M | Budgets, memory and hitches: `REGION_BUDGET.north` (proposed 1.3 M / 320) and views at arrival, Ravenhithe at noon and dusk, the fjord under the walls at the helm, the Ice Wall, under a berg, Kelp Sound, the Herring Grounds with humpbacks, the town boats near, the fjord boat at the helm, an aurora night; region-memory 20 trips including both regions; `hitch-path --north --check` passes | tests/perf/views.mjs, region-memory.mjs, hitch-path.mjs; fixes in the owners' files | each view within 1.7 M and 400 and the north's budget; textures flat; no program after the warm | ALL PASS in full mode |
| 3.7 | M | The gate and a clean tour: north-gate complete over every place (and the coral chain's and home's coordinates inside the ring), and a scripted tour (sail the fjord boat, buy the drysuit, dive Kelp Sound and under a berg, fish, cook the hot drink and see the meter empty, walk the town, photograph Puffin Stack, read a page) | tests/region/north-gate.mjs, new north-tour.mjs | themselves; module-table.mjs, atlas-imports.mjs, modules-lint.mjs, tests-lint.mjs | ALL PASS |

**Wave 4: docs and the demo (one agent)**
| # | Size | Task | Files | Tests | Done when |
|---|---|---|---|---|---|
| 4.1 | M | TESTING.md Phase 13 test map; a player guide page on the north, the cold and the fjord boat; the "What's new" entry; BACKLOG "Phase 13: state at close"; demo-check runs the north views, voyage-north and north-gate; this plan's "Deviations" | docs/, whatsnew.js (data only), tests/demo-check.mjs | tests/lint/tests-lint.mjs; demo-check full mode | the lead can run one command for the demo |

**What can run in parallel:** every task in a wave runs at the same time, up to seven agents. Inside wave 1, 1.1 merges first; 1.3, 1.5 and 1.7
can merge in any order. In wave 2, nothing waits except 2.5 on 2.4's ids (day one) and 2.7 on nothing but wave 1. In wave 3, 3.3 builds on
2.2's hook and 3.5 is best merged after 3.2 and 3.3 so it tests their sync; the others are independent. The story text (2.6), the barks (2.4)
and the rumour (3.1) can go to Colin as soon as wave 1 starts, so his reading is not on the critical path.

**Why the marked tasks are risky:**
- **1.2:** a fjord is the steepest ground the heightfield has drawn. Walls of 50 to 60 degrees stretch the terrain texture and the shore kit's
  rocks must hide it; a 7 km fjord with 700 m walls is also the largest far model in the game.
- **1.3 and 1.6** touch shared.js, dive.js, player.js and index.html, which every scene uses. Each must be inert at home, proven by a hash.
- **1.5** is a square sail on a small boat and a side rudder; any new term must be inert for every other tier.
- **2.1** splits kelpforest.js as Phase 12 split corals.js; the home forest must hash the same.
- **2.2 and 3.3** add the first moving solid things a boat can hit, and possibly a drag term in ocean.js.
- **3.2** touches weather.js and events.js, which run everywhere; the home weather and the home sky must hash the same.
- **3.5** is heavy on the shared machine (four pages, run alone, kept short).
- **Perf:** the fjord walls, the town, Kelp Sound and the bergs may make the north heavier than the coral chain. 3.6 may push work back to
  1.2, 2.1, 2.2 and 2.4; they keep `buildFar` and the ledger's slices from the start.

## 8. Budgets
- Every view within 1.7 M triangles and 400 calls, and `REGION_BUDGET.north` proposed at 1.3 M / 320 (coral's 1.2 M / 300 plus room for the
  walls and the ice); 1.1 adds the row, 3.6 measures ten views and proposes a change if a view needs it.
- The arrival: no frame over 100 ms caused by the north's own builds, no program compiled after the warm (`hitch-path --north --check`).
- Memory: 20 trips through home, the north and the coral chain with textures flat at home and programs level.
- Per-part shares named in each task: the town's people and buildings, the kelp field, the ice, the town boats.

## 9. Quality gates for every task
- trace IDENTICAL (`tests/ship/trace.mjs new --no-gust`), tests-lint and modules-lint, and the node tests near the change;
- `tests/region/north-gate.mjs` and `coral-gate.mjs` pass (from wave 1 on);
- no console errors on any page the task's tests open;
- views within 1.7 M triangles and 400 calls (and the region's own budget);
- the boat clip tests clean for any boat touched;
- co-op: nothing added that only works for the host or for one guest;
- home and the coral chain unchanged unless the task says why;
- user-facing text in plain sentences and sentence case; error messages name the real cause; story and talk text seen by Colin first.

## Needs Colin
**Checks on your PC:**
- the voyage north and back in real time on a watch and by hand, with the arrival hitch measured, and Ravenhithe at noon and at dusk;
- the fjord under its walls and the Ice Wall from the helm; the northern lights on a clear night; snow showers and sea smoke;
- the green-grey water: Kelp Sound and under a berg, judged by eye for colour and visibility;
- the cold: whether 3 and 25 minutes feel right, whether the meter reads clearly, whether warming up is a pleasure or a chore;
- the fjord boat: her feel off the wind, to windward, rowed, and in a steep sea; her look up close;
- co-op with two real PCs into the north and back, four if four machines can be found;
- save in the town, on the Sill and in the ice, quit, Continue, on the desktop build;
- the 20-trip memory run on a real GPU;
- reading the story thread, the rumour and the town's barks as a player (before they merge).

**Choices:**
- where the north sits (proposed about 132 km due north of home);
- the names (the cold north, Longfjord, Ravenhithe, the Sill, the Ice Wall, the Skerries, Puffin Stack, Kelp Sound, the Herring Grounds);
- how hard the cold is (proposed: never harmful; about 3 minutes in 4 °C water without the drysuit and 25 with it; harsher only in survival mode);
- whether icebergs and floes can damage the boat (proposed: yes, like a reef: wear and a sentence, never a sinking);
- sea ice fixed by place (proposed: always in the inner fjord; the game has no seasons to change it);
- whether the fjord boat may leave the region (proposed: yes) and whether the north's species may be caught at home (proposed: no);
- whether the coral story (branch wip/p12-story) merges before the north's story is written (proposed: yes, the north's thread follows it);
- `REGION_BUDGET.north` (proposed 1.3 M triangles and 320 calls).

## Deliberately left out
- Seasons, and with them ice that comes and goes over the year.
- Dog sleds, skiing, walking on the glacier, and the ice front as a climbable place (the glacier is seen from the water).
- Watches above 13 m/s, fast travel between regions, skippers buying stores and the reckoned position on the World chart stay in BACKLOG.
- The reef outrigger's float term (Phase 12 open item) is Colin's decision and is not in this plan; nothing here depends on it.
- Fish and silt inside region wrecks, reef fish at the coral dive sites (`REEF_LIFE = false`) and market.js's late `LOOT_PRICES` stay in
  BACKLOG; the north's wreck loot is priced from the start in catch.js, as the coral steamer's is.
- The ship of the line stays on hold.

## Deviations (where the work differed from the plan)

Written at the close of the phase (main 7baf197), from the BACKLOG sections for each task.
- **Colin's choices** run on the proposed defaults: the north at {16384, -131072}, the names as proposed, cold never harmful (3 and 25
  minutes at 4 degrees), bergs and floes wear a boat like a reef, sea ice always in the inner fjord, the fjord boat may leave the region,
  the northern species stay in the north, `REGION_BUDGET.north` 1.3 M / 320.
- **More look passes than planned:** task 1.2b (the walls, the waterline, the first Ice Wall), the Ice Wall look pass (one continuous
  tidewater cliff with crevasses and moraines), the fjord boat's look (1.5b, her planking shade and her yard on a run) and a visual pass
  under water (the north's `look.water` became vis 35, colour '#6ab87e', absorb [0.1, 0.05, 0.06]: 1.1's numbers blacked the water out;
  kelpforest.js's region forest gained the spec's `water` and `shade`).
- **The far plane (not in the plan):** world.js `extendView` takes a package's `look.viewFar` (the north's 9000 m) as a minimum, because
  the 7 km fjord was clipped and a notch of sky showed below the horizon. Home, the open sea and the coral chain keep camera.far as before.
- **Home species in the north (a fix of its own, wip/p13-leak):** critters.js, sharks.js and schools.js spawned home animals by zone kind
  in any region (a curious grouper in Kelp Sound, a spinner dolphin by the Ice Wall); they now ask sealife.js `livesHere`. The coral
  chain keeps its reef animals through a new `life.critters`. tests/region/region-leaks.mjs pins home and coral.
- **Species (1.4):** nine new species, not ten (the harbour seal was already in the catalogue; the grey seal is new); the red king crab is
  in critters-species.js; the eider and the white-tailed eagle went into birds.js with task 2.3.
- **Kelp Sound (2.1):** one line in zones.js (outside the row) steps its generic kelp aside where a package has `life.kelp`.
- **Ice (2.2, 3.3):** damage.js's moving-obstacle hook as planned; regions/north/systems.js and regions/modules.js were touched outside the
  row to install and list it. The pack ice needed no ocean.js term: the drag is on the player's own boat, inert outside the field.
- **Ravenhithe and its trade (2.4, 2.5):** their barks, talk and stall text were marked in BACKLOG as held for Colin's reading, and they
  are on main; BACKLOG does not record that he read them. Cooking at Ravenhithe (the hall hearth, the smokehouse, the racks) came in a
  second commit (990729c), so 2.5's "no cooking station" note in BACKLOG is out of date. market.js PRICES gained three ids (a home change).
- **The story (2.6):** Colin approved the text first. Fixing regions/home-hide.js's hiding of region discs made the coral chain's three
  discs drawn for the first time (a coral change); one coral cook test line was narrowed to the coral discs.
- **The voyage (3.1)** also fixed the planner's way home from a far region and its "me" position between saves (worldchart.js); two test
  lines in farsea.mjs and chart.mjs name the new entries.
- **The sky (3.2)** found that the events dome was hidden behind the sky dome at home, so home's aurora, meteors and eclipses never showed.
  Fixed afterwards in events.js (one value), a deliberate home change: those nights now show.
- **Saves (3.4):** no save version step. A follow-up (wip/piersave, index.html `canStandAt`) makes an on-foot save on any pier or quay
  load on foot, at home too.
- **Co-op (3.5)** found the bergs and the town boats on a guest's own day; both now use `sharedDay`, and the same one-line fix went into
  regions/coral/boats.js (a coral change, tested).
- **Budgets (3.6)** needed three gated knobs (landproxy.js `proxyCell`, zones.js `decorFloor`, the boat model in four steps,
  ship.js `buildBoatModelSteps`) and a warmed decal. region-memory now holds each trip at the same time of day (the creep was the game
  clock, not a leak). Still open: twenty trips fail two "no steady growth" checks by a few geometries; the town boats' fit-out step is 34
  to 48 ms on this machine (over the 30 ms goal) and the warm has one 50 ms frame (ship.js refitBoatModel, not split).
- **The tour (3.7)** fixed one line in wildlife.js (the camera took an undrawn rescue animal as its subject; a home change).
- **Outside the north, during the phase:** free look (camera.js, cabins.js: the view tilts up to about 64 degrees), the deck camera's
  clearance aboard, the far shadow and water rings on the region warm list (index.html), and the four-masted barque looked at again
  (paint, raised poop and fo'c'sle, deck gear, wake, furled sails, the helm view on her poop, the walk below into the hold and half deck).
  Her davits and the boarding ladders are still being built.
- **Task 4.1 (this one)** added the north's views to demo-check's regions check (each must be measured), `voyage to the cold north and
  back`, `region gate in the cold north` and tier 15 (the fjord boat) to the fine clip run, raised the regions and memory timeouts, and
  refreshed the module table's stale "stub" rows (coral and north).
