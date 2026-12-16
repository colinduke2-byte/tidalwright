# Phase 12: the far coral chain, build plan

Written 15 December 2026 from docs/PHASES.md (Phase 12 and the threads), docs/PHASE11.md, the "Phase 11: state at close"
section of docs/BACKLOG.md and the code on main (0a71b6d). The proposals marked as Colin's choices are the working defaults until he says otherwise. Three rules hold through every task:
- the home sea behaves as it does today. Any change to it is listed in the task's report and in BACKLOG "Home changes";
- `tests/ship/trace.mjs new --no-gust` prints the string IDENTICAL after every merge (the string, not the exit code);
- no package file under `regions/coral/` imports a home-bound module (regions/modules.js), as tests/region/test-region.mjs
  already checks for the proving ground.

## 0. The code today
- **A region package** is `regions/<id>/region.js` (default export: `id, name, version, at, half, atlas { islands, zones,
  climate, wrecks }, kinds, seabed, look, life, people, story, discs, recipes, approaches, systems, warm`), its own island
  generators in `islands/` (the islands/ contract: `shape`, `build`, `buildFar`) and `systems.js` (`install(ctx) -> { update,
  hide, dispose }`). `regions/test/` is the model: two islands, four zones, one wreck, its own seabed, nothing home-bound.
- **The loader** (regions/loader.js) knows regions through `KNOWN` (home, and test with `dev: true`). It fetches within 40 km,
  warms one material a frame, arrives at the ring (furthest island edge plus 7500 m) with `origin.shiftTo(pkg.at)`.
- **Systems get almost nothing.** `installSystems` passes `{ world, pkg, ...ctx }`, and index.html passes no `ctx`, so a
  region system has no scene, state, player, boat, net or menu today.
- **Content tables are unused.** `life.species`, `people`, `story`, `discs` and `recipes` are null in every package and no
  module reads them. The modules that would are home-bound: discs.js, wrecks.js, story.js, market.js, trade-ui.js,
  traders.js, villagers.js, town-kit.js, missions.js, corals.js, reef.js, lagoons.js, landmarks.js and photocam.js.
- **What already works in any region** (generic or global): zones.js draws region wrecks and calls the outer-reef hook for
  region reef zones; sealife.js, schools.js, sharks.js, encounters.js (the whale shark), reef-life.js (manta cleaning
  stations, cleaner shrimp), fishing.js, weather.js, map.js and horizon.js read region.js. cooking.js (RECIPES, PANTRY,
  GOODS), music.js, people-data.js, folk-acts.js, journal.js, shipyard.js and worldchart.js are global.
- **Species.** species/farcoral.js holds six Indo-Pacific species, exported as `FAR_CORAL` and left out of the default list
  "for the far coral chain". Manta and whale shark are already in the home list (species/sharks-rays.js).
- **Boats.** shipyard.js `TIERS` (14 tiers; new boats push at the end and are found with `tierOf(id)`). A boat of her own is
  a module like junk.js or yacht.js that ship.js calls through hooks, plus hulls.js, rowing.js `ROW_TIERS`, parts2.js fits
  and `voyage-polars.json` rows.
- **Budgets.** tests/perf/views.mjs: 1.7 M triangles and 400 calls per view, plus `REGION_BUDGET` per region (open 0.85 M /
  160, test 0.85 M / 210). Home's helm is 1.33 M / 349.

## 1. The region
`regions/coral/`, region id `coral`, name "The far coral chain". Proposed `at { x: -90112, z: 77824 }` (−22 and 19 times
4096), about 119 km from home and well away from the proving ground. Where it sits is Colin's choice (Phase 11 left it
open), so `at` is one constant and every test reads it from the package. `half: 8000`, so the 16 km fog grid of map.js
still fits (BACKLOG: the grid is a fixed 16 km).

**Layout (names are proposals, original to Tidewright):**
- **Ringwater** (kind `ringatoll`): a large atoll, a reef ring about 3.5 km across round a lagoon 15 to 30 m deep, with one
  deep pass on the lee side ("the Gate") and three motu on the rim. The lagoon village, **Brightwater**, is on the largest.
