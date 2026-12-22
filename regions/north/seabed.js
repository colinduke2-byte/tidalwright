// Tidewright: the cold north's sea floor (Phase 13, task 1.1; docs/PHASE13.md section 3). The package's `seabed(x, z)`, in
// region-local metres. It owns every water depth in the region, Longfjord's channel included: the generators (task 1.2) draw
// their land over it and give it back where they have no land (islands/plan.js header).
//
//   the coast shelf  round Longfjord (its capsule, plan.js coast()) the floor falls from about 30 m at the shore to 95 m 1.5 km
//                    out and 150 m by 3.5 km, then down the slope to the open floor
//   the fjord        along the channel (plan.js frame(): s up the fjord from the mouth, t across it, under 1 in the channel), a
//                    U-shaped trough: the Sill at the mouth (crest about 25 m at s 220), the basin 200 to 260 m deep from about
//                    s 1300 to 5600, rising to about 75 m at the Ice Wall's foot (s 7000). Outside the mouth it fades into the
//                    coast shelf. Off Ravenhithe a shelf of 8 to 40 m runs out 220 m from the shore: the quay and the anchorage.
//   Kelp Sound       the Skerries stand on a bank about 11 m deep at the middle, 15 m at 1 km, 30 m at 1.9 km, falling off past
//                    2.8 km; the Herring Grounds lie on its edge toward the mouth, 40 to 110 m
//   the open floor   the open sea's floor (regions/open/region.js, at the global place) is the abyss under all of it, and the
//                    whole field blends into it between 12.5 and 15.8 km from the centre, inside the ring (furthest island edge
//                    plus 7500 m, about 16.7 km), so a sounding does not jump at the crossing
import { N, fbm, sm, mix, profile } from '../../islands/common.js';
import { seabed as openSeabed } from '../open/region.js';
import { MADE_AT, SKERRIES, FJORD } from './layout.js';
import { ONE, shiftOf } from '../../places.js';

const { x: OX, z: OZ } = shiftOf('north-longfjord'), KS = shiftOf('north-skerries');   // the noise is read in the metres each was made in

export const SHELF = -30;               // the floor at Longfjord's shore, where the outer coast's slopes reach the seabed
export const BANK = -11;                // Kelp Sound's bank under the skerries, at its middle
export const BLEND = [12500, 15800];    // m from the centre: the field becomes the open floor over this span

/** The open floor under the north, at a region-local place. */
export const abyss = (x, z) => openSeabed(x - OX + MADE_AT.x, z - OZ + MADE_AT.z);

const coastFloor = profile([[0, SHELF], [400, -55], [1500, -95], [3500, -150], [5000, -420], [7500, -1150], [9500, -1450]]);
const bank = ONE ? profile([[0, BANK], [1000, -15], [1500, -28], [2100, -90], [3200, -400], [5000, -1300]])   // (in the one sea the bank stops short of Gullhaven)
  : profile([[0, BANK], [1000, -15], [1900, -30], [2800, -90], [4000, -400], [6000, -1300]]);
/** The fjord's depth on its axis (m, positive down) by s, metres up from the mouth. */
export const AXIS = profile([[-700, 45], [-200, 38], [80, 27], [220, 25], [380, 27], [520, 34], [800, 90], [1300, 200], [2200, 238],
  [3500, 252], [4800, 245], [5600, 225], [6300, 190], [6800, 120], [7000, 75], [7300, 60]]);
const T = FJORD.town;

/** The fjord's floor at a place (null away from the channel): the trough across it, the Sill, the harbour shelf. */
export function fjordFloor(x, z) {
  const { s, u, t } = FJORD.frame(x, z);
  if (s < -900 || s > FJORD.len + 300 || t > 1.6) return null;
  let h = t < 1 ? -AXIS(s) * (1 - t * t * t) : 0;   // the U trough, its sides steepening to the walls' foot
  if (t < 1) h += 1.2 * N((x - OX) * 0.02 + 2.7, (z - OZ) * 0.02 - 1.1) * sm(0.2, 0.6, t) * sm(1, 0.85, t);   // rubble on the sides, not on the Sill's crest
  // the harbour shelf off Ravenhithe: the town's side of the channel, from the shore 220 m out
  const g = FJORD.halfW(s) - u * T.side, along = Math.abs(s - T.s);   // g: metres out from the town's shore
  if (t < 1 && along < 420) h = mix(h, Math.max(h, -(8 + 40 * (g / 220) ** 2)), sm(420, 250, along));
  return { h, s, t };
}

/** The north's own floor, with nothing under it: { h, own }, own 1 in the fjord's channel, where this floor rules whatever lies under
 *  (the one sea's floor, oneworld-land.js, lays it over the rest). */
const _nf = { h: 0, own: 0 };
export function northFloor(x, z, out = _nf) {
  const e = FJORD.coast(x, z), dk = Math.hypot(x - SKERRIES.sound.x, z - SKERRIES.sound.z);
  out.own = 0; if (ONE && e > 9500 && dk > 6000) { out.h = -1e4; return out; }
  let h = (e <= 0 ? SHELF : coastFloor(e)) + 4 * fbm((x - OX) * 0.0008 + 1.3, (z - OZ) * 0.0008 - 4.2, 2) * sm(-200, 600, e);
  h = Math.max(h, bank(dk) + 1.5 * N((x - KS.x) * 0.006 - 3.1, (z - KS.z) * 0.006 + 0.4));
  const F = fjordFloor(x, z);
  if (F) {
    // Inside the island's coast the trough is the floor (the walls stand on its sides, out to the shelf over half a channel's
    // width under them). Outside the coast, past the mouth, the trough only deepens the coast shelf, so it leaves no bar where
    // its sides run out to sea. Along: faded out past the mouth and behind the Ice Wall.
    const inside = sm(200, -200, e);
    const ch = F.t < 1 ? mix(Math.min(F.h, h), F.h, inside) : mix(h, mix(0, h, sm(1, 1.5, F.t)), inside);
    const w = sm(-900, -100, F.s) * sm(FJORD.len + 300, FJORD.len + 100, F.s);
    h = mix(h, ch, w); out.own = w;
  }
  out.h = h; return out;
}
export function seabed(x, z) {
  const ab = abyss(x, z), h = Math.max(northFloor(x, z).h, ab);   // the north stands on the abyss
  const d = Math.hypot(x - OX, z - OZ);
  return d <= BLEND[0] ? h : mix(h, ab, sm(BLEND[0], BLEND[1], d));
}
