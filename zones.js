// Tidewright sea zones (Phase 3): zone set dressing streamed near the focus, and the water colour by zone.
//
//   createZones({ scene, world, ocean, camera, buildReefFor? }) -> {   (buildReefFor: see 'outer reefs' below)
//     update(dt, t, focus, mode)  call every frame AFTER sky.update (and weather): streams the dressing near `focus`
//                                 ({x, y?, z}: the boat or the player) and tints the water for the zone around it.
//                                 mode: player mode ('helm', 'walk', 'swim', 'dive', 'crew'); underwater extras need 'dive'.
//     tintAt(x, z, out)           zone tint at a point: out = newTint() gets colour multipliers for the surface water
//                                 (shallow, mid, deep) and the underwater fade (uwShallow, uwDeep), clarity and caustic
//                                 factors, and the zone weights (out.w.kelp ...). Pure; no allocation.
//     collide(p, r)               pushes a diver (THREE.Vector3, radius r) out of the wreck hulls; true when it moved p.
//     weights                     zone weights at the focus (smoothed): { reef, kelp, open, deep, wreck, flats }
//     wrecks, stats, dispose()
//   }
// Systems: kelp forest (tall swaying giant kelp with a surface canopy, rocks, light shafts), wreck field (galleon,
// schooner, steamer, an upturned fishing boat, with debris and growth), deep trench (wall outcrops and sea whips on
// steep slopes, marine snow), seagrass flats (meadows), open ocean (floating sargassum rafts). The outer reefs (atoll,
// cays) are built by the reef owner through the buildReefFor hook. Everything is seeded per cell, so a place looks the same every visit.
// Budget: streamed by cells around the focus, cells built a few per frame (a time budget per frame), instanced
// (one draw call per kind), matrices written straight into the instance arrays, nothing allocated per frame
// once a cell is built; far cells are dropped and wrecks beyond 900 m are disposed.
import * as THREE from 'three';
import { ringOn } from './islands/common.js';
import { wreckLook } from './coral-look.js';
import { SHARED, makeToonMaterial } from './shared.js';
import { zones as regionZones, wrecks as regionWrecks, onWorldChange, life as regionLife } from './region.js';
import { ONE, climateAt, SEA_TINT } from './oneworld.js';
import { atHome } from './regiongate.js';   // Phase 11 (2.5): the current region's zones and wrecks
import { onShift } from './origin.js';
import { WRECKS as HOME_WRECKS } from './regions/home/wrecks.js';
import { SITES } from './sealife.js';
import { touch } from './watertouch.js';   // weed rafts part for her bow
import { frameBudget } from './lod.js';
// Upload only the used part of an instance buffer (three r160 update ranges); nothing when none is used.
const upTo = (a, n) => { if (n > 0) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } };

const TAU = Math.PI * 2, V3 = THREE.Vector3;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const C = (h) => new THREE.Color(h);
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const cellSeed = (ix, iz, salt) => (Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ Math.imul(salt, 83492791)) >>> 0;
const PERM = (() => { const r = mulberry(9091), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } return Uint8Array.from([...p, ...p]); })();
const GX = [1, -1, 1, -1, 0.7071, -0.7071, 0.7071, -0.7071], GY = [1, 1, -1, -1, 0.7071, 0.7071, -0.7071, -0.7071];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function N(x, y) {   // 2D gradient noise, about -1..1
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255, u = fade(xf), v = fade(yf);
  const a = PERM[PERM[X] + Y] & 7, b = PERM[PERM[X] + Y + 1] & 7, c = PERM[PERM[X + 1] + Y] & 7, d = PERM[PERM[X + 1] + Y + 1] & 7;
  const n00 = GX[a] * xf + GY[a] * yf, n10 = GX[c] * (xf - 1) + GY[c] * yf, n01 = GX[b] * xf + GY[b] * (yf - 1), n11 = GX[d] * (xf - 1) + GY[d] * (yf - 1);
  return (n00 + u * (n10 - n00) + v * (n01 + u * (n11 - n01) - (n00 + u * (n10 - n00)))) * 1.35;
}

// =====================================================================================================
// 1. Zone geometry: signed distance and smooth weights
// =====================================================================================================
export const KINDS = ['open', 'reef', 'kelp', 'deep', 'wreck', 'flats'];
// ZG: the current region's zones with their rotation and edge, rebuilt on a region change (2.5; the atlas ZONES at home).
const zoneGeo = (list) => list.map((Z) => ({ Z, c: Math.cos(Z.rot || 0), s: Math.sin(Z.rot || 0), edge: Z.kind === 'deep' ? 260 : Z.kind === 'flats' ? 120 : 170 }));
let ZG = zoneGeo(regionZones());
/** Signed distance to a zone's edge in metres (negative inside). Ellipses use a scaled approximation. */
export function zoneDist(Z, x, z, g) {
  const dx = x - Z.x, dz = z - Z.z;
  if (Z.r != null) return Math.hypot(dx, dz) - Z.r;
  const c = g ? g.c : Math.cos(Z.rot || 0), s = g ? g.s : Math.sin(Z.rot || 0), u = (dx * c + dz * s) / Z.rx, v = (-dx * s + dz * c) / Z.rz;
  return (Math.hypot(u, v) - 1) * Math.min(Z.rx, Z.rz);
}
/** Zone weights at a point, blended over each zone's edge (later zones win, like atlas zoneAt). */
function weightsAt(x, z, out, edgeK = 1) {
  for (const k of KINDS) out[k] = 0;
  out.open = 1;
  for (const g of ZG) {
    const d = zoneDist(g.Z, x, z, g), e = g.edge * edgeK;
    if (d > e) continue;
    const a = 1 - sm(-e, e, d);
    for (const k of KINDS) out[k] *= 1 - a;
    out[g.Z.kind] += a;
  }
  return out;
}
const newWeights = () => ({ open: 1, reef: 0, kelp: 0, deep: 0, wreck: 0, flats: 0 });
const nearZone = (kind, x, z, pad) => { for (const g of ZG) if (g.Z.kind === kind && zoneDist(g.Z, x, z, g) < pad) return true; return false; };

// =====================================================================================================
// 2. Water tint by zone. Targets are daytime colours; they are applied as multipliers on whatever sky.js (and the
// weather) set this frame, so night, dusk and storms keep working.
// =====================================================================================================
const DAY = { shallow: C('#38c9c0'), mid: C('#1b8fb2'), deep: C('#0d3550'), uwShallow: C('#34bce0'), uwDeep: C('#062c66') };   // (= sky.js DAY)
const TINT_DEF = {
  open:  { mid: '#1670b4', deep: '#0b2e5c', uwShallow: '#2eb2e2', uwDeep: '#052a68', clarity: 1.15, caustic: 1 },
  reef:  { clarity: 1, caustic: 1 },
  kelp:  { shallow: '#3cb8a0', mid: '#1d7f86', deep: '#0d3a40', uwShallow: '#48b49a', uwDeep: '#0e4440', clarity: 0.95, caustic: 0.85 },
  deep:  { shallow: '#2a90b4', mid: '#0e4c8c', deep: '#061a42', uwShallow: '#2282c4', uwDeep: '#051a44', clarity: 1.1, caustic: 0.75 },
  wreck: { mid: '#1a8299', deep: '#0e3a52', uwShallow: '#36aac4', uwDeep: '#0c3452', clarity: 0.92, caustic: 0.9 },
  flats: { shallow: '#62c6a0', mid: '#3a9a8c', deep: '#1e5a58', uwShallow: '#78b890', uwDeep: '#24584a', clarity: 0.55, caustic: 0.85 },
};
const TINT = {};
for (const k of KINDS) {
  const d = TINT_DEF[k], t = { clarity: d.clarity, caustic: d.caustic };
  for (const key of ['shallow', 'mid', 'deep', 'uwShallow', 'uwDeep']) {
    const c = d[key] ? C(d[key]) : DAY[key].clone(), b = DAY[key];
    t[key] = new THREE.Color(c.r / Math.max(b.r, 1e-3), c.g / Math.max(b.g, 1e-3), c.b / Math.max(b.b, 1e-3));
  }
  TINT[k] = t;
}
export function newTint() {
  return { shallow: new THREE.Color(1, 1, 1), mid: new THREE.Color(1, 1, 1), deep: new THREE.Color(1, 1, 1), uwShallow: new THREE.Color(1, 1, 1),
    uwDeep: new THREE.Color(1, 1, 1), clarity: 1, caustic: 1, w: newWeights() };
}
const TKEYS = ['shallow', 'mid', 'deep', 'uwShallow', 'uwDeep'];
// The one connected sea: the open, deep and reef water of the coral chain and the north take their own surface colours there (oneworld.js
// SEA_TINT, the packages' look.tint), by how much of each climate rules at the place. Kelp, wrecks and flats keep their kind's colour, unless the package gives its kelp one (the north).
const PLACE_TINT = {};
for (const [id, T] of Object.entries(SEA_TINT)) {
  const q = (c, b) => { const a = C(c); return new THREE.Color(a.r / Math.max(b.r, 1e-3), a.g / Math.max(b.g, 1e-3), a.b / Math.max(b.b, 1e-3)); };
  PLACE_TINT[id] = { open: { shallow: q(T.shallow, DAY.shallow), mid: q(T.open, DAY.mid), deep: q(T.deep, DAY.deep) } };
  if (T.kelp) { PLACE_TINT[id].kelp = { shallow: q(T.kelp, DAY.shallow), mid: q(T.open, DAY.mid).lerp(q(T.kelp, DAY.mid), 0.25), deep: q(T.deep, DAY.deep) }; PLACE_TINT[id].wreck = { ...PLACE_TINT[id].open, uwShallow: TINT.wreck.uwShallow.clone().lerp(TINT.deep.uwShallow, 0.7), uwDeep: TINT.wreck.uwDeep.clone().lerp(TINT.deep.uwDeep, 0.7) }; }   // (the north's kelp ground: a slate green, not the warm sea's)
  PLACE_TINT[id].reef = PLACE_TINT[id].open; PLACE_TINT[id].deep = { shallow: PLACE_TINT[id].open.shallow, mid: q(T.open, DAY.mid).lerp(q(T.deep, DAY.mid), 0.35), deep: PLACE_TINT[id].open.deep };
}
const _cl = { home: 1, coral: 0, north: 0 };
export function tintAt(x, z, out = newTint(), edgeK = 1) {
  const cl = ONE && atHome() ? climateAt(x, z, _cl) : null, far = cl && cl.home < 1 ? (cl.north > 0 ? 'north' : 'coral') : null, fw = far ? 1 - cl.home : 0;
  const w = weightsAt(x, z, out.w, edgeK);
  for (const key of TKEYS) out[key].setRGB(0, 0, 0);
  out.clarity = 0; out.caustic = 0;
  for (const k of KINDS) {
    const a = w[k]; if (a <= 0) continue;
    const T = TINT[k];
    for (const key of TKEYS) { const c = out[key], m = T[key]; c.r += m.r * a; c.g += m.g * a; c.b += m.b * a; }
    const F = far && PLACE_TINT[far][k];
    if (F) for (const key of TKEYS) if (F[key]) { const c = out[key], m = T[key], f = F[key]; c.r += (f.r - m.r) * a * fw; c.g += (f.g - m.g) * a * fw; c.b += (f.b - m.b) * a * fw; }
    out.clarity += T.clarity * a; out.caustic += T.caustic * a;
  }
  return out;
}

// =====================================================================================================
// 3. Wreck layout (pure, from the atlas): sealife homes groupers, amberjacks and morays on these.
// =====================================================================================================
export const WRECKS = HOME_WRECKS;   // the home sea's wrecks (moved to regions/home/wrecks.js in 2.5; the same array)
// The current region's wrecks (its package's atlas.wrecks; the home list at home) are what zones.js builds and sealife homes
// fish on: SITES.wreck is refilled on a region change (below).
function fillWreckSites() { SITES.wreck.length = 0; for (const W of regionWrecks()) SITES.wreck.push({ x: W.x, z: W.z, r: W.r, id: W.id }); }
fillWreckSites();
onWorldChange(() => { ZG = zoneGeo(regionZones()); fillWreckSites(); });   // (before createZones' own listener: modules load first)