- **The Long Reef** (zones `reef` and `wall`): a barrier reef on the windward side whose outer face drops past 300 m within
  400 m of the crest: **the Blue Edge**, the giant reef and drop-off.
- **Shearwater Isle** (kind `highisle`): a small, worn high island with a seabird colony and a freshwater spring.
- **Sites:** a manta cleaning station on a bommie in the pass ("Manta Rock"), the whale shark feeding ground off the Gate in
  the afternoon, a wreck on the wall at 28 to 40 m, and the deep blue beyond the Edge for pelagic fishing.
- **Look:** the clearest water in the game: `look.tint` brighter and bluer than home, and a new `look.water.vis` (underwater
  visibility in metres) that dive.js reads, home unchanged.
- **The seabed meets the open floor.** The package's `seabed` falls to the open sea's −1500 m before the ring, so a sounding
  does not jump at the crossing (BACKLOG: the home field to open floor step).

**Data files, one owner each.** region.js imports small data files so that parallel tasks never edit the same file:
`layout.js` (islands, zones, wrecks, climate, approaches; task 1.1), `life.js` (1.4 and 2.2), `people.js` and `trade.js`
(2.3, 2.4), `recipes.js` and `discs.js` (2.5), `story.js` and `wreck.js` (2.6). Task 1.1 writes each as an empty stub with
its shape documented, so region.js itself is not touched again after wave 1.

## 2. The local boat: the reef outrigger
An original design for the atolls: a slim dugout-style main hull of about 7.5 m with a single outrigger float on long booms
lashed across it, a small platform over the booms, one mast with a boomed sprit sail cut low and wide, a steering paddle
over the quarter and two paddles stowed on the platform. She floats in 0.3 m, is very fast on a reach in flat lagoon water,
points poorly, is wet and slow in a head sea, carries two crew and a small hold.
- **Module:** `outrigger.js` (her numbers, hull, float, booms, rig), called by ship.js through the same hooks as junk.js.
  `TIERS.push(OUTRIGGER.yard)` in shipyard.js; `tierOf('outrigger')` everywhere, never a bare number.
- **Handling:** existing `tune` keys only (hull, acc, turn, lee, heel, point, ground, punch, gale). She tacks normally with
  the float always to port; no shunting. If the float needs its own term in ocean.js, that is a lead decision, it must be
  inert for every other tier, and the trace must print IDENTICAL.
- **Where:** sold only at the Brightwater canoe shed (a region yard, task 2.4); built from local timber and fibre rope.
- **Gates, all in her task:** `tests/yard/polars.mjs --tier=<tierOf('outrigger')>`, her rows in `voyage-polars.json`
  (tests/voyage/polars.mjs within 3 %), `tests/ship/small-clip-node.mjs` and the browser `tests/ship/clip.mjs` for her,
  `big-clip-node.mjs --turns --fine` for her with no rows, `tests/hulls/hulls-node.mjs`, `tests/deck/deck-node.mjs`,
  rowing (paddles) in `ROW_TIERS`, the yard shots, and the trace IDENTICAL. A save with her loads (tier appended at the end).

## 3. Conflict hotspots
- **index.html:** only task 1.3 edits it in Phase 12. Later tasks get what they need through the systems `ctx` 1.3 adds.
- **regions/modules.js:** every new runtime module needs a row. Each task appends its rows at the end in its own block,
  headed `// Phase 12 task N.M`, and never edits another row. Rebase conflicts are then adjacent blocks: keep both.
- **desktop/game-files.js:** task 1.1 adds `'regions/coral'` to `DIRS` once, so every later file in the folder ships. A
  new root module ships by itself (`ROOT_EXT`). No other task touches it.
- **regions/loader.js:** task 1.1 adds the `KNOWN` entry; no other task touches the loader.
- **docs/BACKLOG.md:** each task appends one section at the end, headed "Phase 12 task N.M"; the lead keeps both on rebase.
- **shipyard.js:** 1.6 adds the tier (wave 1); 2.4 adds the canoe shed (wave 2). Never in the same wave.
- **reef-life.js:** owned by 2.2 alone in wave 2 (2.1 dresses the reef through corals.js and its own file).
- **town.js:** only 3.1 (a tavern rumour), in wave 3.

