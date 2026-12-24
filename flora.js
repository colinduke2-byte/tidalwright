// Tidewright flora (Phase 8, plants): the island plants of docs/drafts/phase8-land.md section 4, in layers, on every island.
//
// The islands sit at 20 N in a Caribbean sea, so every plant here is one that grows there, where it grows there:
//   sea grape behind the beaches, manchineel by warning posts on Palm Ring's upper beach, red mangrove in the Tangle Isles channels
//   (mangroves.js) with black mangrove and its pencil roots behind, beach morning glory and sea purslane on open sand and salty mud,
//   beach naupaka on the upper Lantern Cays beach, gumbo-limbo in Whalebone's dry hollows, coconut palms (shore.js), and on
//   Emberpeak's wet slopes a rain forest in layers: tall canopy trees, bay rum trees, tree ferns on the damp upland paths and
//   heliconia in the openings, over the ferns and grasses the island already has.
// The old cool-climate shrubs some islands were dressed with (gorse, heath, pine) are swapped for their Caribbean counterparts
// here (SWAP), so the island files keep their own placement and only the plant changes.
//
// How it is wired: flora.js registers its plants in shore.js's prop library (addProp) and dresses every island in shore.js's
// finishing hook (onFinishIsland), after the island has placed its own props and before they are instanced. trails.js plans the
// island's trails first (trails clear the plants in their way), then the layers below are added, kept off the trails, docks, walks,
// buildings and colliders. Every species is one instanced set per island (one draw call, plus its shadow and far look-alike), so the
// per-island list stays short (LAYERS); tests/perf/views.mjs checks the budget.
// Shore walking: plants with a trunk add a collider round the trunk only; shrubs and ground cover never block (a shrub is a soft
// bush you push through), and nothing is placed on the wet beach a walker crosses from the water.
import * as THREE from 'three';
import * as S from './shore.js';
import { cluster, frond, core } from './foliage.js';
import { UNDER, HOME_CLEAR, tint } from './veg-kit.js';
import './flora-cold.js';   // the cold north's plants (Phase 14): registered in the same library, placed by LAYERS below
import { TAU, mulberry, sm, clamp, fbm, mix, N } from './islands/common.js';
import { planIslandTrails, trailClear, MANCHINEEL_TREES } from './trails.js';
import { landDress, LANDS } from './farmland.js';
import './islands-extra/lands.js';   // the islands' field and path plans

const V3 = THREE.Vector3, C = S.C, lerpC = S.lerpC;
const OCT = new THREE.OctahedronGeometry(1, 0);   // 8 faces: fruit, flowers and bracts (an icosahedron's 20 is wasted on 5 cm)

// ───────────────────────── numbers (one table, for tuning) ─────────────────────────
/**
 * Per island: which layers, how many, and where. Each layer: key, n (target count; scaled by FLORA_K), band [lo, hi] ground height (m),
 * slope (max), where: a test name in WHERE, size [min, max], tree: true (adds a trunk collider of r m), sea: 0..1 how much it thickens
 * toward the sea-facing rim (veg-kit seaBias), clump (scatterLand clumping), grove: metres between groves,
 * close: true (a summit layer: look for places round the summit only, not over the whole island's box, so a few plants do find it).
 */
export const LAYERS = {
  home: [   // Driftwood Key: the beach strand (keyplan.js): sea grape behind the beach, naupaka seaward of it, morning glory runners on the sand
    { key: 'seagrape', n: 60, band: [1.1, 3.2], slope: 0.5, size: [0.6, 1.2], sea: 0.8, where: 'beachBack' },
    { key: 'naupaka', n: 70, band: [1.0, 2.4], slope: 0.4, size: [0.6, 1.1], sea: 0.9, where: 'seaward' },
    { key: 'glory', n: 30, band: [0.85, 1.9], slope: 0.3, size: [0.7, 1.2], where: 'sand' },
  ],
  atoll: [  // Palm Ring: the manchineel grove on the upper beach (by the warning posts), morning glory, naupaka seaward of the palms
    { key: 'manchineel', n: 5, band: [1.2, 3.0], slope: 0.35, size: [0.85, 1.15], tree: 0.4, where: 'manchineel', clump: 0.9 },
    { key: 'glory', n: 230, band: [0.8, 1.8], slope: 0.3, size: [0.7, 1.3], where: 'sand' },
    { key: 'seagrape', n: 85, band: [1.2, 3.4], slope: 0.45, size: [0.55, 1.15], sea: 0.7, where: 'beachBack', clump: 0.6, grove: 22 },   // thickets between the grove and the beach
    { key: 'buttonwood', n: 34, band: [1.6, 4.5], slope: 0.4, size: [0.6, 1.0], tree: 0.28, where: 'any', clump: 0.7, grove: 20, ry: 'lee' },
    { key: 'sprout', n: 130, band: [1.2, 4.5], slope: 0.4, size: [0.7, 1.4], where: 'any', clump: 0.5, grove: 14 },   // young palms coming up where nuts have lain
    { key: 'naupaka', n: 150, band: [1.0, 2.4], slope: 0.4, size: [0.6, 1.1], sea: 0.9, where: 'seaward' },
  ],
  cays: [   // Lantern Cays: naupaka on the upper beach, morning glory on the open sand, sea purslane on the salty flats
    { key: 'naupaka', n: 110, band: [1.0, 2.6], slope: 0.4, size: [0.6, 1.15], sea: 0.7, where: 'any' },
    { key: 'glory', n: 120, band: [0.8, 1.8], slope: 0.3, size: [0.7, 1.3], where: 'sand' },
    { key: 'seagrape', n: 60, band: [1.2, 4], slope: 0.5, size: [0.6, 1.2], sea: 0.6, where: 'beachBack', clump: 0.6, grove: 20 },
    { key: 'buttonwood', n: 26, band: [1.8, 12], slope: 0.45, size: [0.6, 1.0], tree: 0.28, where: 'any', clump: 0.7, grove: 18, ry: 'lee' },
    { key: 'purslane', n: 90, band: [0.35, 1.1], slope: 0.25, size: [0.7, 1.2], where: 'any' },
  ],
  mangrove: [   // Tangle Isles: black mangrove behind the red, its pencil roots in the mud round it, sea purslane on the salty mud
    { key: 'blackmangrove', n: 70, band: [0.3, 1.4], slope: 0.4, size: [0.8, 1.2], tree: 0.3, where: 'behindRed', grove: 40 },
    { key: 'pneumato', n: 220, band: [0.05, 1.0], slope: 0.4, size: [0.8, 1.3], where: 'nearBlack' },
    { key: 'purslane', n: 120, band: [0.2, 1.0], slope: 0.25, size: [0.7, 1.2], where: 'any' },
  ],
  volcano: [   // Emberpeak: the rain forest in layers on the wet slopes below the treeline
    // (the two trees reach down to the level shelves by the sea and stand in many small groves: they close round the gardens of
    // land-emberpeak.js, which read as clearings from the water)
    { key: 'canopy', n: 165, band: [5, 70], slope: 0.6, size: [0.7, 1.2], tree: 0.55, where: 'forest', clump: 0.4, grove: 30, sea: 0.8 },
    { key: 'bayrum', n: 110, band: [4.5, 60], slope: 0.6, size: [0.75, 1.15], tree: 0.3, where: 'forest', clump: 0.4, grove: 20, sea: 0.8 },
    { key: 'treefern', n: 150, band: [22, 95], slope: 0.7, size: [0.75, 1.25], tree: 0.18, where: 'damp' },
    { key: 'heliconia', n: 190, band: [5, 70], slope: 0.6, size: [0.7, 1.2], where: 'opening' },
  ],
  whalebone: [   // Whalebone: gumbo-limbo in the dry hollows, sea grape behind the beaches
    { key: 'gumbo', n: 100, band: [3, 40], slope: 0.45, size: [0.75, 1.3], tree: 0.35, where: 'hollow', grove: 60 },
    { key: 'seagrape', n: 110, band: [1.1, 4.0], slope: 0.5, size: [0.6, 1.2], sea: 0.9, where: 'beachBack', clump: 0.45, grove: 34 },
    { key: 'rockB', n: 95, band: [4, 40], slope: 0.6, size: [0.25, 1.15], where: 'inland', clump: 0.75, grove: 16, rock: { cols: ['#5a5650', '#6b655d', '#7a7468'], sink: 0.35, solid: true } },   // basalt boulders lying about the moor in families
  ],
  // Gullhaven (Phase 14, I-02/I-03): the chalk down, Caribbean style: groves of wind-cut buttonwood on the down, dense clumps of dry
  // scrub, a few more wind-bent trees, and a dew pond with reeds in a fold of the down
  cliffs: [
    { key: 'buttonwood', n: 105, band: [5, 60], slope: 0.45, size: [0.8, 1.25], tree: 0.3, where: 'inland', grove: 70, clump: 0.75, ry: 'lee' },
    { key: 'dryscrub', n: 275, band: [6, 70], slope: 0.5, size: [0.7, 1.3], where: 'inland', clump: 0.7, grove: 30 },
    { key: 'bracken', n: 420, band: [7, 62], slope: 0.6, size: [0.8, 1.35], where: 'inland', clump: 0.6, grove: 20 },   // the bracken banks round the scrub (woods() draws all of these together)
    { key: 'windtree', n: 24, band: [8, 55], slope: 0.4, size: [0.8, 1.2], tree: 0.45, where: 'inland', ry: 'lee' },
    { feature: 'pond', n: 1, band: [8, 50], r: 5 },
    // the dry valleys fill up (December 2026): scrub and bracken-like fern down in the folds out of the wind, tight copses in the deepest.
    // The scattered walls of chalk blocks that stood here gave way to the real ones (islands-extra/land-gullhaven*.js).
    { key: 'buttonwood', n: 28, band: [5, 60], slope: 0.6, size: [0.85, 1.35], tree: 0.3, where: 'hollow', grove: 26, clump: 0.7, ry: 'lee' },
    { key: 'dryscrub', n: 70, band: [6, 70], slope: 0.7, size: [0.8, 1.4], where: 'hollow', clump: 0.55, grove: 24 },
    { key: 'fern', n: 170, band: [8, 52], slope: 0.7, size: [1.0, 1.8], where: 'hollow', clump: 0.72, grove: 22 },
  ],
  // Stillwater Rock: Turk's cap cactus on the granite ledges, sea purslane on the low shelves
  kelprock: [
    { key: 'turkscap', n: 70, band: [3, 30], slope: 0.75, size: [0.7, 1.3], where: 'inland', clump: 0.6 },
    { key: 'tussock', n: 190, band: [3, 30], slope: 0.65, size: [0.7, 1.4], where: 'any', clump: 0.65, grove: 12 },   // rough grass in the joints of the granite
    { key: 'purslane', n: 45, band: [1.2, 5], slope: 0.5, size: [0.7, 1.2], where: 'any' },
  ],
  // ───── the far coral chain (Phase 14, I-02): Ringwater's motu, each its own (motu weights), and Shearwater's forest up to the top ─────
  'coral-ringwater': [
    { key: 'seagrape', n: 138, band: [1.1, 3.6], slope: 0.5, size: [0.6, 1.2], sea: 0.6, where: 'beachBack', pick: 'motu', motu: { brightwater: 1, 'little-motu': 0.7, 'windward-motu': 0.35 } },
    { key: 'naupaka', n: 160, band: [0.9, 2.6], slope: 0.4, size: [0.6, 1.1], where: 'seaward', pick: 'motu', motu: { brightwater: 0.6, 'little-motu': 0.7, 'windward-motu': 1 } },
    { key: 'glory', n: 240, band: [0.8, 1.9], slope: 0.3, size: [0.7, 1.3], where: 'sand', pick: 'motu' },
    { key: 'buttonwood', n: 48, band: [1.4, 4.5], slope: 0.45, size: [0.75, 1.2], tree: 0.3, where: 'any', pick: 'motu', clump: 0.8, grove: 30, ry: 'lee', motu: { brightwater: 0.15, 'little-motu': 1, 'windward-motu': 0.4 } },
    { key: 'sprout', n: 160, band: [0.9, 4], slope: 0.4, size: [0.7, 1.4], pick: 'coconut' },
  ],
  'coral-shearwater': [
    { key: 'treefern', n: 50, band: [22, 170], slope: 0.75, size: [0.75, 1.2], tree: 0.18, where: 'damp' },
    { key: 'heliconia', n: 60, band: [4, 80], slope: 0.6, size: [0.7, 1.2], where: 'opening' },
    { key: 'dryscrub', n: 30, band: [6, 150], slope: 0.7, size: [0.7, 1.2], where: 'windward', clump: 0.6 },
    { key: 'treefern', n: 14, band: [60, 200], slope: 0.8, size: [0.7, 1.1], tree: 0.18, where: 'summit', r: 30 },   // cloud forest on the top (I-19)
    { key: 'heliconia', n: 10, band: [60, 200], slope: 0.8, size: [0.6, 1.0], where: 'summit', r: 34 },
  ],
  // ───── the cold north (Phase 14, I-02/I-03/I-14; flora-cold.js): birch belts where a walker can go (the fjord's lower slopes, round
  // the town shelf), heather and crowberry above them, bog cotton on the wet flats, thrift on the salt rocks, lichen and erratic
  // boulders on the plateau rim. Longfjord is 37 square km: nothing tries to cover it, the picks keep to those strips. ─────
  'north-longfjord': [
    { key: 'birch', n: 520, band: [3, 130], slope: 0.75, size: [0.75, 1.25], tree: 0.22, pick: 'fjordShore', grove: 40, clump: 0.7 },
    { key: 'birch', n: 140, band: [4, 90], slope: 0.8, size: [0.8, 1.3], tree: 0.22, pick: 'townBelt', grove: 30, clump: 0.6 },
    { key: 'heather', n: 900, band: [20, 300], slope: 0.7, size: [0.7, 1.3], pick: 'fjordSlope', clump: 0.6 },
    { key: 'crowberry', n: 700, band: [8, 300], slope: 0.7, size: [0.7, 1.3], pick: 'fjordSlope', clump: 0.5 },
    { key: 'bogcotton', n: 320, band: [1.4, 14], slope: 0.22, size: [0.8, 1.3], pick: 'shoreFlat', clump: 0.8 },
    { key: 'thrift', n: 260, band: [1.3, 7], slope: 0.9, size: [0.8, 1.3], pick: 'fjordShore', clump: 0.6 },
    { key: 'lichen', n: 500, band: [150, 900], slope: 0.6, size: [0.8, 1.6], pick: 'rim', clump: 0.5 },
    { key: 'graniteA', n: 140, band: [150, 900], slope: 0.6, size: [0.5, 2.4], pick: 'rim', clump: 0.75, rock: { cols: ['#8a8e8c', '#9fa39a', '#767b7c', '#aab09a'], sink: 0.35 } },   // erratics
    // the plateau back from the rim (I-14): blocks and slabs of the scoured crests (fjordland.js scour), where the painter shows the rock
    { key: 'graniteA', n: 160, band: [300, 900], slope: 0.5, size: [0.8, 3.2], pick: 'plateau', where: 'scoured', clump: 0.6, grove: 40, rock: { cols: ['#4d5359', '#5a6168', '#646a70', '#8e9384'], sink: 0.4 } },
    { key: 'slab', n: 120, band: [300, 900], slope: 0.5, size: [0.6, 2.2], pick: 'plateau', where: 'scoured', clump: 0.6, grove: 30, rock: { cols: ['#4d5359', '#5a6168', '#7d8278'], sink: 0.3 } },
    { key: 'lichen', n: 260, band: [300, 900], slope: 0.6, size: [0.9, 1.7], pick: 'plateau', where: 'scoured', clump: 0.7, grove: 25 },
  ],
  'north-skerries': [
    { key: 'thrift', n: 260, band: [2.4, 30], slope: 0.7, size: [0.8, 1.3], where: 'any', clump: 0.7 },
    { key: 'lichen', n: 320, band: [1.6, 45], slope: 1.1, size: [0.8, 1.6], where: 'any', clump: 0.5 },
    { key: 'crowberry', n: 120, band: [6, 45], slope: 0.5, size: [0.7, 1.2], where: 'any', clump: 0.7 },
    { key: 'heather', n: 70, band: [4, 45], slope: 0.6, size: [0.6, 1.0], where: 'any', clump: 0.7 },
  ],
};
/** Extra layers for islands whose own files place the main plants: a marker of plants at the summit and a pond (I-03, I-19). */
LAYERS.whalebone.push(
  { key: 'windtree', n: 46, band: [5, 38], slope: 0.45, size: [0.7, 1.2], tree: 0.4, where: 'inland', clump: 0.7, grove: 34, ry: 'lee' },   // storm-bent trees in stands on the moor
  { key: 'dryscrub', n: 330, band: [10, 38], slope: 0.55, size: [0.7, 1.3], where: 'inland', clump: 0.6, grove: 24 },
  { key: 'fern', n: 170, band: [4, 34], slope: 0.6, size: [0.9, 1.6], where: 'hollow', clump: 0.7, grove: 20 },
  { key: 'tussock', n: 520, band: [3, 38], slope: 0.55, size: [0.9, 1.6], where: 'inland', clump: 0.6, grove: 22 },   // rough grass, for the edges of the scrub and the wall sides (woods())
  { key: 'dunegrass', n: 220, band: [2.5, 30], slope: 0.4, size: [0.8, 1.4], where: 'inland', clump: 0.85, grove: 26 },   // marram clumps on the old dunes
  { feature: 'pond', n: 1, band: [3, 25], r: 3.5 },
  { key: 'windtree', n: 1, band: [10, 200], slope: 0.6, size: [1.1, 1.3], tree: 0.45, where: 'summit', r: 28, ry: 'lee', close: true },   // a lone wind-cut tree at the top
  { key: 'dryscrub', n: 8, band: [10, 200], slope: 0.7, size: [0.6, 1.0], where: 'summit', r: 30, close: true },
  { key: 'flowers', n: 12, band: [10, 200], slope: 0.6, size: [0.7, 1.1], where: 'summit', r: 18, close: true },
);
LAYERS.volcano.push(
  { key: 'fern', n: 130, band: [5, 62], slope: 0.6, size: [0.9, 1.6], where: 'forest', clump: 0.6, grove: 20 },   // under the trees
  // the crater rim: pioneer fern and tussock in the ash where the wind brings the spray (not inside the crater)
  { key: 'fern', n: 40, band: [100, 200], slope: 0.7, size: [0.6, 1.0], where: 'rim', clump: 0.8 },
  { key: 'tussock', n: 50, band: [100, 200], slope: 0.7, size: [0.6, 1.0], where: 'rim', clump: 0.8 },
);
/**
 * Woods, scrub and open ground (woods() below): on these islands the loose scatter, the island's own and the layers', is drawn together where
 * plants would really stand, the same plants and as many of them: woods in the hollows and on the damp ground, a thicket round their edge,
 * tall grass and bracken beyond it, then open turf; trees and bushes along the field walls, a copse up wind of each farm building, flowers on
 * the cliff edge and the path sides. What stands well already stays; a few loners are left in the open.
 *   score: how the ground is judged, from hollow (how far it lies under the ground round it, over about 25 m and 70 m), patch (woods of about
 *   scale metres by chance), local (how far each spot is judged against its own neighbourhood) and high (more to the good on higher ground, less if negative); band: heights (m) for trees and bushes;
 *   room [tree, bush, cover]: square metres each plant takes, so how dense the woods, the thicket and the grass stand; wall, copse: shares
 *   of the trees; move: share of the plants out of place that move; grow: how much bigger a bush stands in the thick of it; open: slope limit;
 *   shore: [a, b, d] leave alone what stands lower than a, or lower than b within d metres of the water.
 */
