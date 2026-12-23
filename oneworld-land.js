// Tidewright: one connected sea, the sea floor (oneworld.js header).
//   oneFloor(homeSeabed)   the sea floor (x, z): the home sea's, bit for bit inside the home waters; past them it falls to a deep
//                          channel and then the open floor; the far coasts stand on that (the higher of the two wins). Their own floors
//                          are regions/coral/seabed.js chainFloor and regions/north/seabed.js northFloor
//   farKinds()             the far islands' generators by kind (regions/*/islands/)
//   homeOut(x, z)          metres outside the home waters
import { mix, profile } from './islands/common.js';
import HOME_PKG from './regions/home/region.js';
import { FAR_ISLANDS, FAR_ZONES } from './oneworld.js';
import { chainFloor } from './regions/coral/seabed.js';
import { northFloor } from './regions/north/seabed.js';
import { seabed as openSeabed } from './regions/open/region.js';

const HOME = HOME_PKG.atlas.islands.filter((I) => !FAR_ISLANDS.includes(I)), HOME_ZONES = HOME_PKG.atlas.zones.filter((Z) => !FAR_ZONES.includes(Z));
// ---- the home waters --------------------------------------------------------------------------------------------------------------
const KEEP = [...HOME.map((I) => ({ x: I.x, z: I.z, r: I.r * 1.6 + 500 })), ...HOME_ZONES.filter((Z) => Z.kind !== 'deep').map((Z) => ({ x: Z.x, z: Z.z, r: (Z.r ?? Math.max(Z.rx, Z.rz)) + 300 })),
  { x: 0, z: 0, r: 5200 }, { x: 600, z: 5200, r: 3200 }];   // (the last two: everything placed by hand between the islands)
const DEEP = HOME_ZONES.filter((Z) => Z.kind === 'deep').map((Z) => ({ ...Z, c: Math.cos(Z.rot || 0), s: Math.sin(Z.rot || 0) }));
// (asked for every point of ground there is, thousands a frame: a place's own circle is looked at first with a square, and its root
// taken only when it could be the nearest; the last nearest first, since the next point is beside this one. The answer is the same.)
// Rows of plain numbers, not objects: the places' records come from several tables with whole and broken numbers in them, and V8 threw the
// optimised homeOut away on them hundreds of times a minute ("instance migration failed"), running it slow in between.
const KP = new Float64Array(KEEP.flatMap((K) => [K.x, K.z, K.r])), DP = new Float64Array(DEEP.flatMap((Z) => [Z.x, Z.z, Z.c, Z.s, Z.rx, Z.rz, Math.min(Z.rx, Z.rz)]));
let near = 0;
/** Metres outside the home waters (0 inside: the floor there is the home sea's own). */
export function homeOut(x, z) {
  let d = Math.hypot(x - KP[near], z - KP[near + 1]) - KP[near + 2]; if (d <= 0) return 0;
  for (let i = 0; i < KP.length; i += 3) {
    const r = KP[i + 2], dx = x - KP[i], dz = z - KP[i + 1], e = d + r;
    if (dx * dx + dz * dz > e * e * 1.000001) continue;
    const q = Math.hypot(dx, dz) - r; if (q < d) { d = q; near = i; if (d <= 0) return 0; }
  }
  for (let i = 0; i < DP.length; i += 7) {
    const c = DP[i + 2], s = DP[i + 3], m = DP[i + 6], dx = x - DP[i], dz = z - DP[i + 1], u = (dx * c + dz * s) / DP[i + 4], v = (-dx * s + dz * c) / DP[i + 5], e = d / m + 1;
    if (u * u + v * v > e * e * 1.000001) continue;
    d = Math.min(d, (Math.hypot(u, v) - 1) * m); if (d <= 0) return 0;
  }
  return d;
}
const drop = profile([[0, 0], [300, -25], [900, -110], [2200, -190], [3500, -520], [6000, -1300]]);   // added to the home floor outside the home waters

/** m: the home sea's floor lies under this everywhere (terrain.js: the flats, its highest zone, come to -2.5 + 0.9 N + 0.35 N, and N stays within 2). */
const HOME_TOP = 0.5;
export function oneFloor(homeSeabed) {
  return (x, z) => {
    const q = homeOut(x, z);
    if (q <= 0) return homeSeabed(x, z);                         // the home waters, exactly as they were
    const n = northFloor(x, z), nh = n.h, no = n.own, c = chainFloor(x, z), far = Math.max(nh, c);
    // the home floor is never above HOME_TOP: where a far coast's floor stands clear of it, it is the answer and the home one is not asked for
    if (!(no > 0) && far > -700 && far >= HOME_TOP + drop(q)) return far;
    const base = homeSeabed(x, z), own = base + drop(q), ab = own > -700 ? own : Math.max(own, Math.min(base, openSeabed(x, z)));   // (the open floor is never above -712 m: not asked for where it cannot matter)
    return Math.max(no > 0 ? mix(Math.max(ab, nh), nh, no) : Math.max(ab, nh), c);
  };
}
export async function farKinds() {
  const [ringatoll, highisle, fjordland, skerries] = await Promise.all([import('./regions/coral/islands/ringatoll.js'), import('./regions/coral/islands/highisle.js'), import('./regions/north/islands/fjordland.js'), import('./regions/north/islands/skerries.js')]);
  return { ringatoll, highisle, fjordland, skerries };
}
