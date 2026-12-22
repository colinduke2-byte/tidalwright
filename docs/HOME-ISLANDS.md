# The home islands' land (branch wip/duet-home-islands, 22 December 2026)

A head start on "Fuller land" and "Land and layout", built from the version 47 source (55dfb3a) in node only. Nothing here has been seen in a browser yet.

## What is where
| File | What it holds |
|---|---|
| `farmland.js` | The kit: dry-stone walls, rails, hedges, gates, eight crops, sheds, byres, shelters, wells, kilns, ruins, yard props, the ground colours of plots and paths, colliders. The plan format is at the top |
| `islands-extra/land-*.js` | One plan an island, plain data in world metres (`lands.js` registers them) |
| `farmland-far.js`, `islands-extra/far-stands.js` | The same land and woods for the far versions. `far-stands.js` is written by `tests/land/far-node.mjs --stands`: run it again after any change to planting |
| `flora.js` | Calls the kit after the trails and before the plant layers; rebuilt tree and shrub models; `WOODS` gathers loose plants into woods with an edge |
| `trails.js` | Footpaths for any island (`LAND_PATHS`), drawn within 320 m; their colliders cleared; step timbers follow the slope |
| `landlife.js`, `island-life.js` | The animals already there use the farms (goats graze in their fold, birds perch on walls and roofs) |
| `landmarks.js`, `lighthouse.js`, `islands-extra/keeper.js` | Look only: the thirteen sea landmarks, the six a diver visits included, the Lantern Cays tower and the keeper's place |
| `islands/volcano.js`, `whalebone.js`, `atoll.js`, `mangrove.js` | Shape: lava flows, slips and the bridge's ravine; two basalt points on the north beach; ragged lee motus; worn banks and forking creeks |
| `save-place.js` | `floatFree`: a boat saved where there is now dry land (Whalebone's points, a Palm Ring motu) is set afloat nearby on load |

## Tests (all node: `node --import ./tests/reef/register.mjs <file>`)
| Test | Checks |
|---|---|
| `tests/land/farmland-node.mjs [island]` | Plans on the real ground: slopes, tide line, overlaps, fixed places (docks, stones, outposts, nests, dives), gates open, nobody shut in, paths dry, joined and walkable, trails unmoved, cost |
| `tests/land/far-node.mjs` | The far look stands where the near one does |
| `tests/land/view-cost-node.mjs cliffs` (or another island) | Triangles and draws of an island in the real views, with and without its plan, against the budget |
| `tests/land/town-join-node.mjs` | Gullhaven's paths and walls against the town's own houses, doors, posts and walks |
| `tests/life/farm-node.mjs` | Animals stay out of walls, houses and crops; an island with no plan behaves as before |
| `tests/saves/float-free-node.mjs` | `floatFree` moves only boats on dry land |
| `tests/land/look-node.mjs`, `kit-sheet-node.mjs`, `far-look-node.mjs`, `landmarks-look-node.mjs` | Pictures without a browser: shape, fit and colour only |