export const WOODS = {
  cliffs: { hollow: 1, patch: 0.75, scale: 80, local: 0.75, high: -0.1, band: [5, 58], room: [34, 14, 13], wall: 0.2, copse: 0.22, turf: 0.24, verge: 0.18, move: 0.9, grow: 0.75, open: 0.6 },
  whalebone: { hollow: 1, patch: 0.7, scale: 80, local: 0.7, high: -0.1, band: [3.2, 38], room: [36, 13, 12], wall: 0.12, copse: 0.1, turf: 0.1, verge: 0.12, move: 0.85, grow: 0.55, open: 0.6 },
  volcano: { hollow: 0.5, patch: 0.9, scale: 120, local: 0.2, treeline: true, high: 0, band: [5.2, 58], room: [38, 16, 14], wall: 0.05, copse: 0.05, turf: 0, verge: 0.12, move: 0.8, grow: 0.3, open: 0.6 },
  atoll: { hollow: 0.4, patch: 1, scale: 34, local: 0, high: 0, band: [1.5, 9], room: [20, 9, 5], wall: 0.12, copse: 0, turf: 0, verge: 0.14, move: 0.75, grow: 0.35, open: 0.5, shore: [1.4, 9, 7] },   // (the palms stand as they are: the scrub closes round them)
  kelprock: { hollow: 1.2, patch: 0.6, scale: 40, local: 0.3, high: 0, band: [3, 28], room: [30, 9, 6], wall: 0, copse: 0, turf: 0, verge: 0.1, move: 0.7, grow: 0.3, open: 0.6 },
};
/** Swaps of the island files' own plant keys for Caribbean ones (per island, or '*'; a function of the ground height picks by place): cool-climate shrubs and pines do not grow at 20 N. */
export const SWAP = {
  '*': { gorse: (h) => (h < 4.5 ? 'seagrape' : 'dryscrub'), heath: 'dryscrub' },   // sea grape on the low ground by the shore, dry scrub above
  cliffs: { pine: 'gumbo' },
};
/** All layer counts are multiplied by this (a quality knob, and the economy of the perf budget). */
export const FLORA_K = 1;
/** Kept clear of plants on Driftwood Key: the building plots (veg-kit.js HOME_CLEAR mirrors home.js PLOTS; tests/flora checks it). */
export { HOME_CLEAR };
/** Manchineel: the radius (m) under the crown where rain dripping from it stings, and where touching it does (trails.js runtime). */
export const MANCHINEEL = { crownR: 3.2, touchR: 1.1, postOff: 4.2 };

// ───────────────────────── the plants ─────────────────────────
const col = (h) => C(h);
/** A 12-face rounded block for the heart of a far crown (an octahedron's points show through the leaves as diamonds). */
function lowCore() {
  const p = [], ix = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7]; for (let k = 0; k < 8; k++) { const a = (k & 3) / 4 * TAU + (k > 3 ? TAU / 8 : 0), r = k > 3 ? 0.86 : 0.9; p.push(Math.sin(a) * r, k > 3 ? 0.62 : -0.6, Math.cos(a) * r); }
  for (let k = 0; k < 4; k++) { const n = (k + 1) & 3; ix.push(k, n, 4 + k, n, 4 + n, 4 + k); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
}
/** Random numbers for foliage.js cluster (12 a card with hole 0) with the first two, the card's place on the mass, evenly spread: no bald side. */
const evenly = (rng, n) => { let q = 0; const o = rng(); return () => { const k = q % 12, i = (q++ / 12) | 0; return k === 0 ? (i + 0.2 + rng() * 0.6) / n : k === 1 ? (o + i * 0.618034 + rng() * 0.06) % 1 : rng(); }; };
const CORE = new THREE.IcosahedronGeometry(1, 0), CORE_LO = lowCore(), _cv = new V3(), _cm = new V3();
/**
 * A whole crown (a tree's or a bush's) out of overlapping leaf masses, the same masses near and far, so the outline does not change where
 * lod.js swaps the models: masses [[x, y, z, rx, ry, rz?], ...]. The colour runs from g at the foot of the crown to hi at its top, and the
 * light falls on it as on one rounded body (every normal is part the mass's own, part the crown's), so it does not read as a heap of balls.
 * o: { g, hi, cells, n: [cards a mass near, far], size: [[min, max] near, [min, max] far], core: [near, far] (radius share), sway, belly,
 * deep: how much of the light reaches the near core (0.8; less where the leaves are open enough to see it),
 * lo: true (8 faces, not 20, for a far core) }.
 */
function crownOf(b, lod, masses, o) {
  const q = lod ? 1 : 0, k = o.core?.[q] ?? (lod ? 0.62 : 0.52), i0 = b.pos.length / 3, tc = new THREE.Color(), c = [0, 0, 0]; let y0 = Infinity, y1 = -Infinity, w = 0;
  for (const [x, y, z, rx, ry] of masses) { y0 = Math.min(y0, y - ry); y1 = Math.max(y1, y + ry); c[0] += x * rx; c[1] += y * rx; c[2] += z * rx; w += rx; }
  for (let j = 0; j < 3; j++) c[j] /= w;
  c[1] -= (y1 - y0) * 0.25; const up = (y) => clamp((y - y0) / (y1 - y0), 0, 1);
  for (const [x, y, z, rx, ry, rz = rx] of masses) {
    const j0 = b.pos.length / 3;
    core(b, lod && o.lo ? CORE_LO : CORE, S.mat(x, y - ry * 0.05, z, 0, x * 3 + z, 0, rx * k, ry * k * 1.05, rz * k), (v) => lerpC(o.g, o.hi, up(v.y) * 0.5 - 0.02 + (lod ? 0.08 : 0), tc).multiplyScalar(lod ? 0.9 : o.deep ?? 0.8), { jitter: 0.08, sway: o.sway });
    for (let i = j0; i < b.pos.length / 3; i++) { _cv.set((b.pos[i * 3] - x) / rx ** 2, (b.pos[i * 3 + 1] - y) / ry ** 2, (b.pos[i * 3 + 2] - z) / rz ** 2).normalize(); b.nrm[i * 3] = _cv.x; b.nrm[i * 3 + 1] = _cv.y; b.nrm[i * 3 + 2] = _cv.z; }
    cluster(b, { c: new V3(x, y, z), rx, ry, rz, n: o.n[q], size: o.size[q], cells: o.cells, belly: o.belly ?? 0.7, hole: 0, rng: evenly(b.rng, o.n[q]), sway: o.sway, col: (p, t) => lerpC(o.g, o.hi, clamp(up(p.y) * 0.7 + t * 0.35 - 0.08, 0, 1), tc) });
  }
  for (let i = i0; i < b.pos.length / 3; i++) {   // one body of light
    _cm.set(b.pos[i * 3] - c[0], (b.pos[i * 3 + 1] - c[1]) * 1.3, b.pos[i * 3 + 2] - c[2]).normalize(); _cv.set(b.nrm[i * 3], b.nrm[i * 3 + 1], b.nrm[i * 3 + 2]).lerp(_cm, 0.5).normalize();
    b.nrm[i * 3] = _cv.x; b.nrm[i * 3 + 1] = _cv.y; b.nrm[i * 3 + 2] = _cv.z;
  }
}
const swayUp = (h0, k) => (v) => Math.max(0, v.y - h0) * k;

