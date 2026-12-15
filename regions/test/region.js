// Tidewright: the proving ground (Phase 11, task 2.4; docs/PHASE11.md sections 1 and 2). A dev-only region (`?region=test` once
// the loader, task 2.1, reads it) about 106 km out from the home sea, for the loader, the moving origin and the voyage tests.
//
// It is a real package, in the shape of regions/home/region.js and the contract at the top of region.js, but it holds its own
// data: two small islands made by its own generators (regions/test/islands/), a reef, a kelp bed, a wreck and a deep drop, and a
// sea floor of its own. Everything is in region-local metres (the loader shifts the origin to `at` before it builds), and nothing
// here imports a home-bound module (regions/modules.js): not atlas.js, not zones.js, not islands/ or islands-extra/.
// tests/region/test-region.mjs builds both islands headless and checks the ground.
//
// Why its own generators and not islands/atoll.js and islands/kelprock.js at new seeds, as the plan first said: those two take
// their coastline from the bearing alone (atoll ringR, kelprock coast), so at a new place they have the same outline as at home,
// and kelprock.js imports streams.js, a home-bound module. The two here are small and read only global kits (shore.js,
// islands/common.js, ground-paint.js).
import { N, fbm, sm, mix } from '../../islands/common.js';
import { mats } from '../../shore.js';

// ---- layout ------------------------------------------------------------------------------------------------------------------
// The atlas shapes: ISLANDS { id, name, kind, x, z, r, seed, note } and ZONES { id, name, kind, x, z, r | rx, rz, rot, note }, as in
// atlas.js. Islands keep 1.6 r (terrain.js createField's blend radius) clear of each other and of the region edge.
export const ISLANDS = [
  { id: 'test-cay', name: 'Tern Cay', kind: 'cay', x: -1500, z: -1100, r: 150, seed: 101,
    note: 'A low sand cay with a few palms on a wide reef flat. Shallow, bright water; the reef drops to 40 m outside.' },
  { id: 'test-skerry', name: 'Grey Skerry', kind: 'skerry', x: 1800, z: 1400, r: 110, seed: 102,
    note: 'A bare granite ridge, 14 m high, with boulders and tussock, standing in a kelp bed 8 to 25 m deep.' },
];

// Dive and fish sites: the reef round the cay and the kelp bed round the skerry (both dive and fish), a wreck on sand at 24 m
// (dive), and the drop in the south-east where the floor falls past 200 m (pelagic fishing).
export const ZONES = [
  { id: 'test-deep', name: 'The drop', kind: 'deep', x: 5200, z: -4200, rx: 2200, rz: 1400, rot: 0.5, note: 'The floor falls past 200 m. Blue water, pelagics.' },
  { id: 'test-reef', name: 'Tern Cay reef', kind: 'reef', x: -1500, z: -1100, r: 420, note: 'Reef flat and wall round the cay, 1 to 15 m.' },
  { id: 'test-kelp', name: 'Skerry kelp', kind: 'kelp', x: 1800, z: 1400, r: 520, note: 'Kelp bed round the skerry, 8 to 25 m.' },
  { id: 'test-wreck', name: 'Schooner ground', kind: 'wreck', x: 300, z: -2600, r: 260, note: 'One schooner on a sandy plain at 24 m.' },
];

// zones.js WRECKS shape: { id, type, name, x, z, heading, roll, r, seed }, plus wrecks.js's own loot, era, pages and pick
// points (Phase 12, task 1.7; the contract is at the top of wrecks.js). The schooner's interior is the home schooner's hold;
// the points are in her frame (bow toward +z, y up from the keel; the hold floor is at 0.85 m). tests/wreck/region-node.mjs
// streams her, takes both points and checks what is saved.
export const WRECKS = [
  { id: 'test-schooner', type: 'schooner', name: 'The proving schooner', x: 330, z: -2580, heading: 1.1, roll: 0.3, r: 13, seed: 55,
    loot: { 'test-compass': { name: 'Brass boat compass', weight: 1.3, length: 0.2, price: 90 } },
    era: 'A coasting schooner, about a hundred and fifty years ago',
    pages: [
      { id: 'log', title: 'A damp logbook', text: 'Sounded twenty-four metres on clean sand. Anchored for the night. The compass is the only thing aboard that never lies.' },
    ],
    pick: [
      { id: 'compass', kind: 'loot', loot: 'test-compass', x: 0.3, y: 0.9, z: -1.8, ry: 0.6, look: 'astrolabe' },
      { id: 'log', kind: 'page', page: 'log', x: -0.5, y: 0.9, z: 2.9, ry: -0.3 },
    ] },
];