## 4. Waves of tasks
S is under half a day, M about one day, L two or more. Up to 7 agents per wave; each wave merges before the next starts,
in table order where the notes say so. ⚠ marks a risky task.

**Wave 1: the package, the plumbing, the boat (all seven in parallel)**
| # | Size | Task | Files | Tests | Done when |
|---|---|---|---|---|---|
| 1.1 | L | The package: layout, seabed with the Blue Edge and the blend to the open floor, look (tint, haze, `water.vis`, landfall cumulus), approaches, stub data files, `KNOWN` entry (not dev), `DIRS` entry | regions/coral/region.js, layout.js and the stubs, systems.js, regions/loader.js (`KNOWN`), desktop/game-files.js | new tests/region/coral-region.mjs (shape of the package, no home-bound import, depths at each site, approaches in keel water, the seabed within 50 m of the open floor at the ring) | the package loads headless and its ground answers |
| 1.2 | L | Island generators `ringatoll` (rim, three motu, lagoon, the Gate) and `highisle` | regions/coral/islands/ | coral-region.mjs builds both headless (as test-region.mjs); one `buildFar` per island | both build within the ledger's slices; kinds agreed with 1.1 by the names above |
| 1.3 ⚠ | M | Region systems get a real `ctx` (scene, state, player, boat, camera, net, menu, journal, sfx); a `?region=<id>` dev start (BACKLOG gap); `look.water.vis` read by dive.js; photocam.js split so a region's sights can be photographed | index.html (the loader already takes `ctx`), dive.js, photocam.js | tests/region/loader.mjs and gate.mjs still pass; a new node check that a test system receives every ctx key; home-same.mjs unchanged | `?region=test` starts at Tern Cay with no console errors |
| 1.4 ⚠ | L | Species by region: `pkg.life.species` (a list of group names or ids) decides what spawns, bites, sells and lists; home keeps exactly its list; FAR_CORAL resolves in `speciesById` everywhere so saves and the journal keep them | sealife.js, fishing.js, catch.js, journal.js (listing only), market price lookup if it is by list | new tests/species/region-species.mjs: the home list hashes as before; in coral the far coral species spawn and the Caribbean-only ones do not; a far species in a save survives a trip home | home spawns, fishing and journal unchanged (hash) |
| 1.5 | M | New species, data only: about ten Indo-Pacific animals (for example giant trevally, bumphead parrotfish, Moorish idol, titan triggerfish, grey reef shark, dogtooth tuna, a giant clam and a coconut crab for critters), with journal rows | species/farcoral.js, species/journal-notes.js, critters-species.js | `node species/validate.mjs farcoral.js` No errors; lineup shot; tests/species/caribbean.mjs still passes | each species looks right beside its nearest look-alike |
| 1.6 ⚠ | L | The reef outrigger (section 2) | outrigger.js, ship.js (hooks), shipyard.js (`TIERS.push`), hulls.js, rowing.js, parts2.js fits, voyage-polars.json | every gate of section 2 | all gates pass; IDENTICAL |
| 1.7 ⚠ | L | wrecks.js reads region wrecks: a region wreck may carry `loot`, `pick` points and story `pages`, as the home wrecks do in code today; home wrecks unchanged | wrecks.js, regions/test/ (one test wreck gains a loot point) | tests/wreck/check.mjs and stream.mjs unchanged at home; a node check that the test wreck's loot is reachable and saved | the proving schooner can be looted |

1.1 merges first (1.2 and 1.4 read its package). 1.3 and 1.7 are independent of it.