/** Sea grape (Coccoloba uvifera): a sprawling clump of twisted grey stems, big round leathery leaves, bunches of grapes hanging. */
function seagrapeGeo(lod) {
  const b = new S.Builder(801), rng = b.rng, bark = col('#8d8173'), barkL = col('#b2a796'), tc = new THREE.Color(), M = [];
  for (let k = 0; k < 5; k++) {   // the stems lean out and carry leaves almost down to the sand on the outside of the clump
    const a = k / 5 * TAU + rng() * 0.6, low = k & 1, L = low ? 1.7 + rng() * 0.4 : 0.8 + rng() * 0.5, up = low ? 0.95 + rng() * 0.25 : 1.9 + rng() * 0.6, dx = Math.sin(a), dz = Math.cos(a), r = 1.0 + rng() * 0.3;
    if (!lod) b.add(S.tubeGeo([new V3(dx * 0.1, -0.1, dz * 0.1), new V3(dx * L * 0.45, up * 0.55, dz * L * 0.45 + 0.1), new V3(dx * L, up, dz * L)], [0.1, 0.07, 0.04], 4, false), null, (v) => lerpC(bark, barkL, v.y / 3, tc), { sway: swayUp(1, 0.02) });
    M.push([dx * L, up + 0.15, dz * L, r * 1.15, r * (low ? 0.78 : 0.85)]);
  }
  crownOf(b, lod, M, { g: col('#4a7a3a'), hi: col('#a8c86c'), cells: ['round'], n: [14, 5], size: [[0.65, 1.0], [1.1, 1.6]], belly: 0.45, core: [0.26, 0.6], deep: 0.5, sway: swayUp(0.8, 0.03), lo: true });
  if (!lod) {   // a few old leaves gone red, and grapes in hanging bunches (green, some ripening purple)
    const red = col('#a5583c');
    cluster(b, { c: new V3(0, 1.6, 0), rx: 1.9, ry: 0.9, rz: 1.9, n: 5, size: [0.5, 0.7], cells: ['round'], col: () => red, sway: swayUp(0.8, 0.03), hole: 0.2 });
    for (let k = 0; k < 4; k++) {
      const m = M[k], x = m[0] * 1.35, z = m[2] * 1.35, y = Math.max(0.75, m[1] - 0.25), ripe = rng() < 0.4;
      b.add(S.tubeGeo([new V3(x, y, z), new V3(x, y - 0.35, z)], [0.03, 0.025], 3, true), null, ripe ? col('#5a2f4a') : col('#8fae4a'), { sway: () => 0.04 });
    }
  }
  return b.geometry(true);
}
/** Manchineel (Hippomane mancinella): a short trunk painted with the red warning band, a round crown of glossy leaves, small green apples. */
function manchineelGeo(lod) {
  const b = new S.Builder(802), rng = b.rng, bark = col('#7a6656'), paint = col('#c0302a'), tc = new THREE.Color(), M = [[0.1, 5.1, 0, 2.0, 1.25]];
  const trunk = [new V3(0, -0.2, 0), new V3(0.15, 1.3, 0.05), new V3(0.05, 2.4, 0.1), new V3(0.2, 3.6, 0)];
  b.add(S.tubeGeo(trunk, [0.32, 0.25, 0.2, 0.13], lod ? 4 : 7, false), null, (v) => (v.y > 1.0 && v.y < 1.45 ? paint : lerpC(bark, col('#a08c78'), v.y / 4, tc)));   // the red band: a real warning mark on the islands
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU + rng() * 0.5, d = 1.8 + rng() * 0.5, r = 1.55 + rng() * 0.3, x = Math.sin(a) * d, z = Math.cos(a) * d, y = 4.0 + rng() * 0.6;
    if (!lod && i < 4) b.add(S.tubeGeo([new V3(0.1, 2.3, 0.05), new V3(x * 0.6, 3.1, z * 0.6), new V3(x, y - 0.2, z)], [0.13, 0.09, 0.04], 4, false), null, bark, { sway: swayUp(2.5, 0.02) });
    M.push([x, y, z, r * 1.2, r * 0.72]);
  }
  crownOf(b, lod, M, { g: col('#2f6a34'), hi: col('#8cc65e'), cells: ['glossy'], n: [17, 5], size: [[0.9, 1.4], [1.5, 2.1]], sway: swayUp(3, 0.025) });
  if (!lod) for (let k = 0; k < 7; k++) { const a = rng() * TAU, d = 1.2 + rng() * 2.0; b.add(OCT, S.mat(Math.sin(a) * d, 3.2 + rng() * 0.4, Math.cos(a) * d, 0, 0, 0, 0.08), col('#b6c45a'), { sway: () => 0.06 }); }
  return b.geometry(true);
}
/** Black mangrove (Avicennia germinans): a dark fissured trunk, an open crown of narrow leaves, grey-green beneath. */
function blackMangroveGeo(lod) {
  const b = new S.Builder(803), rng = b.rng, bark = col('#4c4038'), tc = new THREE.Color(), M = [[0.1, 5.3, 0, 1.6, 1.15]];
  b.add(S.tubeGeo([new V3(0, -0.3, 0), new V3(-0.1, 1.6, 0.1), new V3(0.15, 3.2, 0), new V3(0, 4.6, -0.1)], [0.24, 0.18, 0.13, 0.07], lod ? 3 : 6, false), null, (v) => lerpC(bark, col('#6e6052'), v.y / 5, tc));
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + rng() * 0.8, d = 1.3 + rng() * 0.5, r = 1.15 + rng() * 0.3, x = Math.sin(a) * d, z = Math.cos(a) * d, y = 3.7 + rng() * 0.9;
    if (!lod && i < 3) b.add(S.tubeGeo([new V3(0, 2.2, 0), new V3(x * 0.6, y - 0.7, z * 0.6), new V3(x, y, z)], [0.1, 0.07, 0.03], 4, false), null, bark);
    M.push([x, y, z, r * 1.25, r * 0.8]);
  }
  crownOf(b, lod, M, { g: col('#3e5e40'), hi: col('#93ae86'), cells: ['glossy', 'twig'], n: [14, 4], size: [[0.8, 1.25], [1.3, 1.8]], sway: swayUp(3, 0.03), lo: true });
  return b.geometry(true);
}
/** Black mangrove breathing roots: a patch of pencil-thin root tips standing up out of the mud. */
function pneumatoGeo() {
  const b = new S.Builder(804), rng = b.rng, cone = new THREE.ConeGeometry(0.014, 1, 3, 1, true).translate(0, 0.5, 0);   // open: 3 faces a pencil
  for (let i = 0; i < 34; i++) {
    const a = rng() * TAU, d = Math.sqrt(rng()) * 2.4, h = 0.1 + rng() * 0.22;
    b.add(cone, S.mat(Math.sin(a) * d, -0.03, Math.cos(a) * d, (rng() - 0.5) * 0.25, 0, (rng() - 0.5) * 0.25, 1, h, 1), lerpC(col('#5c5448'), col('#9c9280'), rng()));
  }
  return b.geometry();
}
/** Beach morning glory (Ipomoea pes-caprae): runners across the sand, notched leaves lying flat, pink-purple trumpets. */
function gloryGeo(lod) {
  const b = new S.Builder(805), rng = b.rng, tc = new THREE.Color(), g0 = col('#3f7e3e'), g1 = col('#86c060');
  const n = lod ? 3 : 6;
  for (let k = 0; k < n; k++) {
    const a = k / n * TAU + rng() * 0.7, L = 1.4 + rng() * 1.4, cen = [], sd = [], hw = [];
    for (let j = 0; j <= 5; j++) {
      const s = j / 5, w = Math.sin(s * 5 + k) * 0.25, x = Math.sin(a + w * 0.3) * L * s, z = Math.cos(a + w * 0.3) * L * s;
      cen.push(new V3(x, 0.05 + 0.04 * Math.sin(s * 7 + k), z)); sd.push(new V3(Math.cos(a), 0.12, -Math.sin(a)).normalize()); hw.push(0.22 * (1 - 0.25 * s));
    }
    frond(b, { cen, side: sd, hw, cell: 'notch', swap: true, col: (v, s) => lerpC(g0, g1, 0.3 + s * 0.6, tc), sway: (v) => 0.01 + Math.hypot(v.x, v.z) * 0.006 });
  }
  if (!lod) {
    const trumpet = new THREE.CylinderGeometry(0.055, 0.012, 0.07, 4, 1, true).translate(0, 0.035, 0);
    for (let i = 0; i < 7; i++) { const a = rng() * TAU, d = 0.3 + rng() * 1.8; b.add(trumpet, S.mat(Math.sin(a) * d, 0.06, Math.cos(a) * d, (rng() - 0.5) * 0.8, 0, (rng() - 0.5) * 0.8), i % 4 ? col('#c84c9c') : col('#e889c2'), { double: true, sway: () => 0.01 }); }
  }
  return b.geometry(true);
}
/** Sea purslane (Sesuvium portulacastrum): a creeping mat of reddish stems and fat leaves, small pink flowers. */
function purslaneGeo() {
  const b = new S.Builder(806), rng = b.rng, tc = new THREE.Color(), g0 = col('#5f8f42'), g1 = col('#9cc464'), red = col('#9a5a40');
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * TAU + rng() * 0.6, L = 0.7 + rng() * 0.7, cen = [], sd = [], hw = [];
    for (let j = 0; j <= 3; j++) { const s = j / 3; cen.push(new V3(Math.sin(a) * L * s, 0.04 + 0.03 * Math.sin(s * 5), Math.cos(a) * L * s)); sd.push(new V3(Math.cos(a), 0.15, -Math.sin(a)).normalize()); hw.push(0.17); }
    frond(b, { cen, side: sd, hw, cell: 'succ', swap: true, col: (v, s) => lerpC(g0, g1, s, tc).lerp(red, 0.25 * (1 - s)), sway: () => 0.005 });
  }
  for (let i = 0; i < 6; i++) { const a = rng() * TAU, d = rng() * 0.9; b.add(OCT, S.mat(Math.sin(a) * d, 0.08, Math.cos(a) * d, 0, 0, 0, 0.035), col('#e48ab4')); }
  return b.geometry(true);
}
/** Beach naupaka (Scaevola plumieri): a low mound of thick, fleshy leaves, white half-flowers, dark fruit. */
function naupakaGeo(lod) {
  const b = new S.Builder(807), rng = b.rng, M = [[0, 0.5, 0, 0.95, 0.55]];
  for (let i = 0; i < 2; i++) { const a = i * 2.6 + rng() * 0.8, r = 0.62 + rng() * 0.16; M.push([Math.sin(a) * 0.72, r * 0.5, Math.cos(a) * 0.72, r * 1.2, r * 0.72]); }
  crownOf(b, lod, M, { g: col('#467c3e'), hi: col('#a0c874'), cells: ['spoon'], n: [23, 5], size: [[0.44, 0.68], [0.8, 1.1]], belly: 0.9, sway: (v) => Math.max(0, v.y) * 0.02, lo: true });
  if (!lod) {
    const half = new THREE.CircleGeometry(0.05, 4, 0, Math.PI);   // the half-flower: petals on one side only
    for (let k = 0; k < 8; k++) { const a = rng() * TAU, d = 0.15 + rng() * 0.6; b.add(half, S.mat(Math.sin(a) * d, 1.0 - d * d * 0.5 + rng() * 0.08, Math.cos(a) * d, -0.6, rng() * 6, 0), col('#fbf8ee'), { double: true, sway: () => 0.02 }); }
    for (let k = 0; k < 4; k++) { const a = rng() * TAU, d = 0.3 + rng() * 0.5; b.add(OCT, S.mat(Math.sin(a) * d, 0.95 - d * d * 0.5, Math.cos(a) * d, 0, 0, 0, 0.035), col('#26202a')); }
  }
  return b.geometry(true);
}
/** Gumbo-limbo (Bursera simaruba): a thick red-copper trunk peeling in thin sheets, wide limbs, a light crown of compound leaves. */
function gumboGeo(lod) {
  const b = new S.Builder(808), rng = b.rng, red = col('#a4604a'), peel = col('#c8937a'), green = col('#84885c'), limbG = col('#8d8262'), M = [[0.2, 7.3, 0.1, 2.3, 1.45]], tc = new THREE.Color();
  // red-copper on the trunk, greener and greyer up the limbs (the young bark), so the limbs sink into the shade of the crown
  const barkC = (v) => { const n = fbm(v.x * 2.2 + v.y * 0.7, v.z * 2.2 - v.y * 1.3, 2); return lerpC(n > 0.25 ? peel : n < -0.35 ? green : red, limbG, sm(1.8, 5, v.y) * 0.75, tc); };
  b.add(S.tubeGeo([new V3(0, -0.3, 0), new V3(0.1, 1.3, 0), new V3(0, 2.7, 0.1)], [0.48, 0.36, 0.3], lod ? 4 : 7, false), null, barkC);
  for (let k = 0; k < 4; k++) {   // wide limbs low down, each into its own shelf of a broad, rounded crown
    const a = k / 4 * TAU + rng() * 0.5, L = 2.1 + rng() * 0.6, x = Math.sin(a) * L, z = Math.cos(a) * L, y = 5.0 + rng() * 1.1, r = 1.75 + rng() * 0.35;
    if (!lod) b.add(S.tubeGeo([new V3(0, 2.4, 0), new V3(x * 0.55, 3.5, z * 0.55), new V3(x, y, z)], [0.26, 0.17, 0.08], 4, false), null, barkC, { sway: swayUp(4, 0.01) });
    else if (k < 2) b.add(S.tubeGeo([new V3(0, 2.4, 0), new V3(x, y, z)], [0.26, 0.1], 3, false), null, barkC);
    M.push([x, y, z, r * 1.25, r * 0.72]);
  }
  crownOf(b, lod, M, { g: col('#477c3c'), hi: col('#a6cf72'), cells: ['pinnate', 'bushy'], n: [17, 6], size: [[1.25, 1.85], [2.0, 2.7]], core: [0.36, 0.58], deep: 0.6, lo: true, belly: 0.7, sway: swayUp(4.5, 0.03) });
  return b.geometry(true);
}
/** West Indian tree fern (Cyathea arborea): a slender rough trunk with old leaf scars, a spreading crown of finely divided fronds. */
function treefernGeo(lod) {
  const b = new S.Builder(809), rng = b.rng, tc = new THREE.Color(), trunkC = col('#806a52'), scar = col('#ac9470');   // (a mat of brown root fibres, ringed by the pale scars of old fronds; darker, it was a black post in the shade of its own crown)
  const H = 4.6, q = lod ? 2 : 4, pts = []; for (let i = 0; i <= q; i++) pts.push(new V3(Math.sin(i / q * 4.5) * 0.08, -0.2 + (H + 0.2) * i / q, Math.cos(i / q * 3.5) * 0.05));
  b.add(S.tubeGeo(pts, lod ? [0.2, 0.13, 0.15] : [0.21, 0.15, 0.13, 0.13, 0.16], lod ? 4 : 6, false), null, (v) => ((Math.floor(v.y * 4) & 1) ? scar : trunkC), { sway: swayUp(1, 0.015) });
  // the crown is an umbrella: fronds rise, arch over and hang, the older ones (every other one) lower and drooping below the crown's foot
  const top = pts[q], g0 = col('#3f7a3c'), g1 = col('#93c86a'), nf = lod ? 8 : 13, J = lod ? 3 : 5;
  for (let k = 0; k < nf; k++) {
    const old = k & 1, a = k / nf * TAU + rng() * 0.3, L = 2.35 + rng() * 0.5, dx = Math.sin(a), dz = Math.cos(a), cen = [], sd = [], hw = [], rise = old ? 0.62 : 1.05, fall = old ? 1.18 : 1.2;
    for (let j = 0; j <= J; j++) { const s = j / J; cen.push(new V3(top.x + dx * L * s, top.y + 0.1 + L * (rise * s - fall * s * s), top.z + dz * L * s)); sd.push(new V3(dz, 0, -dx)); hw.push(0.66 * Math.sin(Math.PI * (0.15 + 0.85 * s)) + 0.08); }
    frond(b, { cen, side: sd, hw, cell: 'fern3', col: (v, s) => lerpC(g0, g1, (old ? 0.05 : 0.25) + s * 0.6, tc), sway: (v) => 0.08 + v.distanceTo(top) * 0.09 });
  }
  if (!lod) for (let k = 0; k < 2; k++) {   // young fronds still uncurling at the top (croziers)
    const a = rng() * TAU, cen = [], sd = [], hw = [];
    for (let j = 0; j <= 3; j++) { const s = j / 3; cen.push(new V3(top.x + Math.sin(a) * 0.4 * s, top.y + 0.2 + 1.0 * s, top.z + Math.cos(a) * 0.4 * s)); sd.push(new V3(Math.cos(a), 0, -Math.sin(a))); hw.push(0.18 * (1 - s * 0.6)); }
    frond(b, { cen, side: sd, hw, cell: 'fern3', col: () => g1, sway: () => 0.1 });
  }
  return b.geometry(true);
}
/** Caribbean heliconia (Heliconia caribaea): a clump of upright stalks with long paddle leaves, and upright heads of red bracts edged yellow. */
function heliconiaGeo(lod) {
  const b = new S.Builder(810), rng = b.rng, tc = new THREE.Color(), stalk = col('#4f7a3a'), g0 = col('#3d7a3a'), g1 = col('#8cc46a');
  for (let k = 0; k < 7; k++) {
    const a = k / 7 * TAU + rng() * 0.5, d = 0.15 + rng() * 0.45, x = Math.sin(a) * d, z = Math.cos(a) * d, h = 0.8 + rng() * 0.7;
    if (!lod) b.add(S.tubeGeo([new V3(x, -0.05, z), new V3(x * 1.3, h, z * 1.3)], [0.045, 0.03], 3, false), null, stalk, { sway: (v) => Math.max(0, v.y) * 0.02 });
    // the long leaf at the top of the stalk, and a lower one half way down it (far: one leaf from near the ground up)
    for (const low of lod ? [0] : [0, 1]) {
      const la = a + (rng() - 0.5) * 0.8 + low * 2.4, dx = Math.sin(la), dz = Math.cos(la), L = (low ? 1.05 : 1.35) + rng() * 0.45, y0 = lod ? 0.15 : low ? h * 0.35 : h * 0.9, H = lod ? h + L * 0.5 : L * (low ? 0.75 : 0.85), J = 3, cen = [], sd = [], hw = [];
      for (let j = 0; j <= J; j++) { const s = j / J; cen.push(new V3(x * 1.3 + dx * L * 0.6 * s * (lod ? s : 1), y0 + (lod ? H * (1.25 * s - 0.25 * s * s) : H * s - L * 0.4 * s * s), z * 1.3 + dz * L * 0.6 * s * (lod ? s : 1))); sd.push(new V3(dz, 0, -dx)); hw.push(0.27 * Math.sin(Math.PI * (0.1 + 0.86 * s)) + 0.03); }
      frond(b, { cen, side: sd, hw, cell: 'paddle', col: (v, s) => lerpC(g0, g1, (low ? 0 : 0.2) + s * 0.6, tc), sway: (v) => Math.max(0, v.y - 0.8) * 0.06 });
    }
  }
  for (let k = 0; k < 2; k++) {   // the flower heads: boat-shaped bracts alternating up an upright, zigzag stalk
    const a = k * 3 + 1, d = 0.3, x = Math.sin(a) * d, z = Math.cos(a) * d, y0 = 1.25 + k * 0.3;
    if (lod) { b.add(OCT, S.mat(x, y0 + 0.2, z, 0, a, 0, 0.1, 0.28, 0.06), col('#d4302a'), { sway: () => 0.03 }); continue; }
    b.add(S.tubeGeo([new V3(x, 0, z), new V3(x, y0 + 0.5, z)], [0.03, 0.02], 3, false), null, stalk, { sway: (v) => Math.max(0, v.y) * 0.02 });
    for (let j = 0; j < 5; j++) {   // a red bract, the lower ones with a yellow lip
      const y = y0 + j * 0.1, sd = j & 1 ? 1 : -1;
      b.add(OCT, S.mat(x + sd * 0.07, y, z, 0, a, sd * 0.9, 0.04, 0.13, 0.07), (v) => (v.y > y + 0.045 ? col('#f0c030') : col('#d4302a')), { sway: () => y * 0.02 });
    }
  }
  return b.geometry(true);
}
/** Bay rum tree (Pimenta racemosa): a smooth pale trunk, a dense upright crown of dark glossy leaves, small pale flower clusters. */
function bayrumGeo(lod) {
  const b = new S.Builder(811), rng = b.rng, bark = col('#a48a6e'), barkL = col('#c8b49a'), tc = new THREE.Color();
  b.add(S.tubeGeo([new V3(0, -0.3, 0), new V3(0.08, 2.0, 0), new V3(-0.05, 4.4, 0.06)], [0.22, 0.16, 0.1], lod ? 3 : 6, false), null, (v) => lerpC(bark, barkL, 0.5 + 0.5 * Math.sin(v.y * 3.1), tc));
  // one dense egg of leaves, a little ragged: three masses round its foot, one in the middle, one to top it
  const M = [[0.1, 5.3, 0, 1.75, 1.5], [-0.1, 6.7, 0.1, 1.45, 1.5]];
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + rng() * 0.7, r = 1.25 + rng() * 0.2; M.push([Math.sin(a) * 0.85, 3.7 + rng() * 0.7, Math.cos(a) * 0.85, r, r * 0.85]); }
  crownOf(b, lod, M, { g: col('#2b5530'), hi: col('#78a85a'), cells: ['glossy'], n: [15, 4], size: [[0.8, 1.2], [1.2, 1.7]], sway: swayUp(3, 0.025), lo: true });
  if (!lod) for (let k = 0; k < 7; k++) { const a = rng() * TAU, y = 4.6 + rng() * 3; const d = 1.75 - Math.max(0, y - 5.2) * 0.42; b.add(OCT, S.mat(Math.sin(a) * d, y, Math.cos(a) * d, 0, 0, 0, 0.1), col('#f3efd8'), { sway: () => 0.06 }); }
  return b.geometry(true);
}
/** A rain forest canopy tree (Emberpeak's wet slopes): a tall pale trunk on buttress roots and a broad crown of leaf masses. */
function canopyGeo(lod) {
  const b = new S.Builder(812), rng = b.rng, bark = col('#8c8578'), barkL = col('#b8b0a0'), tc = new THREE.Color(), M = [[0, 15.3, 0, 3.3, 1.9]];
  b.add(S.tubeGeo([new V3(0, -0.4, 0), new V3(0.1, 4, 0.05), new V3(0.05, 11.5, 0)], [0.6, 0.42, 0.28], lod ? 4 : 7, false), null, (v) => lerpC(bark, barkL, v.y / 14, tc));
  if (!lod) for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.3, dx = Math.sin(a), dz = Math.cos(a); b.add(S.tubeGeo([new V3(dx * 1.6, -0.3, dz * 1.6), new V3(dx * 0.6, 0.8, dz * 0.6), new V3(dx * 0.2, 2.4, dz * 0.2)], [0.16, 0.2, 0.12], 3, false), null, bark); }   // buttresses
  for (let k = 0; k < 5; k++) {   // a broad umbrella: five shelves of leaves on spreading limbs round a domed top, at uneven heights
    const a = k / 5 * TAU + rng() * 0.5, L = 3.0 + rng() * 0.9, x = Math.sin(a) * L, z = Math.cos(a) * L, y = 12.3 + rng() * 1.6, r = 2.35 + rng() * 0.5;
    if (!lod) b.add(S.tubeGeo([new V3(0, 9.8, 0), new V3(x * 0.55, 11.4, z * 0.55), new V3(x, y, z)], [0.24, 0.15, 0.07], 4, false), null, bark);
    M.push([x, y, z, r * 1.2, r * 0.66]);
  }
  crownOf(b, lod, M, { g: col('#2f6236'), hi: col('#86ba5e'), cells: ['twig', 'glossy'], n: [16, 4], size: [[1.5, 2.3], [2.4, 3.3]], sway: swayUp(10, 0.012), lo: true });
  return b.geometry(true);
}
/** Bracken (Pteridium caudatum, the lacy bracken of the Caribbean hills): a waist-high stand some four metres across, many stems out of one
 *  creeping root, green below and going rusty at the tips. Few triangles for the ground it covers: it is what fills a bank or a fold of the down. */
