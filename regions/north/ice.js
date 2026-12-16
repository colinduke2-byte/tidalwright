// Tidewright: the north's ice (Phase 13; docs/PHASE13.md section 5, tasks 2.2 and 3.3). Data only; no home-bound import. The fjord's
// frame and the Ice Wall's place come from islands/plan.js fjordPlan (layout.js FJORD: frame(x, z) -> { s, u, t }, at(s, u),
// halfW(s), len, iceFront, head, town, sill), never as copied numbers. ice.js (the global module, installed by systems.js) reads it.
//
// Shape (the package's `ice`):
//   fjord   the fjord's plan (layout.js FJORD): the bergs' paths are drawn in its frame
//   bergs:  { calveEvery (s of game time between two bergs), life (s: the most a berg lasts), size: [min, max] (m, its length),
//             draft (m: the deepest a new berg reaches; deeper than the Sill, so the big ones ground there), path: { from (s up the
//             fjord where a berg starts, just off the Ice Wall), to (s, outside the mouth: there it has melted), margin (m kept
//             off the walls' foot), sill: [s0, s1] (where the lanes close in to the Sill's deep middle), town (m kept off
//             Ravenhithe's harbour shelf), fan (rad: how far the lanes spread out past the mouth), ground: { s (the Sill's crest),
//             hours: [min, max] (game hours a big berg sits on it) } }, drift: { base, ebb } (m/s: the fjord's steady outflow, and
//             what the ebb adds at its strongest; the flood adds nothing), melt (the share of its size a berg loses over its life),
//             nearIn, nearOut, nearMax, drawR, buildR (m, see ice.js) }                                           task 2.2
//   front:  { s, height, calving: { every (s between two falls; every third makes a berg), wave: { speed (m/s), amp (m at the
//             foot), decay (m), reach (m), knock (the most a wave knocks a boat, boat.knock's 0..1.5) } } }      task 2.2
//   pack:   { s: [from, to] (the inner 2 km), cover: 0..1, lead: { u, width } (the open lead to the glacier) }   task 3.3
import { FJORD } from './layout.js';

export const ICE = {
  fjord: FJORD,
  seed: 1304,
  bergs: {
    calveEvery: 900,                        // a berg every three-quarters of a game day: one or two pass Ravenhithe in a day
    life: 9000,                             // s: seven and a half game days from the Ice Wall to melting outside the mouth
    size: [16, 62], draft: 48,
    path: { from: FJORD.len - 70, to: -2300, margin: 95, sill: [-250, 760], town: 300, fan: 0.16,
      ground: { s: FJORD.sill.s, hours: [5, 14] } },
    drift: { base: 0.42, ebb: 2.3 },        // mean about 1.15 m/s; out fastest at mid-ebb, slowest on the flood
    melt: 0.35,
    nearIn: 700, nearOut: 780, nearMax: 3, drawR: 9000, buildR: 1100,
  },
  front: {
    s: FJORD.len - 12, height: FJORD.iceFront.height,
    calving: { every: 300, wave: { speed: 11, amp: 1.6, decay: 260, reach: 900, knock: 0.95 } },
  },
  pack: null,                               // task 3.3
};
