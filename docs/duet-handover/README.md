# Tidewright night work, 22 December 2026: start here

Five branches, all made from `demo/v47-before-the-plan` (55dfb3a). Main is untouched and there are no pull requests.
**Nothing here was seen in a running game, and frame rate was not measured.** Everything was checked in node or drawn by simple software renderers. This branch holds notes only: don't merge it into the game.

| Branch | Final commit | Report |
|---|---|---|
| `wip/duet-ground` | 58f7fbb | [ground.md](ground.md) |
| `wip/duet-home-islands` | 42c9378 | [home-islands.md](home-islands.md) |
| `wip/duet-gullhaven` | 2d9ec6f | [gullhaven.md](gullhaven.md) |
| `wip/duet-driftwood` | 87f54a5 | [driftwood.md](driftwood.md), [WORTH.md](WORTH.md) |
| `wip/duet-far-islands` | 689d01c | [far-islands.md](far-islands.md) |

## Merge order
Tried in this order, in a throwaway checkout: ground, home-islands, gullhaven, driftwood, far-islands. Only step 2 clashes.
1. **ground.**
2. **home-islands:** `trails.js` clashes. Take [join/trails.js](join/trails.js) whole (`git show origin/wip/duet-handover:docs/duet-handover/join/trails.js > trails.js`). It is right only for these two commits: if either `trails.js` has moved on, follow the steps in home-islands.md.
3. **gullhaven:** no clash shows, but its new gardens block six of the island's footpaths. Run `git show origin/wip/duet-handover:docs/duet-handover/join/town-yards.patch | git apply` (two lines in `town-yards.js`). Then add these after `'town-kit.js'` in `regions/modules.js`:
```
  'town-light.js': ['home-bound', 'Gullhaven lights'],
  'town-yards.js': ['home-bound', 'Gullhaven gardens and walls'],
  'town-green.js': ['home-bound', 'Gullhaven trees and shore'],
  'town-dress.js': ['home-bound', 'Gullhaven buildings, quay and smoke'],
  'town-day.js': ['home-bound', 'Gullhaven townsfolk day'],
  'town-lod.js': ['home-bound', 'Gullhaven drawn by areas'],
```
4. **driftwood**, then **far-islands.**

With all five joined this way, these pass: module-table, modules-lint, town-join, farmland, ways, view-cost (Gullhaven), float-free, town clash, builders. The other tests were run on each branch alone, so run the full suite after joining.

## Gullhaven's triangles, both branches together (estimates; limit 1.7 M)
| View | Home islands alone | With the new town |
|---|---|---|
| Harbour, at the helm | 1.44 M | 1.53 M by day, 1.57 M by night |
| Harbour, from a ship | 1.51 M | 1.60 M by day, 1.64 M by night |

view-cost-node does not count the new town. Measure the ship view first with `tests/perf/views.mjs`.

## Open points
- **Boats saved off Longfjord's outer coast** could load inside new rock. `floatFree` in home-islands' `save-place.js` covers it: it runs in every region, after the origin is set. Tried on the joined code on a 10 m grid: all 191 spots that are now rock were moved to deep water, at most 54 m away. Another 14 are now shoals 0.2 to 0.8 m deep and are left alone. It runs only when the save has a `player` record. If far-islands is merged **without** home-islands, nothing covers it.
- **Raised test limits:** 17879d2 (far-islands) lets the story stones and cairns use up to 8,000 triangles (limits were 1,000 and 6,000). The stones' limit was raised again in `structures-d-node.mjs`, in b903b3a. Accept them, or take back both the new shapes and the limits.
- **New failing test:** coral/region-node on home-islands. 223 of 13,787 corals at Palm Ring sit up to 6 cm higher or lower. If accepted, set the hash to 6bb9be86.
- **Camera through roofs** in Driftwood Key's walk-in rooms and the outpost huts: known, not fixed.
- **Beacon wording:** the new text suggested in driftwood.md waits for Colin's OK. **Don't use it before that.** The ideas in WORTH.md also need Colin's yes.

## Look at first on screen
1. The browser console: some new shaders were never compiled (Gullhaven's smoke, dusk lamps and lamp haze; the diver's fan garden).
2. Frame rate on Ultra at 4K: Gullhaven harbour from a ship, by day and night, then ashore on the Key.
3. Gullhaven on foot: from the lanes up the hill, headland and cove paths, through the new gardens.
4. Old saves: a boat at anchor off Whalebone's north beach, and one off Longfjord's outer coast.
5. Driftwood Key: walk into each building, and build one step.
6. Brightwater and Ravenhithe at night, then `views.mjs --regions`.
