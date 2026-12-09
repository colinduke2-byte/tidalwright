# Tidewright Phase 8: the home sea complete (contract for all agents)

Goal of Demo 9 (the Phase 8 demo): everything in the current 16 km sea finished to the AA standard before the world
grows: every boat brought up to the best one, islands that look as good from far as up close, sea caves and glowing
bays, rare storm dangers, seasons, regattas and friendly contests in co-op. The wish list is docs/ROADMAP.md "Phase 8";
this file says who builds what in the first wave. Always find a boat with `tierOf(id)` from shipyard.js, never by number.
Demo 8 is published; docs/BACKLOG.md lists what Phase 7 left.

## The four highlights (the user's priority, 9 December 2026)
The boats, the water, the reefs and the wildlife are the highlights of the game. Every agent: when a choice trades
something else against these four, these four win. Nothing you build may make a boat, the sea, a reef or an animal look
or behave worse, and anything you touch near them should leave them better. Reviews and build waves for each are in
docs/BOATS-REVIEW.md and docs/SHOWCASE-REVIEW.md.

## Model and usage policy (the user's decision, 9 December 2026)
- Fable only for read-only reviews and for short, narrowly scoped, genuinely hard problems with a clear stopping point.
  No long open-ended building on Fable.
- Opus for most building; Sonnet for well-specified tasks (wording, data tables, tests, small wiring).
- At most about 8 agents at once. Keep usage efficient and quality high: short briefs, only the checks that matter,
  stop and report when blocked instead of retrying.
- The camera stays as it is (the user likes the current camera system). Make the boats look better at the current
  distance; do not move or zoom the default camera.

## Rules (every agent)
- Stack: three.js r160 ES modules, import map, no build. Read docs/PHASE1.md to PHASE4.md: all their rules still apply
  (zero console errors, no per-frame allocations in hot loops, plain sentence-case text, `makeToonMaterial`, solo play
  unchanged when nobody hosts, co-op keeps working, the performance budget of <= 1.7 M triangles (raised from 1.5 M on 8 December 2026 at the user's request) and <= 400 draw calls
  per typical view, checked with `tests/perf/views.mjs`).
- Work only in your own clone: `git clone -q /home/user/tidalwright <scratchpad>/wt-<name>`, branch `wip/p8-<name>`. Never
  edit, commit, stash, checkout, reset, restore or clean anything in /home/user/tidalwright. The lead merges.
- Push your branch to GitHub after every finished piece, and at least every hour:
  `git -c push.negotiate=true push -q https://github.com/colinduke2-byte/tidalwright.git wip/p8-<name>:refs/heads/wip/p8-<name>`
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
- Writing: the checked drafts in docs/drafts are the source for names, dialogue and world details (for Phase 8: phase8-caves-bays-storms.md, phase8-land.md, phase8-regatta.md, phase8-seasons.md, phase8-caribbean-species.md, phase8-species-journal.md, plus every Phase 6 and 7 draft and NAMES.md). Follow docs/WRITING.md. Do not invent new named places; decide placement yourself and keep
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


## Ownership (first wave, 12 agents)
| Agent | Model | Owns | Job |
|---|---|---|---|
| storms | Fable | new `rogue.js`, new `waterspouts.js` (hooks in `weather.js`, `ocean.js`, `ship.js`) | Rogue waves seen coming as a wall of water (meet it bow-on or get knocked down) and waterspouts under storm cells that wander and throw boats and spray; warned by sky and barometer, survivable, synced in co-op. The sailing trace must stay IDENTICAL when no rogue wave or spout is active (draft: phase8-caves-bays-storms.md section 4) |
| shores | Fable | `horizon.js`, `landproxy.js`, `shore.js`, `terrain.js` (shared with landforms: shore band and far views only) | Islands from far look as good as near: no straight cut where land meets water; beaches, surf lines and wet sand at every distance; far island silhouettes, colours and mist per island; smooth shore walking (ROADMAP land rework) |
| landforms | Opus | island files in `islands/` and `islands-extra/` (shape only), new `streams.js` | Richer shapes per island (headlands, bays, coves, ridges, valleys), ground blending (soil, rock, sand, grass, strata), streams, waterfalls and pools, rock pools at the shore (draft: phase8-land.md sections 3) |
| plants | Opus | `foliage.js`, `veg-kit.js`, new `trails.js` | Much more and better plants per island in layers (jungle, palms, ferns, grasses, flowers that sway in the wind) inside the budget, and walkable trails (draft: phase8-land.md sections 2 and 4) |
| caves | Opus | new `seacaves.js`, new `lagoons.js` | Sea caves you can sail into with headroom for every shipyard tier, echoing water and light shafts, and the hidden lagoons inside with reef, beach and finds (draft: phase8-caves-bays-storms.md sections 1 and 2) |
| glow | Opus | new `glowbays.js` | Bioluminescent bays: water that glows blue-green around hull, oars, swimmers, fish and rain at night, brighter on moonless nights (draft section 3) |
| seasons | Opus | new `seasons.js` (hooks in `wildlife.js`, `schools.js`, `events.js`, `town.js`) | A year of seasons: whale and turtle migrations, spawning runs, a storm season, town festivals, fish following water temperature (draft: phase8-seasons.md) |
| regatta | Opus | new `regatta.js` | Buoy courses at Gullhaven, ghost boats to beat, best times saved, prizes, co-op races between friends (draft: phase8-regatta.md) |
| fleet | Opus | `boatlooks.js`, `ownership.js`, new `flags.js` | Fleet finishing pass (docs/BOATS.md): carving, gold leaf, nameboards, sail emblems, signal flags and island burgees, bell, wheel and tiller styles; every option on every boat; all 12 boats up to the best one; merge the paint tab's "Deck and lights" and "Deck lights" groups |
| species | Sonnet | `species/` files, `sealife.js` data only | The Caribbean species batch and journal entries (drafts: phase8-caribbean-species.md, phase8-species-journal.md): add the missing species, move the Indo-Pacific ones out, sharks are rod catch-and-release, no dolphins or whales caught |
| critters | Sonnet | new `landlife.js` | Land animals for photos only: crabs, lizards, goats, insects and the rest of phase8-land.md section 1 |
| contests | Sonnet | new `contests.js` | Friendly contests in co-op: catch boards, biggest-fish and most-species days, simple races to a mark; plus the open small items in docs/BACKLOG.md "From the Phase 7 fix round" that no other agent owns (economy `priceOf` for fish and parts, trader goods tuning, the two timing flakes, star-stone collision, the rain-rings-light shot) |

Two agents never edit the same function. If you need something from a file another agent owns, add the smallest hook
and say so in your report. shores and landforms share `terrain.js`: shores owns the shore band and far views, landforms
owns inland shape; agree through hooks, not by editing each other's functions. The merge order is species, critters,
contests, fleet, glow, regatta, seasons, plants, landforms, shores, caves, storms.
