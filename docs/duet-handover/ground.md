# Tidewright ground, rock and far islands: hand-over (branch wip/duet-ground)

Base: demo/v47-before-the-plan (55dfb3a). Main untouched. Pushed.
 Made Dec 22, 2026, before the 2:15 AM plan, which is unchanged.

## What changed
| Piece | Files | Switch (false or 1 = as before) |
|---|---|---|
| Footpaths are drawn by the ground's own shader from a small distance map, so nothing cuts through anything: soft, uneven edges. The old band mesh sat 35 mm over a 1 m ground grid and the two crossed in a saw-tooth | ground-ways.js (new), trails.js, 3 lines in terrain.js | `GROUND_WAYS.on` |
| Grass, sand, soil and level stone per pixel close to the camera, on every island (Brightwater too); grass edges break into tufts; nothing stretches down slopes | ground-detail.js, ground-tex.js (new) | `GROUND_DETAIL.on`, live strength `uTwGdK` |
| Real rock on steep ground, cliff faces, shore rocks and the Key's boulders: uneven beds, broken joints, lit edges, turf that breaks off raggedly over rock; chalk with flint lines at Gullhaven, basalt columns on Emberpeak; fine grain and chips within about 5 m; weed and barnacles at the tide line of cliffs | rock-look.js (new), terrain.js, cliff-kit.js, shore.js, world.js | `ROCK_LOOK.v = 1` |
| The seabed up close for divers: rippled sand, grain, shell bits, rock and rubble, within 14 to 30 m | seabed-detail.js (new), terrain.js | `SEABED_DETAIL.on` |
| New ground tiles ease from their parent's shape and colour over 0.9 s, and back: no pop as an island loads | tile-morph.js (new), terrain.js | `TILE_MORPH.on` |
| Low islands read at 2.5 to 3 km (I-06). The haze at their foot was the cause, so it is fixed there; the unmerged farmarks commit 7bd1646 is not used. The Key keeps its palms past 3 km. Far trees change to near ones one by one | horizon.js, world.js, farmarks.js (new), landproxy.js | `LOW_LAND.on`, `MARK.on` (landproxy.js has none) |
| Beaches at the water's edge: a ragged drying edge, sheen only on really wet sand, a broken high-water line of weed and shell, damp weedy rock at the tide line, no bare gap into the shallows | tide-wet.js, terrain.js | `WET_LOOK.v = 1` |
| The middle distance (65 to 450 m): soft tussocks and patches of light and dark turf on hillsides | ground-detail.js | with `GROUND_DETAIL.on` |
| Low and Medium shorten the reach of the close-up ground (0.5 and 0.7); High and Ultra keep it all | settings.js (3 lines) | `GROUND_DETAIL.setQuality(1)` |

Set a switch before the world is built. Ground heights, terrain.js exports, saves and player-read words are unchanged. No wording needs approval.

## Cost
- Draw calls: 2 fewer on the Key, 1 fewer on each island with a trodden trail; +1 for the Key past 3 km. Triangles: about 2,000 fewer near the Key.
- Texture reads a ground pixel: about 3 when walking (1 before; an earlier version tonight used 5), 4.6 on Gullhaven's downs, 2 on cliffs from the sea,
  1 at sea (no change). One more on a beach within 60 m or on rock within about 5 m, 2 more under water within 30 m.
- Software drawing of the ground alone (far heavier on texture reads than a graphics card), against the version before tonight: about 2 to 2.7 times as long
  when walking, 1.5 times for a cliff from the sea, 1.1 times for Emberpeak at 600 m, the same at sea. Rough estimate for a strong desktop graphics card at 4K: 0.4 to
  0.7 ms a frame while ground fills the screen. NOT measured on a real card.
- Two textures made at load, 256 and 1024 square, about 6 MB on the card and roughly 50 to 110 ms once behind the loading card. At most 3.1 MB for easing tiles. Source only: no new download files.

