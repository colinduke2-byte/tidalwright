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
/** Metres outside the home waters (0 inside: the floor there is the home sea's own). */
export function homeOut(x, z) {
  let d = Infinity;
  for (const K of KEEP) d = Math.min(d, Math.hypot(x - K.x, z - K.z) - K.r);
  for (const Z of DEEP) { const dx = x - Z.x, dz = z - Z.z, u = (dx * Z.c + dz * Z.s) / Z.rx, v = (-dx * Z.s + dz * Z.c) / Z.rz, q = Math.hypot(u, v); d = Math.min(d, (q - 1) * Math.min(Z.rx, Z.rz)); }
  return Math.max(0, d);
}
const drop = profile([[0, 0], [300, -25], [900, -110], [2200, -190], [3500, -520], [6000, -1300]]);   // added to the home floor outside the home waters


export function oneFloor(homeSeabed) {
  return (x, z) => {
    const q = homeOut(x, z), base = homeSeabed(x, z);
    if (q <= 0) return base;                                     // the home waters, exactly as they were
    const ab = Math.max(base + drop(q), Math.min(base, openSeabed(x, z)));
    const n = northFloor(x, z), nh = n.h;
    return Math.max(n.own > 0 ? mix(Math.max(ab, nh), nh, n.own) : Math.max(ab, nh), chainFloor(x, z));
  };
}
export async function farKinds() {
  const [ringatoll, highisle, fjordland, skerries] = await Promise.all([import('./regions/coral/islands/ringatoll.js'), import('./regions/coral/islands/highisle.js'), import('./regions/north/islands/fjordland.js'), import('./regions/north/islands/skerries.js')]);
  return { ringatoll, highisle, fjordland, skerries };
}
