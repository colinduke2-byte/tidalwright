// Tidewright: the cold north's life table (Phase 13; docs/PHASE13.md section 7). Task 1.1 wrote the stub; task 1.4 fills `species`
// and `birds`, task 2.3 the big animals. Data only; no home-bound import.
//
// Shape (region.js life(), the package contract's life: { species, birds, pelagicSpots, schools }):
//   species       a list of species group names or ids (species/index.js speciesSet) that decides what spawns, bites, sells and is
//                 listed here: the northern group (species/north.js NORTH) and the cold species the home catalogue already has
//   birds         the bird ids of the north (birds.js ids), most numerous first. NOT YET IN birds.js: 'eider' (common eider) and
//                 'seaeagle' (white-tailed eagle); task 2.3, which touches birds.js for the colony, adds them. A reader must skip an
//                 id it does not know (birds.js does not read this yet).
//   pelagicSpots  [{ id, x, y, z, r, life: { bait } }]  landmarks.js lifeSpots shape, region-local metres
//   schools       null, or the schools table (schools.js)
//   kelp          kelp.js KELP (task 2.1 reads `pkg.life.kelp`)
// Task 2.3 may add its own keys beside these (for example the humpbacks' hours at the Herring Grounds, the orcas' pass, the
// seal ledges and the colony on Puffin Stack); layout.js SITES and SKERRIES name the places.
// Warm-water, reef and Caribbean species are left out, so they do not spawn, bite or sell here; the northern group is out of every
// other list, so northern species stay in the north.
import { KELP } from './kelp.js';

export const SPECIES = [
  'north',
  // already in the catalogue: the cold fish of the kelp and the open water
  'atlanticcod', 'pollack', 'herring', 'atlmackerel', 'deepredfish', 'lingcod',
  // mammals (watched, never taken)
  'seal', 'porpoise', 'orca', 'humpback',
];
export const BIRDS = ['puffin', 'guillemot', 'kittiwake', 'gannet', 'eider', 'seaeagle'];
export const LIFE = { species: SPECIES, birds: BIRDS, pelagicSpots: [], schools: null, kelp: KELP };
