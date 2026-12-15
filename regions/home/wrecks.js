// Tidewright: the home sea's four wrecks (Phase 11, task 2.5). The list was zones.js WRECKS; it moved here so the home package
// (regions/home/region.js) can hold it without importing zones.js, which now reads the current region through region.js (an
// import cycle otherwise). zones.js re-exports the very same array, so `WRECKS` from either file is one object.
// Shape (a region package's atlas.wrecks): { id, type, name, x, z, heading, roll, r, seed }.
import { ZONES } from '../../atlas.js';

const WZ = ZONES.find((z) => z.kind === 'wreck') ?? { x: 3100, z: -3200, r: 700 };
export const WRECKS = [
  { id: 'galleon',  type: 'galleon',  name: 'The galleon',      x: WZ.x + 150,  z: WZ.z - 40,  heading: 0.7,  roll: 0.2,  r: 18, seed: 11 },
  { id: 'schooner', type: 'schooner', name: 'The schooner',     x: WZ.x - 60,   z: WZ.z - 250, heading: 2.4,  roll: 0.5,  r: 13, seed: 22 },
  { id: 'steamer',  type: 'steamer',  name: 'The steamer',      x: WZ.x - 230,  z: WZ.z + 110, heading: -0.4, roll: 0.12, r: 26, seed: 33 },
  { id: 'trawler',  type: 'trawler',  name: 'The fishing boat', x: WZ.x + 290,  z: WZ.z + 230, heading: 1.9,  roll: Math.PI - 0.15, r: 8, seed: 44 },
];