## How it was looked at
tests cannot open a browser here, so a small tool made for the night (not in the repository) runs three.js in node and draws the game's real shaders with software GL.
Every program compiled and linked. Before and after pictures were kept outside the repository. They have no shadows, sea colour or post effects.

Three separate read-only reviews were made and the visible faults they found were fixed. Left as they are: turning Reflections off also halves the close-up reach (settings.js applyFx); a very long photo lens shows plain ground past 65 m; faint barnacle specks at Emberpeak's inland pool. All 204 combinations of the switches compiled as of the third version.

## Look at these first
1. Frame rate on Ultra at 4K standing on the Key, and at Gullhaven's cliffs.
2. The Key's paths from the landing up to the lookout.
3. Shimmer on grass and rock while walking and sailing past.
4. Diving over the home sand flat and the reef slope at 1 to 3 m from the bottom.
5. Wet sand and its sheen at low sun and at night on the Key's beach.
6. Palm Ring and Lantern Cays from 2.5 km at noon and at dusk (tests/water/farland.mjs was not run).

The footpath grid is an `ivec4[4]` read with a changing index: valid WebGL2, but worth one look in a real browser on Windows.

## Tests run (node), all pass
land/ground-detail-node, land/rock-look-node, land/ways-node, land/seabed-detail-node, land/tile-morph-node, land/landforms14-node, land/walk-slope-node, shore/far-shore,
shore/wet-sand, isle/farmarks-node, region/module-table, region/loader, region/ledger-node, flora/node, flora/regions-node, layout/key-node,
perf/render-loop, twin-material, prewarm, static-matrix, shown-matrix, flat-uniforms, uploads-c, builders.
Not run: every browser test (views.mjs, farland.mjs, survey.mjs, walk.mjs, demo-check).

ui/panels-wired fails the same way on the base (it is not from this work).

## Wanted in others' files
- islands-extra/gullhaven.js: the arch's inside and slab use a plain material; give them shore.js `mats().rock` for the new stone.
- shared.js `twCausticUw`: the sunlight net on sloping seabed deeper than 2 m turns into long streaks far from the origin (seen at Emberpeak, also
  before this work). It multiplies the world position by a scale that changes with depth; blending two fixed scales would fix it.

## Files touched (merge note)
```
 cliff-kit.js                      |   9 +-
 docs/BACKLOG.md                   |   2 +-
 docs/TESTING.md                   |   7 +-
 farmarks.js                       |  44 ++++++++
 ground-detail.js                  | 152 +++++++++++++++++++++++++
 ground-tex.js                     | 110 ++++++++++++++++++
 ground-ways.js                    | 194 ++++++++++++++++++++++++++++++++
 horizon.js                        |  55 +++++++--
 landproxy.js                      |  14 ++-
 regions/modules.js                |   7 ++
 rock-look.js                      | 230 ++++++++++++++++++++++++++++++++++++++
 seabed-detail.js                  | 115 +++++++++++++++++++
 settings.js                       |   5 +-
 shore.js                          |  10 +-
 terrain.js                        | 178 ++++++++++++++++++++++-------
 tests/flora/node.mjs              |  44 ++++++--
 tests/isle/farmarks-node.mjs      |  52 +++++++++
 tests/land/ground-detail-node.mjs |  64 +++++++++++
 tests/land/rock-look-node.mjs     |  45 ++++++++
 tests/land/seabed-detail-node.mjs |  72 ++++++++++++
 tests/land/tile-morph-node.mjs    | 220 ++++++++++++++++++++++++++++++++++++
 tests/land/ways-node.mjs          | 105 +++++++++++++++++
 tests/shore/far-shore.mjs         |  71 ++++++++++++
 tests/shore/wet-sand.mjs          |  22 +++-
 tide-wet.js                       | 111 +++++++++++++++++-
 tile-morph.js                     | 114 +++++++++++++++++++
 trails.js                         |  17 ++-
 world.js                          |  27 ++++-
 28 files changed, 2007 insertions(+), 89 deletions(-)
```
ocean.js, tides.js, weather.js, player.js and index.html are untouched. No island position, zone, dock or pier changed.
