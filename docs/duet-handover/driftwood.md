# Driftwood Key and the outposts: report
Branch `wip/duet-driftwood` on colinduke2-byte/tidalwright, from demo/v47-before-the-plan (55dfb3a). Main, the demo and the plan are untouched, no pull request.
**Nothing here has been seen in the real game.** Shapes were looked at with a small node renderer (flat light, no shadows, toon ramp or bloom).

## What changed
- **Driftwood Key:** all 12 buildings redrawn at all 3 steps, each step a clearly different outline (at least 25 %, checked). Open sheds, porches, halls and the veranda can be walked into. 71 fit and collision failures (floating parts, walls you walk through) are now 0.
- **Building:** still 7 seconds and the same cost. Scaffolding goes up and floor, frame, walls and roof rise in order while the old step comes down. A player standing where a wall appears is moved clear.
- **Outposts:** each of the 6 has its own palette and small shape changes. Jetties have real piles, ladders, bollards and fenders. The hut is walk-in with a porch and bunk; stall, store, smokehouse and beacon are new. Windows, lanterns and embers light at dusk. A far version swaps in at 380 m.
- **Bugs fixed on the way:** shore boulders blocked the Key's jetty and boat shed; the hut and other new pieces could trap a player on building or loading; lamp light on the ground faced down and never showed; a build or record catch made while away was drawn on the other region's sea floor.
- **Unchanged:** prices, timers, capacities, plots, jetty lengths and berth points, outpost sites, the save format, the co-op messages, and every word players read.
- **Changed walkable heights (you asked to be told):** new steps, porches, terraces and tide stairs on these buildings. The jetties' own deck heights are the same.

## Files touched
home-look.js, home.js, outposts.js (now imports home.js), tests/home/* (new: render-lib, look-node, fit-lib, fit-node, place-node, walk-node, stand-in; browser.mjs edited, not run), tests/travel/outpost-look-node.mjs and outpost-place-node.mjs (new), tests/p14/structures-d-node.mjs (it expected exactly 4 solid boxes an outpost; it now checks the walls at each building and walks in at the door).

## Triangles and draw calls
| | Before | Now |
|---|---|---|
| Whole Key at step 3, at sea | about 22,500 | about 47,900 |
| Whole Key at step 3, worst place ashore at night | about 22,500 | about 64,300 |
| One full outpost, near | 7,000 to 9,600 | about 10,100 to 11,700 |
| One full outpost, beyond 380 m | the same 7,000 to 9,600 | 600 to 900 |
Draw calls: +1 ashore on the Key, 0 at sea. A fully built outpost: +1 at night, 0 by day. tests/perf/views.mjs needs a browser, so the 1.7 M / 400 budget was NOT measured; please run it with `?home=all`.
Loading a full Key takes about 0.1 to 0.3 s longer in node, and pressing Build is one frame of about 24 to 78 ms.

## Tests (node, on the final merge, all pass)
home: fit, place, walk, rules. coophome: leftovers, sleep-away, rules. saves: migrate, place, restore, saves, load-hold, shipsboat. travel: rules, autopilot, outpost-look, outpost-place (about 4 minutes). p14/structures-d. perf: builders, static-matrix, shown-matrix, twin-material, prewarm. integrate. dock: depths, held. layout: key, checks, fixes. lint: tests and modules.
Fails on the base too, not from this work: layout/float-node (kelprock blowhole).

## Look at on screen
1. Known and not fixed: the camera passes through roofs in the outpost huts and the Key's walk-in rooms at steep pitch (camera.js tests walls only). Suggested: a camera-only box per roof with a bottom, `y > b.base` in inBox.
2. Colours under the toon ramp: ochre workshop doors, blue net loft, red tile.
3. Night: lamp spill and halo strength with bloom, the aquarium's glow.
4. Small props appearing at 10 to 20 m as you walk up (`DETAIL.sizes` in home.js).
5. Waves over the covered dry dock's floor (0.4 m above mean sea), and the moored rowing boat, which does not bob.
6. A big hull at the outer landing beside its new lee stage, and against an outpost jetty's fenders.
7. The 7 second build, and stepping into each hut.

## Wanted in files we did not touch
- islands/home.js: keep shore rocks off the jetty (39, 28), boat shed (53, 23) and aquarium (19, 41), all turned 0.57 (local x, z: 2.6, -4 to 40; 4.6, -8 to 12; 6.2, -9 to 8). They no longer block, but are still drawn. A palm at (12.6, 38.9) stands inside the aquarium hall.
- keyplan.js: path `smoke` runs through the smokehouse plot.
- town.js: its glow material probably needs `side: DoubleSide` too, for the same downward spill.
- town-kit.js drawBoat: the punt's rope coil and the crabber's pots poke through the hulls.
- docs/TESTING.md: lines for the new tests.
- sky.js halos (hut, dock, fire, boat lantern) are switched off there on purpose (HALOS = false) until seen at night.

## Needs Colin's OK
- Wording: the beacon is now a small light tower, but its text says "An oil lamp on a tall post" and "You raise the post and hang the lamp". Suggested: "An oil lamp in a small light tower" and "You raise the tower and light the lamp".
- `WORTH.md` (beside this file): the ice house, the net loft and most boat shed steps give nothing in play today, and the panel names things that are not there. It suggests ice each morning, more pots and overnight hull repair. Not built.

Pictures were kept outside the repository.