**Wave 2: the region's content (all seven in parallel)**
| # | Size | Task | Files | Tests | Done when |
|---|---|---|---|---|---|
| 2.1 ⚠ | L | The giant reef and the Blue Edge: coral dressing for region reef zones through the outer-reef hook, wall outcrops, sea fans and overhangs on the drop, the lagoon floor and the pass | corals.js (region split), regions/coral/reefs.js | tests/coral and tests/reef node checks at home unchanged; a views.mjs dive view on the wall within budget | the wall reads as a wall from 30 m out |
| 2.2 | M | Big animals: the Manta Rock cleaning station, whale sharks at the Gate in the afternoon, grey reef sharks patrolling the Edge, turtles in the lagoon, birds on Shearwater | reef-life.js (station sites from `pkg.life`), encounters.js, sharks.js, regions/coral/life.js | node checks: the station fills only in coral; the whale shark's odds by place and hour; home rates unchanged (seeded run) | mantas circle and wait their turn; a whale shark is likely in one afternoon dive |
| 2.3 | L | Brightwater: stilt and shore houses on the motu, a canoe shed, a meeting house, a jetty into the lagoon, 10 to 14 people with days of their own and barks, from global kits only | regions/coral/village.js, people.js, regions/coral/islands/ (dressing hooks only) | new tests/region/coral-village.mjs (built headless, walkable, no home-bound import); one short browser walk | you can walk the village and talk to everyone |
| 2.4 ⚠ | L | Trade: a village stall with its own buy and sell list (it wants salt, rope, iron and dried fish; it sells coconut, taro, pandanus mats and pearl shell), prices that move as at home, and the canoe shed as a region yard that sells and repairs the outrigger | market.js and trade-ui.js (region split), shipyard.js (`openShipyard('brightwater')`), regions/coral/trade.js | tests/market and tests/econ unchanged at home; new node check of the stall's prices and stock; tests/yard/smoke.mjs | buy the outrigger at Brightwater and sail her in the lagoon |
| 2.5 | M | Recipes and music: five recipes from far coral fish and village goods, taught by villagers (`teach`), and three discs found in the region (one in the village, one on the wreck, one on the wall); discs.js reads `pkg.discs` | cooking.js (RECIPES, PANTRY), discs.js (region split), regions/coral/recipes.js, discs.js | tests/cook and tests/craft/recipes.mjs pass; a node check that each disc is reachable and the home ten are unchanged | each recipe can be cooked; each disc plays |
| 2.6 | M | The wreck and the story thread: an inter-island steamer on the wall at 28 to 40 m with loot and log pages (1.7's contract), and a thread of navigation stones on the reef rim that points on toward the drowned capital (Phase 16). Text follows docs/WRITING.md and goes to Colin before merge | regions/coral/wreck.js, story.js, journal pages through journal.js's existing hooks | tests/wreck/check.mjs-style node check for the coral wreck; tests/story/progress.mjs unchanged at home | the thread can be read start to end in a save |
| 2.7 | M | Village boats: outriggers fishing in the lagoon and sailing between the motu, with a cheap far model (in the style of trader-boat.js `buildFarTrader`) | regions/coral/boats.js (uses outrigger.js) | node check of their paths (in water, clear of the reef); counted in the views of 3.4 | two to four canoes are always under way by day |

2.4 needs 2.3's people for the stall keeper: 2.3 publishes the keeper's id in people.js on day one.

**Wave 3: the voyage there, together and measured (all six in parallel)**
| # | Size | Task | Files | Tests | Done when |
|---|---|---|---|---|---|
| 3.1 | M | The first real voyage: a Gullhaven tavern rumour and a chart for sale put the chain on the World chart as heard; the planner offers its approaches; birds and drifting coconuts point to land on the last day; the waypoint gains an origin mark so one set at sea survives a shift (BACKLOG gap) | town.js (rumour only), charts.js, map.js (`setWaypoint`), worldchart.js, encounters.js open-sea table | new tests/region/voyage-coral.mjs: home to Brightwater on a watch and back, headless, no console errors; tests/voyage/chart.mjs | a new save can hear of the chain, plan and arrive |
| 3.2 | M | Save and load in the region: village goodwill, stall stock, story and disc progress; saves at the village, on the wall, aboard the outrigger and mid-lagoon load where they were made; a save version step only if a field cannot default | state.js, save-migrate.js (only if needed), tests/saves/fixtures/history/v3-coral.json | tests/saves/migrate-node.mjs, saves-node.mjs, region/load-place.mjs with the coral cases; one short saves-browser run | quit and Continue in each place puts you back there |
| 3.3 ⚠ | L | Co-op, four players in the region: the fleet crossing with three guests, Join the fleet into the chain, the village and stall host-authoritative, each player trading for themselves, mantas and whale sharks seen alike, four on one outrigger refused politely (she takes two) | net.js and remote-players.js only for bugs found; new tests/coop/region-four.mjs (four pages, BroadcastChannel) | region-four.mjs (one browser, short); fleet-node and fleet-voyage still pass | four pages cross and play an hour of the region with no console errors and no desync over 0.05 m |
| 3.4 | M | Budgets and memory: `REGION_BUDGET.coral` (proposed 1.2 M / 300) and views at arrival, Brightwater at noon and dusk, the wall dive, Manta Rock, the Gate with a whale shark, the outrigger at the helm; region-memory.mjs 20 trips including coral (BACKLOG texture creep); hitch-path crossing into coral with no program compiled after warm | tests/perf/views.mjs, region-memory.mjs, hitch-path.mjs; fixes in the owners' files | each view within 1.7 M triangles and 400 calls and the coral budget | ALL PASS in full mode |
| 3.5 | M | The fleet's clip clean-up: a full `big-clip-node --turns --fine` rerun for every tier after the outrigger lands (the ensign, dinghy and ketch-stay clashes were fixed at the end of Phase 11), fixing anything new and a full rerun for every tier with the outrigger | ship.js and the boats' own modules (classic, smack, dinghy, ketch) | big-clip-node.mjs `--turns --fine` on all tiers with no rows; clip.mjs browser for the four boats; trace IDENTICAL | no clash rows anywhere |
| 3.6 | M | The region gate and a clean tour: no home-bound module answers in coral; a scripted tour of every site (sail, dive, walk, trade, cook, fish, photograph) with no console errors; the module table and atlas lints | new tests/region/coral-gate.mjs and coral-tour.mjs | themselves; module-table.mjs, atlas-imports.mjs, modules-lint.mjs, tests-lint.mjs | ALL PASS |

**Wave 4: docs and the demo (one agent)**
| # | Size | Task | Files | Tests | Done when |
|---|---|---|---|---|---|
| 4.1 | M | TESTING.md Phase 12 test map; a player guide page on the chain and the outrigger; the "What's new" entry; BACKLOG "Phase 12: state at close"; demo-check.mjs runs coral views, voyage-coral and coral-gate; this plan's "Deviations" section | docs/, whatsnew.js (data only), tests/demo-check.mjs | tests/lint/tests-lint.mjs; demo-check full mode | the lead can run one command for the demo |

**Why the marked tasks are risky:**
- **1.3** is the only index.html edit and changes what every region system receives; a missed ctx key surfaces in wave 2.
- **1.4, 1.7, 2.1, 2.4** split home-bound modules (sealife's lists, wrecks.js, corals.js, market.js). Each must be inert at
  home, proven by a hash or an unchanged home test, as task 2.5 of Phase 11 was.
- **1.6** adds a hull the sailing code has never seen (an asymmetric float). Any ocean.js change must be inert for other tiers.
- **3.3** is the first four-player test; it is heavy on the shared machine (four pages in one browser, run alone, kept short).
- **Perf:** a 3.5 km atoll with a dressed reef ring, a village and a wall is the most detailed place in the game. 3.4 may
  push work back to 1.2, 2.1 and 2.3; they keep `buildFar` and the ledger's slices from the start.

## 5. Quality gates for every task
- trace IDENTICAL (`tests/ship/trace.mjs new --no-gust`), tests-lint and modules-lint, and the node tests near the change;
- no console errors on any page the task's tests open;
- views within 1.7 M triangles and 400 calls (and the region's own budget);
- the boat clip tests clean for any boat touched;
- co-op: nothing added that only works for the host or for one guest;
- home unchanged unless the task says why;
- user-facing text in plain sentences and sentence case; error messages name the real cause.

## Needs Colin
**Checks on your PC:**
- the voyage from home to the chain in real time on a watch and by hand, with the arrival hitch measured (1% low above 45 on
  the MacBook), and Brightwater at noon and at dusk on the desktop GPU;
- the clearest water: the wall dive, Manta Rock and the Gate, judged by eye for colour, visibility and shimmer at 119 km;
- the reef outrigger: her feel on a reach, in a head sea and paddled, and her look up close (clip and spray);
- co-op with at least two real PCs into the chain and back, and four players if four machines can be found;
- save at the village, on the wall and aboard the outrigger, quit, Continue, on the desktop build (Electron);
- the 20-trip memory run on a real GPU (texture creep);
- reading the story thread and the village's barks as a player.

**Choices:**
- where the chain sits on the world chart (proposed about 119 km south-west of home);
- the names (Ringwater, Brightwater, the Long Reef, the Blue Edge, Shearwater Isle, Manta Rock, the Gate);
- whether the outrigger may leave the region (proposed: yes, but she is wet and slow in the open sea);
- whether the far coral species may also be caught at home once seen (proposed: no; they stay in the chain);
- `REGION_BUDGET.coral` (proposed 1.2 M triangles and 300 calls).

## Deliberately left out
Skippers buying stores, a sea-anchor drift while asleep, the reckoned position on the World chart, watches above 13 m/s and
fast travel between regions stay in BACKLOG; none of them blocks the first voyage. The ship of the line stays on hold.

## Deviations (where the work differed from the plan)

Written at the close of the phase (main 790df8c), from the BACKLOG sections for each task.
- **The story is held (task 2.6).** The coral steamer's loot and log pages and the reef stones are on branch wip/p12-story, not on main,
  until Colin approves the text. The chain has a wreck with no loot or pages yet; coral-tour prints SKIP for those two steps.
- **The Blue Edge is a `reef` zone, not `wall` (task 1.1).** zones.js has no `wall` channel and one would bake the water tint black.
- **Task 1.2 added `islands/plan.js`**, a pure plan file the generators and layout.js both read, so the named sites sit where the shapes are.
- **Species (1.4):** save-migrate.js runs Phase 8's species moves only on saves older than version 3, a deliberate home change, so a far coral
  humphead wrasse is not turned into a parrotfish on load. `species/validate.mjs` now reads the far coral list too.
- **The outrigger (1.6):** she fits two sea caves (White arch and Shell passage); tests/caves/fit.mjs changed to expect it. The float is drawn
  only: no float term in ocean.js, so no righting moment (a decision for Colin). Her paddles stow inside the hull. 2.7 and 3.3 added
  `carries` (room aboard) and the boat kit (`boatkit.js`, a new ctx key), neither in the plan.
- **Task 3.1** also fixed the voyage lifecycle first (a voyage is made on leaving a region, `wip/p11-voyfix`), because nothing made one in play.
- **Task 3.3's test** is `tests/region/coral-coop4.mjs`, not tests/coop/region-four.mjs, at the lead's request. Three bugs it found were fixed
  in the owners' files (the stall's presence key, the guest's stall day, the shark patrol clock).
- **Terrain.js fixes (outside any row):** the ground shader was patched at every region switch, so the program failed to link when a region was
  the first place started in; and a disposed field's veil texture stayed in a shared uniform, one 256 x 256 texture per region change (the
  memory creep 3.4 was to chase).
- **The squares fix (not in the plan):** a negative colour carried off a thin coral triangle by antialiasing ran away in the underwater wash and
  bloom. Fixed in shared.js (the wash) and post.js (the bright pass), with tests/coral/squares.mjs. These two files are shared by the home sea.
- **discs.js and fishing.js (3.6)** each had a home rule that ran in the chain (home seabed discs put down at home coordinates; the home reef's
  deep-water rule). Both are now behind `atHome()`.
- **Task 3.4** added a `--coral` mode to hitch-path.mjs and fixed an infinite recursion there for every mode. Two late shader
  programs remain (task 3.4b).
- **Task 3.5 became a full clip rerun.** Every tier 0 to 14 was run with `--turns --fine`: no clashes, so no boat geometry changed. Only a sea
  check was added (small-clip-node.mjs).
- **Task 4.1 (this one)** also added `voyage-coral` and `coral-gate` to demo-check (the coral views were already wired by 3.4).
