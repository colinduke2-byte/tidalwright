// Tidewright: the cold north's life table (Phase 13; docs/PHASE13.md section 7). A stub written by task 1.1 so that region.js is
// not edited again: task 1.4 fills `species` and `birds`, task 2.3 the big animals. Data only; no home-bound import.
//
// Shape (region.js life(), the package contract's life: { species, birds, pelagicSpots, schools }):
//   species       null: the catalogue by zone kind, as at home; or a list of species group names or ids (species/*) that
//                 decides what spawns, bites, sells and is listed here (task 1.4: species/north.js NORTH and the cold species)
//   birds         null, or the seabird table for the region (birds.js reads the home one while null; task 1.4)
//   pelagicSpots  [{ id, x, y, z, r, life: { bait } }]  landmarks.js lifeSpots shape, region-local metres
//   schools       null, or the schools table (schools.js)
//   kelp          kelp.js KELP (task 2.1 reads `pkg.life.kelp`)
// Task 2.3 may add its own keys beside these (for example the humpbacks' hours at the Herring Grounds, the orcas' pass, the
// seal ledges and the colony on Puffin Stack); layout.js SITES and SKERRIES name the places.
import { KELP } from './kelp.js';

// Phase 13 leak fix: until task 1.4 adds the northern group (species/north.js), the north lists the cold species the catalogue
// already has, so no warm-water home species spawns, bites or is listed here (null would be the home catalogue). Task 1.4's list
// replaces this line.
export const SPECIES = ['atlanticcod', 'pollack', 'herring', 'atlmackerel', 'deepredfish', 'lingcod', 'seal', 'porpoise', 'orca', 'humpback'];
export const LIFE = { species: SPECIES, birds: null, pelagicSpots: [], schools: null, kelp: KELP };
