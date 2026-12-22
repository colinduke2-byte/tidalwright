// Tidewright: region 0, the home sea (Phase 11, task 1.2). A thin wrapper: its atlas holds the very array objects of atlas.js
// (and zones.js WRECKS), its kinds are the island generators index.html loads today, and nothing in atlas.js, islands/ or
// islands-extra/ changes. The content tables are null because the home modules (people, story, discs, recipes, the look of
// the sea) still read their own files; later tasks fill them in for new regions only.
import { WORLD_HALF, ISLANDS, ZONES, CLIMATE } from '../../atlas.js';
import { WRECKS } from './wrecks.js';   // (zones.js re-exports the same array)
import { oneAtlas } from '../../oneworld.js';

const KIND_IDS = ['home', 'atoll', 'volcano', 'mangrove', 'cliffs', 'cays', 'kelprock', 'whalebone'];   // index.html isleKinds
const kinds = Object.fromEntries(KIND_IDS.map((k) => [k, () => import(`../../islands/${k}.js`)]));
const isle = (id) => ISLANDS.find((I) => I.id === id);
const harbour = (id, name) => { const I = isle(id); return { id, x: I.x, z: I.z, name }; };

export default {
  id: 'home', name: 'The home sea', version: 1,
  at: { x: 0, z: 0 }, half: WORLD_HALF,
  atlas: oneAtlas({ islands: ISLANDS, zones: ZONES, climate: CLIMATE, wrecks: WRECKS }),   // in the one connected sea: the far islands, zones, wrecks and stormy places too (atlas.js stays the home list)
  kinds,
  seabed: null,
  look: null,
  life: null, people: null, story: null, discs: null, recipes: null,
  approaches: [harbour('home', 'Driftwood Key'), harbour('cliffs', 'Gullhaven')],   // provisional: the voyage tasks (3.x) refine these
  systems: () => import('./systems.js'),
  warm: () => [],   // the home materials are built and drawn by the page's own prewarm step
};
