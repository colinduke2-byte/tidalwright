// Tidewright: the north's ice (Phase 13; docs/PHASE13.md section 5, tasks 2.2 and 3.3). A stub written by task 1.1 so that region.js
// is not edited again. Data only; no home-bound import. The fjord's frame and the Ice Wall's place come from islands/plan.js
// fjordPlan (layout.js FJORD: frame(x, z) -> { s, u, t }, at(s, u), halfW(s), len, iceFront, head), never as copied numbers.
//
// Shape (the package's `ice`; null while no module reads it):
//   { bergs: { calveEvery (s of game time), alive (most at once), path: { from: s, to: s, ground: { s, hours } } (down the
//              fjord on the ebb, grounding on the Sill a while), size: [min, max] (m) }          task 2.2
//     front: { s, height, calving: { every, wave } }                                             task 2.2
//     pack:  { s: [from, to] (the inner 2 km), cover: 0..1, lead: { u, width } (the open lead to the glacier) }   task 3.3 }
export const ICE = null;