function brackenGeo() {
  const b = new S.Builder(817), rng = b.rng, tc = new THREE.Color(), g0 = col('#4a7434'), g1 = col('#93a94e'), rust = col('#a39048');
  for (let k = 0; k < 11; k++) {
    const a = k * 2.4 + rng() * 0.5, d = 0.25 + Math.sqrt(k / 11) * 1.35, x = Math.sin(a) * d, z = Math.cos(a) * d, la = a + (rng() - 0.5) * 1.6, dx = Math.sin(la), dz = Math.cos(la), L = 1.15 + rng() * 0.45, old = rng() * 0.45, cen = [], sd = [], hw = [];
    for (let j = 0; j <= 2; j++) { const s = j / 2; cen.push(new V3(x + dx * L * 0.8 * s, -0.2 + L * (1.35 * s - 0.62 * s * s), z + dz * L * 0.8 * s)); sd.push(new V3(dz, 0.12 * (k & 1 ? 1 : -1), -dx).normalize()); hw.push([0.3, 0.52, 0.16][j]); }
    frond(b, { cen, side: sd, hw, cell: 'frond2', col: (v, s) => lerpC(g0, g1, s, tc).lerp(rust, old * s), sway: (v) => Math.max(0, v.y) * 0.06 });
  }
  return b.geometry(true);
}
/** Dry coastal scrub (the windward limestone and the downs): a dense small-leaved grey-green bush with a few small yellow flowers. */
function dryscrubGeo(lod) {
  const b = new S.Builder(813), rng = b.rng, M = [[0, 0.72, 0, 0.85, 0.72]];
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + rng() * 0.9, r = 0.52 + rng() * 0.24; M.push([Math.sin(a) * 0.62, r * 0.72, Math.cos(a) * 0.62, r * 1.2, r * 0.9]); }   // a mound, branched from the ground
  crownOf(b, lod, M, { g: col('#516d3d'), hi: col('#aec580'), cells: ['bushy'], n: [13, 5], size: [[0.6, 0.96], [0.9, 1.3]], belly: 0.85, sway: (v) => Math.max(0, v.y) * 0.02, lo: true });
  if (!lod) for (let k = 0; k < 4; k++) { const a = rng() * TAU, d = 0.2 + rng() * 0.6; b.add(OCT, S.mat(Math.sin(a) * d, 1.42 - d * d * 0.7, Math.cos(a) * d, 0, 0, 0, 0.055), col('#f2d23a'), { sway: () => 0.02 }); }
  return b.geometry(true);
}
/** Buttonwood (Conocarpus erectus): the salt-wind tree of the cays and the downs, a twisted grey trunk leaning down wind, flat-topped
 *  crowns of grey-green leaves (the silver form, sericeus, on the most exposed ground), button seed heads. Leans toward +x like windtree. */
