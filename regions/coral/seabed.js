// Tidewright: the far coral chain's sea floor (Phase 12, task 1.1; docs/PHASE12.md section 1). The package's `seabed(x, z)`, in
// region-local metres; terrain.js createField blends each island's shape (task 1.2) over it inside 1.6 r.
//
//   the shelf      the chain stands on a shelf about 34 m deep (30 to 38) round the atoll, Shearwater Isle and the Long Reef's
//                  back slope: anchoring water, and the depth the island shapes blend to at their edge (SHELF)
//   the flanks     past the shelf's edge the floor falls away as a seamount does, 650 m within 1.2 km, to the abyss
//   the Long Reef  across the reef (u = x - crestX(z), layout.js): the back slope rises from the shelf to a reef flat a metre
//                  or two deep, the crest awash (never land), a spur-and-groove front, a terrace at 28 to 40 m (the steamer),
//                  then the Blue Edge: past 300 m within 400 m of the crest, and on down into the deep blue
//   the open floor the open sea's floor (regions/open/region.js, at the global place) is the abyss under all of it, and the
//                  whole field blends into it between 9.5 and 12.5 km from the centre, well inside the ring (furthest island
//                  edge plus 7500 m, about 14.2 km), so a sounding does not jump at the crossing
import { N, fbm, sm, mix, profile } from '../../islands/common.js';
import { seabed as openSeabed } from '../open/region.js';
import { MADE_AT, ISLANDS, LONG_REEF, crestX } from './layout.js';
import { ONE, shiftOf } from '../../places.js';

const { x: OX, z: OZ } = shiftOf('coral-ringwater');   // the noise, the reef and the shelf are read in the metres they were made in

export const SHELF = -34;
export const BLEND = [9500, 12500];   // m from the centre: the field becomes the open floor over this span

/** The open floor under the chain, at a region-local place. */
export const abyss = (x, z) => openSeabed(x - OX + MADE_AT.x, z - OZ + MADE_AT.z);

// The shelf's outline: a disc round each island (its reach plus a margin) and a band along the Long Reef's back slope.
const CORE = ISLANDS.map((I) => ({ x: I.x, z: I.z, R: I.kind === 'ringatoll' ? I.r * (ONE ? 1.62 : 2.05) : I.r * (ONE ? 1.9 : 3) }));   // (in the one sea the shelves stop short of the home waters)
const BACK = 900;   // m: the back slope's width, lagoon side of the crest
function coreDist(x, z, u) {   // metres outside the shelf (0 on or inside it)
  let s = Infinity;
  for (const C of CORE) s = Math.min(s, Math.hypot(x - C.x, z - C.z) - C.R);
  const ax = u > 0 ? u : u < -BACK ? -BACK - u : 0, az = Math.max(0, Math.abs(z - LONG_REEF.z) - LONG_REEF.half);
  return Math.max(0, Math.min(s, Math.hypot(ax, az)));
}
const flank = profile([[0, 0], [150, -18], [500, -200], [1200, -650], [2500, -1100], [4500, -1450]]);
// Across the Long Reef, metres from the crest (negative: the lagoon side).
const reef = profile([[-BACK, SHELF], [-520, -22], [-200, -6.5], [-130, -2.4], [-40, -1.5], [0, -1.1], [40, -3], [80, -9], [112, -23],
  [140, -29], [205, -34.5], [235, -40], [265, -80], [320, -170], [400, -335], [600, -520], [1000, -760], [2500, -1150]]);

/** The chain's own floor, with nothing under it (the one sea's floor, oneworld-land.js, lays it over the rest); -1e4 far outside it. */
export function chainFloor(x, z) {
  const u = x - crestX(z), lx = x - OX, lz = z - OZ, cd = coreDist(x, z, u);
  if (ONE && cd > 6000) return -1e4;
  let h = SHELF + 3 * fbm(lx * 0.0009 + 3.1, lz * 0.0009 - 1.7, 2) + flank(cd);
  // the Long Reef, tapered at its two ends and blended into the shelf behind its back slope
  const w = sm(LONG_REEF.half, LONG_REEF.half - 900, Math.abs(lz)) * sm(-BACK - 200, -BACK + 50, u);
  if (w > 0) {
    let r = reef(u);
    if (u > -260 && u < 240) {   // spurs and grooves on the front, rubble on the flat and the terrace
      r += 1.2 * N(lx * 0.03 + 1.3, lz * 0.03 - 2.2) * sm(-260, -120, u) + 2.2 * N(lz * 0.045 + 4.1, u * 0.012) * sm(10, 60, u) * sm(240, 140, u);
      if (u > -160 && u < 40) r = Math.min(r, -0.35);   // the crest is awash, never land
    }
    h = mix(h, r, w);
  }
  return h;
}
export function seabed(x, z) {
  const ab = abyss(x, z), h = Math.max(chainFloor(x, z), ab);   // the chain stands on the abyss
  const d = Math.hypot(x - OX, z - OZ);
  return d <= BLEND[0] ? h : mix(h, ab, sm(BLEND[0], BLEND[1], d));
}
