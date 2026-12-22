// Tidewright: where the far islands lie in the one connected sea. The one table of positions; no imports, so everything may read it.
//
// Every far island was made in its own package's metres (regions/<id>/layout.js, seabed.js, islands/). PLACE says how far each has been
// moved from those metres to its place in the one sea, whose metres are the home sea's. Nothing is turned: every bearing in a package
// stays as made. The packages' layouts add shiftOf(id) to their coordinates, and their ground noise takes it off again, so the land is
// the same land to the last stone (tests/oneworld/layout-node.mjs).
/** True when the sea is one connected world, as the game is played. A test may set globalThis.TW_ONEWORLD = 0 first (tests/region/as-made.mjs)
 *  to have the packages as they were made, each a sea of its own: how old saves were written, and how a package is checked by itself. */
export const ONE = globalThis.TW_ONEWORLD != null ? !!globalThis.TW_ONEWORLD : true;
export const PLACE = {
  'coral-ringwater':  { x: 10550, z: 400 },     // centre (9050, 700); its Long Reef, wall and wreck go with it
  'coral-shearwater': { x: 10000, z: -600 },    // centre (6000, 4200), 3.3 km off Ringwater's rim (4.6 in its package)
  'north-longfjord':  { x: 1040,  z: -10490 },  // centre (1540, -10990), the mouth at (-1500, -7950)
  'north-skerries':   { x: 2200,  z: -12400 },  // centre (-3700, -6500), 2.4 km off Longfjord's coast instead of 4.8 km off its mouth
};
/** Which island each region's places go with when nothing nearer says. */
export const MAIN = { coral: 'coral-ringwater', north: 'north-longfjord' };
/** The circle a chart of a far part covers, and where people say it lies. */
export const PART_AREA = { coral: { x: 8800, z: 1900, r: 5000 }, north: { x: -300, z: -9600, r: 5600 } };
/** The map's square: its middle and half its side. The one sea's takes in every island, reef and named water; all the old home map is in it. */
export const CHART = ONE ? { x: 4000, z: -4500, half: 13000 } : { x: 0, z: 0, half: 8000 };
const NONE = { x: 0, z: 0 };
/** Metres to add to a package's coordinates round island `id` (none while the regions are apart). */
export const shiftOf = (id) => (ONE && PLACE[id]) || NONE;