function buttonwoodGeo(lod) {
  const b = new S.Builder(814), rng = b.rng, bark = col('#6f6658'), barkL = col('#9a907e'), tc = new THREE.Color();
  b.add(S.tubeGeo([new V3(0, -0.25, 0), new V3(0.35, 0.9, 0.05), new V3(1.0, 1.8, -0.05), new V3(1.8, 2.5, 0.05)], [0.22, 0.17, 0.12, 0.07], lod ? 3 : 6, false), null, (v) => lerpC(bark, barkL, v.y / 3, tc));
  if (!lod) b.add(S.tubeGeo([new V3(0.4, 1.0, 0), new V3(0.1, 1.9, 0.6), new V3(0.6, 2.4, 1.0)], [0.09, 0.06, 0.03], 4, false), null, bark, { sway: swayUp(1.5, 0.01) });
  // one wind-combed roof rising down wind, close over the trunk on the weather side, its shelves run together
  crownOf(b, lod, [[1.9, 2.95, 0.05, 1.7, 0.75, 1.45], [0.7, 2.45, -0.65, 1.2, 0.55, 1.05], [0.6, 2.3, 0.95, 1.15, 0.52, 1.0], [2.9, 2.65, 0.5, 1.1, 0.5, 1.0]],
    { g: col('#56704a'), hi: col('#b6c89a'), cells: ['bushy', 'glossy'], n: [15, 5], size: [[0.65, 1.0], [1.1, 1.6]], belly: 0.85, sway: swayUp(1.6, 0.03), lo: true });
  if (!lod) for (let k = 0; k < 4; k++) { const a = rng() * TAU, d = 0.5 + rng() * 0.8; b.add(OCT, S.mat(1.5 + Math.sin(a) * d, 3.2 + rng() * 0.3, Math.cos(a) * d, 0, 0, 0, 0.06), col('#6a4a34'), { sway: () => 0.04 }); }
  return b.geometry(true);
}
/** Turk's cap cactus (Melocactus intortus): a squat ribbed green barrel on bare rock, crowned with a woolly red cap. */
function turkscapGeo(lod) {
  const b = new S.Builder(815), ribs = lod ? 6 : 11, cols = ribs * 2, body = new THREE.SphereGeometry(1, cols, lod ? 4 : 5, 0, TAU, 0, Math.PI * 0.66);
  const p = body.attributes.position, rad = (y) => 0.31 * Math.sqrt(Math.max(0, 1 - y * y)) ** 0.85, wave = (a) => 0.5 + 0.5 * Math.cos(a * ribs), Y = (y) => y * 0.33 + 0.1;
  for (let i = 0; i < p.count; i++) {   // deep pleats: every other column of the sphere drawn in
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), r = rad(y) * (0.8 + 0.26 * wave(a)); p.setXYZ(i, Math.sin(a) * r, Y(y), Math.cos(a) * r);
  }
  const g0 = col('#3f6440'), g1 = col('#8fae78'), sp = col('#e6dcc0'), spD = col('#b98f6a'), tc = new THREE.Color();
  b.add(body, null, (v) => lerpC(g0, g1, 0.15 + 0.55 * wave(Math.atan2(v.x, v.z)) + 0.3 * v.y / 0.42, tc));
  if (!lod) for (let k = 0; k < ribs; k++) for (let j = 0; j < 2 + (k % 2); j++) {   // the spines: a small pale star on the crest of each rib, two or three to a rib
    const a = k / ribs * TAU, y = 0.7 - j * 0.4, r = rad(y) * 1.07, o = new V3(Math.sin(a), 0.25 + y * 0.7, Math.cos(a)).normalize(), t = new V3(Math.cos(a), 0, -Math.sin(a)), c = new V3(Math.sin(a) * r, Y(y), Math.cos(a) * r), up = new V3().crossVectors(o, t), P = (u, v, w) => c.clone().addScaledVector(t, u).addScaledVector(up, v).addScaledVector(o, w);
    const s = 0.05, V = [P(-s, 0.012, 0.03), P(0.006, -0.008, 0), P(s, 0.014, 0.03), P(-0.008, -s, 0.02), P(0.008, -0.004, 0), P(0.005, s, 0.045)], g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(V.flatMap((v) => [v.x, v.y, v.z]), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(V.flatMap(() => [o.x, o.y, o.z]), 3)); b.add(g, null, j & 1 ? sp : spD);
  }
  const wool = col('#d9cdb2'), red = col('#b8564a'), redD = col('#8f3a36');   // the cephalium: a rounded cap of pale wool with red bristles over it, narrower than the plant (it was a plain red cylinder, a hat)
  const cap = new THREE.SphereGeometry(1, lod ? 6 : 8, lod ? 2 : 3, 0, TAU, 0, Math.PI * 0.5), q = cap.attributes.position;
  for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), k = 0.108 * (1 + (lod ? 0 : 0.07 * Math.cos(Math.atan2(x, z) * 4))); q.setXYZ(i, x * k, y * 0.13 + 0.385, z * k); }
  b.add(cap, null, (v) => { const h = (v.y - 0.385) / 0.13; return h < 0.2 ? wool : lerpC(redD, red, ((Math.round(Math.atan2(v.x, v.z) / TAU * 8) + 8) & 1) * 0.6 + h * 0.4, tc); });
  return b.geometry();
}
/** A coconut sprouting where it fell: the brown nut half sunk in the sand, three to five young fronds standing up out of it. */
function sproutGeo(lod) {
  const b = new S.Builder(816), rng = b.rng, tc = new THREE.Color(), g0 = col('#4f8a3e'), g1 = col('#a6cf6a');
  b.add(OCT, S.mat(0, 0.06, 0, 0.3, 0.5, 0.2, 0.16, 0.13, 0.2), col('#7a5634'));
  const n = lod ? 3 : 5;
  for (let k = 0; k < n; k++) {
    const a = k / n * TAU + rng() * 0.5, L = 0.7 + rng() * 0.5, dx = Math.sin(a), dz = Math.cos(a), cen = [], sd = [], hw = [];
    for (let j = 0; j <= 3; j++) { const s = j / 3; cen.push(new V3(dx * L * 0.45 * s * s, 0.12 + L * s, dz * L * 0.45 * s * s)); sd.push(new V3(dz, 0, -dx)); hw.push(0.09 + 0.07 * Math.sin(Math.PI * s)); }
    frond(b, { cen, side: sd, hw, cell: 'frond', col: (v, s) => lerpC(g0, g1, 0.2 + s * 0.7, tc), sway: (v) => Math.max(0, v.y - 0.1) * 0.08 });
  }
  return b.geometry(true);
}
/** The warning post at a manchineel: a timber post, a board painted red with a white band. Merged into the island's props (no draw call). */
export function warningPost(b, x, y, z, ry) {
  S.box(b, x, y + 0.75, z, 0.1, 1.6, 0.1, col('#7a5a3e'), ry);
  S.box(b, x, y + 1.42, z, 0.62, 0.36, 0.05, col('#c0302a'), ry);
  S.box(b, x, y + 1.42, z, 0.64, 0.08, 0.055, col('#f4efe4'), ry);
}

// key: [make, material, casts a shadow, far look-alike, kind, farD (m: not drawn past this from the focus; small plants only)]
export const PLANTS = {
  seagrape: [() => seagrapeGeo(false), 'leaf', true, () => seagrapeGeo(true), 'bush'],
  manchineel: [() => manchineelGeo(false), 'leaf', true, () => manchineelGeo(true), 'tree'],
  blackmangrove: [() => blackMangroveGeo(false), 'leaf', true, () => blackMangroveGeo(true), 'tree'],
  pneumato: [pneumatoGeo, 'solid', false, null, 'cover'],
  glory: [() => gloryGeo(false), 'leaf', false, () => gloryGeo(true), 'cover', 350],
  purslane: [purslaneGeo, 'leaf', false, null, 'cover'],
  naupaka: [() => naupakaGeo(false), 'leaf', true, () => naupakaGeo(true), 'bush', 500],
  gumbo: [() => gumboGeo(false), 'leaf', true, () => gumboGeo(true), 'tree'],
  treefern: [() => treefernGeo(false), 'leaf', true, () => treefernGeo(true), 'tree'],
  heliconia: [() => heliconiaGeo(false), 'leaf', true, () => heliconiaGeo(true), 'bush', 450],
  bayrum: [() => bayrumGeo(false), 'leaf', true, () => bayrumGeo(true), 'tree'],
  canopy: [() => canopyGeo(false), 'leaf', true, () => canopyGeo(true), 'tree'],
  dryscrub: [() => dryscrubGeo(false), 'leaf', true, () => dryscrubGeo(true), 'bush', 450],
  bracken: [brackenGeo, 'leaf', false, null, 'cover'],
  buttonwood: [() => buttonwoodGeo(false), 'leaf', true, () => buttonwoodGeo(true), 'tree'],
  turkscap: [() => turkscapGeo(false), 'solid', false, () => turkscapGeo(true), 'bush', 450],
  sprout: [() => sproutGeo(false), 'leaf', false, () => sproutGeo(true), 'cover', 300],
};
for (const [k, [make, m, cast, lod, kind, farD]] of Object.entries(PLANTS)) S.addProp(k, make, m, cast, lod, kind, farD);
for (const k of ['bracken', 'glory']) S.setKind(k, 'cover', { tiltK: 0.7 });   // low plants spread along the ground they grow on
// ground cover round the trunks of the forest trees (shore.js scatterLand adds it where a tree is placed)
Object.assign(UNDER, {
  canopy: { key: 'fern', n: [1, 3], r: [2.0, 5.0], minH: 2 }, bayrum: { key: 'fern', n: [0, 2], r: [1.5, 3.5], minH: 2 },
  gumbo: { key: 'grass', n: [1, 3], r: [1.5, 4.0], minH: 1 },
});

// ───────────────────────── where they grow ─────────────────────────
const slope = (H, x, z) => S.slopeAt(H, x, z);
/** Tests per layer: (K, x, z, h, ctx) -> true where the plant belongs. ctx: { H, kind } */
const WHERE = {
  any: () => true,
  // behind the beach: the first rise above the sand, a few metres in from the water
  beachBack: (K, x, z, h, c) => c.nearWater(x, z, 26) && !c.nearWater(x, z, 5),
  sand: (K, x, z, h, c) => c.nearWater(x, z, 16) && !c.nearWater(x, z, 3) && slope(c.H, x, z) < 0.25,
  seaward: (K, x, z, h, c) => c.nearWater(x, z, 12) && c.outward(x, z) > 0.2,
  manchineel: (K, x, z, h, c) => c.nearWater(x, z, 16) && !c.nearWater(x, z, 5),
  behindRed: (K, x, z, h, c) => !c.nearWater(x, z, 6) && c.nearWater(x, z, 45),
  nearBlack: (K, x, z, h, c) => c.black.some((p) => Math.abs(p.x - x) < 5 && Math.abs(p.z - z) < 5),
  // Emberpeak: the forest below the treeline (the ash and scoria above are bare), tree ferns where it is damp (higher, in the gullies),
  // heliconia in the openings (where the canopy patch field is low)
  forest: (K, x, z, h, c) => h < c.treeline(x, z) && slope(c.H, x, z) < 0.6,
  damp: (K, x, z, h, c) => h < c.treeline(x, z) + 6 && (h > 30 || c.gully(x, z) > 0.15),
  opening: (K, x, z, h, c) => h < c.treeline(x, z) && fbm(x / 60 + 3.1, z / 60 - 7.7, 2) < 0.05,
  hollow: (K, x, z, h, c) => c.gully(x, z) > 0.05 && !c.nearWater(x, z, 12),
  // Phase 14 (I-02, I-03, I-19)
  inland: (K, x, z, h, c) => !c.nearWater(x, z, 18),
  lee: (K, x, z, h, c) => c.windward(x, z) < 0.55 && h < c.treeline(x, z),   // Shearwater: the forest is on the lee and in the valleys
  windward: (K, x, z, h, c) => c.windward(x, z) > 0.45,
  summit: (K, x, z, h, c, L) => !!c.summit && Math.hypot(x - c.summit.x, z - c.summit.z) < (L.r || 20),
  scoured: (K, x, z) => !K.shape?.scour || K.shape.scour(x, z) > 0.45,   // Longfjord's plateau: on the crests the wind keeps bare
  rim: (K, x, z, h, c) => { const d = Math.hypot(x - K.I.x, z - K.I.z); return d > 50 && d < 90 && c.gully(x, z) < 0.12; },   // Emberpeak: the outer lip of the crater (CRATER 46 m)
};
/**
 * Where a layer with `pick` draws its candidate points (instead of anywhere in the island's box): (K, rng, ctx, L) -> [x, z] or null.
 * For islands far larger than their walkable ground (Longfjord, Ringwater's rim): the points are drawn only where the plants belong.
 */
