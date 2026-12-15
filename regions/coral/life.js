// Tidewright: the far coral chain's life table (Phase 12; docs/PHASE12.md section 1). A stub written by task 1.1 so that region.js
// is not edited again: task 1.4 fills `species`, task 2.2 the stations and the big animals. Data only; no home-bound import.
//
// Shape (region.js life(), the package contract's life: { species, birds, pelagicSpots, schools }):
//   species       null: the catalogue by zone kind, as at home; or a list of species group names or ids (species/*) that
//                 decides what spawns, bites, sells and is listed here (task 1.4)
//   birds         null, or the seabird table for the region (birds.js reads the home one while null)
//   pelagicSpots  [{ id, x, y, z, r, life: { bait } }]  landmarks.js lifeSpots shape, region-local metres
//   schools       null, or the schools table (schools.js)
// Task 2.2 may add its own keys beside these (for example stations: [{ id, x, z, depth }] for Manta Rock, and the whale shark
// ground's hours); layout.js SITES names the places.
export const LIFE = { species: null, birds: null, pelagicSpots: [], schools: null };
