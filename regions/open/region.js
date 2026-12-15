// Tidewright: the open sea between regions (Phase 11, task 2.1; docs/PHASE11.md section 2, "Leave"). The region loader
// (regions/loader.js) switches to it when the boat sails out past a region's ring, and away from it when she comes within
// the next region's ring. It has no islands and no zones, a deep floor and the deep water's tint, and it is the only region
// where the moving origin follows the boat (origin.js AUTO_SHIFT).
//
// The floor is a function of the GLOBAL place: world.js reads a region's field at local + ORIGIN - at, and `at` is {0, 0}
// here, so the floor stays where it is in the sea while the origin moves. It is everywhere deeper than 1000 m (the plan:
// nothing above -200 m at sea), so it is never seen from the surface and the terrain tiles under it are cheap to remake.
import { N, fbm } from '../../islands/common.js';

// atlas.js CLIMATE shape: the home sea's prevailing wind and middling weather (route fronts, task 3.2, bring the rest).
export const CLIMATE = { prevailingDir: 1.2, storminess: [], baseStorminess: 0.35 };

/** The open floor at a global place: about -1500 m, rolling between about -2000 and -1050 m. */
export function seabed(gx, gz) {
  return -1500 + 520 * fbm(gx * 0.00004 + 7.1, gz * 0.00004 - 3.3, 3) + 60 * N(gx * 0.0007 - 1.7, gz * 0.0007 + 4.2);
}

export default {
  id: 'open', name: 'The open sea', version: 1,
  at: { x: 0, z: 0 },   // the floor and every place here are global; the origin moves under the boat (AUTO_SHIFT)
  half: 0,              // no square of its own
  open: true,
  atlas: { islands: [], zones: [], climate: CLIMATE, wrecks: [] },
  kinds: {},
  seabed,
  look: { tint: { shallow: '#2b82a8', open: '#1d5f8f', deep: '#123f6e' }, haze: {}, sky: null, landfall: [] },   // the deep tint
  life: { species: null, birds: null, pelagicSpots: [], schools: null },
  people: null, story: null, discs: null, recipes: null,
  approaches: [],
  systems: () => import('./systems.js'),
  warm: () => [],   // the open sea draws nothing the page has not drawn at home
};
