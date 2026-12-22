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
//             Ravenhithe's harbour shelf), fan (rad: how far the lanes spread out past the mouth), turn (how
//             far they then swing across the fjord's line: in the one sea the Skerries' shoal lies before the mouth, and the ice goes round it), ground: { s (the Sill's crest),
//             hours: [min, max] (game hours a big berg sits on it) } }, drift: { base, ebb } (m/s: the fjord's steady outflow, and
//             what the ebb adds at its strongest; the flood adds nothing), melt (the share of its size a berg loses over its life),
//             nearIn, nearOut, nearMax, drawR, buildR (m, see ice.js) }                                           task 2.2
//   front:  { s, height, out(u) (m the face stands out over the water in front of the ramp at u: the falls start there), calving: { every (s between two falls; every third makes a berg), wave: { speed (m/s), amp (m at the
//             foot), decay (m), reach (m), knock (the most a wave knocks a boat, boat.knock's 0..1.5) } } }      task 2.2
//   pack:   the floe field in the inner fjord, below the Ice Wall (task 3.3; ice.js createPack reads it):
//           { seed, s (m up the fjord where the field's lower edge lies on average), edge: [amp, scale] (m: how far the lower
//             edge wanders up and down, and the across-fjord length of its wander), loose (m above the edge over which the pack
//             thickens from loose floes to full cover), margin (m kept off the walls' waterline), face (m in front of the Ice
//             Wall's face where only brash and cakes float: the calvings keep it open), cover (0..1: the share of the pans'
//             cells kept where the pack is full; the rest is open water and smaller floes),
//             lead: { u0 (m across the fjord its middle line swings about), width: [min, max] (m), wind: [[amp m, wavelength m,
//               phase]...] (how it winds), brash (0..1: how much loose ice is in it, of the full pack's) },
//             floes: { pans: [min, max] (m between two pans' middles: the pans are the cells of a field of points spaced so),
//               medium, cakes: [min, max] (m: the smaller floes' radius), tries: [pans' points, medium, cakes] (darts thrown for
//               each), gap: [min, max] (m: the crack of water between two pans, and what a smaller floe keeps off the others),
//               freeboard: [min, max] (m a floe stands out of the water), draft (its depth under water, times its freeboard),
//               solid (m: a floe of this radius or more stops a boat; smaller ones and the brash only slow her), brash (darts
//               thrown for the brash lumps) },
//             sway: { amp (m the field moves up and down the fjord with the tide) },
//             drag: { k (1/s), kq (1/m: per m/s of speed) } (how fast the ice takes a boat's way where it is thickest: speed *=
//               exp(-c * (k + kq * |v|) * dt), c the ice there, 0..1),
//             tile (m: the field is drawn in tiles this long up the fjord, two across), nearIn, nearOut (m from a tile to the
//             camera where its full model is drawn), nearMax, drawR }                                              task 3.3
import { FJORD, ISLANDS } from './layout.js';
import { ONE } from '../../places.js';
import { longfjord, iceWallPlan } from './islands/fjordland.js';

// The Ice Wall's face line, from the islands' own plan (fjordland.js iceWallPlan, the same seed the wall is built with): out(u) is how
// many metres the face stands out over the water in front of the ice's ramp (s = len - out(u)), 6 to about 45 m in bays and buttresses.
// Worked out the first time a calving asks: importing the package costs nothing for it.
const LF = ISLANDS.find((I) => I.kind === 'fjordland'); let WALL = null;
const wallOut = (u) => (WALL ??= iceWallPlan(longfjord(LF), LF.seed || 7)).out(u);

export const ICE = {
  fjord: FJORD,
  seed: 1304,
  bergs: {
    calveEvery: 900,                        // a berg every three-quarters of a game day: one or two pass Ravenhithe in a day
    life: 9000,                             // s: seven and a half game days from the Ice Wall to melting outside the mouth
    size: [16, 62], draft: 48,
    path: { from: FJORD.len - 100,   // (clear of the face: it stands up to 45 m out and a berg is up to 31 m from its middle to its end)
            to: -2300, margin: 95, sill: [-250, 760], town: 300, fan: 0.16, turn: ONE ? -1.4 : 0,
      ground: { s: FJORD.sill.s, hours: [5, 14] } },
    drift: { base: 0.42, ebb: 2.3 },        // mean about 1.15 m/s; out fastest at mid-ebb, slowest on the flood
    melt: 0.35,
    nearIn: 700, nearOut: 780, nearMax: 3, drawR: 9000, buildR: 1100,
  },
  front: {
    s: FJORD.len - 12, height: FJORD.iceFront.height, out: wallOut,
    calving: { every: 300, wave: { speed: 11, amp: 1.6, decay: 260, reach: 900, knock: 0.95 } },
  },
  // The floe field (task 3.3): the inner 2 km, from about 5 km up to the Ice Wall, with an open lead winding through it to the
  // glacier. Big pans and smaller floes packed loosely with brash between them; the lead and the water at the face are open.
  pack: {
    seed: 3301, s: 5000, edge: [110, 150], loose: 260, margin: 6, face: 70, cover: 0.82,
    lead: { u0: -40, width: [34, 54], wind: [[110, 1500, 0.9], [45, 520, 2.3], [14, 170, 0.4]], brash: 0.22 },
    floes: { pans: [16, 58], medium: [3.5, 8], cakes: [1, 3], tries: [9000, 14000, 18000], gap: [1.2, 5.5], freeboard: [0.3, 0.85], draft: 4.5,
      solid: 3, brash: 30000 },
    sway: { amp: 12 },
    drag: { k: 0.7, kq: 0.28 },
    tile: 250, nearIn: 420, nearOut: 480, nearMax: 6, drawR: 9000,
  },
};
