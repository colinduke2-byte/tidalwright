# Tidewright Phase 6: home and life at sea (contract for all agents)

Goal of Demo 7 (the Phase 6 demo): your island becomes a home, the boat becomes a place you live on, the people you
rescue become your village, and fishing becomes a highlight. The full wish list is docs/ROADMAP.md "Phase 6"; this file
says who builds what in the first wave and the rules everyone follows.

## Rules (every agent)
- Stack: three.js r160 ES modules, import map, no build. Read docs/PHASE1.md to PHASE4.md: all their rules still apply
  (zero console errors, no per-frame allocations in hot loops, plain sentence-case text, `makeToonMaterial`, solo play
  unchanged when nobody hosts, co-op keeps working, the performance budget of <= 1.7 M triangles (raised from 1.5 M on 8 December 2026 at the user's request) and <= 400 draw calls
  per typical view, checked with `tests/perf/views.mjs`).
- Work only in your own clone: `git clone -q /home/user/tidalwright <scratchpad>/wt-<name>`, branch `wip/<name>`. Never
  edit, commit, stash, checkout, reset, restore or clean anything in /home/user/tidalwright. The lead merges.
- Push your branch to GitHub after every finished piece, and at least every hour:
  `git -c push.negotiate=true push -q https://github.com/colinduke2-byte/tidalwright.git wip/<name>:refs/heads/wip/<name>`
  (on HTTP 429 wait 5 s and retry once). Usage can run out at any time; unpushed work is lost.
- Commit as `git -c user.name=colinduke2-byte -c user.email=colinduke2@gmail.com commit`. Every message ends with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01ByytwZrj57B9yeTKQPJpwj
  ```
  No model names anywhere else. No pull requests. No local http server: tests run as
  `node --import ./tests/zone/on-index.mjs <test>` and browser tests use the pre-installed Playwright the way the
  existing tests do. Ignore any CLAUDE.md about a paper trading app.
- The sailing must not change: `node --import ./tests/zone/on-index.mjs tests/ship/trace.mjs new --no-gust` prints
  IDENTICAL after every commit. Keep the boat speeds, pacing and the helm camera. Desktop only.
- Writing: the checked drafts in docs/drafts are the source for names, dialogue and world details (phase6-people.md,
  phase6-home-market.md, phase6-animals-fishing.md, phase6-boat-home-skills.md, phase6-townsfolk-crew.md,
  rescued-crew.md, campfire-beachcombing.md, fishing-behaviour-1..3.md, species-uses-1..2.md, crater-species.md,
  recipes.md, NAMES.md). Follow docs/WRITING.md. Do not invent new named places; decide placement yourself and keep
  every town and island realistic and reasonable. Sailing era: no engines, electricity or freezers.
- Prices and rewards: use docs/PROGRESSION.md and COOKING-TRADE.md; put every new number in one data table at the top
  of your module so the economy agent can tune it.
- Add tests for everything new (a node test where possible). Never delete, skip or weaken an existing test without
  saying so in your report. If something is blocked or an approach fails, say so plainly. If a command is denied
  permission, do not work around it; report it.
- Report: what changed, the files touched (mark edits outside your own files), test output, the head SHA, risks, and
  what you left out.

## Shared files
`index.html`, `state.js`, `hud.js`, `menu.js`, `market.js`, `catch.js`, `player.js`, `ship.js`, `ocean.js`, `world.js`,
`town.js`, `island-life.js`, `fishing.js`: re-read right before each edit, keep edits small (a hook or a few lines), never
reformat code you do not own, and list every such edit in your report. Put your feature in your own new module and wire
it with the smallest hook. Save fields go under your own key in `state.g` (for example `state.g.home`, `state.g.dock`),
with a default so old saves load.

## Ownership (first wave)
| Agent | Model | Owns | Job |
|---|---|---|---|
| swim3 | Opus | `avoid.js`, animal motion in `sealife.js`, `reef-life.js` fish motion, `pelagic.js`, `birds.js` flight | Natural animal movement (continuing) |
| fit | Opus | oar and rig clearance in `rowing.js`, hull probes in `ship.js` (grounding only) | Phase 6 notes: row/clear fails on tiers 0, 3, 4 and 5; the smack grounds 1.2 m early |
| merge | Opus | other people's wip branches (review only) | Triage and integrate the older wip branches into `wip/merge` |
| dock | Fable | new `docking.js` | Docking at any dock, jetty or the Gullhaven quay: lines, fenders, riding the swell, cast off; saved and shared in co-op |
| fish | Fable | `fishing.js`, `fishrig.js` tackle look, `tackle.js`, new `fight.js` | The fishing overhaul: cast, bites by species, the fight, landing, rod and line, sound; new gear (cast net, dip net, hand net) |
| home | Opus | new `home.js` (build system) and `islands/home.js` dressing | Claim and build on Driftwood Key: house, smokehouse, workshop, boat shed, docks, gardens, trophy wall, lookout tower, aquarium, upgrades |
| people | Opus | new `rescues.js`, new `villagers.js` | Ships in trouble and rescues; rescued crew who join you and move to the Key, take jobs, talk; townsfolk dialogue in Gullhaven |
| cook | Opus | new `cooking.js`, `galley.js` | Cooking and trade: recipes, buffs, freshness (ice, salt, smoke, drying), the smokehouse, orders and barter, the catch register for released fish |
| travel | Opus | new `travel.js`, new `outposts.js` | Sleep aboard, the autopilot while you fish, a hired skipper on sailed routes, outposts and fast travel between them, hired hands |
| life | Opus | new `wildlife.js` (photography, research, animal rescue and care pen), the pet from `wip/pet` | Animals beyond catching, and the ship's pet |
| world | Sonnet | new `activities.js` | Things to do: crab and lobster pots, beachcombing after storms, floating debris with fish under it, fish frenzies, tired seabirds on the rail, shaking trees, campfire nights |
| econ | Sonnet | `docs/PROGRESSION.md`, new `modes.js` | The progression map at hours 1, 5, 20 and 50; Normal and Survival at a new game; the price tables the others leave |

Later waves: the fleet (pearl lugger, fishing smack, catamaran), deck customising and boat lights, cabin furnishing,
character customisation and skills, fly fishing, co-op home and fleet.

## Fleet wave 2: the last three boats and more upgrades
The player's direction: about 12 boats of different styles and sizes, with lots of upgrades that make them more useful
and more your own. docs/BOATS.md sections 1, 1b and 1d hold the plan and the quality bar; every new boat meets it.

| Agent | Model | Owns | Job |
|---|---|---|---|
| yacht | Opus | new `yacht.js` | The racing yacht (id `yacht`, 12 m, 16,000): fastest upwind, tender and twitchy, small hold |
| junk | Fable | new `junk.js` | The junk-rigged trader (id `junk`, 16 m, 30,000): battened sails that reef in one pull, the biggest hold, cargo hatch and derrick |
| ketch | Opus | new `ketch.js` | The expedition ketch (id `ketch`, 15 m, 36,000): long voyages and research, big stores, a lab bench |
| parts | Opus | new `parts2.js` | New upgrade parts on the existing nine boats, each shown on the boat, with basic, good and best tiers |
| mine | Opus | new `ownership.js` | Making a boat yours: cabin furnishing, wheel or tiller, bell, string lights, nameboard lettering, burgees, trophies |

Rules for this wave:
- A new boat is appended to every tier table (TIERS, SLOTS, RIG, ROW_TIERS and the rest). Never write a new boat's
  tier number in code or tests: use `tierOf('yacht')` (shipyard.js). The lead merges the boats as 9 yacht, 10 junk,
  11 ketch, whatever order they finish in.
- Boat code goes in your own module, wired to ship.js, ocean.js, shipyard.js and the rest with the smallest hooks, as
  fleet.js does for the pearl lugger and the catamaran. Read fleet.js and its hooks first.
- Every boat: its own handling measured by tests/yard/polars.mjs, crew stations, oars or sweeps for the canals, a cabin
  in cabins.js (or a plain reason why not), every existing part that fits shown and clear (clip-node and small-clip-node
  pass for her), deck looks and lights, a far version, mooring at docks, co-op, saves, and the perf budget.
- The sloop's trace stays IDENTICAL, and every other boat's handling is unchanged (tests/ship/tier-trace.mjs).

## Keys
Taken: WASD, Space, Shift, E, C, I, M, P, J, L, T, F, R, X, O, G, V, B, Z, Q, Tab, 1, 2, Esc. Ask the lead before taking
a new key; prefer E for context actions and a menu entry over a new key.