// =====================================================================================================
// 4. Geometry builder: flat-shaded triangles with vertex colours (+ optional reef attributes)
// =====================================================================================================
const _v = new V3(), _w = new V3(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _s = new V3();
function mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) { _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); return _m4.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); }
const NONINDEXED = new WeakMap();   // indexed source geometry -> its non-indexed copy (CPU only, never uploaded)
class Mesher {
  constructor(seed = 1) { this.p = []; this.c = []; this.rng = mulberry(seed); }
  tri(ax, ay, az, bx, by, bz, cx, cy, cz, col) {
    this.p.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    for (let k = 0; k < 3; k++) this.c.push(col.r, col.g, col.b);
  }
  quad(a, b, c, d, col) { this.tri(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, col); this.tri(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z, col); }
  /** Adds a three.js geometry through matrix m; color is a Color or fn(v) -> Color. */
  add(geo, m, color, jitter = 0) {
    let g = geo;
    if (geo.index) { g = NONINDEXED.get(geo); if (!g) { g = geo.toNonIndexed(); NONINDEXED.set(geo, g); } }   // shared shapes convert once
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i += 3) {
      const j = jitter ? 1 + (this.rng() - 0.5) * jitter : 1;
      for (let k = 0; k < 3; k++) {
        _v.fromBufferAttribute(P, i + k); if (m) _v.applyMatrix4(m);
        const c = typeof color === 'function' ? color(_v) : color;
        this.p.push(_v.x, _v.y, _v.z); this.c.push(c.r * j, c.g * j, c.b * j);
      }
    }
    return this;
  }
  get tris() { return this.p.length / 9; }
  /** post(nx, ny, nz, x, y, z, col) may recolour a triangle in place (growth on top faces and so on). */
  geometry(post) { const it = this.geometryGen(post); let s; do s = it.next(); while (!s.done); return s.value; }
  // the same, as a generator that yields every ~1500 triangles (so big wrecks can be finished over several frames)
  *geometryGen(post) {
    const P = new Float32Array(this.p), Cc = new Float32Array(this.c), Nn = new Float32Array(P.length), col = new THREE.Color();
    for (let i = 0; i < P.length; i += 9) {
      if (i && i % 13500 === 0) yield;
      const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2], vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (let k = 0; k < 9; k += 3) { Nn[i + k] = nx; Nn[i + k + 1] = ny; Nn[i + k + 2] = nz; }
      if (post) {
        for (let k = 0; k < 9; k += 3) {
          col.setRGB(Cc[i + k], Cc[i + k + 1], Cc[i + k + 2]);
          post(nx, ny, nz, P[i + k], P[i + k + 1], P[i + k + 2], col);
          Cc[i + k] = col.r; Cc[i + k + 1] = col.g; Cc[i + k + 2] = col.b;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    g.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
    g.computeBoundingSphere();
    return g;
  }
}
function tubeGeo(pts, radii, sides = 5, cap = true) {
  const pos = [], idx = [], n = pts.length, T = new V3(), N1 = new V3(), B1 = new V3(), up = new V3(0, 1, 0), alt = new V3(1, 0, 0), N0 = new V3(), T0 = new V3();
  for (let i = 0; i < n; i++) {
    T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    N1.crossVectors(Math.abs(T.y) > 0.95 ? alt : up, T).normalize(); if (i) ringOn(N1, T, N0, T0); N0.copy(N1); T0.copy(T); B1.crossVectors(T, N1);
    for (let k = 0; k < sides; k++) { const a = (k / sides) * TAU, c = Math.cos(a) * radii[i], s = Math.sin(a) * radii[i]; pos.push(pts[i].x + N1.x * c + B1.x * s, pts[i].y + N1.y * c + B1.y * s, pts[i].z + N1.z * c + B1.z * s); }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const a = i * sides + k, b = i * sides + (k + 1) % sides, c = a + sides, d = b + sides; idx.push(a, b, c, b, d, c); }
  if (cap) {
    for (const [e, i0, dir] of [[pts[n - 1], (n - 1) * sides, 1], [pts[0], 0, -1]]) {
      const ap = pos.length / 3; pos.push(e.x, e.y, e.z);
      for (let k = 0; k < sides; k++) dir > 0 ? idx.push(i0 + k, i0 + (k + 1) % sides, ap) : idx.push(i0 + (k + 1) % sides, i0 + k, ap);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
function blobGeo(detail, rough, seed, flatBottom) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const k = 1 + rough * N(v.x * 1.9 + seed, v.y * 1.7 + v.z * 2.3 + seed * 0.7) + rough * 0.4 * N(v.x * 4.1 + v.z * 3.7, v.y * 4.3 + seed);
    v.multiplyScalar(k); if (flatBottom !== undefined && v.y < flatBottom) v.y = flatBottom;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
const unitBox = new THREE.BoxGeometry(1, 1, 1), unitCyl = (n) => new THREE.CylinderGeometry(1, 1, 1, n).translate(0, 0.5, 0);
const CYL8 = unitCyl(8), CYL6 = unitCyl(6), CYL12 = unitCyl(12);

// Writes a yaw + tilt + scale matrix straight into an instance array (no allocation).
function writeInst(a, o, x, y, z, yaw, sx, sy, sz, tx = 0, tz = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw), cx = Math.cos(tx), sx_ = Math.sin(tx), cz = Math.cos(tz), sz_ = Math.sin(tz);
  // R = Ry(yaw) * Rx(tx) * Rz(tz)
  const r00 = c * cz + s * sx_ * sz_, r01 = -c * sz_ + s * sx_ * cz, r02 = s * cx;
  const r10 = cx * sz_, r11 = cx * cz, r12 = -sx_;
  const r20 = -s * cz + c * sx_ * sz_, r21 = s * sz_ + c * sx_ * cz, r22 = c * cx;
  a[o] = r00 * sx; a[o + 1] = r10 * sx; a[o + 2] = r20 * sx; a[o + 3] = 0;
  a[o + 4] = r01 * sy; a[o + 5] = r11 * sy; a[o + 6] = r21 * sy; a[o + 7] = 0;
  a[o + 8] = r02 * sz; a[o + 9] = r12 * sz; a[o + 10] = r22 * sz; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}

// Sway material: vertices move with height (object y) times `amp`, phase from the instance position.
function swayToon(key, { amp = 0.05, speed = 1.2, pow = 2, side = THREE.DoubleSide, surge = 0, fill = 0 } = {}) {
  return makeToonMaterial({ vertexColors: true, side, key, onShader: (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
      float zsH = max(position.y, 0.0);
      #ifdef USE_INSTANCING
        vec3 zsIp = instanceMatrix[3].xyz;${fill ? `
        if (length(instanceMatrix[2].xyz) < 0.97 * length(instanceMatrix[0].xyz)) transformed.y *= 1.0 - smoothstep(${(fill * 0.6).toFixed(1)}, ${fill.toFixed(1)}, distance((modelMatrix * vec4(zsIp, 1.0)).xz, cameraPosition.xz));` : ''}
      #else
        vec3 zsIp = vec3(0.0);
      #endif
      float zsPh = uTime * ${speed.toFixed(3)} + zsIp.x * 0.13 + zsIp.z * 0.11;
      float zsK = ${amp.toFixed(4)} * pow(zsH, ${pow.toFixed(2)});
      float zsSurge = ${surge.toFixed(3)} * sin(uTime * 0.35 + zsIp.x * 0.004 + zsIp.z * 0.003);
      transformed.x += (sin(zsPh + zsH * 1.7) + zsSurge) * zsK;
      transformed.z += cos(zsPh * 0.83 + zsH * 1.3) * zsK * 0.7;`);
  } });
}

// =====================================================================================================
// 5. Cell streaming: cells within `radius` of the focus are built (a few per frame, under a time budget) and
// cells beyond radius + one cell are dropped. The owner rewrites its instance buffers when the set changes.
// =====================================================================================================
const CELL_MAX = { ms: 0 };   // longest single cell build so far (for the hitch test)
class CellStream {
  constructor(size, radius, build, salt) {
    Object.assign(this, { size, radius, build, salt }); this.cells = new Map(); this.version = 0; this.pending = []; this.order = [];
    this.lastActive = null; this.more = false; this.lx = 1e9; this.lz = 1e9;
    this.ox = 0; this.oz = 0;   // Phase 11: the grid's offset from local metres (the shifts of the moving origin so far; 0 at home)
  }
  /** The moving origin moved by (dx, dz): the cells keep their place in the sea (and their seeds); their records move. */
  shift(dx, dz) {
    this.ox += dx; this.oz += dz; this.lx -= dx; this.lz -= dz;
    for (const c of this.cells.values()) {
      c.cx -= dx; c.cz -= dz;
      if (c.data) for (const k in c.data) {
        const L = c.data[k]; if (!Array.isArray(L)) continue;
        for (let o = 0; o + 2 < L.length; o += REC) { L[o] -= dx; L[o + 2] -= dz; }
        const B = BAKED.get(L); if (B) for (let i = 0; i < B.n; i++) { B.m[i * 16 + 12] -= dx; B.m[i * 16 + 14] -= dz; }
      }
    }
    this.version++;
  }
  /** Another region (2.5): every cell goes; the next update builds the new sea's from scratch. */
  reset() { this.cells.clear(); this.pending.length = 0; this.lastActive = null; this.more = false; this.lx = 1e9; this.lz = 1e9; this.ox = 0; this.oz = 0; this.version++; }
  update(fx, fz, budgetMs, active = true) {   // budgetMs: ms, or a function asked once, only when a cell is waiting (lod.js ledger)
    const S = this.size, R = this.radius;
    let t0 = performance.now();
    // nothing to do unless the focus moved a few metres, cells are still pending or the zone switched on or off
    if (active === this.lastActive && !this.more && Math.abs(fx - this.lx) < 4 && Math.abs(fz - this.lz) < 4) return false;
    this.lastActive = active; this.lx = fx; this.lz = fz; this.more = false;
    let changed = false;
    const drop = (R + S * 1.5) ** 2;
    for (const c of this.cells.values()) {
      const dx = c.cx - fx, dz = c.cz - fz;
      if (!active || dx * dx + dz * dz > drop) { this.cells.delete(c.key); changed = true; }
    }
    if (active) {
      const ox = this.ox, oz = this.oz;   // (cell i's centre is (i + 0.5) * S - ox in local metres)
      const i0 = Math.floor((fx + ox - R) / S), i1 = Math.floor((fx + ox + R) / S), j0 = Math.floor((fz + oz - R) / S), j1 = Math.floor((fz + oz + R) / S);
      this.pending.length = 0;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const cx = (i + 0.5) * S - ox, cz = (j + 0.5) * S - oz, dx = cx - fx, dz = cz - fz, d2 = dx * dx + dz * dz;
        if (d2 > R * R) continue;
        const key = i * 100003 + j;
        if (!this.cells.has(key)) this.pending.push(d2, i, j);
      }
      // nearest first
      const order = this.order, pend = this.pending; order.length = 0;   // reused arrays
      for (let k = 0; k < pend.length; k += 3) order.push(k);
      order.sort(this.byDist || (this.byDist = (a, b) => pend[a] - pend[b]));
      if (order.length && typeof budgetMs === 'function') { budgetMs = budgetMs(); t0 = performance.now(); }
      for (const k of order) {
        if (performance.now() - t0 > budgetMs) { this.more = true; break; }
        const i = this.pending[k + 1], j = this.pending[k + 2], cx = (i + 0.5) * S - ox, cz = (j + 0.5) * S - oz;
        const tb = performance.now(), data = this.build(i, j, cx, cz, mulberry(cellSeed(i, j, this.salt)));
        if (data) for (const k in data) if (Array.isArray(data[k]) && data[k].length) bake(data[k]);   // matrices now, inside the budget
        const bm = performance.now() - tb; if (bm > CELL_MAX.ms) CELL_MAX.ms = bm;
        const key = i * 100003 + j; this.cells.set(key, { key, cx, cz, data });
        changed = true;
      }
    }
    if (changed) this.version++;
    return changed;
  }
}

// Instanced mesh with a growable item list; items are {x, y, z, yaw, sx, sy, sz, tx?, tz?, c?} in plain arrays.
function makeInstanced(geo, material, cap, name, { cast = false, colors = false } = {}) {
  const im = new THREE.InstancedMesh(geo, material, cap);
  im.count = 0; im.visible = false; im.frustumCulled = false; im.castShadow = cast; im.receiveShadow = true; im.name = name;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (colors) { im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); im.instanceColor.setUsage(THREE.DynamicDrawUsage); }
  im.userData.tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
  return im;
}
// Fills an InstancedMesh from flat records [x, y, z, yaw, sx, sy, sz, tx, tz, r, g, b] (12 floats each) across cells.
// Each record list is baked once into matrices and colours (cached per list), so a refresh only copies floats.
// With r2 >= 0 only items within sqrt(r2) of (fx, fz) are taken (inside = true) or only items beyond it (inside = false).
const REC = 12;
const BAKED = new WeakMap();
function bake(L) {
  let B = BAKED.get(L);
  if (B) return B;
  const n = L.length / REC, m = new Float32Array(n * 16), c = new Float32Array(n * 3);
  for (let i = 0, o = 0; i < n; i++, o += REC) {
    writeInst(m, i * 16, L[o], L[o + 1], L[o + 2], L[o + 3], L[o + 4], L[o + 5], L[o + 6], L[o + 7], L[o + 8]);
    c[i * 3] = L[o + 9]; c[i * 3 + 1] = L[o + 10]; c[i * 3 + 2] = L[o + 11];
  }
  B = { m, c, n }; BAKED.set(L, B);
  return B;
}
function fillFrom(im, cells, pick, fx = 0, fz = 0, r2 = -1, inside = true, n = 0) {   // n: keep what is already there and go on after it
  const a = im.instanceMatrix.array, cap = im.instanceMatrix.count, col = im.instanceColor ? im.instanceColor.array : null;
  for (const c of cells.values()) {
    const L = pick(c.data); if (!L || !L.length) continue;
    const B = bake(L), M = B.m, Cc = B.c;
    if (r2 < 0) {   // whole list: two block copies
      const k = Math.min(B.n, cap - n); if (k <= 0) break;
      a.set(k === B.n ? M : M.subarray(0, k * 16), n * 16);
      if (col) col.set(k === B.n ? Cc : Cc.subarray(0, k * 3), n * 3);
      n += k; continue;
    }
    for (let i = 0; i < B.n && n < cap; i++) {
      const o = i * 16, dx = M[o + 12] - fx, dz = M[o + 14] - fz;
      if ((dx * dx + dz * dz <= r2) !== inside) continue;
      const d = n * 16; for (let q = 0; q < 16; q++) a[d + q] = M[o + q];
      if (col) { col[n * 3] = Cc[i * 3]; col[n * 3 + 1] = Cc[i * 3 + 1]; col[n * 3 + 2] = Cc[i * 3 + 2]; }
      n++;
    }
  }
  im.count = n; im.visible = n > 0;
  upTo(im.instanceMatrix, n); if (col) upTo(im.instanceColor, n);
  return n;
}
const pushRec = (L, x, y, z, yaw, sx, sy, sz, tx = 0, tz = 0, c = null) => L.push(x, y, z, yaw, sx, sy, sz, tx, tz, c ? c.r : 1, c ? c.g : 1, c ? c.b : 1);

// =====================================================================================================
// 6. Shapes
// =====================================================================================================
// Giant kelp, normalised height 1 (the instance scales y to the water depth); x/z in metres. Several stipes rise
// from a holdfast, hung with blades and gas floats; the top 15% bends over and lies along the surface as canopy.
function kelpGeo(seed, stipes, blades, lod) {
  const b = new Mesher(seed), r = b.rng;
  const stipeC = C('#7a6a2c').multiplyScalar(1.3), bladeLo = C('#8a7428').multiplyScalar(1.35), bladeHi = C('#d0a83c').multiplyScalar(1.35), floatC = C('#c89a3a').multiplyScalar(1.4);
  const tc = new THREE.Color();
  // holdfast
  if (!lod) b.add(blobGeo(0, 0.35, seed, -0.2), mat(0, 0.005, 0, 0, 0, 0, 0.45, 0.012, 0.45), C('#5a4a26'));
  for (let k = 0; k < stipes; k++) {
    const a = r() * TAU, ox = Math.sin(a) * 0.25, oz = Math.cos(a) * 0.25, lean = (r() - 0.5) * 0.9, dir = r() * TAU;
    const cdx = Math.sin(dir), cdz = Math.cos(dir), canopyL = 2.5 + r() * 2.5;
    const pts = [];   // centre line: up to 0.86 in height, then along the surface
    const NS = lod ? 6 : 14;
    for (let j = 0; j <= NS; j++) { const s = j / NS, h = s * 0.86; pts.push([ox + lean * s * s, h, oz + Math.sin(s * 4 + k) * 0.25 * s]); }
    const NC = lod ? 2 : 5;
    for (let j = 1; j <= NC; j++) { const s = j / NC, last = pts[NS]; pts.push([last[0] + cdx * canopyL * s, 0.86 + 0.14 * Math.sin(s * Math.PI / 2), last[2] + cdz * canopyL * s]); }
    // stipe ribbon; on the canopy (lying on the surface) the far version widens into a flat golden mat
    const sx = Math.cos(dir + 1.2), sz = -Math.sin(dir + 1.2);
    for (let j = 0; j < pts.length - 1; j++) {
      const p0 = pts[j], p1 = pts[j + 1], canopy = p0[1] >= 0.859;
      if (canopy) {   // flat across the canopy direction so it reads as a mat from above
        const qx = -cdz, qz = cdx, w0 = lod ? 0.55 : 0.05, w1 = lod ? 0.45 : 0.05;
        tc.copy(bladeHi);
        b.tri(p0[0] - qx * w0, p0[1], p0[2] - qz * w0, p1[0] - qx * w1, p1[1], p1[2] - qz * w1, p1[0] + qx * w1, p1[1], p1[2] + qz * w1, tc);
        b.tri(p0[0] - qx * w0, p0[1], p0[2] - qz * w0, p1[0] + qx * w1, p1[1], p1[2] + qz * w1, p0[0] + qx * w0, p0[1], p0[2] + qz * w0, tc);
        continue;
      }
      const hw = lod ? 0.12 : 0.035, w0 = hw * (j < 1 ? 0.4 : 1), w1 = hw;
      tc.copy(stipeC).lerp(bladeLo, lod ? 0.5 : 0);
      b.tri(p0[0] - sx * w0, p0[1], p0[2] - sz * w0, p1[0] - sx * w1, p1[1], p1[2] - sz * w1, p1[0] + sx * w1, p1[1], p1[2] + sz * w1, tc);
      b.tri(p0[0] - sx * w0, p0[1], p0[2] - sz * w0, p1[0] + sx * w1, p1[1], p1[2] + sz * w1, p0[0] + sx * w0, p0[1], p0[2] + sz * w0, tc);
    }
    if (lod) continue;
    // blades: alternating leaves hanging off the stipe, a gas float at each base
    const nb = blades;
    for (let i = 0; i < nb; i++) {
      const u = 0.05 + 0.95 * (i + r() * 0.5) / nb, idx = Math.min(pts.length - 2, Math.floor(u * (pts.length - 1))), f = u * (pts.length - 1) - idx;
      const p0 = pts[idx], p1 = pts[idx + 1], px = mix(p0[0], p1[0], f), py = mix(p0[1], p1[1], f), pz = mix(p0[2], p1[2], f);
      const onCanopy = py > 0.86;
      const ba = dir + (i & 1 ? 1.6 : -1.6) + (r() - 0.5) * 1.2, L = 0.55 + r() * 0.35, W = 0.12 + r() * 0.06;
      const ex = Math.sin(ba), ez = Math.cos(ba), drop = onCanopy ? 0.0005 : 0.012 + r() * 0.01;
      const tx = px + ex * L, ty = py - drop, tz = pz + ez * L, mx = px + ex * L * 0.5, my = py - drop * 0.5, mz = pz + ez * L * 0.5;
      const wx = Math.cos(ba) * W, wz = -Math.sin(ba) * W;
      tc.copy(bladeLo).lerp(bladeHi, clamp(py, 0, 1) * 0.85 + (r() - 0.5) * 0.15);
      b.tri(px, py, pz, mx + wx, my, mz + wz, tx, ty, tz, tc);
      b.tri(px, py, pz, tx, ty, tz, mx - wx, my, mz - wz, tc);
      if (!onCanopy && (i % 2 === 0)) { const fr = 0.06; b.tri(px - fr, py, pz, px, py + 0.004, pz + fr, px + fr, py, pz, floatC); }
    }
  }
  return b.geometry();
}
// Turtle grass: straps as wide at the shoulder as at the foot, lying over together, pale where they leave the sand, brown and worn at the tip.
function seagrassGeo(seed, blades, segs) {
  const b = new Mesher(seed), r = b.rng, foot = C('#6f9a58').multiplyScalar(1.05), mid = C('#4a8a48').multiplyScalar(1.15), top = C('#8aa84c').multiplyScalar(1.15), tip = C('#9a7a48').multiplyScalar(1.1), tc = new THREE.Color(), lean = r() * TAU;
  for (let i = 0; i < blades; i++) {
    const a = i / blades * TAU + r(), d = 0.05 + r() * 0.2, yaw = lean + (r() - 0.5) * 1.6, h = 0.42 + r() * 0.5, over = 0.18 + r() * 0.34, hw = blades > 4 ? 0.022 : 0.036;
    const ux = Math.sin(yaw), uz = Math.cos(yaw), face = yaw + (r() - 0.5) * 1.4, sx = Math.cos(face) * hw, sz = -Math.sin(face) * hw, bx = Math.sin(a) * d, bz = Math.cos(a) * d;
    let px = bx, py = -0.02, pz = bz;
    for (let j = 1; j <= segs; j++) {
      const s = j / segs, o = over * s * s, nx = bx + ux * o, ny = h * (s - 0.22 * s * s * (over / 0.5)), nz = bz + uz * o, m = (j - 0.5) / segs;
      tc.copy(foot).lerp(mid, clamp(m * 3.2, 0, 1)).lerp(top, clamp(m * 1.6 - 0.6, 0, 1)); if (j === segs) tc.lerp(tip, 0.25 + 0.4 * r());
      b.tri(px - sx, py, pz - sz, nx - sx * (j === segs ? 0.5 : 1), ny, nz - sz * (j === segs ? 0.5 : 1), j === segs ? nx + sx * 0.5 : nx + sx, ny, j === segs ? nz + sz * 0.5 : nz + sz, tc);
      b.tri(px - sx, py, pz - sz, nx + sx * (j === segs ? 0.5 : 1), ny, nz + sz * (j === segs ? 0.5 : 1), px + sx, py, pz + sz, tc);
      px = nx; py = ny; pz = nz;
    }
  }
  return b.geometry();
}
// A floating clump of sargassum: little leafy blades and gas bladders in a loose raft, about 2 m across.
function sargassumGeo(seed) {
  const b = new Mesher(seed), r = b.rng, cA = C('#b8862c').multiplyScalar(1.15), cB = C('#e0b040').multiplyScalar(1.1), tc = new THREE.Color();
  for (let i = 0; i < 26; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 1.1, x = Math.sin(a) * d, z = Math.cos(a) * d, ya = r() * TAU, L = 0.25 + r() * 0.2, W = 0.06 + r() * 0.04;
    const ex = Math.sin(ya) * L, ez = Math.cos(ya) * L, wx = Math.cos(ya) * W, wz = -Math.sin(ya) * W, y = 0.02 + r() * 0.06;
    tc.copy(cA).lerp(cB, r());
    b.tri(x, y, z, x + ex * 0.5 + wx, y + 0.02, z + ez * 0.5 + wz, x + ex, y, z + ez, tc);
    b.tri(x, y, z, x + ex, y, z + ez, x + ex * 0.5 - wx, y + 0.02, z + ez * 0.5 - wz, tc);
    if (i % 3 === 0) b.add(new THREE.IcosahedronGeometry(0.05, 0), mat(x + ex * 0.3, y + 0.03, z + ez * 0.3), cB);
  }
  return b.geometry();
}
// A near-surface rock ledge / outcrop for the trench wall and the kelp floor.
function rockGeo(seed, slab) { return new Mesher(seed).add(blobGeo(1, 0.32, seed, slab ? -0.3 : -0.5), slab ? mat(0, 0, 0, 0, 0, 0, 1.4, 0.45, 1.0) : null, (v) => C('#8a8478').multiplyScalar(0.85 + 0.3 * clamp(v.y + 0.5, 0, 1)), 0.12).geometry(); }

// Small growth shapes for the wrecks and the trench walls (light grey vertex colours; the instance colour tints them).
const GREY = (v) => C('#ffffff').multiplyScalar(0.78 + 0.22 * clamp(v.y, 0, 1));
function fanGeo(seed, h, w) {   // a flat branching sea fan in the x-y plane
  const b = new Mesher(seed), r = b.rng;
  const branch = (x0, y0, a, len, rad, d) => {
    const pts = []; let x = x0, y = y0;
    for (let k = 0; k <= 3; k++) { pts.push(new V3(x, y, (r() - 0.5) * 0.04)); x += Math.sin(a) * len / 3; y += Math.cos(a) * len / 3; a += (r() - 0.5) * 0.3; }
    b.add(tubeGeo(pts, pts.map((_, k) => rad * (1 - k * 0.2)), 3, false), null, GREY);
    if (d > 0) for (const s of [-1, 1]) branch(x, y, a + s * (0.35 + r() * 0.3), len * 0.72, rad * 0.75, d - 1);
  };
  branch(0, 0, 0, h * 0.35, 0.05 * w, 3);
  return b.geometry();
}
function spongeGeo(seed, n) {   // a cluster of open tubes
  const b = new Mesher(seed), r = b.rng;
  for (let k = 0; k < n; k++) {
    const a = r() * TAU, d = k ? 0.12 + r() * 0.15 : 0, h = 0.4 + r() * 0.5, rad = 0.07 + r() * 0.05;
    b.add(new THREE.CylinderGeometry(rad, rad * 0.8, h, 7, 1, true).translate(0, h / 2, 0), mat(Math.sin(a) * d, 0, Math.cos(a) * d, (r() - 0.5) * 0.4, 0, (r() - 0.5) * 0.4), GREY, 0.1);
  }
  return b.geometry();
}
function encrustGeo(seed) { return new Mesher(seed).add(blobGeo(1, 0.35, seed, -0.1), mat(0, 0, 0, 0, 0, 0, 0.5, 0.22, 0.5), GREY, 0.15).geometry(); }
function whipGeo(seed, n) {   // tall thin whips that sway
  const b = new Mesher(seed), r = b.rng;
  for (let k = 0; k < n; k++) {
    const a = r() * TAU, d = r() * 0.3, h = 0.8 + r() * 0.9, pts = [];
    for (let j = 0; j <= 4; j++) pts.push(new V3(Math.sin(a) * d + Math.sin(a + 1) * j * 0.05, (h * j) / 4, Math.cos(a) * d + Math.cos(a + 1) * j * 0.05));
    b.add(tubeGeo(pts, pts.map((_, j) => 0.035 * (1 - j * 0.18)), 3, false), null, GREY);
  }
  return b.geometry();
}
const PAL = {
  fan: ['#c04a8a', '#d8743c', '#8a4ac0', '#e0b040'].map(C), tube: ['#b06ad0', '#e08a3a', '#5a8ad0', '#d0c050'].map(C),
  encrust: ['#d0605a', '#e0a050', '#9a70c0', '#60b0a0'].map(C), whip: ['#e0b040', '#c05040', '#d88030', '#a060c0'].map(C),
};

// =====================================================================================================
// 7. Wrecks. Local frame: bow toward +z, y up, keel at y = 0. Built as a generator (yield between parts) so
// a wreck streams in over several frames. Colliders are spheres {x, y, z, r} in the wreck's local frame.
// =====================================================================================================
const WOOD = C('#c69a66').multiplyScalar(1.35), WOOD_D = C('#9a7048').multiplyScalar(1.35), WOOD_L = C('#e0bc88').multiplyScalar(1.3);
const RUST = C('#b0583a').multiplyScalar(1.35), RUST_D = C('#7e3c2a').multiplyScalar(1.35), STEEL = C('#8a8478').multiplyScalar(1.3);
const IRON = C('#6c7074').multiplyScalar(1.4), BRASS = C('#e8c060').multiplyScalar(1.3), DARK = C('#2a2622');
const GROWTH = [C('#9ad070'), C('#d89a5a'), C('#c070b0'), C('#e07050'), C('#f0d070'), C('#70c0b0')].map((c) => c.multiplyScalar(1.3));
const ALGAE = C('#8aa862').multiplyScalar(1.3);

// Hull half-width at fraction zn (-1 stern .. 1 bow) and height fraction yn (0 keel .. 1 sheer).
export function hullW(H, zn, yn) {
  const p = zn > 0 ? H.bowP : H.sternP;
  const f = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(zn), p)), 0.5);
  const transom = zn < 0 ? H.transom * sm(-1, -0.7, zn) : 0;
  const g = Math.pow(yn, H.bilge) * (1 - H.tumble * sm(0.7, 1, yn));
  return H.B * 0.5 * Math.max(f, transom * Math.pow(yn, 0.5)) * g;
}
export function sheerY(H, zn) { return H.D + H.sheer * zn * zn + (zn < 0 ? H.sternRise * sm(-0.5, -1, zn) : H.bowRise * sm(0.5, 1, zn)); }

// Shell of one side between z fractions [z0, z1]; `hole(zn, yn)` true = no plating there (broken). Adds collider spheres
// (flagged `shell`: wrecks.js replaces them with an exact shell collider for the ships you can swim into). The shell is
// recorded in H.shells so wrecks.js can rebuild the same plates, holes and all.
function hullShell(b, H, side, z0, z1, NZ, NY, colFn, hole, colliders, cstep = 2) {
  (H.shells || (H.shells = [])).push({ side, z0, z1, NZ, NY, hole });
  const P = (zn, yn, out) => out.set(side * hullW(H, zn, yn), yn * sheerY(H, zn), zn * H.L * 0.5);
  const a = new V3(), bb = new V3(), c = new V3(), d = new V3();
  for (let i = 0; i < NZ; i++) {
    const za = mix(z0, z1, i / NZ), zb = mix(z0, z1, (i + 1) / NZ);
    for (let j = 0; j < NY; j++) {
      const ya = j / NY, yb = (j + 1) / NY;
      if (hole && hole((za + zb) / 2, (ya + yb) / 2)) continue;
      P(za, ya, a); P(zb, ya, bb); P(zb, yb, c); P(za, yb, d);
      const col = colFn((za + zb) / 2, (ya + yb) / 2, j);
      if (side > 0) b.quad(a, bb, c, d, col); else b.quad(a, d, c, bb, col);
    }
  }
  if (colliders) {
    const L = H.L * (z1 - z0) * 0.5, n = Math.max(1, Math.round(L / cstep));
    for (let i = 0; i <= n; i++) {
      const zn = mix(z0, z1, i / n);
      for (const yn of [0.15, 0.45, 0.8]) {
        if (hole && hole(zn, yn)) continue;
        P(zn, yn, a);
        const r = Math.min(1.1, Math.max(0.5, hullW(H, zn, 0.7) * 0.45));
        colliders.push({ x: a.x - side * r * 0.75, y: a.y, z: a.z, r, shell: true });
      }
    }
  }
}
/** True where a recorded shell of this side has no plate (the same cells hullShell skipped). */
export function shellHole(H, side, zn, yn) {
  if (!H.shells) return false;
  for (const S of H.shells) {
    if (S.side !== side || zn < S.z0 || zn > S.z1) continue;
    if (!S.hole) return false;
    const dz = (S.z1 - S.z0) / S.NZ, i = Math.min(S.NZ - 1, Math.floor((zn - S.z0) / dz)), j = Math.min(S.NY - 1, Math.max(0, Math.floor(yn * S.NY)));
    return !!S.hole(S.z0 + (i + 0.5) * dz, (j + 0.5) / S.NY);
  }
  return false;
}
function ribs(b, H, z0, z1, spacing, col, rad = 0.13) {
  const n = Math.floor((z1 - z0) * H.L * 0.5 / spacing);
  for (let i = 0; i <= n; i++) {
    const zn = mix(z0, z1, i / n);
    for (const side of [-1, 1]) {
      const pts = [], radii = [];
      let top = b.rng() < 0.35 ? 0.55 + b.rng() * 0.3 : 1;   // some ribs broken short
      for (let j = 1; j <= 12; j++) if (shellHole(H, side, zn, j / 12)) { top = Math.min(top, (j - 1) / 12); break; }   // and broken off where the plating is gone
      if (top < 0.12) continue;
      for (let j = 0; j <= 6; j++) { const yn = top * j / 6; pts.push(new V3(side * hullW(H, zn, yn) * 0.97, yn * sheerY(H, zn), zn * H.L * 0.5)); radii.push(rad); }
      b.add(tubeGeo(pts, radii, 4, true), null, col);
    }
  }
}
function deck(b, H, z0, z1, yn, col, hole) {
  const plank = 0.32;
  (H.decks || (H.decks = [])).push({ z0, z1, yn, hole, plank, row: 0.9 });
  for (let zz = z0 * H.L * 0.5; zz < z1 * H.L * 0.5; zz += 0.9) {
    const zn = zz / (H.L * 0.5), y = yn * sheerY(H, zn), w = hullW(H, zn, yn) * 0.98;
    for (let x = -w; x < w - plank * 0.5; x += plank) {
      if (hole && hole(zn, x / Math.max(w, 0.1))) continue;
      b.add(unitBox, mat(x + plank * 0.5, y, zz + 0.45, 0, 0, 0, plank * 0.92, 0.07, 0.88), b.rng() < 0.5 ? col : WOOD_D);
    }
  }
}
function keel(b, H, col) {
  b.add(unitBox, mat(0, 0.1, 0, 0, 0, 0, 0.35, 0.4, H.L * 0.97), col);
  // stem and sternpost
  const bowZ = H.L * 0.5, by = sheerY(H, 1);
  b.add(tubeGeo([new V3(0, 0.1, bowZ - 0.3), new V3(0, by * 0.5, bowZ + 0.15), new V3(0, by, bowZ + 0.25)], [0.2, 0.18, 0.16], 5), null, col);
  b.add(tubeGeo([new V3(0, 0.1, -bowZ + 0.2), new V3(0, sheerY(H, -1), -bowZ - 0.1)], [0.2, 0.16], 5), null, col);
}
function cannon(b, x, y, z, yaw, pitch = 0, len = 2.2) {
  const m = mat(x, y, z, Math.PI / 2 + pitch, yaw, 0, 0.2, len, 0.2);
  b.add(CYL8, m, IRON); b.add(new THREE.SphereGeometry(0.22, 6, 4), mat(x, y, z), IRON);
}
function barrel(b, x, y, z, lying, yaw) {
  if (lying) b.add(CYL8, mat(x, y + 0.42, z, Math.PI / 2, yaw, 0, 0.42, 0.95, 0.42), WOOD);
  else { b.add(CYL8, mat(x, y, z, 0, yaw, 0, 0.42, 0.95, 0.42), WOOD); b.add(CYL8, mat(x, y + 0.2, z, 0, 0, 0, 0.44, 0.07, 0.44), IRON); b.add(CYL8, mat(x, y + 0.7, z, 0, 0, 0, 0.44, 0.07, 0.44), IRON); }
}
function anchor(b, x, y, z, yaw, s = 1) {
  const R = new THREE.Matrix4().makeRotationY(yaw), T = new THREE.Matrix4().makeTranslation(x, y, z), M = new THREE.Matrix4();
  const put = (geo, m) => { M.multiplyMatrices(T, R).multiply(m); b.add(geo, M, IRON); };
  put(CYL6, new THREE.Matrix4().compose(new V3(0, 0.15, -1.2 * s), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), new V3(0.09 * s, 2.6 * s, 0.09 * s)));
  put(tubeGeo([new V3(-1.0 * s, 0.15, -0.9 * s), new V3(-0.6 * s, 0.15, -1.25 * s), new V3(0, 0.15, -1.35 * s), new V3(0.6 * s, 0.15, -1.25 * s), new V3(1.0 * s, 0.15, -0.9 * s)], [0.08, 0.09, 0.1, 0.09, 0.08].map((r) => r * s), 5), new THREE.Matrix4());
  put(unitBox, new THREE.Matrix4().compose(new V3(0, 0.2, 1.2 * s), new THREE.Quaternion(), new V3(1.6 * s, 0.12 * s, 0.14 * s)));
}
function debris(b, r, rad, n, cols) {   // planks, ballast stones and bits on the sand around a wreck
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = rad * (0.5 + r() * 0.9), x = Math.sin(a) * d, z = Math.cos(a) * d;
    if (r() < 0.6) b.add(unitBox, mat(x, 0.05, z, 0, r() * TAU, (r() - 0.5) * 0.15, 0.22, 0.07, 1.2 + r() * 2.2), cols[(r() * cols.length) | 0], 0.15);
    else b.add(new THREE.IcosahedronGeometry(1, 0), mat(x, 0.08, z, r(), r(), r(), 0.18 + r() * 0.2, 0.14, 0.2 + r() * 0.15), C('#9a9890').multiplyScalar(1.2), 0.2);
  }
}
// Growth on the wreck: algae on top faces, patches of sponge colour by noise, darker in the hull's shadow.
function growthPost(seed) {
  return (nx, ny, nz, x, y, z, col) => {
    const n1 = N(x * 0.35 + seed, z * 0.35 - y * 0.3), n2 = N(x * 1.1 - seed, z * 1.1 + y);
    if (ny > 0.55) col.lerp(ALGAE, 0.42 + 0.3 * sm(-0.2, 0.6, n1)); else if (ny > -0.3) col.lerp(ALGAE, 0.3 * sm(0.0, 0.6, n1));
    if (n2 > 0.42) col.lerp(GROWTH[(Math.floor((x + z) * 0.7 + seed) & 0x7fffffff) % GROWTH.length], 0.62 * sm(0.42, 0.7, n2));
    if (ny < -0.5) col.multiplyScalar(0.7);
  };
}

// A box that is also solid: drawn, and recorded in H.solids (local frame) for the wreck interiors' collider (wrecks.js).
function sbox(b, H, x, y, z, sx, sy, sz, col) {
  b.add(unitBox, mat(x, y, z, 0, 0, 0, sx, sy, sz), col);
  (H.solids || (H.solids = [])).push({ x, y, z, hx: sx / 2, hy: sy / 2, hz: sz / 2 });
}
// The galleon you can swim into (wrecks.js builds her gun deck, hold and great cabin): the breach on her high side opens
// the gun deck and the hold, gun ports let thin light in, and the stern has broken away above the waterline aft of the
// great cabin, so its window wall looks out to open water. GALLEON_PORTS: shell cells (i) of the gun ports, both sides.
export const GALLEON = { D: 6.4, gunDeck: 2.9, holdFloor: 1.2, portJ: 4, ports: [9, 11, 13, 19, 21, 23, 25], sternCut: -0.885 };
// What made her a galleon and not a hull with boxes on it: the frames, wales and mouldings of the stern castle, its window bars, the broken
// taffrail with its arched crest, brackets under the overhang, the beams that carry the forecastle, timber heads along the rail. Only trim on what already
// stands: nothing here is in H.solids (no more to bump into than before).
function galleonTrim(b, H) {
  const q = mulberry(4417), zs = -H.L * 0.5, bx = (x, y, z, sx, sy, sz, col, rx = 0, ry = 0, rz = 0) => b.add(unitBox, mat(x, y, z, rx, ry, rz, sx, sy, sz), col);
  const bar = (p0, p1, w, col) => { const d = new V3().subVectors(p1, p0), l = d.length(), m = p0.clone().addScaledVector(d, 0.5); b.add(unitBox, mat(m.x, m.y, m.z, -Math.asin(clamp(d.y / l, -1, 1)), Math.atan2(d.x, d.z), 0, w, w, l), col); };
  for (let lv = 0; lv < 2; lv++) {
    const y0 = sheerY(H, -0.75) + lv * 1.6, z0 = zs + 2.4 + lv * 0.6, len = 4.6 - lv * 1.5, w = hullW(H, -0.8, 0.95) * (0.95 - lv * 0.1), yt = y0 + 1.6;
    for (const s of [-1, 1]) {
      for (let k = 0; k <= 3; k++) bx(s * (w + 0.1), y0 + 0.76, z0 + 0.1 + k * (len - 0.2) / 3, 0.14, 1.74, 0.2, WOOD_D, 0, 0, s * 0.03);                                          // frames
      for (const [f, t] of [[0.06, 0.16], [0.42, 0.1], [0.97, 0.2]]) bx(s * (w + 0.13), y0 + 1.6 * f, z0 + len * 0.5, 0.12, t, len + 0.3, f > 0.9 ? WOOD_L : WOOD_D);              // wales
      for (let k = 0; k < 2 - lv; k++) { const z = z0 + len * (0.32 + k * 0.36); bx(s * (w + 0.1), y0 + 1.05, z, 0.03, 0.5, 0.5, DARK); for (const o of [-0.3, 0.3]) bx(s * (w + 0.12), y0 + 1.05, z + o, 0.08, 0.66, 0.08, WOOD_L); bx(s * (w + 0.13), y0 + 0.74, z, 0.12, 0.08, 0.72, WOOD_L); bx(s * (w + 0.12), y0 + 1.05, z, 0.04, 0.5, 0.04, WOOD_L); }   // side lights
      bar(new V3(s * w * 0.96, y0 + 0.1, z0 - 0.02), new V3(s * w * 0.86, y0 - 0.95, z0 + 0.75), 0.17, WOOD_D);                                                                    // brackets under the overhang
      // the taffrail along the side: posts, some gone, and a rail that has dropped where they went
      let last = null;
      for (let k = 0; k <= 5; k++) { if (q() < 0.28) { last = null; continue; } const z = z0 + 0.1 + k * (len - 0.2) / 5, hh = 0.42 + q() * 0.25, top = new V3(s * w * 0.99, yt + hh, z); bx(s * w * 0.99, yt + hh * 0.5, z, 0.1, hh, 0.1, WOOD_D, (q() - 0.5) * 0.2, 0, (q() - 0.5) * 0.24); if (last) bar(last, top, 0.1, WOOD); last = top; }
    }
    // the stern lights: bars, sills and a carved band over and under them
    for (let k = 0; k < 4; k++) { const x = -w * 0.75 + k * w * 0.5; bx(x, y0 + 0.9, z0 - 0.1, 0.04, 0.56, 0.04, WOOD_L); bx(x, y0 + 0.93, z0 - 0.1, 0.42, 0.04, 0.04, WOOD_L); bx(x, y0 + 0.58, z0 - 0.12, 0.56, 0.09, 0.16, WOOD_L); for (const o of [-0.25, 0.25]) bx(x + o, y0 + 0.9, z0 - 0.1, 0.08, 0.66, 0.1, WOOD_D); }
    for (const [y, t] of [[0.2, 0.2], [1.38, 0.18]]) bx(0, y0 + y, z0 - 0.06, w * 2.1, t, 0.16, y > 1 ? WOOD_L : WOOD_D);
    // the deck over it ends in broken planks
    for (let k = 0; k < 9; k++) { const x = -w + (k + 0.5) * w * 2 / 9, l = 0.15 + q() * 0.75; bx(x, yt + 0.04 - l * 0.06, z0 + len + l * 0.45, w * 0.19, 0.07, l, q() < 0.5 ? WOOD : WOOD_L, 0.05 + q() * 0.22, (q() - 0.5) * 0.12, 0); }
    if (lv) {   // the arched crest over the stern, a piece gone from it, and the lantern's iron
      const pts = []; for (let k = 0; k <= 8; k++) { const u = k / 8 * 2 - 1; pts.push(new V3(u * w * 1.02, yt + 0.12 + 0.85 * Math.cos(u * 1.35), z0 + 0.02)); }
      for (let k = 0; k < 8; k++) if (k !== 5) { bar(pts[k], pts[k + 1], 0.2, WOOD_L); const a = pts[k], c = pts[k + 1], m = (a.y + c.y) / 2; bx((a.x + c.x) / 2, (yt + m) / 2, z0 + 0.05, w * 0.235, m - yt, 0.08, k % 2 ? WOOD : WOOD_D); }
      b.add(tubeGeo([new V3(-w * 0.3, yt + 0.8, z0), new V3(-w * 0.3, yt + 1.35, z0 - 0.3), new V3(-w * 0.3, yt + 1.5, z0 - 0.62)], [0.05, 0.045, 0.04], 5), null, IRON); b.add(CYL8, mat(-w * 0.3, yt + 1.02, z0 - 0.66, 0, 0, 0, 0.17, 0.42, 0.17), BRASS);
    }
  }
  // the forecastle: the posts and beams that carry its deck, planks sprung from its edge, a broken rail
  const yf = sheerY(H, 0.8) + 0.5, zf = H.L * 0.38, wf = hullW(H, 0.75, 0.95) * 0.95;
  for (let k = 0; k < 4; k++) { const z = zf - 1.6 + k * 1.05; bx(0, yf - 0.16, z, wf * 1.96, 0.2, 0.18, WOOD_D); }
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) { const z = zf - 1.6 + k * 1.05, xw = Math.min(wf * 0.95, hullW(H, z / (H.L * 0.5), 0.8) * 0.96), yb = 0.72 * sheerY(H, z / (H.L * 0.5)); bar(new V3(s * xw, yb, z), new V3(s * wf * 0.93, yf - 0.05, z), 0.17, WOOD_D); }
    let last = null; for (let k = 0; k <= 4; k++) { if (q() < 0.3) { last = null; continue; } const z = zf - 1.65 + k * 0.82, hh = 0.4 + q() * 0.3, t = new V3(s * wf * 0.97, yf + hh, z); bx(s * wf * 0.97, yf + hh * 0.5, z, 0.11, hh, 0.11, WOOD_D, (q() - 0.5) * 0.24, 0, (q() - 0.5) * 0.2); if (last) bar(last, t, 0.1, WOOD); last = t; }
  }
  for (let k = 0; k < 8; k++) { const l = 0.2 + q() * 0.8; bx(-wf + (k + 0.5) * wf / 4, yf + 0.03 - l * 0.05, zf - 1.75 - l * 0.45, wf * 0.22, 0.07, l, q() < 0.5 ? WOOD : WOOD_L, -0.05 - q() * 0.2, (q() - 0.5) * 0.12, 0); }
}
function* buildGalleon(b, W, cols) {
  const H = { L: 30, B: 8.5, D: GALLEON.D, bowP: 2.2, sternP: 5, transom: 0.75, bilge: 0.42, tumble: 0.1, sheer: 0.6, sternRise: 2.0, bowRise: 1.4 };
  const r = b.rng, plankCol = (zn, yn, j) => (j % 2 ? WOOD : WOOD_L);
  const breach = (zn, yn) => zn > -0.35 && zn < 0.3 && yn > 0.18 + 0.25 * N(zn * 6, 3) + 0.1;
  const port = (zn, yn) => { const i = Math.floor((zn + 1) / 2 * 34); return Math.floor(yn * 9) === GALLEON.portJ && GALLEON.ports.includes(i); };
  const stern = (zn, yn) => zn < GALLEON.sternCut && yn > 0.3;
  // three hundred years on the reef: the top strakes are gone in a ragged line, planks have dropped out in patches and the ribs show
  // (wrecks.js reads the same holes, so a gap you see is a gap you can swim through and the light falls in by it)
  const worn = (zn, yn) => yn > 0.80 + 0.16 * N(zn * 5.3 + 9, 1.7) || (yn > 0.4 && N(zn * 6.1 + 2, yn * 5) > 0.42);
  keel(b, H, WOOD_D); yield;
  hullShell(b, H, 1, -1, 1, 34, 9, plankCol, (zn, yn) => worn(zn, yn) || breach(zn, yn) || stern(zn, yn) || port(zn, yn) || (yn > 0.4 && N(zn * 9 + 4, yn * 7) > 0.62), cols); yield;
  hullShell(b, H, -1, -1, 1, 34, 9, plankCol, (zn, yn) => worn(zn + 3.1, yn) || stern(zn, yn) || port(zn, yn) || (yn > 0.55 && N(zn * 9 - 4, yn * 7 + 2) > 0.5), cols); yield;
  ribs(b, H, -0.9, 0.85, 1.1, WOOD_D); yield;
  deck(b, H, -0.75, 0.75, 0.72, WOOD, (zn, xn) => (zn > -0.3 && zn < 0.35 && xn > -0.2) || N(zn * 7, xn * 3) > 0.3); yield;
  // stern castle: two decks of cabins over the broken stern
  const zs = -H.L * 0.5;
  for (let lv = 0; lv < 2; lv++) {
    const y0 = sheerY(H, -0.75) + lv * 1.6, z0 = zs + 2.4 + lv * 0.6, len = 4.6 - lv * 1.5, w = hullW(H, -0.8, 0.95) * (0.95 - lv * 0.1);
    for (const side of [-1, 1]) sbox(b, H, side * w, y0 + 0.8, z0 + len * 0.5, 0.18, 1.6, len, WOOD);
    sbox(b, H, 0, y0 + 1.6, z0 + len * 0.5, w * 2, 0.12, len, WOOD_L);
    for (let k = 0; k < 4; k++) b.add(unitBox, mat(-w * 0.75 + k * w * 0.5, y0 + 0.9, z0 - 0.05, 0, 0, 0, 0.42, 0.55, 0.06), DARK);
  }
  yield;
  // forecastle
  b.add(unitBox, mat(0, sheerY(H, 0.8) + 0.5, H.L * 0.38, 0, 0, 0, hullW(H, 0.75, 0.95) * 1.9, 0.12, 3.5), WOOD_L);
  // masts: main stump, mizzen stump, fore mast lying across the sand with its yard
  b.add(tubeGeo([new V3(0, 1, 1), new V3(0.1, 5, 1), new V3(0.15, 8.5, 1.1)], [0.42, 0.38, 0.3], 7), null, WOOD_D);
  b.add(tubeGeo([new V3(0, 1, -8), new V3(0, 6.2, -8.1)], [0.32, 0.26], 6), null, WOOD_D);
  { const p0 = new V3(1.2, 3.5, 9), dir = new V3(0.85, -0.18, 0.5).normalize(), p1 = p0.clone().addScaledVector(dir, 16);
    b.add(tubeGeo([p0, p0.clone().addScaledVector(dir, 8), p1], [0.36, 0.3, 0.22], 7), null, WOOD_D);
    const ym = p0.clone().addScaledVector(dir, 11), yd = new V3(-dir.z, 0.05, dir.x).normalize();
    b.add(tubeGeo([ym.clone().addScaledVector(yd, -4.5), ym, ym.clone().addScaledVector(yd, 4)], [0.16, 0.2, 0.14], 5), null, WOOD_D);
    for (let k = 0; k < 6; k++) { const p = p0.clone().addScaledVector(dir, 2 + k * 2.2); cols.push({ x: p.x, y: p.y, z: p.z, r: 0.5 }); } }
  // bowsprit, broken and drooping
  b.add(tubeGeo([new V3(0, sheerY(H, 1), H.L * 0.5), new V3(0, sheerY(H, 1) + 1.2, H.L * 0.5 + 3), new V3(0.4, sheerY(H, 1) + 0.6, H.L * 0.5 + 5.5)], [0.28, 0.22, 0.16], 6), null, WOOD_D);
  yield;
  // guns: some still at their ports, some fallen on the sand; anchor, cargo spilling out of the breach
  for (const i of [13, 19, 23]) { const zn = (i + 0.5) / 34 * 2 - 1, zz = zn * 15, yn = (GALLEON.portJ + 0.5) / 9; cannon(b, -hullW(H, zn, yn) + 0.9, yn * sheerY(H, zn) - 0.05, zz, -Math.PI / 2, 0.05, 1.7); }   // run out through the ports; the carriages are inside (wrecks.js)
  for (let k = 0; k < 6; k++) cannon(b, 6 + r() * 6, 0.22, -9 + k * 3.2 + r(), r() * TAU, 0, 2.0 + r() * 0.4);
  anchor(b, -6.5, 0.05, 15, 0.6, 1.2);
  for (let k = 0; k < 9; k++) barrel(b, 2.2 + r() * 6, 0, -4 + r() * 10, r() < 0.6, r() * TAU);
  yield;
  for (let k = 0; k < 5; k++) b.add(unitBox, mat(1.5 + r() * 2.5, 0.4 + r() * 0.5, -3 + r() * 6, 0, r() * TAU, 0, 0.9, 0.6, 0.7), WOOD_D);
  { const x = 4.5, z = 1.5; b.add(unitBox, mat(x, 0.3, z, 0, 0.4, 0, 1.0, 0.6, 0.7), C('#8a5a3a').multiplyScalar(1.3));
    for (let k = 0; k < 9; k++) b.add(new THREE.IcosahedronGeometry(0.1, 0), mat(x + (r() - 0.5) * 0.7, 0.65 + r() * 0.1, z + (r() - 0.5) * 0.5), BRASS); }
  debris(b, r, 17, 85, [WOOD, WOOD_D, WOOD_L]);
  yield; galleonTrim(b, H);
  return H;
}
function* buildSchooner(b, W, cols, depth) {
  const H = { L: 22, B: 5.6, D: 3.2, bowP: 1.6, sternP: 2.6, transom: 0.4, bilge: 0.5, tumble: 0.02, sheer: 0.5, sternRise: 0.2, bowRise: 0.5 };
  const r = b.rng, plankCol = (zn, yn, j) => (j % 3 === 0 ? WOOD_L : C('#3c5a6a').multiplyScalar(1.4));   // dark painted topsides
  keel(b, H, WOOD_D);
  b.add(unitBox, mat(0, -0.6, -1, 0, 0, 0, 0.3, 1.3, 7), WOOD_D);   // deep keel fin
  yield;
  hullShell(b, H, 1, -1, 1, 28, 7, (zn, yn, j) => (yn < 0.35 ? WOOD : plankCol(zn, yn, j)), (zn, yn) => zn > 0.1 && zn < 0.32 && yn > 0.2 && yn < 0.6, cols); yield;
  hullShell(b, H, -1, -1, 1, 28, 7, (zn, yn, j) => (yn < 0.35 ? WOOD : plankCol(zn, yn, j)), null, cols); yield;
  // the cargo hatch stands open (wrecks.js builds the hold under it)
  deck(b, H, -0.92, 0.9, 0.96, WOOD_L, (zn, xn) => N(zn * 8, xn * 4) > 0.6 || (zn > 0.14 && zn < 0.3 && Math.abs(xn) < 0.3));
  yield;
  // deck house, hatch coaming, wheel
  sbox(b, H, 0, sheerY(H, -0.4) + 0.5, -4, 2.6, 1.0, 3.2, WOOD);
  sbox(b, H, 0, sheerY(H, -0.4) + 1.05, -4, 2.8, 0.1, 3.4, WOOD_L);
  for (let k = 0; k < 3; k++) b.add(unitBox, mat(1.31, sheerY(H, -0.4) + 0.6, -5 + k, 0, 0, 0, 0.05, 0.35, 0.45), DARK);
  { const y = sheerY(H, 0.2) + 0.2;
    for (const sd of [-1, 1]) { sbox(b, H, sd * 0.85, y, 2.5, 0.16, 0.4, 2.0, WOOD_D); sbox(b, H, 0, y, 2.5 + sd * 0.92, 1.54, 0.4, 0.16, WOOD_D); } }
  b.add(new THREE.TorusGeometry(0.5, 0.05, 4, 10), mat(0, sheerY(H, -0.85) + 1.1, -9.2), BRASS);
  yield;
  // two masts still standing (the hull lies on her side, so they lean out over the sand); stays and a torn sail
  const maxL = Math.max(6, (depth - 2.5) / Math.max(0.3, Math.cos(W.roll)) - 3);
  const mastL = [Math.min(13, maxL), Math.min(15, maxL)];
  [[5.5, mastL[0]], [-1.5, mastL[1]]].forEach(([z, L], k) => {
    const base = sheerY(H, z / 11);
    b.add(tubeGeo([new V3(0, 0.8, z), new V3(0, base + L * 0.5, z - 0.2), new V3(0, base + L, z - 0.4)], [0.22, 0.18, 0.12], 6), null, WOOD_D);
    b.add(tubeGeo([new V3(0, base + 1.5, z - 0.3), new V3(0, base + 2.4, z - 6.5)], [0.1, 0.08], 5), null, WOOD_D);   // boom
    for (let s = 0; s < 6; s++) cols.push({ x: 0, y: base + s * L / 6, z, r: 0.35 });
    // shroud lines to the rails
    for (const side of [-1, 1]) b.add(tubeGeo([new V3(0, base + L * 0.9, z - 0.3), new V3(side * hullW(H, z / 11, 1), base, z - 0.6)], [0.025, 0.025], 3, false), null, C('#d8d0b0'));
    if (k === 1) {   // a rag of sail
      const pts = [];
      for (let j = 0; j <= 5; j++) pts.push(new V3(0.05 + 0.25 * Math.sin(j * 1.3), base + 2.4 + j * (L * 0.55) / 5, z - 0.3 - 3.2 * (1 - j / 5)));
      for (let j = 0; j < 5; j++) {
        const a = pts[j], c2 = pts[j + 1];
        b.tri(a.x, a.y, a.z, c2.x, c2.y, c2.z, a.x + 0.1, a.y, z - 0.3, C('#f2ead2').multiplyScalar(1.3));
      }
    }
  });
  b.add(tubeGeo([new V3(0, sheerY(H, 1), 11), new V3(0, sheerY(H, 1) + 0.9, 16.5)], [0.16, 0.1], 5), null, WOOD_D);   // bowsprit
  b.add(tubeGeo([new V3(0, sheerY(H, 1) + 0.9, 16.5), new V3(0, sheerY(H, 0.4) + mastL[0], 5.1)], [0.025, 0.025], 3, false), null, C('#d8d0b0'));
  yield;
  for (let k = 0; k < 5; k++) barrel(b, -3 - r() * 4, 0, -3 + r() * 8, r() < 0.7, r() * TAU);
  for (let k = 0; k < 3; k++) b.add(unitBox, mat(-3.5 - r() * 3, 0.3, r() * 6 - 3, 0, r() * TAU, 0, 0.8, 0.6, 0.6), WOOD_D);
  anchor(b, 4.5, 0.05, 13, -0.4, 0.9);
  debris(b, r, 12, 22, [WOOD, WOOD_L, C('#3c5a6a').multiplyScalar(1.4)]);
  return H;
}
function* buildSteamerHalf(b, W, cols, bow) {
  const H = { L: 46, B: 7.6, D: 6.2, bowP: 1.4, sternP: 3.2, transom: 0.2, bilge: 0.18, tumble: 0, sheer: 0.35, sternRise: 0.4, bowRise: 0.9 };
  const r = b.rng, z0 = bow ? 0.04 : -1, z1 = bow ? 1 : -0.04;
  const plate = (zn, yn, j) => (yn > 0.82 ? RUST_D : (j + Math.floor((zn + 1) * 18)) % 5 === 0 ? RUST_D : RUST);
  const torn = (zn, yn) => (bow ? zn < 0.04 + 0.08 * (0.5 + 0.5 * N(yn * 6, 1)) : zn > -0.04 - 0.08 * (0.5 + 0.5 * N(yn * 6, 7)));
  hullShell(b, H, 1, z0, z1, 22, 8, plate, (zn, yn) => torn(zn, yn) || (!bow && zn > -0.3 && yn > 0.3 && yn < 0.7 && N(zn * 10, yn * 5) > 0.35), cols); yield;
  hullShell(b, H, -1, z0, z1, 22, 8, plate, (zn, yn) => torn(zn, yn), cols); yield;
  // bottom plates and a keel strip
  b.add(unitBox, mat(0, 0.08, (z0 + z1) * H.L * 0.25, 0, 0, 0, 0.5, 0.25, (z1 - z0) * H.L * 0.5 * 0.97), RUST_D);
  // portholes along the hull (both sides)
  for (let k = 0; k < 9; k++) {
    const zn = mix(z0 + 0.08, z1 - 0.08, k / 8), y = 0.72 * sheerY(H, zn);
    for (const side of [-1, 1]) b.add(new THREE.CircleGeometry(0.22, 8), mat(side * (hullW(H, zn, 0.72) + 0.03), y, zn * H.L * 0.5, 0, side * Math.PI / 2, 0), BRASS);
  }
  // main deck, rails
  yield;
  // open hatches (wrecks.js builds the hold and the engine room under them): the bow's cargo hatch, the shaft tunnel's
  // escape trunk aft
  const hatch = bow ? (zn, xn) => zn > 0.19 && zn < 0.37 && Math.abs(xn) < 0.35 : (zn, xn) => zn > -0.9 && zn < -0.78 && Math.abs(xn) < 0.35;
  deck(b, H, z0 + 0.05, z1 - 0.03, 1.0, STEEL, (zn, xn) => N(zn * 6 + (bow ? 3 : 9), xn * 3) > 0.35 || hatch(zn, xn));
  yield;
  for (const side of [-1, 1]) {
    const pts = []; for (let k = 0; k <= 8; k++) { const zn = mix(z0 + 0.05, z1 - 0.04, k / 8); pts.push(new V3(side * hullW(H, zn, 1), sheerY(H, zn) + 1.0, zn * H.L * 0.5)); }
    b.add(tubeGeo(pts, pts.map(() => 0.04), 3, false), null, IRON);
    for (const p of pts) b.add(CYL6, mat(p.x, p.y - 1.0, p.z, 0, 0, 0, 0.035, 1.0, 0.035), IRON);
  }
  yield;
  if (bow) {
    // fore mast, cargo hatch with boxes inside, anchor chain from the hawse pipe
    b.add(tubeGeo([new V3(0, sheerY(H, 0.6), 13), new V3(0, sheerY(H, 0.6) + 9, 13)], [0.25, 0.16], 6), null, RUST_D);
    b.add(tubeGeo([new V3(-2.5, sheerY(H, 0.6) + 6, 13), new V3(2.5, sheerY(H, 0.6) + 6, 13)], [0.1, 0.1], 4), null, RUST_D);
    { const y = sheerY(H, 0.3) + 0.35;
      for (const sd of [-1, 1]) { sbox(b, H, sd * 1.45, y, 7.0, 0.2, 0.7, 4.7, STEEL); sbox(b, H, 0, y, 7.0 + sd * 2.35, 2.9, 0.7, 0.2, STEEL); } }
    const cp = []; for (let k = 0; k <= 10; k++) { const t = k / 10; cp.push(new V3(-2.2 - t * 7, sheerY(H, 0.95) * (1 - t) * (1 - t) + 0.1, 21 + t * 3 - t * t * 6)); }
    b.add(tubeGeo(cp, cp.map(() => 0.12), 4, false), null, IRON);
    anchor(b, -9.5, 0.05, 18, 1.2, 1.4);
  } else {
    // superstructure, boilers spilling out of the break, the funnel lying beside, propeller and rudder
    sbox(b, H, 0, sheerY(H, -0.3) + 1.2, -6, 5.2, 2.4, 9, C('#d8d0c0').multiplyScalar(1.25));
    sbox(b, H, 0, sheerY(H, -0.3) + 2.5, -6.5, 5.6, 0.15, 9.6, STEEL);
    for (let k = 0; k < 5; k++) for (const side of [-1, 1]) b.add(unitBox, mat(side * 2.62, sheerY(H, -0.3) + 1.4, -9.5 + k * 1.8, 0, 0, 0, 0.05, 0.7, 0.9), DARK);
    for (let k = 0; k < 2; k++) {
      b.add(CYL12, mat(-1.4 + k * 2.8, 2.1, -1.2, Math.PI / 2, 0, 0, 1.5, 4.5, 1.5), C('#5a5048').multiplyScalar(1.4));
      (H.caps || (H.caps = [])).push({ ax: -1.4 + k * 2.8, ay: 2.1, az: -1.2, bx: -1.4 + k * 2.8, by: 2.1, bz: 3.3, r: 1.5, flat: true });
    }
    b.add(CYL12, mat(7.5, 1.5, -4, Math.PI / 2, 0.3, Math.PI / 2, 1.2, 7.5, 1.2), C('#2a2a2a').multiplyScalar(1.6));   // funnel on the sand
    b.add(CYL12, mat(7.5 + Math.cos(0.3) * 7.5 * 0, 1.5, -4, Math.PI / 2, 0.3, Math.PI / 2, 1.25, 1.0, 1.25), C('#c04030').multiplyScalar(1.3));
    const sz = -H.L * 0.5 - 0.6;
    b.add(unitBox, mat(0, 2.4, sz - 0.9, 0, 0, 0, 0.18, 3.2, 1.8), RUST_D);   // rudder
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; b.add(unitBox, mat(Math.sin(a) * 0.9, 1.6 + Math.cos(a) * 0.9, sz + 0.3, 0.3, 0, a, 0.7, 1.5, 0.08), BRASS); }
    b.add(new THREE.SphereGeometry(0.35, 8, 6), mat(0, 1.6, sz + 0.3), BRASS);
  }
  yield;
  debris(b, r, 18, 26, [RUST, RUST_D, STEEL, WOOD_D]);
  return H;
}
function* buildTrawler(b, W, cols) {
  const H = { L: 13, B: 4.4, D: 2.4, bowP: 1.7, sternP: 3, transom: 0.6, bilge: 0.5, tumble: 0, sheer: 0.5, sternRise: 0.1, bowRise: 0.5 };
  const r = b.rng, paint = (zn, yn, j) => (yn < 0.45 ? C('#b84a3a').multiplyScalar(1.35) : yn > 0.9 ? C('#f0ece0').multiplyScalar(1.3) : C('#2e6a8c').multiplyScalar(1.35));
  keel(b, H, WOOD_D);
  b.add(unitBox, mat(0, -0.5, -1, 0, 0, 0, 0.22, 1.0, 5), WOOD_D);
  yield;
  hullShell(b, H, 1, -1, 1, 18, 6, paint, (zn, yn) => yn < 0.35 && zn > -0.2 && zn < 0.15, cols);
  hullShell(b, H, -1, -1, 1, 18, 6, paint, null, cols);
  b.add(unitBox, mat(0, -0.9, -5.6, 0, 0, 0, 0.12, 1.4, 1.2), WOOD_D);   // rudder (points up: she lies keel up)
  b.add(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 5), mat(0, -0.2, -6.2, Math.PI / 2, 0, 0), IRON);
  yield;
  // the wheelhouse crushed flat under her, a net spread on the sand, floats and a fish box
  b.add(unitBox, mat(0.6, sheerY(H, -0.3) + 0.4, -2, 0.1, 0, 0.2, 2.2, 0.8, 2.4), C('#f0ece0').multiplyScalar(1.3));
  const nc = C('#5aa08a').multiplyScalar(1.3);
  for (let i = 0; i < 10; i++) for (let j = 0; j < 8; j++) {
    const x = 3 + i * 0.6 + N(i * 0.5, j * 0.5) * 0.3, z = -3 + j * 0.7, y = sheerY(H, 0) + 0.3 * N(i * 0.7 + 3, j * 0.6);
    if ((i + j) % 2) b.add(unitBox, mat(x, y, z, 0, 0.3, 0, 0.6, 0.02, 0.03), nc); else b.add(unitBox, mat(x, y, z, 0, 0.3, 0, 0.03, 0.02, 0.7), nc);
  }
  for (let k = 0; k < 6; k++) b.add(new THREE.SphereGeometry(0.18, 6, 4), mat(3 + k * 1.1, sheerY(H, 0) + 0.2, -3.2 + (k % 2) * 4.8), C('#ff8a30').multiplyScalar(1.3));
  debris(b, r, 9, 14, [WOOD, C('#2e6a8c').multiplyScalar(1.35)]);
  return H;
}

// The wreck material: vertex colours plus two light attributes, one per face side (aLightF for the side the triangle's
// winding faces, aLightB for the other), 0 = dark inside a hull, 1 = open water. wrecks.js fills them from its light
// field so a hold is dark from inside and the same plank is lit from outside; the dive light (and lamps) lift the dark.
let WRECK_MAT = null;
export function wreckMaterial() {
  if (WRECK_MAT) return WRECK_MAT;
  WRECK_MAT = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'zones-wreck-lit', onShader(shader) {
    wreckLook(shader);   // strakes, silt, weed and crusts
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLightF;\nattribute float aLightB;\nvarying float vWkF;\nvarying float vWkB;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWkF = aLightF;\nvWkB = aLightB;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWkF;\nvarying float vWkB;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n        gl_FragColor.rgb *= mix(gl_FrontFacing ? vWkF : vWkB, 1.0, clamp(dot(twLamp + twSpot(vTwWorld, twNn), vec3(0.4)) * 1.6, 0.0, 1.0));');
  } });
  return WRECK_MAT;
}
/** Adds the two light attributes (all 1: lit) to a wreck geometry. */
export function addWreckLight(geo) {
  const n = geo.attributes.position.count;
  geo.setAttribute('aLightF', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  geo.setAttribute('aLightB', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  return geo;
}

// =====================================================================================================
// 8. createZones
// =====================================================================================================
export function createZones({ scene, world, ocean, camera, buildReefFor = null } = {}) {
  const root = new THREE.Group(); root.name = 'tw-zones'; scene.add(root);
  const ground = (x, z) => { const g = world && world.groundAt ? world.groundAt(x, z) : -40; return Number.isFinite(g) ? g : -40; };
  const W = newWeights(), Wt = newWeights(), Wc = newWeights();   // smoothed weights at the focus, target weights, scratch for cell builds
  const tint = newTint(), tintT = newTint();
  const stats = { cpuMs: 0, cpuAvg: 0, cpuPeak: 0, reefMs: 0, reefAvg: 0, ownMs: 0, ownAvg: 0, finishMs: 0, stepMs: 0, stepWhat: '', tris: 0, drawCalls: 0, systems: {},
    sys: { stream: 0, reef: 0, wreck: 0, weed: 0 } };   // smoothed ms per part of update (stream includes the tint)
  const focus = { x: 0, y: 0, z: 0 };
  let first = true;

  // ---------- materials (shared) ----------
  const mKelp = swayToon('zones-kelp', { amp: 1.25, speed: 0.55, pow: 1.6, surge: 0.5 });
  const mGrass = swayToon('zones-grass', { amp: 0.16, speed: 1.6, pow: 2, fill: 19 });
  const mSolid = makeToonMaterial({ vertexColors: true, key: 'zones-solid' });
  const mWreck = wreckMaterial();
  const mWeed = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'zones-weed' });
  const rmStatic = mSolid, rmSway = swayToon('zones-growth', { amp: 0.06, speed: 1.1, pow: 2 });

  // ---------- kelp forest ----------
  const KELP_NEAR = 70, KELP_R = 240, KELP_ROCK_R = 140;   // full kelp within 70 m, a one-stipe version out to 240 m; rocks (seabed only) within 140 m
  const kelpGeoNear = kelpGeo(101, 2, 26, false), kelpGeoFar = kelpGeo(102, 1, 0, true), kelpRockGeo = rockGeo(7, true);
  const kelpNear = makeInstanced(kelpGeoNear, mKelp, 1400, 'zones-kelp-near'), kelpFar = makeInstanced(kelpGeoFar, mKelp, 6000, 'zones-kelp-far');
  const kelpRocks = makeInstanced(kelpRockGeo, mSolid, 1500, 'zones-kelp-rocks', { colors: true });
  root.add(kelpNear, kelpFar, kelpRocks);
  const kelpStream = new CellStream(32, KELP_R, (i, j, cx, cz, r) => {
    if (!nearZone('kelp', cx, cz, 40)) return null;
    const plants = [], rocks = [];
    for (let gx = 0; gx < 8; gx++) for (let gz = 0; gz < 8; gz++) {
      const x = cx - 16 + (gx + r()) * 4, z = cz - 16 + (gz + r()) * 4;
      if (!nearZone('kelp', x, z, 0)) continue;
      const dens = 0.5 + 0.5 * N(x * 0.018 + 7, z * 0.018 - 3) + 0.25 * N(x * 0.07, z * 0.07);   // clumps and clear channels
      if (r() > sm(0.25, 0.7, dens)) continue;
      const g = ground(x, z); if (g > -4 || g < -34) continue;
      const top = -0.35 - r() * 0.4;
      pushRec(plants, x, g - 0.05, z, r() * TAU, 0.8 + r() * 0.5, top - g + 0.05, 0.8 + r() * 0.5);
    }
    for (let k = 0; k < 4; k++) {
      const x = cx + (r() - 0.5) * 32, z = cz + (r() - 0.5) * 32, g = ground(x, z);
      if (g > -3 || !nearZone('kelp', x, z, 0)) continue;
      const s = 0.6 + Math.pow(r(), 2) * 2.4, c = C('#9a9488').multiplyScalar(0.85 + r() * 0.3);
      pushRec(rocks, x, g - 0.2 * s, z, r() * TAU, s, s * (0.5 + r() * 0.5), s, 0, 0, c);
    }
    return plants.length || rocks.length ? { plants, rocks } : null;
  }, 1);
  let kelpVer = -1, kelpFX = 1e9, kelpFZ = 1e9, kelpT = 0;
  let kelpOff = false;   // kelpforest.js draws the forest instead (it calls disableKelp)
  const kelpHidden = () => kelpOff && (atHome() || !!regionLife()?.kelp);   // (2.5) kelpforest.js is the home sea's: away from home the zones draw their own kelp, unless the region's package has a forest of its own (life.kelp: kelpforest.js section 6, Phase 13 task 2.1)
  const KN2 = KELP_NEAR * KELP_NEAR;
  const pickPlants = (d) => d && d.plants, pickRocks = (d) => d && d.rocks;   // hoisted: no closures per refresh
  function kelpRefresh(fx, fz) {
    kelpFX = fx; kelpFZ = fz;
    fillFrom(kelpNear, kelpStream.cells, pickPlants, fx, fz, KN2, true);
    fillFrom(kelpFar, kelpStream.cells, pickPlants, fx, fz, KN2, false);
    fillFrom(kelpRocks, kelpStream.cells, pickRocks, fx, fz, KELP_ROCK_R * KELP_ROCK_R, true);
    kelpVer = kelpStream.version; kelpT = 0;
  }

  // light shafts through the kelp canopy (additive quads around the diver, like reef-life's but greener and denser)
  const shafts = (() => {
    const K = 22, pos = [], ray = [], uv = [], idx = [], r = mulberry(5150);
    for (let k = 0; k < K; k++) {
      const ox = (r() - 0.5) * 40, oz = (r() - 0.5) * 40, w = 0.6 + r() * 1.8, ph = r() * TAU, base = k * 4;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(0, 0, 0); ray.push(ox, oz, w, ph); uv.push(u, v); }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aRay', new THREE.Float32BufferAttribute(ray, 4)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.boundingSphere = new THREE.Sphere(new V3(), 1e6);
    const U = { uTime: SHARED.time, uSun: SHARED.sunDir, uCenter: { value: new V3() }, uInt: { value: 0 }, uLen: { value: 16 }, uCol: { value: C('#cfe8a0') } };
    const m = new THREE.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aRay; uniform float uTime; uniform vec3 uSun; uniform vec3 uCenter; uniform float uLen;
        varying vec2 vUv; varying float vF;
        void main() {
          vec2 tile = vec2(40.0);
          vec2 o = aRay.xy + vec2(sin(uTime * 0.04 + aRay.w) * 1.5, cos(uTime * 0.035 + aRay.w) * 1.5);
          vec2 rel = mod(o - uCenter.xz + tile * 0.5, tile) - tile * 0.5;
          vec3 top = vec3(uCenter.x + rel.x, -0.1, uCenter.z + rel.y);
          vec3 axis = normalize(vec3(-uSun.x * 0.35, -1.0, -uSun.z * 0.35));
          vec3 side = normalize(cross(axis, normalize(cameraPosition - top)));
          float w = aRay.z * (1.0 + uv.y * 0.6);
          vec3 p = top + axis * uv.y * uLen + side * (uv.x - 0.5) * w;
          vUv = uv; vF = (0.5 + 0.5 * sin(uTime * 0.5 + aRay.w * 3.0)) * smoothstep(20.0, 7.0, length(rel));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform float uInt; uniform vec3 uCol; varying vec2 vUv; varying float vF;
        void main() { float a = sin(3.14159 * vUv.x); a *= a; a *= pow(max(1.0 - vUv.y, 0.0), 1.4) * smoothstep(0.0, 0.06, vUv.y);
          gl_FragColor = vec4(uCol * a * vF * uInt, 1.0); }`,
    });
    const mesh = new THREE.Mesh(geo, m); mesh.name = 'zones-kelp-shafts'; mesh.frustumCulled = false; mesh.renderOrder = -1; mesh.visible = false;
    root.add(mesh);
    return { mesh, U };
  })();

  // ---------- seagrass flats ----------
  const FLAT_NEAR = 38, FLAT_FILL = 21, FLAT_R = 125;   // full tufts to FLAT_NEAR; the thick of the meadow, only round the diver, to FLAT_FILL (it sinks into the sand toward the edge, so no tuft pops)
  const grassNearGeo = seagrassGeo(201, 7, 3), grassFarGeo = seagrassGeo(202, 3, 2);
  const grassNear = makeInstanced(grassNearGeo, mGrass, 6000, 'zones-grass-near'), grassFar = makeInstanced(grassFarGeo, mGrass, 9000, 'zones-grass-far');
  root.add(grassNear, grassFar);
  const flatsStream = new CellStream(40, FLAT_R, (i, j, cx, cz, r) => {
    if (!nearZone('flats', cx, cz, 30)) return null;
    const items = [];
    for (let k = 0; k < 220; k++) {
      const x = cx + (r() - 0.5) * 40, z = cz + (r() - 0.5) * 40;
      const dens = 0.5 + 0.5 * N(x * 0.03 - 11, z * 0.03 + 5) + 0.3 * N(x * 0.11, z * 0.11);
      if (r() > sm(0.3, 0.75, dens)) continue;
      if (!nearZone('flats', x, z, 0)) continue;
      const g = ground(x, z); if (g > -0.45 || g < -7) continue;
      const s = 0.8 + r() * 0.7;
      pushRec(items, x, g - 0.03, z, r() * TAU, s, s * (0.7 + r() * 0.7) * Math.min(1, -g / 1.2), s);
    }
    return items.length ? { items } : null;
  }, 2);
  // The meadow between the tufts, for a diver's own neighbourhood: thick where it is thick already. Its tufts are a hair narrower one way, which is how the shader knows them.
  const fillStream = new CellStream(20, FLAT_FILL + 6, (i, j, cx, cz, r) => {
    const fill = []; if (!nearZone('flats', cx, cz, 15)) return null;
    for (let k = 0; k < 460; k++) {
      const x = cx + (r() - 0.5) * 20, z = cz + (r() - 0.5) * 20, dens = 0.5 + 0.5 * N(x * 0.03 - 11, z * 0.03 + 5) + 0.3 * N(x * 0.11, z * 0.11);
      if (r() > sm(0.28, 0.66, dens) || !nearZone('flats', x, z, 0)) continue;
      const g = ground(x, z); if (g > -0.6 || g < -7) continue;
      const s = 0.85 + r() * 0.6; pushRec(fill, x, g - 0.03, z, r() * TAU, s * 1.3, s * (0.55 + r() * 0.6) * Math.min(1, -g / 1.2), s * 1.3 * 0.94);
    }
    return fill.length ? { fill } : null;
  }, 12);
  let flatsVer = -1, flatsFX = 1e9, flatsFZ = 1e9, flatsT = 0;
  const FN2 = FLAT_NEAR * FLAT_NEAR, pickItems = (d) => d && d.items, pickFill = (d) => d && d.fill; let fillVer = -1;
  function flatsRefresh(fx, fz) {
    flatsFX = fx; flatsFZ = fz;
    fillFrom(grassNear, flatsStream.cells, pickItems, fx, fz, FN2, true);
    if (fillStream.cells.size) fillFrom(grassNear, fillStream.cells, pickFill, fx, fz, (FLAT_FILL + 4) ** 2, true, grassNear.count);
    fillVer = fillStream.version;
    fillFrom(grassFar, flatsStream.cells, pickItems, fx, fz, FN2, false);
    flatsVer = flatsStream.version; flatsT = 0;
  }

  // ---------- outer reefs (atoll, cays): a hook for the reef owner ----------
  // reef.js / reef-life.js belong to the reef agent. createZones({ buildReefFor }) takes a function that receives a
  // reef zone record from atlas.js ZONES ({ id, kind: 'reef', x, z, r | rx, rz, rot }) and returns either an Object3D
  // or { object, update?(dt, t, focus), dispose?() }. zones.js calls it once when the focus comes within 600 m of the
  // zone's edge, adds the object under its root, calls update every frame while loaded, and drops it (dispose) past
  // 900 m. The home reef (reef-home) is skipped: world.js builds it. Without the hook the outer reefs get no dressing.
  const REEF_LOAD = 600, REEF_DROP = 900;
  const reefList = () => (buildReefFor ? ZG.filter((g) => g.Z.kind === 'reef' && g.Z.id !== 'reef-home').map((g) => ({ g, obj: null, upd: null, disp: null })) : []);
  const outerReefs = reefList();   // (the current region's: refilled in place on a region change)
  function dropReef(R) { if (R.obj) root.remove(R.obj); if (R.disp) R.disp(); R.obj = null; R.upd = null; R.disp = null; }
  function reefStep(dt, t, fx, fz) {
    for (const R of outerReefs) {
      const d = zoneDist(R.g.Z, fx, fz, R.g);
      if (R.obj === null && d < REEF_LOAD) {
        const out = buildReefFor(R.g.Z);
        if (out) { const o = out.isObject3D ? out : out.object; R.obj = o; R.upd = out.isObject3D ? null : out.update ?? null; R.disp = out.isObject3D ? null : out.dispose ?? null; if (o) root.add(o); }
        else R.obj = false;   // the hook declined this zone; do not ask again until it is dropped
      } else if (R.obj !== null && d > REEF_DROP) {
        if (R.obj) root.remove(R.obj);
        if (R.disp) R.disp();
        R.obj = null; R.upd = null; R.disp = null;
      }
      if (R.upd) R.upd(dt, t, focus);
    }
  }

  // ---------- deep trench: wall outcrops and sea whips where the slope is steep ----------
  const TRENCH_R = 330;
  const outcropGeo = rockGeo(31, false), trenchWhipGeo = whipGeo(102, 5);
  const outcrops = makeInstanced(outcropGeo, mSolid, 1600, 'zones-trench-rocks', { colors: true });
  const whips = makeInstanced(trenchWhipGeo, rmSway, 1600, 'zones-trench-whips', { colors: true });
  root.add(outcrops, whips);
  const trenchStream = new CellStream(40, TRENCH_R, (i, j, cx, cz, r) => {
    // floor: the deepest ground dressed (m, below 0). A deep zone may set decorFloor (m; Phase 13 task 3.6: the north's fjord basin, 200 m
    // deep in 25 m water, drew 234,000 triangles of outcrops and whips no one could see); no home or coral chain zone sets it (no floor).
    let near = false, floor = 0;
    for (const g of ZG) if (g.Z.kind === 'deep' && Math.abs(zoneDist(g.Z, cx, cz, g)) < 320) { near = true; floor = Math.min(floor, Number.isFinite(g.Z.decorFloor) ? -g.Z.decorFloor : -Infinity); }
    if (!near) return null;
    const rocks = [], wl = [], tc = new THREE.Color();
    for (let k = 0; k < 35; k++) {
      const x = cx + (r() - 0.5) * 40, z = cz + (r() - 0.5) * 40, g = ground(x, z);
      if (g > -12 || g < floor) continue;
      const e = 3, gx = ground(x + e, z) - ground(x - e, z), gz = ground(x, z + e) - ground(x, z - e), slope = Math.hypot(gx, gz) / (2 * e);
      if (slope < 0.6) continue;
      const nx = -gx / (2 * e), nz = -gz / (2 * e), yaw = Math.atan2(nx, nz);
      if (r() < 0.55) {
        const s = 1.2 + Math.pow(r(), 2) * 4;
        tc.set('#7c7870').multiplyScalar(0.8 + r() * 0.35);
        pushRec(rocks, x, g - 0.4 * s, z, yaw, s * 1.3, s * 0.6, s, 0, 0, tc);
      } else {
        const s = 0.9 + r() * 1.4;
        tc.copy(PAL.whip[(r() * PAL.whip.length) | 0]).multiplyScalar(g < -40 ? 0.9 : 1.15);
        pushRec(wl, x, g - 0.05, z, r() * TAU, s, s * (0.9 + r() * 0.5), s, clamp(slope * 0.4, 0, 0.7) * (r() < 0.5 ? 1 : -1) * 0.5, 0, tc);
      }
    }
    return rocks.length || wl.length ? { rocks, wl } : null;
  }, 4);
  let trenchVer = -1;
  const pickWl = (d) => d && d.wl;
  function trenchRefresh() { fillFrom(outcrops, trenchStream.cells, pickRocks); fillFrom(whips, trenchStream.cells, pickWl); trenchVer = trenchStream.version; }

  // marine snow: drifting specks in deep and open water around a diver (one Points draw call)
  const snow = (() => {
    const n = 900, pos = new Float32Array(n * 3), r = mulberry(77);
    for (let i = 0; i < n; i++) { pos[i * 3] = (r() - 0.5) * 50; pos[i * 3 + 1] = -r() * 36; pos[i * 3 + 2] = (r() - 0.5) * 50; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.boundingSphere = new THREE.Sphere(new V3(), 1e6);
    const U = { uTime: SHARED.time, uCenter: { value: new V3() }, uK: { value: 0 } };
    const m = new THREE.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false,
      vertexShader: `uniform float uTime; uniform vec3 uCenter; uniform float uK; varying float vA;
        void main() {
          vec3 p = position; p.y -= mod(uTime * 0.12 + position.x * 0.7, 36.0); p.y = -mod(-p.y, 36.0) - 0.6;
          p.x += sin(uTime * 0.2 + position.z) * 0.4;
          vec2 rel = mod(p.xz - uCenter.xz + 25.0, 50.0) - 25.0;
          vec3 w = vec3(uCenter.x + rel.x, p.y, uCenter.z + rel.y);
          vec4 mv = viewMatrix * vec4(w, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(90.0 / -mv.z, 1.0, 4.0);
          vA = uK * smoothstep(25.0, 10.0, length(rel)) * smoothstep(0.0, 3.0, -p.y);
        }`,
      fragmentShader: `varying float vA; void main() { if (vA < 0.01) discard; gl_FragColor = vec4(vec3(0.85, 0.92, 0.95), vA * 0.55); }`,
    });
    const pts = new THREE.Points(geo, m); pts.frustumCulled = false; pts.visible = false; pts.name = 'zones-marine-snow'; pts.renderOrder = 2;
    root.add(pts);
    return { pts, U };
  })();

  // ---------- open ocean: sargassum rafts on the surface ----------
  const weedGeo = sargassumGeo(301);
  const weed = makeInstanced(weedGeo, mWeed, 600, 'zones-sargassum');
  root.add(weed);
  const weedStream = new CellStream(150, 560, (i, j, cx, cz, r) => {
    const w = weightsAt(cx, cz, Wc);
    if (w.open + w.deep < 0.6 || r() > 0.42) return null;
    const items = [], n = 5 + ((r() * 14) | 0), ang = r() * TAU, len = 12 + r() * 30;
    const x0 = cx + (r() - 0.5) * 100, z0 = cz + (r() - 0.5) * 100;
    if (ground(x0, z0) > -3) return null;
    for (let k = 0; k < n; k++) {   // a wind row: clumps strung out along a line
      const t = (k / n - 0.5) * len, sx = (r() - 0.5) * 4;
      const x = x0 + Math.sin(ang) * t + Math.cos(ang) * sx, z = z0 + Math.cos(ang) * t - Math.sin(ang) * sx, s = 0.8 + r() * 0.9;
      pushRec(items, x, 0, z, r() * TAU, s, 1, s);
    }
    return { items };
  }, 5);
  const _aside = { x: 0, z: 0 }, _none = { x: 0, z: 0 };
  let weedList = [];   // flat refs for bobbing: [x, z, yaw, s]
  function weedRefresh() {
    weedList = [];
    for (const c of weedStream.cells.values()) if (c.data) { const L = c.data.items; for (let o = 0; o < L.length; o += REC) weedList.push(L[o], L[o + 2], L[o + 3], L[o + 4]); }
  }
  let weedVer = -1;

  // ---------- wrecks ----------
  const WRECK_LOAD = 600, WRECK_DROP = 900;
  const growth = { fan: fanGeo(112, 1.5, 1.45), sponge: spongeGeo(132, 3), encrust: encrustGeo(141) };
  const wreckFns = [];   // onWreck listeners: fn(w, 'in' | 'out') when a wreck finishes streaming in, or before it is dropped
  const wreckRec = (L) => ({ ...L, state: 'out', group: null, gen: null, b: null, colliders: [], tris: 0, y: 0, cos: 1, sin: 0, buildMs: 0 });
  const wrecks = regionWrecks().map(wreckRec);   // the current region's wrecks (2.5; the home WRECKS at home), refilled in place
  function startWreck(w) {
    const g = ground(w.x, w.z);
    w.y = g; w.b = new Mesher(w.seed); w.colliders = [];
    const depth = -g;
    w.gen = w.type === 'galleon' ? buildGalleon(w.b, w, w.colliders) : w.type === 'schooner' ? buildSchooner(w.b, w, w.colliders, depth)
      : w.type === 'trawler' ? buildTrawler(w.b, w, w.colliders) : buildSteamerHalf(w.b, w, w.colliders, true);
    w.gen2 = w.type === 'steamer' ? (() => { const b2 = new Mesher(w.seed + 1); const c2 = []; return { b: b2, c: c2, gen: buildSteamerHalf(b2, w, c2, false) }; })() : null;
    w.state = 'building'; w.buildMs = 0;
  }
  function* finishWreck(w) {
    const grp = new THREE.Group(); grp.name = 'zones-wreck-' + w.id;
    const parts = [];
    function* sinkAndTilt(b, cols, H, ox, oz, yaw, roll, pitch, sink) {
      // seat the hull on the sand: sample the seabed under bow and stern
      const c = Math.cos(w.heading + yaw), s = Math.sin(w.heading + yaw), wx = w.x + ox * Math.cos(w.heading) + oz * Math.sin(w.heading), wz = w.z - ox * Math.sin(w.heading) + oz * Math.cos(w.heading);
      const half = H.L * 0.45, gb = ground(wx + s * half, wz + c * half), gs = ground(wx - s * half, wz - c * half), gm = ground(wx, wz);
      const p = pitch + Math.atan2(gs - gb, 2 * half) * 0.8;
      const geo = addWreckLight(yield* b.geometryGen(growthPost(w.seed)));
      const mesh = new THREE.Mesh(geo, mWreck);
      mesh.position.set(wx, Math.min(gb, gs, gm) - sink, wz);
      mesh.rotation.set(p, w.heading + yaw, roll, 'YXZ');
      mesh.castShadow = true; mesh.receiveShadow = true;
      grp.add(mesh); parts.push({ mesh, cols, H, half: w.type !== 'steamer' ? null : parts.length ? 'stern' : 'bow' });
      yield;
    }
    if (w.type === 'steamer') {
      yield* sinkAndTilt(w.b, w.colliders, w.H, 0, 3, 0, w.roll, 0, 0.9);
      yield* sinkAndTilt(w.gen2.b, w.gen2.c, w.H2, 2.5, -4, 0.35, 0.55, 0, 1.6);
    } else if (w.type === 'trawler') yield* sinkAndTilt(w.b, w.colliders, w.H, 0, 0, 0, w.roll, 0, -w.H.D * 0.9);
    else yield* sinkAndTilt(w.b, w.colliders, w.H, 0, 0, 0, w.roll, 0, w.type === 'galleon' ? 0.4 : 0.6);
    // colliders to world space
    const cw = [];
    const cs = [];   // shell spheres: skipped while wrecks.js gives this wreck its exact interior collider (w.interior)
    for (const { mesh, cols } of parts) { mesh.updateMatrixWorld(true); for (const c of cols) { _v.set(c.x, c.y, c.z).applyMatrix4(mesh.matrixWorld); (c.shell ? cs : cw).push(_v.x, _v.y, _v.z, c.r); } }
    w.cw = Float32Array.from(cw); w.cwShell = Float32Array.from(cs);
    w.parts = parts.map((p) => ({ mesh: p.mesh, H: p.H, half: p.half }));
    yield;
    // growth: fans, sponges and encrusting coral on up-facing parts of the hull
    const r = mulberry(w.seed * 7 + 1), lists = { fan: [], sponge: [], encrust: [] }, tc = new THREE.Color(), L0 = () => (lists.fan.length + lists.sponge.length + lists.encrust.length) / REC;
    for (const { mesh } of parts) {
      const P = mesh.geometry.attributes.position.array, Nn = mesh.geometry.attributes.normal.array, nTri = P.length / 9;
      // (tries by area, so broad planking and plate get their share and not only the small fittings; more where a slow noise says so, so
      // the growth stands in gardens with bare hull between; sponge and crust also on the sides, fans and thick clumps on top)
      const old = w.type === 'galleon' ? 1 : 0.62, want = Math.round(1500 * old), cap = L0() + Math.round(330 * old);
      for (let k = 0; k < want && L0() < cap; k++) {
        const t = (r() * nTri) | 0, o = t * 9;
        _w.set(Nn[o], Nn[o + 1], Nn[o + 2]).transformDirection(mesh.matrixWorld);
        if (_w.y < -0.35) continue;
        const ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2], bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
        const area = 0.5 * Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
        if (area < 0.02 || r() > area * 2.2) continue;
        let u1 = r(), u2 = r(); if (u1 + u2 > 1) { u1 = 1 - u1; u2 = 1 - u2; }
        _v.set(P[o] + ax * u1 + bx * u2, P[o + 1] + ay * u1 + by * u2, P[o + 2] + az * u1 + bz * u2);
        if (N(_v.x * 0.42 + w.seed, _v.z * 0.42 + _v.y * 0.3) < -0.12) continue;
        _v.applyMatrix4(mesh.matrixWorld); const top = _w.y > 0.55;
        const kind = top && r() < 0.35 ? 'fan' : top && r() < 0.5 ? 'sponge' : 'encrust', pal = kind === 'fan' ? PAL.fan : kind === 'sponge' ? PAL.tube : PAL.encrust;
        tc.copy(pal[(r() * pal.length) | 0]).multiplyScalar(1.25);
        const s = kind === 'fan' ? 0.5 + r() * 0.8 : kind === 'sponge' ? 0.6 + r() * 0.8 : 0.6 + r() * r() * 1.6;
        if (!top) { _v.x -= _w.x * 0.06; _v.z -= _w.z * 0.06; }
        pushRec(lists[kind], _v.x, _v.y - 0.03, _v.z, r() * TAU, s, s, s, (r() - 0.5) * 0.3, (r() - 0.5) * 0.3, tc);
      }
    }
    w.growth = [];
    for (const [kind, L] of Object.entries(lists)) {
      if (!L.length) continue;
      const im = makeInstanced(growth[kind], kind === 'fan' ? rmSway : rmStatic, L.length / REC, 'zones-wreck-growth-' + kind, { colors: true });
      fillFrom(im, new Map([[0, { data: L }]]), (d) => d);
      grp.add(im); w.growth.push(im);
      yield;
    }
    w.tris = parts.reduce((a, p) => a + p.mesh.geometry.attributes.position.count / 3, 0) + w.growth.reduce((a, im) => a + im.count * im.userData.tris, 0);
    w.group = grp; root.add(grp); w.state = 'in';
    w.b = null; w.gen = null; w.gen2 = null; w.fin = null;
    for (const fn of wreckFns) { try { fn(w, 'in'); } catch (e) { console.error(e); } }
  }
  const stepMax = (what, ts) => { const d = performance.now() - ts; if (d > stats.stepMs) { stats.stepMs = d; stats.stepWhat = what; } };
  function stepWreck(w, budget) {
    const t0 = performance.now();
    while (performance.now() - t0 < budget) {
      if (w.gen) { const ts = performance.now(), s = w.gen.next(); stepMax('gen ' + w.id, ts); if (s.done) { w.H = s.value; w.gen = null; } continue; }
      if (w.gen2 && w.gen2.gen) { const ts = performance.now(), s = w.gen2.gen.next(); stepMax('gen2 ' + w.id, ts); if (s.done) { w.H2 = s.value; w.gen2.gen = null; } continue; }
      if (!w.fin) w.fin = finishWreck(w);
      const tf = performance.now(), s = w.fin.next(); stats.finishMs = Math.max(stats.finishMs, performance.now() - tf); stepMax('finish ' + w.id, tf);
      if (s.done) break;
    }
    w.buildMs += performance.now() - t0;
  }
  function dropWreck(w) {
    if (w.state === 'in') for (const fn of wreckFns) { try { fn(w, 'out'); } catch (e) { console.error(e); } }
    if (w.group) {
      root.remove(w.group);
      w.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose?.(); });
    }
    w.group = null; w.state = 'out'; w.cw = null; w.cwShell = null; w.parts = null; w.growth = null; w.b = null; w.gen = null; w.gen2 = null; w.fin = null;
  }

  // ---------- water tint application (after sky.js) ----------
  // The surface: ocean.js takes the tint per place (setZoneTint), so the three surface colours are not tinted globally here.
  const spatial = typeof ocean?.setZoneTint === 'function', bakeT = newTint();
  if (spatial) ocean.setZoneTint((x, z) => tintAt(x, z, bakeT, 1.5), ONE ? { x: 3453.125, z: -2921.875, n: 224 } : null);   // (the one connected sea: a wider map of the same grain, its middle a whole number of cells off, so the home sea's cells are the same)
  const ou = spatial ? null : ocean?.uniforms;
  const tgt = [
    ou && ou.uShallow ? [ou.uShallow.value, 'shallow'] : null, ou && ou.uMid ? [ou.uMid.value, 'mid'] : null, ou && ou.uDeep ? [ou.uDeep.value, 'deep'] : null,
    [SHARED.waterShallow.value, 'uwShallow'], [SHARED.waterDeep.value, 'uwDeep'],
  ].filter(Boolean).map(([col, key]) => ({ col, key, base: col.clone(), wrote: new THREE.Color(-1, -1, -1) }));
  const num = { clarity: { base: SHARED.clarity.value, wrote: -1 }, caustic: { base: SHARED.caustic.value.clone(), wrote: new THREE.Color(-1, -1, -1) } };
  function applyTint() {
    for (const T of tgt) {
      if (!T.col.equals(T.wrote)) T.base.copy(T.col);   // sky.js (or the weather) wrote a fresh value this frame
      T.col.copy(T.base).multiply(tint[T.key]); T.wrote.copy(T.col);
    }
    if (SHARED.clarity.value !== num.clarity.wrote) num.clarity.base = SHARED.clarity.value;
    SHARED.clarity.value = num.clarity.base * tint.clarity; num.clarity.wrote = SHARED.clarity.value;
    const cc = SHARED.caustic.value;
    if (!cc.equals(num.caustic.wrote)) num.caustic.base.copy(cc);
    cc.copy(num.caustic.base).multiplyScalar(tint.caustic); num.caustic.wrote.copy(cc);
  }

  // ---------- regions and the moving origin (Phase 11, 2.5) ----------
  // Another region: its zones (ZG, rebuilt by the module's own listener), its wrecks and outer reefs; every streamed cell goes,
  // the water tint is baked again from its zones (centred on local zero, where the region stands), and the next update snaps
  // the weights and tint as on the first frame. At home nothing here runs.
  const streams = [kelpStream, flatsStream, fillStream, trenchStream, weedStream];
  const offRegion = onWorldChange(() => {
    for (const w of wrecks) dropWreck(w);
    wrecks.length = 0; for (const L of regionWrecks()) wrecks.push(wreckRec(L));
    wreckIdx = 0;
    for (const R of outerReefs) dropReef(R);
    outerReefs.length = 0; outerReefs.push(...reefList());
    for (const S of streams) S.reset();
    kelpRefresh(1e9, 1e9); flatsRefresh(1e9, 1e9); trenchRefresh(); weedRefresh(); weedVer = weedStream.version;
    if (spatial) ocean.setZoneTint((x, z) => tintAt(x, z, bakeT, 1.5), { x: 0, z: 0 });
    first = true;
  });
  // The moving origin moved (the open sea; a content region keeps its origin on its `at`): the cells keep their place in the
  // sea and their records and drawn instances move with the shift; a wreck or an outer reef that is built is dropped (it is
  // remade where it belongs when the focus comes back to it).
  const offShift = onShift((dx, dz) => {
    for (const S of streams) S.shift(dx, dz);
    kelpRefresh(kelpFX - dx, kelpFZ - dz); flatsRefresh(flatsFX - dx, flatsFZ - dz); trenchRefresh(); weedRefresh(); weedVer = weedStream.version;
    for (const w of wrecks) { if (w.state !== 'out') dropWreck(w); w.x -= dx; w.z -= dz; }
    for (const R of outerReefs) dropReef(R);
    lastFX -= dx; lastFZ -= dz; focus.x -= dx; focus.z -= dz;
  }, 'zones');

  // ---------- update ----------
  let lastFX = 0, lastFZ = 0, wreckIdx = 0;
  const api = {
    root, weights: W, tint, wrecks, stats, offShift, tintAt, KINDS, cellMax: CELL_MAX,
    /** kelpforest.js owns the kelp forest: the old kelp plants, rocks and shafts here stop (the zone tint stays). */
    disableKelp() { kelpOff = true; kelpRefresh(1e9, 1e9); },
    /** fn(w, 'in' | 'out'): a wreck finished streaming in (w.parts: [{ mesh, H, half }]) or is about to be disposed. */
    onWreck(fn) { wreckFns.push(fn); for (const w of wrecks) if (w.state === 'in') fn(w, 'in'); return () => { const i = wreckFns.indexOf(fn); if (i >= 0) wreckFns.splice(i, 1); }; },
    update(dt, t, f, mode = 'helm') {
      const t0 = performance.now();
      dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
      if (!f || !Number.isFinite(f.x) || !Number.isFinite(f.z)) return;
      focus.x = f.x; focus.z = f.z; focus.y = Number.isFinite(f.y) ? f.y : 0;
      const jump = Math.hypot(focus.x - lastFX, focus.z - lastFZ) > 250; lastFX = focus.x; lastFZ = focus.z;
      // zone weights and tint, smoothed over a few seconds (snap on the first frame or a teleport)
      weightsAt(focus.x, focus.z, Wt); SHARED.kelpK.value = nearZone('kelp', focus.x, focus.z, 400) ? 1 : 0;   // (no kelp is drawn from farther off, so nothing is seen to switch)
      tintAt(focus.x, focus.z, tintT);
      const k = first || jump ? 1 : 1 - Math.exp(-dt * 0.5);
      for (const key of KINDS) W[key] += (Wt[key] - W[key]) * k;
      for (const key of TKEYS) tint[key].lerp(tintT[key], k);
      tint.clarity += (tintT.clarity - tint.clarity) * k; tint.caustic += (tintT.caustic - tint.caustic) * k;
      first = false;
      applyTint();

      // streaming (each system has a small time budget per frame; the first frame may build more)
      // one shared budget per frame for all the cell streams (each gets what the earlier ones left)
      // taken from the frame's build ledger (lod.js) only when a stream has a cell waiting; a jump builds outside its rules
      const total = jump ? 8 : 1.2;   // ms per frame for all the cell streams (a single cell build may overrun it)
      const lz = frameBudget.lazy('zones', total, jump), budget = () => lz.left();
      const fx = focus.x, fz = focus.z;
      kelpT += dt; flatsT += dt;
      kelpStream.update(fx, fz, budget, !kelpHidden() && (W.kelp > 0.001 || nearZone('kelp', fx, fz, KELP_R)));
      if ((kelpVer !== kelpStream.version && (kelpT > 0.25 || !kelpStream.more || jump)) || Math.hypot(fx - kelpFX, fz - kelpFZ) > 12) kelpRefresh(fx, fz);
      flatsStream.update(fx, fz, budget, nearZone('flats', fx, fz, FLAT_R));
      fillStream.update(fx, fz, budget, SHARED.uw.value.x > 0.5 && nearZone('flats', fx, fz, FLAT_FILL));   // (not from the boat, where it could not be told apart)
      if ((flatsVer !== flatsStream.version && (flatsT > 0.25 || !flatsStream.more || jump)) || Math.hypot(fx - flatsFX, fz - flatsFZ) > (fillStream.cells.size ? 3 : 10) || fillVer !== fillStream.version) flatsRefresh(fx, fz);
      const tr = performance.now();
      reefStep(dt, t, fx, fz);
      const reefMs = performance.now() - tr;
      let nearDeep = false; for (const g of ZG) if (g.Z.kind === 'deep' && zoneDist(g.Z, fx, fz, g) < TRENCH_R + 320) nearDeep = true;
      if (trenchStream.update(fx, fz, budget, nearDeep) || trenchVer !== trenchStream.version) trenchRefresh();
      if (weedStream.update(fx, fz, budget, true) || weedVer !== weedStream.version) { weedRefresh(); weedVer = weedStream.version; }
      lz.done();
      const tw = performance.now();
      // wrecks: one builds at a time, a few ms per frame; far ones are disposed
      for (let i = 0; i < wrecks.length; i++) {
        const w = wrecks[(wreckIdx + i) % wrecks.length], d = Math.hypot(w.x - fx, w.z - fz);
        if (d > WRECK_DROP && w.state !== 'out') dropWreck(w);
      }
      let building = null; for (const w of wrecks) if (w.state === 'building') building = w;
      const wb = jump ? 12 : Math.max(0.6, 1.5 - (performance.now() - t0));
      if (!building) {
        let best = null, bd = WRECK_LOAD;
        for (const w of wrecks) { if (w.state !== 'out') continue; const d = Math.hypot(w.x - fx, w.z - fz); if (d < bd) { bd = d; best = w; } }
        if (best) { startWreck(best); building = best; }
      }
      if (building) frameBudget.run('wrecks', wb, (ms) => stepWreck(building, ms), { free: jump, d: Math.hypot(building.x - fx, building.z - fz) });   // lod.js: the frame's one build ledger
      wreckIdx = (wreckIdx + 1) % wrecks.length;

      const tb = performance.now();
      // sargassum bobs on the swell (only rafts within 320 m are drawn)
      {
        const a = weed.instanceMatrix.array, cap = weed.instanceMatrix.count;
        let n = 0;
        for (let o = 0; o < weedList.length && n < cap; o += 4) {
          const x = weedList[o], z = weedList[o + 1], dx = x - fx, dz = z - fz;
          if (dx * dx + dz * dz > 320 * 320) continue;
          const h = ocean && ocean.heightAt ? ocean.heightAt(x, z, t) : 0, s = weedList[o + 3];
          const A = dx * dx + dz * dz < 4900 ? touch.aside(x, z, s, _aside) : _none;   // her bow parts a raft and it closes again behind her
          writeInst(a, n * 16, x + A.x, h - 0.04, z + A.z, weedList[o + 2] + Math.sin(t * 0.1 + x) * 0.05, s, 1, s);
          n++;
        }
        weed.count = n; weed.visible = n > 0; upTo(weed.instanceMatrix, n);
      }

      const te = performance.now(), sy = stats.sys, ek = 0.05;
      sy.stream += ((tw - t0 - reefMs) - sy.stream) * ek; sy.reef += (reefMs - sy.reef) * ek; sy.wreck += ((tb - tw) - sy.wreck) * ek; sy.weed += ((te - tb) - sy.weed) * ek;
      // underwater extras
      const dive = SHARED.uw.value.x > 0.5 ? SHARED.diveMix.value : 0, sunUp = sm(0.1, 0.45, SHARED.sunDir.value.y), night = SHARED.night.value;
      const under = mode === 'dive' || mode === 'swim' ? 1 : 0;
      shafts.U.uInt.value = kelpHidden() ? 0 : 0.24 * W.kelp * sunUp * (1 - night) * sm(0.3, 0.9, dive);
      shafts.mesh.visible = shafts.U.uInt.value > 0.004;
      if (shafts.mesh.visible) { shafts.U.uCenter.value.set(fx, 0, fz); shafts.U.uLen.value = clamp(-ground(fx, fz) * 0.9, 6, 22); }
      snow.U.uK.value = (W.deep + W.open * 0.6 + W.wreck * 0.5 + W.kelp * 0.3) * sm(0.3, 0.9, dive) * (0.4 + 0.6 * under);
      snow.pts.visible = snow.U.uK.value > 0.02;
      if (snow.pts.visible) snow.U.uCenter.value.set(fx, 0, fz);

      // stats
      const ms = performance.now() - t0;
      stats.cpuMs = ms; stats.cpuAvg += (ms - stats.cpuAvg) * 0.05; if (ms > stats.cpuPeak) stats.cpuPeak = ms;
      stats.reefMs = reefMs; stats.reefAvg += (reefMs - stats.reefAvg) * 0.05;   // of which the reef owner's hook (reef-life.js)
      stats.ownMs = ms - reefMs; stats.ownAvg += (stats.ownMs - stats.ownAvg) * 0.05;
    },
    /** Push a diver out of the wreck hulls. p: THREE.Vector3 (moved in place), r: body radius. */
    collide(p, r = 0.45) {
      let moved = false;
      for (const w of wrecks) {
        if (!w.cw) continue;
        const dx0 = p.x - w.x, dz0 = p.z - w.z, R = w.r * 1.8 + 12;
        if (dx0 * dx0 + dz0 * dz0 > R * R) continue;
        for (let pass = 0; pass < 2; pass++) {
          const A = pass ? w.cwShell : w.cw;
          if (!A || (pass && w.interior)) continue;
          for (let o = 0; o < A.length; o += 4) {
            const dx = p.x - A[o], dy = p.y - A[o + 1], dz = p.z - A[o + 2], rr = A[o + 3] + r, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= rr * rr) continue;
            const d = Math.sqrt(d2) || 1e-3, push = rr - d;
            p.x += dx / d * push; p.y += dy / d * push; p.z += dz / d * push; moved = true;
          }
        }
      }
      return moved;
    },
    /** Triangles and draw calls of everything this module shows right now (visible meshes only). */
    measure() {
      let tris = 0, calls = 0;
      const per = {};
      root.traverse((o) => {
        if (!o.isMesh && !o.isPoints) return;
        let vis = o.visible; for (let q = o.parent; q && vis; q = q.parent) vis = q.visible;
        if (!vis) return;
        const geo = o.geometry, base = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
        const tr = o.isPoints ? 0 : o.isInstancedMesh ? base * o.count : base;
        if (o.isInstancedMesh && o.count === 0) return;
        tris += tr; calls++;
        const key = o.name.replace(/-(near|far)$/, '').replace(/^zones-wreck-growth-.*/, 'zones-wreck-growth');
        per[key] = (per[key] || 0) + tr;
      });
      stats.tris = tris; stats.drawCalls = calls; stats.systems = per;
      return { tris, drawCalls: calls, per };
    },
    dispose() {
      for (const w of wrecks) dropWreck(w);
      for (const R of outerReefs) dropReef(R);   // the reef owner disposes its own
      offRegion(); offShift();
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      scene.remove(root);
    },
  };
  return api;
}
