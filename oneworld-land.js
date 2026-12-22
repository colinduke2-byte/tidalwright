// Tidewright: one connected sea, the rough version's ground (oneworld.js; loaded only with ?oneworld=1). The far islands' own
// generators and seabed profiles, unchanged and still in their package metres, moved to their places in the one sea.
//   oneFloor(homeSeabed)   the sea floor (x, z): the home sea's, bit for bit inside the home waters; past them it falls to a deep
//                          channel and then the open floor; the far coasts stand on that (the higher of the two wins)
//   farKinds()             { kind: module } whose shape, build and buildFar answer in sea metres
import * as THREE from 'three';
import { N, fbm, sm, mix, profile } from './islands/common.js';
import { FAR_ISLANDS, PLACE } from './oneworld.js';
import HOME_PKG from './regions/home/region.js';
import { LONG_REEF, crestX } from './regions/coral/layout.js';
import { FJORD } from './regions/north/layout.js';
import { fjordFloor } from './regions/north/seabed.js';
import { seabed as openSeabed } from './regions/open/region.js';

const HOME = HOME_PKG.atlas.islands, HOME_ZONES = HOME_PKG.atlas.zones;   // (read before oneworld-install.js adds the far ones)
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

// ---- the coral chain (regions/coral/seabed.js's profiles, the shelves drawn in so they stop short of the home waters) --------------
const SHELF = -34, BACK = 900, RW = PLACE['coral-ringwater'];
const flank = profile([[0, 0], [150, -18], [500, -200], [1200, -650], [2500, -1100], [4500, -1450]]);
const reef = profile([[-BACK, SHELF], [-520, -22], [-200, -6.5], [-130, -2.4], [-40, -1.5], [0, -1.1], [40, -3], [80, -9], [112, -23],
  [140, -29], [205, -34.5], [235, -40], [265, -80], [320, -170], [400, -335], [600, -520], [1000, -760], [2500, -1150]]);
const CORE = FAR_ISLANDS.filter((I) => I.id.startsWith('coral')).map((I) => ({ x: I.x, z: I.z, R: I.r * (I.kind === 'ringatoll' ? 1.62 : 1.9) }));
function coralFloor(x, z) {
  const lx = x - RW.x, lz = z - RW.z, u = lx - crestX(lz);   // the Long Reef in its own metres
  let s = Infinity;
  for (const C of CORE) s = Math.min(s, Math.hypot(x - C.x, z - C.z) - C.R);
  const ax = u > 0 ? u : u < -BACK ? -BACK - u : 0, az = Math.max(0, Math.abs(lz) - LONG_REEF.z1), d = Math.max(0, Math.min(s, Math.hypot(ax, az)));
  if (d > 5000) return -1e4;
  let h = SHELF + 3 * fbm(lx * 0.0009 + 3.1, lz * 0.0009 - 1.7, 2) + flank(d);
  const w = sm(LONG_REEF.z1, LONG_REEF.z1 - 900, Math.abs(lz)) * sm(-BACK - 200, -BACK + 50, u);
  if (w > 0) {
    let r = reef(u);
    if (u > -260 && u < 240) {
      r += 1.2 * N(lx * 0.03 + 1.3, lz * 0.03 - 2.2) * sm(-260, -120, u) + 2.2 * N(lz * 0.045 + 4.1, u * 0.012) * sm(10, 60, u) * sm(240, 140, u);
      if (u > -160 && u < 40) r = Math.min(r, -0.35);
    }
    h = mix(h, r, w);
  }
  return h;
}

