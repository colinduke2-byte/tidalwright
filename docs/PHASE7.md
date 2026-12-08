# Tidewright Phase 7: trade, fleet and the found story (contract for all agents)

Goal of Demo 8 (the Phase 7 demo): the sea becomes a working sea, with real traders under sail, prices that differ by
island, a workshop to make your own gear, nights and heights to explore, a village that grows, and a light story you
piece together from finds, with an ending you can reach. The wish list is docs/ROADMAP.md "Phase 7"; this file says who
builds what in the first wave. The fleet of 12 boats is done: always find a boat with `tierOf(id)` from shipyard.js,
never by number.

## Rules (every agent)
- Stack: three.js r160 ES modules, import map, no build. Read docs/PHASE1.md to PHASE4.md: all their rules still apply
  (zero console errors, no per-frame allocations in hot loops, plain sentence-case text, `makeToonMaterial`, solo play
  unchanged when nobody hosts, co-op keeps working, the performance budget of <= 1.7 M triangles (raised from 1.5 M on 8 December 2026 at the user's request) and <= 400 draw calls
  per typical view, checked with `tests/perf/views.mjs`).
- Work only in your own clone: `git clone -q /home/user/tidalwright <scratchpad>/wt-<name>`, branch `wip/p7-<name>`. Never
  edit, commit, stash, checkout, reset, restore or clean anything in /home/user/tidalwright. The lead merges.
- Push your branch to GitHub after every finished piece, and at least every hour:
  `git -c push.negotiate=true push -q https://github.com/colinduke2-byte/tidalwright.git wip/p7-<name>:refs/heads/wip/p7-<name>`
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
- Writing: the checked drafts in docs/drafts are the source for names, dialogue and world details (for Phase 7: phase7-traders.md, phase7-trade-economy.md,
  phase7-found-story.md, phase7-crafting.md, phase7-dives-nests-whalefall.md, phase7-settlers.md,
  phase7-rare-parts-used-boats.md, phase7-side-quests.md, phase9-town-barks.md, plus every Phase 6 draft and NAMES.md). Follow docs/WRITING.md. Do not invent new named places; decide placement yourself and keep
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
| traders | Fable | `trader-boat.js`, new `traders.js` | Real trading ships: hulls and rigs from the ship builder with a cheap far version, running lights and lit cabins at night, riding the waves, wakes, steering clear of you and of land, hailing them to trade or take a job; synced in co-op (draft: phase7-traders.md) |
| market | Opus | `market.js` prices, new `economy.js` | Prices by island that move with supply and demand and recover over days, island requests, trade runs and cargo; one API (`economy.js`) the traders, workshop and co-op stall call (draft: phase7-trade-economy.md) |
| story | Opus | `story.js`, `lighthouse.js`, new `quests.js` | The found story with a reachable ending (the way into the drowned capital), the relit lighthouse as a landmark, and a quest framework in the journal that loads the side quests whose systems exist (drafts: phase7-found-story.md, phase7-side-quests.md, docs/STORY-RUINS.md) |
| workshop | Opus | new `crafting.js`, new `divelights.js` | Crafting at the home workshop (lures, nets, pots, spear tips, lift bags) and the four dive lights (draft: phase7-crafting.md) |
| nights | Opus | new `nightfish.js`, new `cliffdive.js`, nest climbing via a hook in `birding.js` | Night fishing with a lamp over the side and its upgrades; cliff diving from marked heights with style points; climbing to nests for photos and feathers, never eggs (draft: phase7-dives-nests-whalefall.md) |
| living | Opus | new `whalefall.js`, new `settlers.js` (`villagers.js` hooks only) | The whale fall that floats, sinks and becomes a reef over in-game weeks; settlers who move in, take jobs and need homes (drafts: phase7-dives-nests-whalefall.md, phase7-settlers.md) |
| gear | Opus | new `rareparts.js`, new `usedboats.js`, crew stations in `crew.js`, deep gear in `dive.js` (hooks) | Rare parts from wrecks, contests and reputation; second-hand boats; crew stations per mast; deeper dive gear for the trench (draft: phase7-rare-parts-used-boats.md) |
| modes | Opus | `modes.js`, new `cooptrade.js` | Wayfinder mode (no compass or markers) and the Creative sandbox; co-op trading, gifting boat parts and a shared stall |
| spray | Sonnet | new `spray.js` (hooks in `ocean.js`, `ship.js` only for wiring) | Wake spray off the bow and wake, and rain rings on the water |
| town | Sonnet | new `barks.js`, a harbourmaster in `islands-extra/gullhaven.js` | Townsfolk barks from phase9-town-barks.md (no repeats until a situation's lines run out, at most one line per person per 90 s) and a harbourmaster at the Gullhaven office |
| leftovers | Sonnet | only the files a Phase 6 note names | The small open items in docs/BACKLOG.md "Phase 6 notes" that no other agent owns (the ketch ensign and boom clash, the ketch string lights at anchor, birding survey counts and line of sight, the ketch skipper text, and the like) |
| tests | Sonnet | `tests/` only (no game code) | Test health: waits swallowed by comments, checks that can never fail, timing that is too tight, flaky waits; fix them and add a lint test that finds the patterns |

Two agents never edit the same function. If you need something from a file another agent owns, add the smallest hook
and say so in your report. The merge order is tests, leftovers, spray, town, market, workshop, gear, living, nights,
modes, story, traders.