const PICK = {
  // a point on one of Ringwater's motu, the motu chosen by its size times the layer's weight for it (L.motu: { id: weight })
  motu: (K, rng, c, L) => {
    const M = K.anchors.motu; if (!M || !M.length) return null;
    const wt = M.map((m) => m.len * m.w * (L.motu ? L.motu[m.id] ?? 1 : 1)), sum = wt.reduce((a, b) => a + b, 0);
    let q = rng() * sum, m = M[0]; for (let i = 0; i < M.length; i++) { q -= wt[i]; if (q <= 0) { m = M[i]; break; } }
    const u = (rng() * 2 - 1) * m.len, v = (rng() * 2 - 1) * m.w * 1.6, ax = Math.cos(m.th), az = -Math.sin(m.th), rx = Math.sin(m.th), rz = Math.cos(m.th);
    return [m.x + ax * u + rx * v, m.z + az * u + rz * v];
  },
  // beside a fallen coconut (shore.js and the atoll's own litter put them under the palms): where a seedling comes up
  coconut: (K, rng) => {
    const l = K.sc.items.get('coconut'); if (!l || !l.length) return null;
    const i = ((rng() * l.length / 13) | 0) * 13, a = rng() * TAU, d = 0.4 + rng() * 1.6;
    return [l[i] + Math.sin(a) * d, l[i + 2] + Math.cos(a) * d];
  },
  // Longfjord (the fjordland shape's plan, K.shape.plan): the fjord's lower slopes, thicker toward the milder mouth
  fjordShore: (K, rng) => { const G = K.shape.plan; if (!G?.shore) return null; const p = G.shore(mix(G.len - 250, -150, Math.sqrt(rng())), rng() < 0.5 ? -1 : 1, 3 + Math.pow(rng(), 1.6) * 150); return [p.x, p.z]; },
  // the slopes above them, up to the snow
  fjordSlope: (K, rng) => { const G = K.shape.plan; if (!G?.shore) return null; const p = G.shore(mix(G.len - 150, -150, Math.sqrt(rng())), rng() < 0.5 ? -1 : 1, 15 + rng() * 320); return [p.x, p.z]; },
  // the wet flats just behind the waterline
  shoreFlat: (K, rng) => { const G = K.shape.plan; if (!G?.shore) return null; const p = G.shore(mix(G.len - 300, -150, rng()), rng() < 0.5 ? -1 : 1, 2 + rng() * 45); return [p.x, p.z]; },
  // round Ravenhithe's shelf (K.anchors.town): the slopes behind it and its two ends (the town's own ground is K.floraClear's)
  townBelt: (K, rng) => {
    const G = K.shape.plan, T = K.anchors.town; if (!G?.shore || !T) return null;
    const p = G.shore(G.tS + (rng() - 0.5) * (T.len + 500), T.side, rng() * (T.depth + 200)); return [p.x, p.z];
  },
  // the plateau, from the rim to 1.6 km back from it (the walls are climbable; the ice field beyond is not the walker's)
  plateau: (K, rng) => {
    const G = K.shape.plan; if (!G?.shore) return null;
    const s = rng() * G.len, side = rng() < 0.5 ? -1 : 1, c = G.tops(s, side) / G.kWall(s, side) + 100 + rng() * 1500, p = G.shore(s, side, c);
    return [p.x, p.z];
  },
  // where the wall rounds over onto the plateau: the rim a walker who has climbed it stands on
  rim: (K, rng) => {
    const G = K.shape.plan; if (!G?.shore) return null;
    const s = rng() * G.len, side = rng() < 0.5 ? -1 : 1, c = G.tops(s, side) / G.kWall(s, side) * (0.8 + rng() * 1.1), p = G.shore(s, side, c);
    return [p.x, p.z];
  },
};

/** Points along the island's waterline (K.lines) in a coarse grid, for 'how near the water' tests. */
function waterIndex(K) {
  const C = 8, cells = new Map(), key = (i, j) => i * 65536 + j;
  for (const L of K.lines) for (let i = 0; i + 1 < L.pts.length; i += 2) {   // pts: x0, z0, x1, z1, ...
    const x = L.pts[i], z = L.pts[i + 1];
    const k = key(Math.floor(x / C), Math.floor(z / C)); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(x, z);
  }
  return (x, z, r) => {
    const i0 = Math.floor((x - r) / C), i1 = Math.floor((x + r) / C), j0 = Math.floor((z - r) / C), j1 = Math.floor((z + r) / C), r2 = r * r;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = cells.get(key(i, j)); if (l) for (let q = 0; q < l.length; q += 2) if ((l[q] - x) ** 2 + (l[q + 1] - z) ** 2 < r2) return true; }
    return false;
  };
}
/** The island's colliders so far as rows of plain numbers (rounds: x, z, r; boxes: x, z, the turn's cosine and sine, half sizes): thousands of plants ask
 *  for every one of them, and a record's numbers, read from records of many shapes, are a garbage object each. A list only grows, or loses some and
 *  closes up: then the last one is not where it was, and it is read anew. */
const ROUNDS = new WeakMap(), BOXES = new WeakMap();
const roundRow = (A, i, o) => { A[i] = o.x; A[i + 1] = o.z; A[i + 2] = o.r || 0; }, boxRow = (A, i, b) => { A[i] = b.x; A[i + 1] = b.z; A[i + 2] = Math.cos(b.rot || 0); A[i + 3] = Math.sin(b.rot || 0); A[i + 4] = b.hw; A[i + 5] = b.hd; };
function tableOf(M, K, O, w, put) {
  let T = M.get(K); if (!T) M.set(K, T = { of: null, last: null, m: 0, n: 0, a: new Float64Array(64 * w) });
  if (T.of !== O || T.m > O.length || (T.m > 0 && O[T.m - 1] !== T.last)) { T.of = O; T.m = 0; }
  if (T.m < O.length) {
    if (T.a.length < O.length * w) { const b = new Float64Array(O.length * 2 * w); b.set(T.a); T.a = b; }
    for (let i = T.m; i < O.length; i++) put(T.a, i * w, O[i]); T.m = O.length; T.last = O[T.m - 1];
  }
  T.n = T.m * w; return T;
}
/** Is (x, z) clear of the island's colliders, walks, docks and (Driftwood Key) the building plots? r: the plant's own radius. */
export function clearOf(K, x, z, r) {
  { const T = tableOf(ROUNDS, K, K.obstacles, 3, roundRow), A = T.a; for (let i = 0; i < T.n; i += 3) { const rr = A[i + 2] + r + 0.4, dx = A[i] - x, dz = A[i + 1] - z; if (Math.abs(dx) < rr && Math.abs(dz) < rr && dx ** 2 + dz ** 2 < rr * rr) return false; } }
  for (const o of K.ctx?.obstacles || []) { const rr = (o.r || 0) + r + 0.4; if ((o.x - x) ** 2 + (o.z - z) ** 2 < rr * rr) return false; }   // Driftwood Key: world.js's own palms, boulders, hut
  { const T = tableOf(BOXES, K, K.boxes, 6, boxRow), A = T.a; for (let i = 0; i < T.n; i += 6) { const dx = x - A[i], dz = z - A[i + 1], c = A[i + 2], s = A[i + 3], lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) < A[i + 4] + r + 0.5 && Math.abs(lz) < A[i + 5] + r + 0.5) return false; } }
  for (const w of K.walk) if (x > w.x0 - r - 1 && x < w.x1 + r + 1 && z > w.z0 - r - 1 && z < w.z1 + r + 1) return false;
  for (const d of K.docks) if (Math.hypot(d.x - x, d.z - z) < 14 + r) return false;
  if (K.I.kind === 'home') for (const [px, pz, pr] of HOME_CLEAR) if (Math.hypot(px - x, pz - z) < pr + r) return false;
  return true;
}

/** Swap the island's own cool-climate plant keys for Caribbean ones (the placement stays the island's). */
function swapKeys(K) {
  const sw = { ...SWAP['*'], ...(SWAP[K.I.id] || {}) }, items = K.sc.items;
  for (const [from, to] of Object.entries(sw)) {
    const l = items.get(from); if (!l) continue;
    items.delete(from);
    for (let i = 0; i < l.length; i += 13) {
      const key = typeof to === 'function' ? to(K.H(l[i], l[i + 2]) ?? 0) : to;
      let dst = items.get(key); if (!dst) items.set(key, dst = []);
      for (let k = 0; k < 13; k++) dst.push(l[i + k]);
    }
  }
}