// atlas.js CLIMATE shape. The wind blows from 2.4 rad here (home: 1.2), so the region's weather and the atoll-style lee tests
// see a different sea; the drop is the stormy corner.
export const CLIMATE = {
  prevailingDir: 2.4,
  storminess: [{ x: 5200, z: -4200, r: 3000, k: 0.7 }, { x: 0, z: 0, r: 3000, k: 0.2 }],
  baseStorminess: 0.3,
};

// ---- the sea floor -----------------------------------------------------------------------------------------------------------
// The package's own seabed (terrain.js seabed() is the home floor). The open floor lies at 40 to 65 m; each zone pulls it to its
// own depth inside, over the outer part of its shape. The islands' shapes take over inside 1.6 r (as terrain.js createField does).
const inZoneQ = (Z, x, z) => {   // 0 at the centre, 1 on the edge (the atlas inShape rule, as a distance)
  const dx = x - Z.x, dz = z - Z.z;
  if (Z.r != null) return Math.hypot(dx, dz) / Z.r;
  const c = Math.cos(Z.rot || 0), s = Math.sin(Z.rot || 0), u = (dx * c + dz * s) / Z.rx, v = (-dx * s + dz * c) / Z.rz;
  return Math.hypot(u, v);
};
const FLOOR = {
  deep: { inner: 0.45, depth: (x, z) => -230 + 30 * fbm(x * 0.0006 + 5, z * 0.0006 - 2, 2) },
  reef: { inner: 0.6, depth: (x, z) => -12 + 3 * N(x * 0.01 + 2, z * 0.01 - 3) },
  kelp: { inner: 0.6, depth: (x, z) => -16 + 5 * N(x * 0.006 - 4, z * 0.006 + 1) },
  wreck: { inner: 0.6, depth: (x, z) => -24 + 1.5 * N(x * 0.02 + 7, z * 0.02) },
};
export function openFloor(x, z) { return -52 + 10 * fbm(x * 0.0005 + 11, z * 0.0005 - 4, 3) + 2.5 * N(x * 0.005 + 3, z * 0.005 - 8); }
export function seabed(x, z) {
  let h = openFloor(x, z);
  for (let i = 0; i < ZONES.length; i++) {
    const Z = ZONES[i], F = FLOOR[Z.kind]; if (!F) continue;
    const q = inZoneQ(Z, x, z); if (q >= 1) continue;
    h = mix(h, F.depth(x, z), sm(1, F.inner, q));
  }
  return h;
}

// ---- the package -------------------------------------------------------------------------------------------------------------
const KINDS = { cay: () => import('./islands/cay.js'), skerry: () => import('./islands/skerry.js') };
const isle = (id) => ISLANDS.find((I) => I.id === id);

export default {
  id: 'test', name: 'The proving ground', version: 1, dev: true,
  at: { x: 98304, z: -40960 }, half: 8000,   // 24 x 4096 and -10 x 4096: about 106 km east-north-east of home
  atlas: { islands: ISLANDS, zones: ZONES, climate: CLIMATE, wrecks: WRECKS },
  kinds: KINDS,
  seabed,
  look: {
    tint: { shallow: '#62d6cc', open: '#2b82a8', deep: '#123f6e' },   // water colours: reef flat, open floor, the drop
    haze: {   // horizon.js HAZE shape, by island id
      'test-cay': { tint: '#fffaec', mist: 0.14, height: 6 },
      'test-skerry': { tint: '#e2ebf2', mist: 0.3, height: 16 },
    },
    sky: null,   // the home sky
    landfall: ISLANDS.map((I) => ({ id: I.id, x: I.x, z: I.z, r: I.r * 3, base: 600, top: 1500 })),   // cumulus over each island
  },
  life: {
    species: null,   // the catalogue by zone kind (species/*), as at home
    birds: null,
    pelagicSpots: [{ id: 'test-drop', x: 4600, y: 0, z: -3900, r: 80, life: { bait: 1 } }],   // landmarks.js lifeSpots shape
    schools: null,
  },
  people: null, story: null, discs: null, recipes: null,
  approaches: [   // region-local metres, in water a keel boat can lie in (tests/region/test-region.mjs checks the depth)
    { id: 'cay-anchorage', x: isle('test-cay').x - 330, z: isle('test-cay').z, name: 'Tern Cay anchorage' },
    { id: 'skerry-lee', x: isle('test-skerry').x, z: isle('test-skerry').z + 260, name: 'Grey Skerry, the lee' },
  ],
  systems: () => import('./systems.js'),
  // The two generators use only the shared shore kit's materials (shore.js mats()), which the home islands already compile, so
  // warming them costs nothing; they are listed so the loader's warm step (prewarm.js createWarmer) has the real list to run.
  warm: () => Object.values(mats()).filter((m) => m && m.isMaterial),
};
