// Tidewright: Ravenhithe, the fishing town (Phase 13; docs/PHASE13.md section 7, task 2.4). A stub written by task 1.1 so that
// region.js is not edited again. Data only; no home-bound import. The town's shelf is layout.js FJORD.town (islands/plan.js),
// on the north-west shore just inside the mouth; the anchorage is FJORD.harbour.
//
// Shape (the package's `town`; null while no module reads it):
//   { quay: { x, z, heading, len }, houses: [{ id, x, z, heading, w, d }], racks: [{ x, z, heading }], smokehouse: { x, z },
//     shed: { id: 'ravenhithe', x, z, door: { x, z } } (the boat shed, task 2.5's region yard),
//     hall: { x, z, door: { x, z } },
//     fires: [{ id, x, z, r, rate }] }   the warm-up places for coldwater.js (task 1.6): the hall's fire and the smokehouse's;
//                                         rate is how fast the cold meter empties within r, per second
export const TOWN = null;