/** The finishing hook: trails first (they clear their corridor), then the plant layers. */
function* dress(K) {
  const id = K.I.id, H = K.H, rng = mulberry((K.I.seed || 1) * 4241 + 77);   // its own sequence: the island's own rng is left alone
  swapKeys(K);
  const trails = yield* planIslandTrails(K);
  const lots = yield* landDress(K, trails);   // fields, walls, sheds and gardens (farmland.js); the plant layers keep off them
  const layers = LAYERS[id] || [];
  if (!layers.length) return;
  const nearWater = waterIndex(K), ext = K.I.r * 1.15, box = { x0: K.I.x - ext, x1: K.I.x + ext, z0: K.I.z - ext, z1: K.I.z + ext };
  const PL = K.shape?.plan, A = K.anchors || {};
  const ctx = {
    H, nearWater, black: [],
    outward: (x, z) => { const e = 2, gx = (H(x + e, z) - H(x - e, z)) / (2 * e), gz = (H(x, z + e) - H(x, z - e)) / (2 * e), dx = x - K.I.x, dz = z - K.I.z, d = Math.hypot(dx, dz) || 1; return clamp(-(gx * dx + gz * dz) / d * 3, 0, 1); },
    // the treeline: Emberpeak's ash cone is bare above about 52 to 74 m; a high island with no ash (Shearwater) is forest to the top
    treeline: K.I.kind === 'highisle' ? () => Infinity : (x, z) => 52 + 22 * fbm(x / 90 + 1.3, z / 90 - 2.1, 2),
    gully: (x, z) => { const e = 6, h = H(x, z); return ((H(x + e, z) + H(x - e, z) + H(x, z + e) + H(x, z - e)) / 4 - h) / e; },   // > 0 in a hollow
    windward: (x, z) => (PL?.windward ? PL.windward(Math.atan2(x - K.I.x, z - K.I.z)) : 0.5),
    summit: null,
  };
  if (layers.some((L) => L.where === 'summit')) ctx.summit = A.summit || topOf(K);
  // kept clear: the island's own keep-out (K.floraClear: a town, a village, a trail of its own, story sites), its spring, colony and seal ledges
  const keepOut = [];
  if (A.spring) keepOut.push([A.spring.x, A.spring.z, (A.spring.r || 2) + 7]);
  if (A.colony && K.I.kind !== 'skerries') keepOut.push([A.colony.x, A.colony.z, A.colony.r || 30]);
  for (const L of A.sealLedges || []) keepOut.push([L.x, L.z, (L.r || 6) + 3]);
  for (const s of A.seals || []) keepOut.push([s.x, s.z, 5]);
  const own = K.floraClear, shp = K.shape;
  // the Lantern Cays' bar that dries at low water (cays.js shape barE, islandsC): the sea covers it at high water, so nothing grows on it
  const onBar = shp && shp.barE && shp.local ? (x, z, r) => { const L = shp.local(x, z); return shp.barE(L.u, L.v) < 4 + r && K.H(x, z) < 0.7; } : null;
  const keepClear = (x, z, r) => clearOf(K, x, z, r) && trailClear(trails, x, z, r + 0.6) && !(own && own(x, z, r)) && !(lots && lots(x, z, r)) && !(onBar && onBar(x, z, r)) && !keepOut.some(([px, pz, pr]) => (px - x) ** 2 + (pz - z) ** 2 < (pr + r) ** 2);
  const bare = (x, z) => trailClear(trails, x, z, 0.4) && !(own && own(x, z, 0.3)) && !(lots && lots(x, z, 0.3));   // where a tree's own undergrowth may fall
  const lean = windRy(K.I);
  K.floraFrom = new Map([...K.sc.items].map(([k, l]) => [k, l.length]));   // what the island placed itself (tests/flora/regions-node.mjs reads past it)
  for (const L of layers) {
    if (L.feature) { for (let i = 0; i < L.n; i++) yield* FEATURE[L.feature](K, rng, L, keepClear, ctx); yield 'flora-' + L.feature; continue; }
    const n = Math.round(L.n * FLORA_K), where = WHERE[L.where] || WHERE.any, f = S.footOf(L.key), placed = [];
    if (L.where === 'nearBlack') { yield* rootPatches(K, ctx.black, rng, keepClear); continue; }
    const test = (x, z, h) => {
      if (h < L.band[0] || h > L.band[1] || slope(H, x, z) > L.slope) return null;
      const s = L.size[0] + Math.pow(rng(), 1.5) * (L.size[1] - L.size[0]), r = Math.max(0.3, f.r * s);
      if (!where(K, x, z, h, ctx, L) || !keepClear(x, z, L.tree ? r : r * 0.6)) return null;
      if ((f.kind === 'cover' || f.kind === 'bush' || f.kind === 'flat') && rough(H, x, z, h, Math.max(r, 0.4)) > (f.kind === 'flat' ? 0.1 : 0.45 * (f.top - f.y0) * s)) return null;   // broken ground: a low plant would hang off it or sink into it
      if (L.tree) { K.obstacles.push({ x, z, r: L.tree * s }); }
      placed.push({ x, z, y: h, s });
      if (L.rock?.solid && s > 0.45) K.obstacles.push({ x, z, r: s * 0.75 });   // a boulder over knee height stops a walker
      if (L.rock) return { key: L.key, ry: rng() * TAU, s, sy: 0.55 + rng() * 0.45, sink: L.rock.sink, c: S.C(L.rock.cols[(rng() * L.rock.cols.length) | 0]).multiplyScalar(0.9 + rng() * 0.2) };
      return { key: L.key, ry: L.ry === 'lee' ? lean(rng) : rng() * TAU, s };
    };
    const opts = { clump: L.clump, clumpR: L.grove ? L.grove * 0.5 : undefined, bias: L.sea ? (x, z) => 0.35 + L.sea * 0.65 * seaward(K, x, z) : undefined, under: !!L.tree, underOk: (x, z) => bare(x, z) };
    if (L.pick) yield* scatterPick(K, rng, PICK[L.pick], L, n, Math.max(3000, n * 40), test, opts, ctx);
    else yield* S.scatterLand(K.sc, rng, L.close && ctx.summit ? { x0: ctx.summit.x - L.r, x1: ctx.summit.x + L.r, z0: ctx.summit.z - L.r, z1: ctx.summit.z + L.r } : box, n, Math.max(4000, n * 60), H, test, K.pace, opts);
    if (L.key === 'blackmangrove') ctx.black = placed;
    if (L.key === 'manchineel') manchineelPosts(K, placed, keepClear);
    yield 'flora-' + L.key;
  }
  if (WOODS[id]) { yield* woods(K, WOODS[id], layers, trails, ctx, keepClear, own); yield 'flora-woods'; }
}
/** The plants woods() may move, by what they are to a wood (not those that keep to one kind of ground: sea grape, tree ferns, the salt plants). */
const ROLE = {
  windtree: 'tree', buttonwood: 'tree', gumbo: 'tree', canopy: 'tree', bayrum: 'tree',
  dryscrub: 'bush', shrubA: 'bush', shrubB: 'bush', heliconia: 'bush',
  fern: 'cover', bracken: 'cover', tussock: 'cover', grass: 'cover', flowers: 'cover', undergrowthA: 'under', undergrowthB: 'under', dunegrass: 'cover',
};
/** Draw the island's loose plants together into woods, thickets, hedgerows and rough grass (WOODS). In place: every plant keeps its slot, its size and its tint. */
function* woods(K, W, layers, trails, ctx, keepClear, own) {
  const I = K.I, H = K.H, sc = K.sc, items = sc.items, rng = mulberry((I.seed || 1) * 9173 + 41), plan = LANDS.get(I.id) || {}, foot = (trails || []).filter((T) => T.footpath);
  const [low, shoreY, shoreD] = W.shore || [2.6, 7, 24], due = () => K.pace.due(), bald = (x, z, y) => W.treeline && y > ctx.treeline(x, z) - 3;   // above the forest (Emberpeak's ash)
  // 1. the ground, on a coarse grid: height, slope, how hollow; the score of each cell for a wood
  const G = 13, ext = I.r * 1.05, n = Math.ceil(2 * ext / G), x0 = I.x - ext, z0 = I.z - ext, h = new Float32Array(n * n), score = new Float32Array(n * n).fill(-9), at = (i, j) => h[clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)];
  for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) { const u = (i + 0.5) * G - ext, v = (j + 0.5) * G - ext; h[j * n + i] = u * u + v * v > ext * ext ? -40 : H(x0 + (i + 0.5) * G, z0 + (j + 0.5) * G) ?? -40; if ((i & 15) === 0 && due()) { yield 'flora'; K.pace.resume(); } } if (due()) { yield 'flora'; K.pace.resume(); } }
  const ring = (i, j, q) => { let a = 0; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) a += Math.max(-3, at(i + Math.round(u * q), j + Math.round(v * q))); return a / 8; };
  for (let j = 1; j < n - 1; j++) { for (let i = 1; i < n - 1; i++) {
    const y = at(i, j); if (y < W.band[0] || y > W.band[1]) continue;
    const sl = Math.hypot(at(i + 1, j) - at(i - 1, j), at(i, j + 1) - at(i, j - 1)) / (2 * G); if (sl > W.open) continue;
    const x = x0 + (i + 0.5) * G, z = z0 + (j + 0.5) * G; if (bald(x, z, y) || !keepClear(x, z, 2)) continue; if ((i & 15) === 0 && due()) { yield 'flora'; K.pace.resume(); }
    const hol = clamp((ring(i, j, 2) - y) / 4, -1, 1) * 0.6 + clamp((ring(i, j, 6) - y) / 12, -1, 1) * 0.7;
    score[j * n + i] = W.hollow * hol + W.patch * (N(x / W.scale + 3.7, z / W.scale - 8.1) + 0.45 * N(x / W.scale * 2.7, z / W.scale * 2.7 + 5)) + W.high * y / 30 - (ctx.nearWater(x, z, 26) ? 0.5 : 0);
  } if (due()) { yield 'flora'; K.pace.resume(); } }
  {   // judged against its own neighbourhood (about 100 m round), so every part of the island has its wood or its bank of scrub, not only the deepest valley
    const raw = score.slice(), sc0 = (i, j) => { const v = i < 0 || j < 0 || i >= n || j >= n ? -9 : raw[j * n + i]; return v > -9 ? v : null; };
    for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) { if (raw[j * n + i] <= -9) continue; let a = 0, m = 0; for (let k = 0; k < 16; k++) { const d = k & 1 ? 9 : 5, v = sc0(i + Math.round(Math.sin(k * 0.3927) * d), j + Math.round(Math.cos(k * 0.3927) * d)); if (v !== null) { a += v; m++; } } if (m > 3) score[j * n + i] -= W.local * a / m; } if (due()) { yield 'flora'; K.pace.resume(); } }
  }
  const rank = []; for (let q = 0; q < n * n; q++) if (score[q] > -9) rank.push(q); if (rank.length < 20) return; yield 'flora'; K.pace.resume(); rank.sort((a, b) => score[b] - score[a]);
  const place = new Float32Array(n * n).fill(9e9); rank.forEach((q, k) => { place[q] = k * G * G; });   // a cell's place: the square metres of better ground than it
  yield 'flora'; K.pace.resume();
  // 2. who may move: the plants out in the open, not those by the shore (their own belt) nor on ground the island keeps, set or planned
  const fixed = new Set((plan.props || []).map((q) => q.x.toFixed(2) + ',' + q.z.toFixed(2))), band = {}, near = (list, x, z, d) => list.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < d * d);
  for (const L of layers) if (L.key) { const b = band[L.key] ||= [0, 1e9]; if (L.where === 'summit' || L.where === 'rim' || L.pick) { b.keep = (b.keep || 0) + L.n * 13; continue; } b[0] = Math.max(b[0], L.band[0]); b[1] = Math.min(b[1], L.band[1]); }   // (a summit's own plants, the last of their key, stay there)
  const marks = K.landmarks.concat((K.anchors.ponds || []).map((q) => ({ x: q.x, z: q.z }))), all = { tree: [], bush: [], cover: [], under: [] };
  for (const [key, l] of items) {
    const role = ROLE[key]; if (!role) continue; const end = l.length - (band[key]?.keep || 0);
    for (let i = 0; i < end; i += 13) {
      if ((i & 31) === 0 && due()) { yield 'flora'; K.pace.resume(); }
      const x = l[i], z = l[i + 2], y = l[i + 1]; if (y < low || (y < shoreY && ctx.nearWater(x, z, shoreD)) || y > W.band[1] + 14 || fixed.has(x.toFixed(2) + ',' + z.toFixed(2)) || (own && own(x, z, 2)) || near(marks, x, z, 11)) continue;
      all[role].push({ key, l, i, x, z, s: l[i + 4] });
    }
  }
  const cell = (x, z) => { const i = Math.floor((x - x0) / G), j = Math.floor((z - z0) / G); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  const T2 = all.tree.length * W.room[0], B2 = T2 + all.bush.length * W.room[1], C2 = B2 + all.cover.length * W.room[2];   // the woods' area, with the thicket round them, with the rough grass round that
  // 3. places that lie along things: wall sides and corners, the lee copse of each building, path sides, the turf of the cliff edge
  const gates = [], wall = [], corner = [], copse = [], verge = [], turf = [], wa = -windRy(I)(() => 0.5), wx = Math.cos(wa), wz = Math.sin(wa);   // (wx, wz): down wind
  for (const f of plan.fields || []) { const m = f.pts.length, cx = f.pts.reduce((a, q) => a + q[0], 0) / m, cz = f.pts.reduce((a, q) => a + q[1], 0) / m;
    for (const g of f.gates || []) { const a = f.pts[g.e], b = f.pts[(g.e + 1) % m]; gates.push({ x: a[0] + (b[0] - a[0]) * g.t, z: a[1] + (b[1] - a[1]) * g.t }); }
    for (let e = 0; e < m; e++) {
      if (!(Array.isArray(f.edge) ? f.edge[e] : f.edge)) continue; const a = f.pts[e], b = f.pts[(e + 1) % m], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L; if (nx * (a[0] - cx) + nz * (a[1] - cz) < 0) { nx = -nx; nz = -nz; }
      const q0 = N(a[0] * 0.03, a[1] * 0.03) > -0.1 ? 0 : L * 0.45;   // some walls are kept clean for part of their length
      for (let s = q0 + 1; s < L - 1; s += 1.5) wall.push([a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L, nx, nz]);
      const d = Math.hypot(a[0] - cx, a[1] - cz) || 1; corner.push([a[0] + (a[0] - cx) / d * 2.6, a[1] + (a[1] - cz) / d * 2.6]);
    } }
  for (const b of plan.buildings || []) for (let k = 0; k < (b.kind === 'ruin' || b.kind === 'well' || b.kind === 'kiln' ? 4 : 9); k++) copse.push(b);
  for (const T of foot) for (let i = 4; i < T.pts.length - 4; i++) { const a = T.pts[i - 1], b = T.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; if (N(T.pts[i][0] * 0.045 + 2, T.pts[i][1] * 0.045) > 0) verge.push([T.pts[i][0], T.pts[i][1], (b[1] - a[1]) / L, -(b[0] - a[0]) / L]); }
  if (W.turf) for (let q = 0; q < n * n; q++) if (h[q] > 8) { const x = x0 + (q % n + 0.5) * G, z = z0 + (((q / n) | 0) + 0.5) * G; if (ctx.nearWater(x, z, 34) && !ctx.nearWater(x, z, 9) && N(x * 0.02 + 5, z * 0.02) > -0.15) turf.push([x, z]); if ((q & 31) === 0 && due()) { yield 'flora'; K.pace.resume(); } }
  yield 'flora'; K.pace.resume();
  const pick = (l) => l[(rng() * l.length) | 0], off = (lo, hi) => (rng() < 0.5 ? -1 : 1) * (lo + rng() * (hi - lo)), g2 = () => (rng() + rng() + rng() - 1.5) / 1.5;
  /** A spot in the best A square metres of ground, thinning over its last third. */
  const inBest = (A, from = 0) => { const m = Math.min(rank.length, Math.max(4, A / (G * G))), f0 = Math.min(m * 0.8, from / (G * G)); let k = f0 + rng() * (m - f0); if (k > m * 0.66 && rng() < 0.5) k = f0 + rng() * (m * 0.66 - f0); const q = rank[Math.min(rank.length - 1, k | 0)]; return [x0 + (q % n + rng()) * G, z0 + (((q / n) | 0) + rng()) * G]; };
  // 4. move them: trees first, then the bushes that close their edges, then the ground cover
  const stand = [], grid = new Map(), gk = (x, z) => Math.floor(x / 6) * 65536 + Math.floor(z / 6), room = (x, z, d) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.get(gk(x + i * 6, z + j * 6)) || []) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < (d + q[2]) ** 2) return false; return true; };
  const note = (x, z, d) => { const k = gk(x, z); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push([x, z, d]); };
  const solid = new Map(K.obstacles.map((o) => [o.x.toFixed(2) + ',' + o.z.toFixed(2), o]));
  let copses = 0, hedge = 0;
  for (const [key, l] of items) if (/^palm\d/.test(key)) for (let i = 0; i < l.length; i += 13) if (l[i + 1] > W.band[0]) stand.push([l[i], l[i + 2]]);   // the palms stay put: scrub and fern gather under them
  const target = {
    tree: (q, t) => {
      if (t < 4 && copses < all.tree.length * W.copse && copse.length) { const b = copse[copses % copse.length], u = 8 + rng() * 11, v = g2() * 15; q.via = () => { copses++; }; return [b.x - wx * u - wz * v, b.z - wz * u + wx * v]; }
      if (t < 6 && hedge < all.tree.length * W.wall && wall.length) { q.via = () => { hedge++; }; if (rng() < 0.6) { const c = pick(corner); return [c[0] + g2(), c[1] + g2()]; } const c = pick(wall), d = 2 + rng() * 1.6; return [c[0] + c[2] * d, c[1] + c[3] * d]; }
      return inBest(T2);
    },
    bush: (q, t) => {
      const r = rng(); if (r < 0.34 && stand.length) { const s = pick(stand), a = rng() * TAU, d = 2.2 + rng() * 4.5; return [s[0] + Math.sin(a) * d, s[1] + Math.cos(a) * d]; }
      if (r < 0.34 + W.wall && wall.length) { const c = pick(wall), d = 1.5 + rng() * 1.8; return [c[0] + c[2] * d, c[1] + c[3] * d]; }
      return inBest(B2, T2 * 0.45);
    },
    cover: (q, t) => {
      const r = rng(); if (q.key === 'fern' && r < 0.4 && stand.length) { const s = pick(stand), a = rng() * TAU, d = 0.8 + rng() * 5; return [s[0] + Math.sin(a) * d, s[1] + Math.cos(a) * d]; }
      if (q.key === 'fern') return inBest(B2 * 1.25);
      if (q.key === 'bracken' && r < 0.62) return inBest(B2 * 1.9, T2 * 0.6);
      if (q.key === 'flowers' && r < W.turf * 2.6 && turf.length) { const c = pick(turf); return [c[0] + (rng() - 0.5) * G, c[1] + (rng() - 0.5) * G]; }
      if (r < W.verge * (q.key === 'flowers' ? 2.5 : 1) && verge.length) { const c = pick(verge), d = off(q.key === 'bracken' ? 3.2 : 1.7, 4.8); return [c[0] + c[2] * d, c[1] + c[3] * d]; }
      if (r < W.verge + W.wall * 0.8 && wall.length) { const c = pick(wall), d = 1 + rng() * 2.4; return [c[0] + c[2] * d, c[1] + c[3] * d]; }
      if (q.key === 'tussock' && r > 0.86 && turf.length) { const c = pick(turf); return [c[0] + (rng() - 0.5) * G, c[1] + (rng() - 0.5) * G]; }
      return inBest(C2, B2 * 0.5);
    },
    under: () => { if (!stand.length) return null; const s = pick(stand), a = rng() * TAU, d = 1.2 + rng() * 3.4; return [s[0] + Math.sin(a) * d, s[1] + Math.cos(a) * d]; },
  };
  const good = { tree: T2, bush: B2, cover: C2, under: T2 * 1.3 }, count = { moved: 0, kept: 0 };
  for (const role of ['tree', 'bush', 'cover', 'under']) for (const q of all[role]) {
    if (due()) { yield 'flora'; K.pace.resume(); }
    const c0 = cell(q.x, q.z), y0 = role === 'tree' ? 1.5 : role === 'bush' ? 0.7 : 0, b = band[q.key], f = S.footOf(q.key); let done = false;
    if (!((c0 >= 0 && place[c0] < good[role]) || rng() > W.move)) for (let t = 0; t < 14 && !done; t++) {
      q.via = null; const p = target[role](q, t); if (!p) break; const [x, z] = p, c = cell(x, z); if (c < 0 || h[c] < -5 || !room(x, z, y0)) continue;
      const y = H(x, z);
      if (y == null || y < Math.max(b ? b[0] : 0, role === 'cover' ? low : W.band[0]) || y > (b ? b[1] : W.band[1] + 12) || (role !== 'cover' && bald(x, z, y))) continue;
      const thick = clamp(1 - place[c] / good[role], 0, 1), s = role === 'bush' ? q.s * (1 + W.grow * thick * (0.5 + rng() * 0.5)) : role === 'cover' && q.key !== 'flowers' ? Math.min(2, q.s * (1 + W.grow * 0.6 * rng())) : q.s, r = Math.max(0.3, f.r * s);
      if ((role === 'tree' && near(gates, x, z, 4.2)) || (role !== 'cover' && near(gates, x, z, 2.6)) || !keepClear(x, z, role === 'tree' ? Math.max(r, 0.6) : r * 0.6)) continue;
      const sl = slope(H, x, z); if (sl > (role === 'tree' ? 0.5 : 0.62)) continue;   // (the ground is asked last: it is the dear part)
      if (role !== 'tree' && sl > 0.12 && rough(H, x, z, y, Math.max(r, 0.4)) > 0.4 * (f.top - f.y0) * s) continue;
      const l = q.l, i = q.i, len = l.length, o = { ry: l[i + 3], s, sx: l[i + 5], sy: l[i + 6], sz: l[i + 7], c: { r: l[i + 10], g: l[i + 11], b: l[i + 12] } }; if (role === 'tree') { o.tilt = l[i + 8]; o.tz = l[i + 9]; }
      if (sc.addOn(H, q.key, x, z, o) === null || l.length === len) continue;
      const k0 = q.x.toFixed(2) + ',' + q.z.toFixed(2), ob = solid.get(k0); if (ob && role === 'tree') { solid.delete(k0); ob.x = x; ob.z = z; }   // its trunk's collider goes with it
      for (let k = 0; k < 13; k++) l[i + k] = l[len + k]; l.length = len; q.x = x; q.z = z; q.via?.(); done = true;
    }
    if (role === 'tree') stand.push([q.x, q.z]); if (y0) note(q.x, q.z, y0); if (done) count.moved++; else count.kept++;
  }
  K.anchors.woods = count;
}
/** How far the ground in a ring of radius r round (x, z) strays from the plane through its middle (m): steps, ledges, a gully's lip. */
function rough(H, x, z, hc, r) {
  const gx = (H(x + r, z) - H(x - r, z)) / (2 * r), gz = (H(x, z + r) - H(x, z - r)) / (2 * r); let w = 0;
  for (let a = 0; a < 6; a++) { const dx = Math.sin(a * 1.047 + 0.3) * r, dz = Math.cos(a * 1.047 + 0.3) * r; w = Math.max(w, Math.abs(H(x + dx, z + dz) - (hc + gx * dx + gz * dz))); }
  return w;
}
/** The highest of a few hundred points of the island's land (for an island whose build leaves no summit anchor). */
function topOf(K) {
  const r = mulberry((K.I.seed || 1) * 31 + 5); let top = null;
  for (let i = 0; i < 600; i++) { const x = K.I.x + (r() - 0.5) * K.I.r * 2, z = K.I.z + (r() - 0.5) * K.I.r * 2, y = K.H(x, z); if (y != null && (!top || y > top.y)) top = { x, z, y }; }
  for (let k = 0; k < 3 && top; k++) for (let i = 0; i < 60; i++) { const d = 30 / (k + 1), x = top.x + (r() - 0.5) * d, z = top.z + (r() - 0.5) * d, y = K.H(x, z); if (y != null && y > top.y) top = { x, z, y }; }
  return top;
}
/** ry for a tree drawn leaning toward +x (windtree, buttonwood) so it leans down wind: the island's wind (where it blows from), else
 *  the home sea's trades as Gullhaven's own wind-bent trees take them (islands/cliffs.js, ry about -0.37). */
