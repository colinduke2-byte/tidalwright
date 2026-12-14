# Handoff: shores (Phase 8), branch wip/p8-shores

Stopped early on the lead's order. Base: main efdb38d. Nothing is half written; what is missing is listed under "Not done".

## Done (committed and pushed)
- **No haze cut at a far island's foot** (`horizon.js`). The cut was `twFarHaze`: it wiped out everything within a
  degree of the eye's level, so tall islands lost their base along a straight line and low ones (home, Palm Ring,
  Tangle Isles, Lantern Cays, Stillwater Rock) vanished from 2 km. Now the sea's horizon melt comes in with range
  (`twSeaBand`), and a far thing takes the sea's own melt at the waterline, thinning with height above the sea. Where
  the sea at the foot is itself gone into haze, the land comes out of the mist slowly instead of ending in an edge.
- **Surf line and beach at any range** (`terrain.js`, table `FAR_SHORE`). Each tile vertex near the waterline carries
  the real shore beside it (`shoreAt`, attribute `aShore`: beach colour, how gentle, how open to swell); the terrain
  shader draws surf and the beach from it, at least 1.8 and 3.6 pixels high, beyond 140 m. No new geometry or draw calls.
- **Each island's own tint and low mist from afar** (`horizon.js`, table `ISLE_AIR`); nothing changes within 300 m.
- Edits outside my files: `ocean.js` one line (`twSeaBand`), `shared.js` three lines in the toon haze block,
  `shore.js` one line in `farSurfMat` (mine).
- Tests: new `tests/shore/far-shore.mjs` (node, all pass) and `tests/shore/far-shots.mjs` (screenshots). Sailing trace
  IDENTICAL at every commit. `tests/water/horizon.mjs` all eight scenes pass (noon step 5.08, was 5.27), run before the
  last two haze commits, which do not touch the sea. `tests/water/farland.mjs`: every island passes, run one scene at a
  time on 625f059 (the machine was overloaded; a full single run was not repeated). `tests/perf/views.mjs` on six views
  within budget (run before the last haze commits; no geometry was added since).

## Not done
- A full `farland.mjs` run in one go, the full `views.mjs` table, `tests/perf/hitch.mjs`, `tests/shore/survey.mjs` and
  `walk.mjs` on the final head. The ground heights are untouched, so shore walking should be unchanged, but it was not run.
- Smooth shore walking: no work done beyond leaving the ground alone.
- Low islands 2.5 to 5 km off still melt away once the sea at their foot is fully hazed (as before this work); the far
  foot scale (`0.12 * gone` in `twFarHaze`) is what `farland.mjs` needs for a soft foot, and it costs them. Worth a look.
- Finer far silhouettes (`SPLIT_LAND` in `terrain.js`) were not touched; the mirrored pass (`landproxy.js`) does not
  show the new shore band; surf on outer reefs (water, not land) is `ocean.js`'s.
- Screenshots: before and after of all eight islands at 500 m, 2 km and 5 km were taken, but the last "after" set and
  the home "before" set were still being copied when work stopped. PNGs are git-ignored; rerun
  `node --import ./tests/zone/on-index.mjs tests/shore/far-shots.mjs <label>` on the base and on this branch.

## For the fix round: near-shore reef at Driftwood Key (lead's note)
The shallow reef right up to the home beach is too bright and crowded. It cannot be fixed from the shores files: the
coral is placed and coloured in `reef.js` and `corals.js`, the fish in `reef-life.js`. Where to look: `reef.js`
`zoneAt` returns `'shallow'` for reef-mask ground under 3 m, and `ACCEPT.shallow` is 0.9 (about line 1080), so the last
metres before the sand are almost as dense as the crest. Suggested: thin `shallow` by depth and distance to the
waterline (little or nothing in under 1.5 m), swap in sand and seagrass (`grassEdge`), and mute the palette for corals
in under 2 m (`corals.js` colours are "saturated, a little bright" by design, about line 474).