// ---- the north (regions/north/seabed.js's profiles; the bank under the skerries falls off sooner, so it stops short of Gullhaven) ---
const LF = PLACE['north-longfjord'], SK = FAR_ISLANDS.find((I) => I.id === 'north-skerries');
const coastFloor = profile([[0, -30], [400, -55], [1200, -110], [2500, -260], [4000, -600], [6000, -1300]]);
const bank = profile([[0, -11], [1000, -15], [1500, -28], [2100, -90], [3200, -400], [5000, -1300]]);
function northFloor(x, z) {
  const lx = x - LF.x, lz = z - LF.z, e = FJORD.coast(lx, lz), ds = Math.hypot(x - SK.x, z - SK.z);
  if (e > 6000 && ds > 5000) return { h: -1e4, own: 0 };
  let h = (e <= 0 ? -30 : coastFloor(e)) + 4 * fbm(lx * 0.0008 + 1.3, lz * 0.0008 - 4.2, 2) * sm(-200, 600, e);
  h = Math.max(h, bank(ds) + 1.5 * N((x - SK.x) * 0.006 - 3.1, (z - SK.z) * 0.006 + 0.4));
  let own = 0;
  const F = e < 1200 ? fjordFloor(lx, lz) : null;
  if (F) {   // (regions/north/seabed.js seabed: the trough is the floor inside the coast, and only deepens the shelf outside it)
    const inside = sm(200, -200, e), ch = F.t < 1 ? mix(Math.min(F.h, h), F.h, inside) : mix(h, mix(0, h, sm(1, 1.5, F.t)), inside);
    const w = sm(-900, -100, F.s) * sm(FJORD.len + 300, FJORD.len + 100, F.s);
    h = mix(h, ch, w); own = w;
  }
  return { h, own };
}
export function oneFloor(homeSeabed) {
  return (x, z) => {
    const q = homeOut(x, z), base = homeSeabed(x, z);
    if (q <= 0) return base;                                     // the home waters, exactly as they were
    const ab = Math.max(base + drop(q), Math.min(base, openSeabed(x, z)));
    const n = northFloor(x, z);
    return Math.max(n.own > 0 ? mix(Math.max(ab, n.h), n.h, n.own) : Math.max(ab, n.h), coralFloor(x, z));
  };
}

// ---- the islands: each generator in its own metres, moved --------------------------------------------------------------------------
const shiftAll = (L, dx, dz) => (L || []).map((o) => { const q = { ...o }; for (const k of ['x', 'x0', 'x1']) if (typeof q[k] === 'number') q[k] += dx; for (const k of ['z', 'z0', 'z1']) if (typeof q[k] === 'number') q[k] += dz;
  if (o.berth && typeof o.berth === 'object' && typeof o.berth.x === 'number') q.berth = { ...o.berth, x: o.berth.x + dx, z: o.berth.z + dz }; return q; });
function adapt(mod) {
  const own = (I) => ({ L: I.src || I, dx: PLACE[I.id].x, dz: PLACE[I.id].z });
  const local = (ctx, dx, dz) => ({ ...ctx, groundAt: (x, z) => ctx.groundAt(x + dx, z + dz) });
  const carry = (o, dx, dz) => { const g = new THREE.Group(); g.name = 'oneworld-moved'; g.position.set(dx, 0, dz); g.add(o); g.updateMatrixWorld(true); return g; };
  function done(r, dx, dz) {
    if (!r) return r;
    const q = { ...r };
    if (r.group) q.group = carry(r.group, dx, dz);
    if (r.far && r.far.isObject3D) q.far = carry(r.far, dx, dz);
    for (const k of ['obstacles', 'boxes', 'walk', 'docks', 'landmarks']) q[k] = shiftAll(r[k], dx, dz);
    if (r.update) q.update = (dt, t, f) => r.update(dt, t, { x: f.x - dx, y: f.y, z: f.z - dz });
    if (r.dispose) q.dispose = () => r.dispose();
    return q;
  }
  return {
    shape(I) {
      const { L, dx, dz } = own(I), s = mod.shape(L), pf = s.color || s.paint;
      return { ...s, height: (x, z) => s.height(x - dx, z - dz), color: pf ? (x, z, h, ny, out) => pf.call(s, x - dx, z - dz, h, ny, out) : undefined, paint: undefined };
    },
    build(I, ctx) {
      const { L, dx, dz } = own(I), r = mod.build(L, local(ctx, dx, dz));
      if (!r || typeof r.next !== 'function') return done(r, dx, dz);
      return (function* () { let s; while (!(s = r.next()).done) yield; return done(s.value, dx, dz); })();
    },
    buildFar: mod.buildFar ? (I, ctx) => {
      const { L, dx, dz } = own(I), r = mod.buildFar(L, local(ctx, dx, dz)); if (!r) return r;
      return r.isObject3D ? carry(r, dx, dz) : { ...r, group: carry(r.group, dx, dz) };
    } : undefined,
  };
}
export async function farKinds() {
  const [a, b, c, d] = await Promise.all([import('./regions/coral/islands/ringatoll.js'), import('./regions/coral/islands/highisle.js'), import('./regions/north/islands/fjordland.js'), import('./regions/north/islands/skerries.js')]);
  return { ringatoll: adapt(a), highisle: adapt(b), fjordland: adapt(c), skerries: adapt(d) };
}