function windRy(I) {
  if (I.wind == null) return (rng) => -0.37 + (rng() - 0.5) * 0.5;
  const base = Math.atan2(Math.cos(I.wind), -Math.sin(I.wind));
  return (rng) => base + (rng() - 0.5) * 0.5;
}
/** As shore.js scatterLand, but the candidates come from pick(K, rng, ctx, L) (and grow round earlier ones, in clumps): for the big islands. */
function* scatterPick(K, rng, pick, L, count, tries, test, opts, ctx) {
  const H = K.H, sc = K.sc, parents = [], clump = opts.clump ?? 0.55, cr = opts.clumpR ?? 12;
  let n = 0;
  for (let i = 0; i < tries && n < count; i++) {
    if ((i & 15) === 0 && K.pace.due()) { yield 'flora'; K.pace.resume(); }
    let x, z;
    if (clump > 0 && parents.length >= 3 && rng() < clump) {
      const p = parents[(rng() * parents.length) | 0], a = rng() * TAU, g = Math.sqrt(-2 * Math.log(1 - rng() * 0.999)) * cr * 0.5;
      x = p[0] + Math.sin(a) * g; z = p[1] + Math.cos(a) * g;
    } else { const q = pick && pick(K, rng, ctx, L); if (!q) { if (!pick) return 0; continue; } [x, z] = q; }
    const h = H(x, z); if (h == null) continue;
    if (opts.bias && rng() > opts.bias(x, z, h)) continue;
    const it = test(x, z, h); if (!it) continue;
    const f = S.footOf(it.key).kind;
    if (f === 'tree' || f === 'bush' || f === 'cover') {
      if (!it.c) it.c = tint(rng, f === 'cover' ? 0.1 : 0.14, f === 'tree' ? 0.06 : 0.1);
      if (f === 'tree') { it.tilt = (rng() - 0.5) * 0.12; it.tz = (rng() - 0.5) * 0.12; }
      if (f !== 'cover') { const q = 1 + (rng() - 0.5) * 0.22; it.sx = q; it.sz = 1 / q; }
    }
    if (sc.addOn(H, it.key, x, z, it) === null) { if (L.tree) K.obstacles.pop(); continue; }
    n++;
    if (rng() < 0.3 || parents.length < 3) parents.push([x, z]);
    const u = opts.under && f === 'tree' && UNDER[it.key];
    if (u && h >= u.minH) {
      const k = u.n[0] + ((rng() * (u.n[1] - u.n[0] + 1)) | 0), s = it.s || 1;
      for (let q = 0; q < k; q++) {
        const a = rng() * TAU, d = (u.r[0] + rng() * (u.r[1] - u.r[0])) * Math.sqrt(s), px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, ph = H(px, pz);
        if (ph == null || ph < u.minH || (opts.underOk && !opts.underOk(px, pz, ph))) continue;
        sc.addOn(H, u.key, px, pz, { ry: rng() * TAU, s: 0.7 + rng() * 0.7, c: tint(rng, 0.12, 0.12) });
      }
    }
  }
  return n;
}
/** Small places to find on an island's open ground (I-03): a pond with reeds and stones round it, a tumbled field wall across a down. */
const FEATURE = {
  *pond(K, rng0, L, keepClear, ctx) {
    const H = K.H, r = L.r || 6, rng = mulberry((K.I.seed || 1) * 5347 + 3);   // its own sequence: it stays put when the layers before it change
    for (let i = 0; i < 5000; i++) {
      if ((i & 31) === 31 && K.pace.due()) { yield 'flora'; K.pace.resume(); }
      const x = K.I.x + (rng() - 0.5) * K.I.r * 1.8, z = K.I.z + (rng() - 0.5) * K.I.r * 1.8, h = H(x, z);
      if (h == null || h < L.band[0] || h > L.band[1] || ctx.nearWater(x, z, 30) || !keepClear(x, z, r + 4)) continue;
      let lo = h, hi = h; for (const q of [0.5, 1, 1.15]) for (let k = 0; k < 12; k++) { const a = k / 12 * TAU, y = H(x + Math.sin(a) * r * q, z + Math.cos(a) * r * q); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      if (hi - lo > 0.22) continue;   // only on a level fold of ground: the water lies just over its highest point (its rim stones and reeds hide the edge)
      K.sc.add('pool', x, hi + 0.03, z, { s: r, ry: rng() * TAU });
      for (let k = 0; k < 10; k++) { const a = k / 10 * TAU + rng() * 0.4, d = r + 0.6 + rng() * 0.8; K.sc.addOn(H, rng() < 0.5 ? 'slab' : 'rockB', x + Math.sin(a) * d, z + Math.cos(a) * d, { ry: rng() * TAU, s: 0.3 + rng() * 0.3, sy: 0.6, c: S.C(rng() < 0.5 ? '#7d7a6a' : '#8c877a') }); }
      for (let k = 0; k < 22; k++) { const a = rng() * TAU, d = r + 0.8 + rng() * 2.6; K.sc.addOn(H, rng() < 0.7 ? 'reeds' : 'fern', x + Math.sin(a) * d, z + Math.cos(a) * d, { ry: rng() * TAU, s: 0.7 + rng() * 0.5 }); }
      K.obstacles.push({ x, z, r: r * 0.85 });
      (K.anchors.ponds ||= []).push({ x, y: hi + 0.03, z, r });
      return;
    }
  },
  *wall(K, rng, L, keepClear, ctx) {
    const H = K.H;
    for (let i = 0; i < 400; i++) {
      if ((i & 15) === 15 && K.pace.due()) { yield 'flora'; K.pace.resume(); }
      const x0 = K.I.x + (rng() - 0.5) * K.I.r * 1.6, z0 = K.I.z + (rng() - 0.5) * K.I.r * 1.6, h0 = H(x0, z0);
      if (h0 == null || h0 < L.band[0] || h0 > L.band[1] || ctx.nearWater(x0, z0, 25)) continue;
      const a = rng() * TAU, dx = Math.sin(a), dz = Math.cos(a), len = L.len[0] + rng() * (L.len[1] - L.len[0]);
      let ok = 0; const pts = [];
      for (let d = 0; d < len; d += 1.0) { const x = x0 + dx * d, z = z0 + dz * d, h = H(x, z); if (h == null || h < L.band[0] || h > L.band[1] || slope(H, x, z) > 0.35 || ctx.nearWater(x, z, 15)) break; if (keepClear(x, z, 0.6)) ok++; pts.push([x, z]); }
      if (pts.length < len * 0.8 || ok < pts.length * 0.8) continue;
      for (const [x, z] of pts) {
        if (!keepClear(x, z, 0.6) || rng() < 0.12) continue;   // gaps where it has tumbled
        const s = 0.38 + rng() * 0.24;
        for (const off of [-0.25, 0.25]) K.sc.addOn(H, L.key, x - dz * off + (rng() - 0.5) * 0.3, z + dx * off + (rng() - 0.5) * 0.3, { ry: a + (rng() - 0.5) * 0.6, s, sy: 0.7 + rng() * 0.4, sink: 0.25, c: S.C(rng() < 0.5 ? '#d8d2c2' : '#c8c1ad') });
        if (rng() < 0.55) K.sc.addOn(H, L.key, x, z, { ry: a + (rng() - 0.5) * 0.6, s: s * 0.85, sy: 0.6, dy: s * 0.35 + 0.05, c: S.C('#ddd8c8') });
        K.obstacles.push({ x, z, r: 0.45 });
      }
      return;
    }
  },
};
/** Black mangrove pencil roots: two to four patches round each tree, on the mud within a few metres of its trunk. */
function* rootPatches(K, trees, rng, keepClear) {
  for (const t of trees) {
    const k = 2 + ((rng() * 3) | 0);
    for (let i = 0; i < k; i++) {
      const a = rng() * TAU, d = 1.2 + rng() * 3.2, x = t.x + Math.sin(a) * d, z = t.z + Math.cos(a) * d, h = K.H(x, z);
      if (h == null || h < -0.3 || h > 1.2 || !keepClear(x, z, 0.3)) continue;
      K.sc.addOn(K.H, 'pneumato', x, z, { ry: rng() * TAU, s: 0.7 + rng() * 0.5 });
    }
    if (K.pace.due()) { yield; K.pace.resume(); }
  }
}
function seaward(K, x, z) { const d = Math.hypot(x - K.I.x, z - K.I.z) / K.I.r; return sm(0.3, 0.95, d); }

/** Manchineel trees go on record in trails.js MANCHINEEL_TREES (the runtime: the do-not-touch prompt, the sting, no shelter in rain). */
export { MANCHINEEL_TREES };
function manchineelPosts(K, placed, keepClear) {
  const list = [];
  for (const t of placed) {
    // the post stands on the path side of the tree: toward the island's middle, MANCHINEEL.postOff m out from the trunk
    const dx = K.I.x - t.x, dz = K.I.z - t.z, d = Math.hypot(dx, dz) || 1;
    let px = t.x + dx / d * MANCHINEEL.postOff, pz = t.z + dz / d * MANCHINEEL.postOff;
    if (!keepClear(px, pz, 0.3)) { px = t.x - dz / d * MANCHINEEL.postOff; pz = t.z + dx / d * MANCHINEEL.postOff; }
    const py = K.H(px, pz);
    warningPost(K.builder, px, py - 0.05, pz, Math.atan2(t.x - px, t.z - pz));
    K.obstacles.push({ x: px, z: pz, r: 0.15 });
    list.push({ x: t.x, z: t.z, y: t.y, s: t.s, post: { x: px, z: pz } });
  }
  MANCHINEEL_TREES.set(K.I.id, list);
  K.disposers.push(() => { if (MANCHINEEL_TREES.get(K.I.id) === list) MANCHINEEL_TREES.delete(K.I.id); });
}

S.onFinishIsland(dress);
