// Tidewright Phase 3 world terrain (agent A): the global height field over the 16 km sea, simple fallback island shapes,
// terrain colours, and the streamed quadtree of terrain and seabed tiles around the focus.
//
// createField({ home, kinds })  -> { groundAt, meshHeight, seabed, paint, islandAt, shapes }
//   home:  { mesh(x, z), solid(x, z, h), paint(x, z, h, ny, out), r0, r1 }   the home island's exact terrain (world.js);
//          used as is inside r0 and blended into the global sea floor between r0 and r1.
//   kinds: { [kind]: module }   island generators (islands/<kind>.js); `shape(I).height(x, z)` is used where present,
//          otherwise the fallback shapes below.
// createTerrainTiles({ field, material, parent }) -> { update(focus, budgetMs), prime(focus), stats, dispose() }
import * as THREE from 'three';
import { home as homeRegion } from './region.js';
// Phase 11 (2.5): the home sea's layout, from the home package (the very atlas.js arrays). The default field and ZONES_FLOOR are
// the home sea's; world.setRegion builds a region's own field with createField({ islands, seabed, zones }), whose zone floor
// list is made per field (zoneFloor, cached per zones array).
const { islands: ISLANDS, zones: ZONES } = homeRegion().atlas;
import { shadowOnly, frameBudget } from './lod.js';
import { SKYLINE } from './skyline.js';   // the ground behind a hill is not drawn
import { SHARED } from './shared.js';
import { WET_LOOK } from './tide-wet.js';
import { NUM } from './regs.js';   // numbers handed over without garbage
import { SEA as TIDE, TW_SEA_GLSL } from './sealevel.js';
import { wetFrag2, wetSheen2 } from './tide-wet.js';   // the shore up close: wet sand, the high-water mark, rock at the tide line
import { GROUND_DETAIL } from './ground-detail.js';   // grass, sand and stone per pixel, close to the camera
import { flatFrag, flatSheen } from './tide-flat.js';   // what the ebb leaves on the flats: ripples, pools, runnels, a line of weed
import { SEABED_DETAIL } from './seabed-detail.js';   // and the sea floor's sand, rubble and rock
import { ROCK_LOOK, rockV2, rockUniforms, STONE_HEAD, ROCK_FRAG2 } from './rock-look.js';   // rock on steep ground
import { COLD_UNI, COLD_HEAD, COLD_FRAG, COLD_DEEP, coldTick } from './cold-rock.js';   // the cold north's snow and rock, pixel by pixel
import { GROUND_WAYS } from './ground-ways.js';       // the footpaths, drawn by the ground itself
import { TILE_MORPH, createTileMorph } from './tile-morph.js';         // a new tile eases from its parent's shape and colour

const TAU = Math.PI * 2;
export const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;

// ---------- seeded random + gradient noise (own permutation, so it does not correlate with world.js) ----------
export function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const PERM = (() => { const r = mulberry(90210), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } return Uint8Array.from([...p, ...p]); })();
const GX = [1, -1, 1, -1, 0.7071, -0.7071, 0.7071, -0.7071], GY = [1, 1, -1, -1, 0.7071, 0.7071, -0.7071, -0.7071];
// 2D Perlin noise, roughly -1..1
export const N = (x, y) => { NUM[0] = x; NUM[1] = y; noise(); return NUM[0]; };
function noise() {
  const x = NUM[0], y = NUM[1];
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = PERM[PERM[X] + Y] & 7, b = PERM[PERM[X] + Y + 1] & 7, c = PERM[PERM[X + 1] + Y] & 7, d = PERM[PERM[X + 1] + Y + 1] & 7;
  const n00 = GX[a] * xf + GY[a] * yf, n10 = GX[c] * (xf - 1) + GY[c] * yf, n01 = GX[b] * xf + GY[b] * (yf - 1), n11 = GX[d] * (xf - 1) + GY[d] * (yf - 1);
  const nx0 = n00 + u * (n10 - n00);
  NUM[0] = (nx0 + v * (n01 + u * (n11 - n01) - nx0)) * 1.35;
}
export const fbm = (x, y, oct = 3) => { NUM[0] = x; NUM[1] = y; octaves(oct); return NUM[0]; };
function octaves(oct) { const x = NUM[0], y = NUM[1]; let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * N(x * f + i * 17.3, y * f - i * 9.1); f *= 2.03; a *= 0.5; } NUM[0] = s * 1.15; }

// ---------- sea floor: open ocean plus the atlas zones ----------
// Each zone kind pulls the floor towards its own depth inside the zone (normalised radius q < inner) and blends out by q = outer.
const ZONE_FLOOR = {
  deep:  { inner: 0.62, outer: 1.02, depth: (x, z) => -238 + 22 * fbm(x * 0.0008 + 5, z * 0.0008 - 2, 2) + 6 * N(x * 0.006, z * 0.006) },
  kelp:  { inner: 0.74, outer: 1.0, depth: (x, z) => -16.5 + 5.5 * N(x * 0.005 + 11, z * 0.005 - 3) + 2.2 * N(x * 0.03 + 2, z * 0.03) },
  wreck: { inner: 0.7, outer: 1.0, depth: (x, z) => -21 + 5.5 * N(x * 0.004 - 6, z * 0.004 + 1) + 1.2 * N(x * 0.04, z * 0.04 + 7) },
  reef:  { inner: 0.6, outer: 1.0, depth: (x, z) => -13 + 4 * N(x * 0.006 + 1, z * 0.006 + 4) + 1.5 * N(x * 0.05, z * 0.05) },
  flats: { inner: 0.7, outer: 1.0, depth: (x, z) => -2.5 + 0.9 * N(x * 0.008 + 3, z * 0.008) + 0.35 * N(x * 0.06, z * 0.06 + 2) },
};
// zoneFloor(zones): the floor-shaping list for an atlas's zones (the home one below; a region package's for its field, 2.1)
export const zoneFloor = (zones) => zones.filter((Z) => Z.id !== 'reef-home' && ZONE_FLOOR[Z.kind]).map((Z) => {
  const c = Math.cos(Z.rot || 0), s = Math.sin(Z.rot || 0), F = ZONE_FLOOR[Z.kind];
  return { Z, kind: Z.kind, x: Z.x, z: Z.z, rx: Z.r ?? Z.rx, rz: Z.r ?? Z.rz, c, s, F, reach: Math.max(Z.r ?? 0, Z.rx ?? 0, Z.rz ?? 0) * F.outer };
});
const ZONES_FLOOR = zoneFloor(ZONES), FLOORS = new WeakMap([[ZONES, ZONES_FLOOR]]);
const floorFor = (zones) => { let L = FLOORS.get(zones); if (!L) { L = zoneFloor(zones); FLOORS.set(zones, L); } return L; };
function zoneQ(E, x, z) {
  const dx = x - E.x, dz = z - E.z, u = (dx * E.c + dz * E.s) / E.rx, v = (-dx * E.s + dz * E.c) / E.rz;
  return Math.sqrt(u * u + v * v);
}
export function openFloor(x, z) { return -58 + 12 * fbm(x * 0.00045 + 3, z * 0.00045 - 7, 3) + 3 * N(x * 0.004 + 1, z * 0.004 + 9); }
/** Sea floor without islands or the home island, and the zone kind that dominates there. */
export function seabed(x, z) {
  let h = openFloor(x, z);
  for (let i = 0; i < ZONES_FLOOR.length; i++) {
    const E = ZONES_FLOOR[i];
    if (Math.abs(x - E.x) > E.reach || Math.abs(z - E.z) > E.reach) continue;
    const q = zoneQ(E, x, z); if (q >= E.F.outer) continue;
    h = mix(h, E.F.depth(x, z), sm(E.F.outer, E.F.inner, q));
  }
  return h;
}
// ---------- ground mods (agent L; docs/PHASE4.md "Seabed changes") ----------
// addGroundMod(fn, { box, paint }): fn(x, z, h) -> h changes the final ground height (after the islands are blended in, so
// a mod can cut a cliff into an island's shelf); it must be a cheap pure function of position that returns h unchanged
// away from its feature. box = [x0, z0, x1, z1] (optional) is checked here before fn is called. paint(x, z, h, ny, out)
// (optional) recolours the ground inside the box after the normal paint. Mods are module-wide: add them before
// createWorld, or call groundModsChanged afterwards. A mod whose output changes later (shifting dunes, a new lava lobe:
// in steps, never per frame) calls groundModsChanged(x0, z0, x1, z1): the terrain tiles inside that box rebuild.
const GROUND_MODS = [], GROUND_DIRTY = [];
let GROUND_SEQ = 0;
export function addGroundMod(fn, { box = null, paint = null } = {}) {
  if (typeof fn !== 'function' || GROUND_MODS.some((m) => m.fn === fn)) return fn;
  const [x0, z0, x1, z1] = box || [-Infinity, -Infinity, Infinity, Infinity];
  GROUND_MODS.push({ fn, paint, x0, z0, x1, z1 });
  return fn;
}
export function groundModsChanged(x0 = -Infinity, z0 = -Infinity, x1 = Infinity, z1 = Infinity) { GROUND_DIRTY.push({ x0, z0, x1, z1, seq: ++GROUND_SEQ }); if (GROUND_DIRTY.length > 64) GROUND_DIRTY.shift(); }
/** The ground changes since `seq` (for landproxy.js, which keeps a coarse copy of each island): { seq, boxes }. */
export function groundDirtySince(seq) { return { seq: GROUND_SEQ, boxes: GROUND_DIRTY.filter((D) => D.seq > seq) }; }
function applyGroundMods(x, z, h) {
  for (let i = 0; i < GROUND_MODS.length; i++) { const m = GROUND_MODS[i]; if (x >= m.x0 && x <= m.x1 && z >= m.z0 && z <= m.z1) h = m.fn(x, z, h); }
  return h;
}
function zoneWeights(x, z, out, list = ZONES_FLOOR) { // out[kind] = weight 0..1 (later zones win, like atlas zoneAt)
  out.deep = out.kelp = out.wreck = out.reef = out.flats = 0;
  for (let i = 0; i < list.length; i++) {
    const E = list[i];
    if (Math.abs(x - E.x) > E.reach || Math.abs(z - E.z) > E.reach) continue;
    const q = zoneQ(E, x, z); if (q >= E.F.outer) continue;
    const w = sm(E.F.outer, E.F.inner, q);
    for (const k in out) out[k] *= 1 - w;
    out[E.kind] += w;
  }
  return out;
}

// ---------- fallback island shapes (used until islands/<kind>.js provides shape(I)) ----------
// Each returns { height(x, z) -> number | null, landR }: land and shelf in world coordinates inside about I.r * 1.6.
function shelf(s, r, base = -34) { // seabed beyond the coast: s = metres seaward of the waterline
  return -0.9 * Math.min(s, 6) / 6 + mix(0, base, sm(0, r, s)) - 0.06 * Math.min(s, 30);
}
function radialCoast(I, R, wob, seed) { // signed distance to an irregular round coast (negative inland)
  return (x, z) => {
    const dx = x - I.x, dz = z - I.z, d = Math.hypot(dx, dz), a = Math.atan2(dx, dz), ca = Math.cos(a), sa = Math.sin(a);
    const rr = R * (1 + (wob * N(ca * 1.3 + seed, sa * 1.3 - seed) + wob * 0.45 * N(ca * 3.1 - seed, sa * 3.1 + seed * 0.5)) * sm(0, R * 0.6, d));
    return d - rr;
  };
}
const FALLBACK = {
  volcano(I) {
    const R = I.r * 0.52, coast = radialCoast(I, R, 0.12, 3.1);
    return { landR: R * 1.3, height(x, z) {
      const s = coast(x, z), d = Math.hypot(x - I.x, z - I.z);
      if (s > 0) return Math.min(0.0, -0.8 - s * 0.55) + mix(0, -70, sm(0, 160, s)) * 0.6 - 0.15 * Math.max(0, s - 40) * sm(40, 200, s);
      const t = Math.min(1, -s / R), cone = 235 * Math.pow(t, 1.7), crater = 38 * sm(0.13 * R, 0.0, d) * sm(0.6, 1, t);
      return 0.12 * Math.min(-s, 10) + cone - crater + 6 * fbm(x * 0.02, z * 0.02, 3) * sm(0, 0.3, t) + 3.5 * N(x * 0.08, z * 0.08) * sm(0, 0.2, t);
    } };
  },
  cliffs(I) {
    const R = I.r * 0.55, coast = radialCoast(I, R, 0.16, 5.7);
    const bay = Math.atan2(-I.x, -I.z);   // the harbour bay faces home
    return { landR: R * 1.3, height(x, z) {
      const dx = x - I.x, dz = z - I.z, a = Math.atan2(dx, dz), da = Math.atan2(Math.sin(a - bay), Math.cos(a - bay));
      const far = sm(R * 0.1, R * 0.5, Math.hypot(dx, dz));   // the angle means nothing at the centre: fade the bay out there
      const bayCut = 0.42 * R * Math.exp(-(da * da) / (2 * 0.22 * 0.22)) * far;
      const s = coast(x, z) + bayCut, inBay = Math.exp(-(da * da) / (2 * 0.3 * 0.3)) * far;
      if (s > 0) {
        let h = shelf(s, 220, -42);
        for (let k = 0; k < 5; k++) { // sea stacks
          const sa = bay + 1.1 + k * 0.9, sr = R * (1.08 + 0.05 * k), sx = I.x + Math.sin(sa) * sr, sz = I.z + Math.cos(sa) * sr;
          const q = Math.hypot(x - sx, z - sz); if (q < 24) h = Math.max(h, mix(h, 30 + 4 * N(x * 0.2, z * 0.2), sm(24, 9, q)));
        }
        return h;
      }
      const t = -s, cliffH = mix(62, 3, inBay);
      return 0.15 * Math.min(t, 8) + cliffH * sm(4, mix(18, 120, inBay), t) + 14 * fbm(x * 0.006 + 2, z * 0.006, 3) * sm(30, 160, t) + 1.5 * N(x * 0.07, z * 0.07) * sm(5, 30, t);
    } };
  },
  atoll(I) {
    const Rr = I.r * 0.52, pass = 2.2;
    return { landR: Rr + 60, height(x, z) {
      const dx = x - I.x, dz = z - I.z, d = Math.hypot(dx, dz), a = Math.atan2(dx, dz);
      const ring = d - Rr * (1 + 0.06 * N(Math.cos(a) * 2 + 1, Math.sin(a) * 2) * sm(0, Rr * 0.5, d)), w = Math.abs(ring);
      const da = Math.atan2(Math.sin(a - pass), Math.cos(a - pass)), gap = sm(0.2, 0.09, Math.abs(da));
      const islet = sm(-0.05, 0.35, N(Math.cos(a) * 5.5 + 3, Math.sin(a) * 5.5 - 2)) * (1 - gap);
      let h;
      if (ring < 0) h = mix(-2, -9 + 1.5 * N(x * 0.02, z * 0.02), sm(40, 120, -ring));                       // lagoon
      else h = mix(-1.5, -38, sm(30, 230, ring)) - 0.02 * ring;                                              // outer reef slope
      const crest = sm(45, 10, w); h = mix(h, -0.8 - 1.6 * gap, crest);                                        // reef flat
      h = Math.max(h, -0.6 + 3.2 * islet * sm(34, 6, w) + 0.6 * N(x * 0.09, z * 0.09) * islet);              // sandy islets
      return h;
    } };
  },
  mangrove(I) {
    const R = I.r * 0.75;
    return { landR: R, height(x, z) {
      const d = Math.hypot(x - I.x, z - I.z), core = sm(R, R * 0.35, d);
      const n = fbm(x * 0.012 + 4, z * 0.012 - 1, 3) + 0.55 * core - 0.25;
      const chan = 1 - sm(0.0, 0.08, Math.abs(N(x * 0.008 - 9, z * 0.008 + 6)));   // winding channels
      let h = n > 0 ? 0.25 + 3.2 * sm(0, 0.5, n) : -0.4 + 2.2 * n;
      h = mix(h, Math.min(h, -2.6), chan * sm(R * 1.2, R * 0.2, d));
      return mix(h, -2.6, sm(R * 0.95, R * 1.5, d));
    } };
  },
  cays(I) {
    const L = I.r * 1.15, c = Math.cos(0.3), s = Math.sin(0.3);
    const cays = [-0.8, -0.42, 0.0, 0.38, 0.78].map((u, k) => ({ u: u * L, r: 26 + 14 * ((k * 7) % 3), h: 2.4 + (k % 2) * 0.8 }));
    return { landR: L + 40, height(x, z) {
      const dx = x - I.x, dz = z - I.z, u = dx * c + dz * s, v = -dx * s + dz * c;
      const bar = Math.max(0, 1 - Math.pow(u / (L + 60), 2)), vw = 55 + 20 * N(u * 0.01, 3);
      let h = mix(-16, -1.6 + 0.6 * N(u * 0.02, v * 0.02), sm(vw * 3.2, vw * 0.6, Math.abs(v)) * sm(0, 0.25, bar));
      for (const C of cays) { const q = Math.hypot(u - C.u, v * 1.4); if (q < C.r * 2) h = Math.max(h, mix(h, C.h - 0.6, sm(C.r * 1.9, C.r * 0.2, q))); }
      return h;
    } };
  },
  kelprock(I) {
    const R = 85, coast = radialCoast(I, R, 0.2, 7.3);
    return { landR: R * 1.3, height(x, z) {
      const s = coast(x, z);
      if (s > 0) return mix(-0.6, -17, sm(0, 120, s)) + 1.6 * N(x * 0.05, z * 0.05) * sm(0, 30, s);
      const t = -s;
      return 0.4 + 26 * Math.pow(sm(0, R * 0.95, t), 0.8) + 3 * fbm(x * 0.05, z * 0.05, 2) * sm(2, 20, t);
    } };
  },
  whalebone(I) {
    const R = I.r * 0.5, coast = radialCoast(I, R, 0.14, 8.8);
    return { landR: R * 1.3, height(x, z) {
      const s = coast(x, z);
      if (s > 0) return shelf(s, 200, -45);
      const t = -s;
      return 0.1 * Math.min(t, 10) + 38 * sm(10, 170, t) * (0.7 + 0.5 * fbm(x * 0.008 + 1, z * 0.008, 3)) + 2 * N(x * 0.05, z * 0.05) * sm(4, 30, t);
    } };
  },
};
export function fallbackShape(I) {
  const f = FALLBACK[I.kind];
  if (f) return f(I);
  const R = I.r * 0.5, coast = radialCoast(I, R, 0.12, I.seed || 1);
  return { landR: R * 1.3, height(x, z) { const s = coast(x, z); return s > 0 ? shelf(s, 200) : 0.1 * Math.min(-s, 10) + 20 * sm(10, 120, -s); } };
}

// ---------- colours ----------
const C = (h) => new THREE.Color(h);
const LAND = {
  default:  { wet: '#cdb07a', sand: '#f1d9a2', grass: '#7cc06a', grass2: '#4d9a58', rock: '#8a8f99', rock2: '#a69b8b', grassAt: 1.9 },
  atoll:    { wet: '#e4cf9a', sand: '#fbefcc', grass: '#86c86c', grass2: '#58a45a', rock: '#b9b2a0', rock2: '#d0c6ae', grassAt: 1.6 },
  cays:     { wet: '#e4cf9a', sand: '#fdf2d2', grass: '#8ccc6e', grass2: '#62a85c', rock: '#bdb5a2', rock2: '#d4caae', grassAt: 2.2 },
  volcano:  { wet: '#2e2b2c', sand: '#46403f', grass: '#5f9a48', grass2: '#3b6e3c', rock: '#4c4645', rock2: '#6e5e56', grassAt: 3.5 },
  cliffs:   { wet: '#c8ae7c', sand: '#efdcb0', grass: '#88c46c', grass2: '#579a52', rock: '#e6e3d8', rock2: '#c9c4b6', grassAt: 2.2 },
  mangrove: { wet: '#6e5d42', sand: '#968259', grass: '#5a8c46', grass2: '#3a693a', rock: '#7b7262', rock2: '#8c7f68', grassAt: 0.9 },
  kelprock: { wet: '#8b8579', sand: '#b9b2a2', grass: '#8f9e6c', grass2: '#6c7d58', rock: '#9aa0a6', rock2: '#7c848c', grassAt: 9 },
  whalebone:{ wet: '#bfae86', sand: '#e7d9b6', grass: '#9cb272', grass2: '#6d8a58', rock: '#9b9a92', rock2: '#b4ad9c', grassAt: 2.4 },
};
for (const k in LAND) for (const c of ['wet', 'sand', 'grass', 'grass2', 'rock', 'rock2']) LAND[k][c] = C(LAND[k][c]);
const SEA = { open: C('#9f977f'), reef: C('#e2c49a'), kelp: C('#7f8a62'), wreck: C('#d9c8a0'), flats: C('#a5b77a'), deep: C('#5d6a70'),
  deepTone: C('#a09b86'), steep: C('#7a7a72'), steepDeep: C('#66767c'), shallowSand: C('#f8e9bd') };
const _c = new THREE.Color(), _d = new THREE.Color(), ZW = { deep: 0, kelp: 0, wreck: 0, reef: 0, flats: 0 };

/** Colour for a point: land palette by island kind, sea floor by zone, faded with depth like the home terrain. */
function paintGlobal(x, z, h, ny, kind, out, zl = ZONES_FLOOR) {
  const P = LAND[kind] || LAND.default, n1 = fbm(x * 0.045, z * 0.045, 2), n2 = N(x * 0.22 + 9, z * 0.22 + 2);
  if (h >= -0.05) {
    out.copy(P.wet).lerp(P.sand, sm(0.05, 0.8, h)).multiplyScalar(1 + 0.05 * n2);
    const gT = P.grassAt + 1.0 * n1 + 0.4 * n2, g = sm(gT, gT + 1.3, h);
    if (g > 0) { _c.copy(P.grass2).lerp(P.grass, sm(-0.4, 0.4, n2 + 0.5 * n1)); out.lerp(_c, g); }
    out.lerp(_d.copy(P.rock2).lerp(P.rock, sm(-0.3, 0.5, n2)), sm(0.8, 0.55, ny) * sm(0.6, 2.2, h));
    if (kind === 'volcano') out.lerp(_d.copy(P.rock).lerp(P.rock2, sm(-0.2, 0.5, n1)), sm(110, 150, h + 20 * n1));
    return out;
  }
  const d = -h; zoneWeights(x, z, ZW, zl);
  out.copy(SEA.open);
  for (const k in ZW) if (ZW[k] > 0) out.lerp(SEA[k], ZW[k]);
  out.lerp(SEA.shallowSand, (1 - sm(1.5, 9, d)) * (1 - ZW.flats * 0.6) * (1 - ZW.kelp * 0.5));
  if (kind && LAND[kind]) out.lerp(LAND[kind].sand, (1 - sm(0.5, 6, d)) * 0.6);   // the island's own sand colour on its shallows
  out.multiplyScalar(1 + 0.06 * n2 + 0.05 * n1);
  out.lerp(SEA.deepTone, sm(8, 30, d) * 0.6 * (1 - ZW.deep));
  out.lerp(_d.copy(SEA.steep).lerp(SEA.steepDeep, sm(6, 22, d)), sm(0.9, 0.7, ny) * 0.8);
  if (kind && LAND[kind]) out.lerp(LAND[kind].wet, 1 - sm(0.0, 0.8, d));
  return out;
}

// ---------- the field ----------
// Phase 11 (2.1): a region package's field. islands: its atlas islands; seabed: its floor (x, z) (default: the home one);
// zones: its atlas zones for the floor colours (default: the home ones); mods: false leaves out the home sea's ground mods
// (addGroundMod is module-wide and in home coordinates). With all defaults the field is the home one, exactly as before.
export function createField({ home = null, kinds = {}, islands = ISLANDS, seabed: floor = seabed, zones = null, mods = true } = {}) {
  const zl = zones ? floorFor(zones) : ZONES_FLOOR, MODS = mods ? GROUND_MODS : [];
  const shapes = islands.filter((I) => I.kind !== 'home').map((I) => {
    const mod = kinds[I.kind];
    let sh = null;
    try { sh = mod && typeof mod.shape === 'function' ? mod.shape(I) : null; } catch (e) { console.warn(`Island ${I.id}: shape() failed, using the built-in shape (${e.message})`); }
    const own = !!(sh && typeof sh.height === 'function');
    const fb = own ? null : fallbackShape(I);
    const s = own ? sh : fb;
    const R1 = I.r * 1.6, R0 = I.r * 1.25;
    // B's shapes may carry their own ground colours: color(x, z, h, ny, out) (or paint); used inside the island's reach.
    const pf = own ? (typeof sh.color === 'function' ? sh.color : typeof sh.paint === 'function' ? sh.paint : null) : null;
    return { I, kind: I.kind, shape: s, own, paint: pf ? pf.bind(sh) : null,
      x: I.x, z: I.z, R0, R1, R1sq: R1 * R1, landR: (s.landR ?? I.r) };
  });
  const r0 = home?.r0 ?? 480, r1 = home?.r1 ?? 760, r1sq = r1 * r1;
  let lastIsland = null, lastW = 0;

  // terrain height without the home reef's solid rock heads (what the tiles draw)
  function meshHeight(x, z) { const h = baseHeight(x, z); return MODS.length ? applyGroundMods(x, z, h) : h; }
  function baseHeight(x, z) {   // the ground before the ground mods
    if (home) { const d2 = x * x + z * z; if (d2 <= r0 * r0) { lastIsland = null; lastW = 0; return home.mesh(x, z); } }
    let h = floor(x, z);
    lastIsland = null; lastW = 0;
    for (let i = 0; i < shapes.length; i++) {
      const S = shapes[i], dx = x - S.x, dz = z - S.z, d2 = dx * dx + dz * dz;
      if (d2 >= S.R1sq) continue;
      const v = S.shape.height(x, z);
      if (v == null || !Number.isFinite(v)) continue;
      const w = sm(S.R1, S.R0, Math.sqrt(d2));
      h = mix(h, v, w); lastIsland = S; lastW = w;
      break;                                  // islands never overlap
    }
    if (home && x * x + z * z < r1sq) {
      const d = Math.hypot(x, z);
      h = d <= r0 ? home.mesh(x, z) : mix(home.mesh(x, z), h, sm(r0, r1, d));
    }
    return h;
  }
  function groundAt(x, z) {
    const h = meshHeight(x, z);
    return home && x * x + z * z < r0 * r0 ? home.solid(x, z, h) : h;
  }
  /** The island (shape record) a point belongs to, or null. Where two reaches cross (Longfjord's covers half the Skerries) it is the one whose own ground is there. */
  function islandAt(x, z) {
    let A = null, asked = false;
    for (let i = 0; i < shapes.length; i++) {
      const S = shapes[i], dx = x - S.x, dz = z - S.z; if (dx * dx + dz * dz >= S.R1sq) continue;
      if (!A) { A = S; continue; }
      if (!asked) { asked = true; const v = A.shape.height(x, z); if (v != null && Number.isFinite(v)) return A; }
      const v = S.shape.height(x, z); if (v != null && Number.isFinite(v)) return S;
    }
    return A;
  }
  const _h = new THREE.Color();
  function paint(x, z, h, ny, out) {
    const hd = home ? Math.hypot(x, z) : 1e9;
    if (hd <= r0) return home.paint(x, z, h, ny, out);
    const S = islandAt(x, z), w = S ? sm(S.R1, S.R0, Math.hypot(x - S.x, z - S.z)) : 0;
    paintGlobal(x, z, h, ny, w > 0.3 ? S.kind : null, out, zl);
    if (w > 0 && S.paint) { S.paint(x, z, h, ny, _h); out.lerp(_h, w); }
    if (hd < r1) { home.paint(x, z, h, ny, _h); out.lerp(_h, 1 - sm(r0, r1, hd)); }
    for (let i = 0; i < MODS.length; i++) { const m = MODS[i]; if (m.paint && x >= m.x0 && x <= m.x1 && z >= m.z0 && z <= m.z1) m.paint(x, z, h, ny, out); }
    return out;
  }
  return { groundAt, meshHeight, baseHeight, seabed: floor, paint, islandAt, shapes, mods: !!mods, get lastIsland() { return lastIsland; }, get lastWeight() { return lastW; } };
}

// ---------- drop-off veil (the shallow/deep seam) ----------
// Every toon surface under water is tinted by its own depth (shared.js). Where the seabed steps down (a reef wall, the
// edge of a shelf) and you look out over the step at a low angle, the slope itself is hidden behind its rim: the bright
// rim and the dark floor far behind it meet on screen in a hard line. (Looking at a slope from the deep side, or down
// on it from high up, the slope is in view and already grades from one to the other.) This bakes, around the focus, a
// small map of where the seabed steps down and which way, and shared.js reads it: looking down a step at a low angle,
// the bottom near it fades into the water colour of the deep side over a wide band, so the rim arrives at the colour
// of what is behind it. Flat and gently sloping bottom has no veil and is drawn exactly as before.
//   r:    the deepest seabed nearby, blurred, as t = 1 - exp(-depth / 11) (the tint's own extinction curve, so "how
//         different it looks" is measured the way the eye gets it: 1 m to 4 m is a big step, 30 m to 60 m is none)
//   g, a: veil strength 0..1 times the downhill direction (x, z), packed as 0.5 + 0.5 v
//   b:    the shallowest seabed nearby (sqrt of depth / 40, blurred): the veil only takes hold from about there down,
//         so fish and floating things well above the bottom keep their normal look
// The map is VEIL_N cells of VEIL_CELL m on a fixed world grid (so it does not shimmer when it re-centres), baked a few
// rows per frame inside a small time budget, and swapped in whole when done.
const VEIL_N = 256, VEIL_CELL = 6, VEIL_SIZE = VEIL_N * VEIL_CELL, VEIL_REBAKE = 120, VEIL_DMAX = 40, VEIL_TAU = 11, VEIL_R = 4;
const VEIL_SLOPE0 = 0.16, VEIL_SLOPE1 = 0.4, VEIL_LO = 0.07, VEIL_HI = 0.2;
const VEIL_NONE = SHARED.veilTex.value;   // shared.js's stand-in (no map), given back when a map is disposed
export function createDropoffVeil(heightAt) {
  const N = VEIL_N, n2 = N * N, R = VEIL_R;
  const D = new Float32Array(n2), T = new Float32Array(n2), A = new Float32Array(n2), B = new Float32Array(n2), tmp = new Float32Array(n2), dst2 = new Float32Array(n2);   // depth (m), t, two work fields, scratch
  const data = new Uint8Array(n2 * 4);
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace;
  const stats = { bakes: 0, busy: false, ms: 0, maxMs: 0, steps: 0, slowSteps: 0, stepMs: 0, cx: 0, cz: 0 };   // slowSteps: over 2 ms
  // The passes below are generators that yield every few rows, so one step of the bake stays well under a millisecond.
  // box blur of radius R cells (edges clamped), rows then columns, by running sums; src may be dst
  function* box(src, dst) {
    const w = 2 * R + 1;
    for (let j = 0; j < N; j++) {
      const o = j * N; let s = 0;
      for (let k = -R; k <= R; k++) s += src[o + Math.min(N - 1, Math.max(0, k))];
      for (let i = 0; i < N; i++) { tmp[o + i] = s / w; s += src[o + Math.min(N - 1, i + R + 1)] - src[o + Math.max(0, i - R)]; }
      if ((j & 31) === 31) yield;
    }
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let k = -R; k <= R; k++) s += tmp[Math.min(N - 1, Math.max(0, k)) * N + i];
      for (let j = 0; j < N; j++) { dst[j * N + i] = s / w; s += tmp[Math.min(N - 1, j + R + 1) * N + i] - tmp[Math.max(0, j - R) * N + i]; }
      if ((i & 31) === 31) yield;
    }
  }
  function* reach(src, dst, r, sign) {   // the smallest (sign 1) or largest (sign -1) value within r cells, rows then columns; src may be dst
    for (let j = 0; j < N; j++) {
      for (let i = 0, o = j * N; i < N; i++) { let m = Infinity; for (let k = Math.max(0, i - r), e = Math.min(N - 1, i + r); k <= e; k++) { const v = sign * src[o + k]; if (v < m) m = v; } tmp[o + i] = m; }
      if ((j & 7) === 7) yield;
    }
    for (let j = 0; j < N; j++) {
      const j0 = Math.max(0, j - r), j1 = Math.min(N - 1, j + r);
      for (let i = 0; i < N; i++) { let m = Infinity; for (let k = j0; k <= j1; k++) if (tmp[k * N + i] < m) m = tmp[k * N + i]; dst2[j * N + i] = sign * m; }
      if ((j & 7) === 7) yield;
    }
    dst.set(dst2);
  }
  function* bake(cx, cz) {
    for (let j = 0; j < N; j++) {
      const z = cz + (j + 0.5 - N / 2) * VEIL_CELL, o = j * N;
      for (let i = 0; i < N; i++) {
        const d = Math.min(VEIL_DMAX, Math.max(0, -heightAt(cx + (i + 0.5 - N / 2) * VEIL_CELL, z)));
        D[o + i] = d; T[o + i] = 1 - Math.exp(-d / VEIL_TAU);
        if ((i & 63) === 63) yield;
      }
      yield;
    }
    // A, B: the slope of t (how fast the look of the seabed changes), counted only where the ground itself is steep (a
    // beach or a gentle shelf slope is no seam), then blurred as a vector with a 2R-wide tent: the ups and downs of a
    // bumpy reef cancel, a wall adds up. Times the tent's width its length is about the step in t across a straight
    // wall, which is what VEIL_LO and VEIL_HI are in.
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      if (i === 0 && (j & 15) === 15) yield;
      const k = j * N + i, i0 = Math.max(0, i - 1), i1 = Math.min(N - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(N - 1, j + 1);
      const ex = (i1 - i0) * VEIL_CELL, ez = (j1 - j0) * VEIL_CELL;
      const g = sm(VEIL_SLOPE0, VEIL_SLOPE1, Math.hypot((D[j * N + i1] - D[j * N + i0]) / ex, (D[j1 * N + i] - D[j0 * N + i]) / ez)) * (2 * R * VEIL_CELL);
      A[k] = g * (T[j * N + i1] - T[j * N + i0]) / ex; B[k] = g * (T[j1 * N + i] - T[j0 * N + i]) / ez;
    }
    yield;
    yield* box(A, A); yield* box(A, A); yield* box(B, B); yield* box(B, B);
    for (let k = 0, o = 0; k < n2; k++, o += 4) {   // the veil (0..1) times the downhill direction, as a vector in g and a
      const m = Math.hypot(A[k], B[k]), v = m > 1e-6 ? sm(VEIL_LO, VEIL_HI, m) / m : 0;
      data[o + 1] = Math.round(127.5 + 127.5 * v * A[k]); data[o + 3] = Math.round(127.5 + 127.5 * v * B[k]);
    }
    yield;
    yield* reach(T, A, 2 * R, -1); yield* box(A, A);                      // A: the deepest seabed nearby (in t), blurred
    yield* reach(D, B, R, 1); yield* box(B, B); yield;                           // B: the shallowest seabed nearby (m), blurred
    for (let k = 0, o = 0; k < n2; k++, o += 4) { data[o] = Math.round(A[k] * 255); data[o + 2] = Math.round(Math.sqrt(B[k] / VEIL_DMAX) * 255); }
    tex.needsUpdate = true;
    SHARED.veilTex.value = tex; SHARED.veilRect.value.set(cx, cz, VEIL_SIZE);
    stats.cx = cx; stats.cz = cz; stats.bakes++;
  }
  let gen = null, baked = false;
  const snap = (v) => Math.round(v / VEIL_CELL) * VEIL_CELL;
  return { tex, stats,
    /** Once a frame: keeps the map centred on the focus, baking inside budgetMs. */
    update(focus, budgetMs = 0.5, free = false) {
      if (!gen && baked && Math.abs(focus.x - stats.cx) <= VEIL_REBAKE && Math.abs(focus.z - stats.cz) <= VEIL_REBAKE) { stats.busy = false; stats.ms = 0; return; }
      budgetMs = frameBudget.take('veil', budgetMs, free);   // lod.js: the frame's one build ledger
      if (!budgetMs) { frameBudget.spend('veil', 0); stats.busy = true; stats.ms = 0; return; }
      if (!gen) gen = bake(snap(focus.x), snap(focus.z));
      const t0 = performance.now();
      let done = false, ms = 0;
      do { const s0 = performance.now(); done = gen.next().done; const s1 = performance.now(), d = s1 - s0; if (d > stats.maxMs) stats.maxMs = d; stats.steps++; stats.stepMs += d; if (d > 2) stats.slowSteps++; ms = s1 - t0; } while (!done && ms < budgetMs);
      if (done) { gen = null; baked = true; }
      stats.busy = !done; stats.ms = ms; frameBudget.spend('veil');
    },
    /** Bake the whole map for this focus now (blocking: start-up, or after a teleport when a hitch is fine). */
    prime(focus) { const g = bake(snap(focus.x), snap(focus.z)); while (!g.next().done); gen = null; baked = true; stats.busy = false; },
    /** The moving origin (2.1): the map stays where it is in the sea; a bake under way starts again in the new frame. */
    shift(dx, dz) { if (SHARED.veilTex.value === tex) { SHARED.veilRect.value.x -= dx; SHARED.veilRect.value.y -= dz; } stats.cx -= dx; stats.cz -= dz; if (gen) { gen = null; baked = false; } },
    // (Phase 12 task 3.4) the shared uniform goes back to its 1 x 1 stand-in: left pointing at a disposed map, the next frame's draw
    // uploaded it again and nothing freed it, one 256 x 256 texture per region change (the texture creep of region-memory.mjs)
    dispose() { if (SHARED.veilTex.value === tex) { SHARED.veilRect.value.z = 0; SHARED.veilTex.value = VEIL_NONE; } tex.dispose(); } };
}

// ---------- streamed tiles ----------
// A quadtree over 32 km (the 16 km world plus a margin so the sea floor never ends in view). Every tile is a 64 x 64 cell
// height grid with a skirt (hides cracks between tiles of different size). A node splits when the focus is close compared
// with its size; deep floor seen through tens of metres of water counts as further away, so it stays coarse unless you
// dive down to it. Tiles build a few rows at a time inside a per-frame time budget; a node keeps drawing until all four
// of its children are built, so there are never holes. Tiles nobody used for a few seconds are disposed.
const TN = 64, TV = TN + 1, ROOT = 32768, BASE = 4096, MIN = 64, VIEW = 5200;   // 64 x 64 cells; finest tiles 1 m cells
const SPLIT = 0.6, SPLIT_DEEP = 0.45, SPLIT_LAND = 1.0, WATER_K = 3.0;
let SHARED_INDEX = null;
function tileIndex() {
  if (SHARED_INDEX) return SHARED_INDEX;
  const idx = [];
  for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) {
    const a = j * TV + i, b = a + 1, c = a + TV, d = c + 1;
    if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
  }
  // skirt: ring of TV*4 extra vertices (edge order: z0 row, x1 column, z1 row, x0 column), each hanging below its edge vertex
  const edge = [];
  for (let i = 0; i < TV; i++) edge.push(i);                          // z = z0, x rising
  for (let j = 0; j < TV; j++) edge.push(j * TV + TN);                // x = x1, z rising
  for (let i = TN; i >= 0; i--) edge.push(TN * TV + i);               // z = z1, x falling
  for (let j = TN; j >= 0; j--) edge.push(j * TV);                    // x = x0, z falling
  const base = TV * TV;
  for (let k = 0; k < edge.length - 1; k++) {
    if (k % TV === TN) continue;                                      // corner jump between sides
    const a = edge[k], b = edge[k + 1], A = base + k, B = base + k + 1;
    idx.push(a, b, A, b, B, A);   // walking the boundary counter-clockwise seen from above: these face outward
  }
  SHARED_INDEX = new THREE.BufferAttribute(new Uint16Array(idx), 1);
  return SHARED_INDEX;
}
const SKIRT_N = TV * 4;
// Performance: the same vertices at half resolution (every second vertex, 4 times fewer triangles, skirt included). Used for
// sea-floor tiles seen from above the water (their relief only shows as a tint through the water) and for the stand-in
// shadow casters of land tiles (terrain shadows are cast by the far side of hills and cliffs; half the grid is plenty).
let SHARED_INDEX_LOW = null;
function tileIndexLow() {
  if (SHARED_INDEX_LOW) return SHARED_INDEX_LOW;
  const idx = [];
  for (let j = 0; j < TN; j += 2) for (let i = 0; i < TN; i += 2) {
    const a = j * TV + i, b = a + 2, c = a + 2 * TV, d = c + 2;
    if ((i + j) & 2) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
  }
  const edgeV = (k) => { const side = (k / TV) | 0, t = k % TV; return side === 0 ? t : side === 1 ? t * TV + TN : side === 2 ? TN * TV + (TN - t) : (TN - t) * TV; };
  const base = TV * TV;
  for (let side = 0; side < 4; side++) for (let t = 0; t < TN; t += 2) {
    const k = side * TV + t, a = edgeV(k), b = edgeV(k + 2), A = base + k, B = base + k + 2;
    idx.push(a, b, A, b, B, A);
  }
  SHARED_INDEX_LOW = new THREE.BufferAttribute(new Uint16Array(idx), 1);
  return SHARED_INDEX_LOW;
}

// ---------- wet sand (Phase 4, tide) ----------
// The beach shows where the tide (sealevel.js) has been: sand that it has
// covered within the last hours is darker, more saturated and shiny, and it dries from the top downwards as the tide falls.
// WET.value = (tide amplitude in m, tide phase 0..1, strength 0..1, unused); tide-pools.js sets it every frame.
// The numbers are tide-wet.js WET_LOOK (wetAt there is the JS mirror of twWetAt): the wet line climbs only a share of the tide,
// with a soft top, and ground it never reaches is never wet (p14 review I-01: it went dark and glossy at every high water).
// Sand right at the sea (under about 0.3 m) stays damp from the groundwater.
export const WET = { value: new THREE.Vector4(1, 0, 0, 0) };
const WET_UNI = { uTwSea: TIDE.u, uWet: WET, uWetSun: SHARED.sunDir, uWetNight: SHARED.night };
const gf = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const WET_GLSL = TW_SEA_GLSL + `
uniform vec4 uWet; uniform vec3 uWetSun; uniform float uWetNight;
float twWetAt(float h) {
  float sea = smoothstep(0.12, 0.8, 0.92 * (1.0 - smoothstep(${gf(WET_LOOK.seaDamp[0])}, ${gf(WET_LOOK.seaDamp[1])}, h - uTwSea)));   // damp right at the sea
  float rv = max(uWet.x, 0.3) * ${gf(WET_LOOK.reach)};               // how high the wet line climbs
  float hm = h - ${gf(WET_LOOK.runup)};                              // wave run-up
  if (hm >= rv) return sea;                                          // never reached: dry
  float c = clamp(-hm / rv, -1.0, 1.0);
  float pa = acos(c) * 0.15915494;                                   // covered for phase in [pa, 1 - pa]
  float p = uWet.y;
  float since = (p >= pa && p <= 1.0 - pa) ? 0.0 : (p < pa ? p + pa : p - (1.0 - pa));
  return max(sea, smoothstep(0.12, 0.8, exp(-since * 12.42 / ${gf(WET_LOOK.dryH)})) * (1.0 - smoothstep(${gf(-WET_LOOK.edge)}, 0.0, hm - rv)));
}`;
// ---------- the shore from afar (Phase 8, shores) ----------
// Seen from a few hundred metres and more, a beach a few metres wide and the surf on it are thinner than a pixel, and the
// tiles out there are too coarse to hold them (8 to 64 m cells): a far island met the sea in a bare cut. So every tile
// vertex near the waterline carries what the real shore beside it looks like (shoreAt below reads the true height field
// and its paint: the beach's own colour, how gentle the shore is, how open it lies to the swell), and the terrain shader
// draws the shore from that on whatever mesh is there: a line of surf at the water's edge, damp sand above it and the
// beach in its own colour, each at its true height or FAR_SHORE.surfPx / beachPx screen pixels, whichever is more. A far
// shore so reads as a bright surf line under a band of sand (black on Emberpeak, white on the cays) at any range, and
// close by (within FAR_SHORE.near m) nothing is added: the real beach, swash and wet sand are there to see.
// Every number in one table:
export const FAR_SHORE = {
  on: true,                // false: tiles built from then on carry no shore (tests time the cost with it)
  near: [140, 420],        // m from the camera: the far shore fades in between these
  surfPx: 1.8, surfMin: 0.35,   // the surf line: at least this many pixels, or this high above the water (m)
  beachPx: 3.6, beachMin: 1.6,  // the beach band above it
  pxMax: 0.0026,           // the most one pixel may count for, as a share of the distance (guards the pixel sizes at silhouettes)
  gentle: [1.2, 2.6, 3.5, 7],   // a shore counts as a beach when the land 6 m in is under the first pair (m, fading) and 14 m in under the second
  open: [0.4, 2.0], sheltered: 0.25,   // surf: the water 25 m out is deeper than this (m, fading); else this share of it
  surf: { mangrove: 0, default: 1 },   // by island kind: no surf in the mangroves
  foam: '#eef6fb', glint: 0.6,   // the surf's colour; from afar it is this much brighter, so the line still shows through the haze
};
const FAR_SHORE_UNI = { uFsNear: { value: new THREE.Vector2(FAR_SHORE.near[0], FAR_SHORE.near[1]) },
  uFsPx: { value: new THREE.Vector4(FAR_SHORE.surfPx, FAR_SHORE.surfMin, FAR_SHORE.beachPx, FAR_SHORE.beachMin) },
  uFsFoam: { value: new THREE.Color(FAR_SHORE.foam) }, uFsPxMax: { value: FAR_SHORE.pxMax }, uFsGlint: { value: FAR_SHORE.glint } };
const FAR_SHORE_VERT_HEAD = `attribute vec4 aShore; varying vec3 vTwShore; varying vec2 vTwShoreK;`;
// aShore: rgb = the beach's colour (square root of the linear colour), a = 4 * (beach amount in 64 steps) + surf (0..3), in bytes
const FAR_SHORE_VERT = `{ float twSa = floor(aShore.a * 255.0 + 0.5); vTwShore = aShore.rgb * aShore.rgb; vTwShoreK = vec2(floor(twSa / 4.0) / 63.0, mod(twSa, 4.0) / 3.0); }`;
const FAR_SHORE_FRAG_HEAD = `
uniform vec2 uFsNear; uniform vec4 uFsPx; uniform vec3 uFsFoam; uniform float uFsPxMax, uFsGlint;
varying vec3 vTwShore; varying vec2 vTwShoreK;
float twFsHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float twFsNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(twFsHash(i), twFsHash(i + vec2(1.0, 0.0)), f.x), mix(twFsHash(i + vec2(0.0, 1.0)), twFsHash(i + vec2(1.0, 1.0)), f.x), f.y); }`;
const FAR_SHORE_FRAG = `
        if (vTwWorld.y > uTwSea - 0.4 && uTwUw.x < 0.5 && (vTwShoreK.x + vTwShoreK.y) > 0.003) {
          float twFd = distance(cameraPosition, vTwWorld), twFk = smoothstep(uFsNear.x, uFsNear.y, twFd);
          if (twFk > 0.0) {
            float twFh = vTwWorld.y - uTwSea;
            float twFg = min(length(vec2(twDx.y, twDy.y)), twFd * uFsPxMax);     // metres of height one pixel covers here
            // the beach in its own colour, a little darker (damp) low down
            float twBt = max(uFsPx.w, uFsPx.z * twFg);
            float twBk = vTwShoreK.x * twFk * (1.0 - smoothstep(twBt * 0.5, twBt, twFh));
            diffuseColor.rgb = mix(diffuseColor.rgb, vTwShore * mix(0.72, 1.0, smoothstep(0.0, twBt * 0.45, twFh)), twBk);
            // the surf line: it comes and goes along the shore and breathes with the swell
            float twSm = max(uFsPx.y, uFsPx.x * twFg);
            if (vTwShoreK.y > 0.0 && twFh < twSm * 1.71) {      // (1.71: the most the two factors below make)
              float twFc = max(7.0, 9.0 * twFg);
              float twFn = twFsNoise(vTwWorld.xz / twFc) * 0.6 + twFsNoise(vTwWorld.xz / (twFc * 3.3) + 7.0) * 0.4;
              float twSt = twSm * (0.7 + 0.7 * twFn) * (1.0 + 0.22 * sin(uTime * 0.7 + twFn * 12.0) * (1.0 - smoothstep(600.0, 2500.0, twFd)));
              float twSk = vTwShoreK.y * twFk * (1.0 - smoothstep(twSt * 0.55, twSt, twFh));
              diffuseColor.rgb = mix(diffuseColor.rgb, uFsFoam * (1.0 + uFsGlint * smoothstep(500.0, 2500.0, twFd)), twSk * 0.92);
            }
          }
        }`;
/**
 * What the shore beside (x, z) looks like, for a tile vertex at height h whose ground rises along (gx, gz) (the tile's own
 * gradient, |g| = gl) on a grid of `cell` m. Walks down (or up) the slope to the waterline of the true height field,
 * then looks 6 and 14 m inland and 25 m out, and which way the shore faces. Writes four bytes to out[o..o + 3] (see aShore above); zeros away from a shore.
 */
const _fs = new THREE.Color();
export function shoreAt(field, x, z, h, gx, gz, gl, cell, out, o) {
  out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
  // only vertices of cells the far shore can fall in: within a cell's rise of the water, and up to the highest it is ever drawn
  // on a tile of this size (the beach band's pixels at the furthest such a tile is seen from, about 1.2 cells)
  const reach = gl * cell * 1.3;
  if (h < -(reach + 0.5) || h > reach + Math.max(2, 1.2 * cell)) return;
  const H = field.meshHeight, G = FAR_SHORE;
  let ux = 1, uz = 0, px = x, pz = z, ph = h;
  if (gl > 1e-3) {
    ux = gx / gl; uz = gz / gl;
    // find the waterline along the slope, never further than a cell and a half: bracket it, then three false-position steps
    const lim = cell * 1.5, dir = h > 0 ? -1 : 1;
    let t0 = 0, h0 = h, t1 = dir * Math.min(lim, Math.max(1, Math.abs(h) / gl)), h1 = H(x + ux * t1, z + uz * t1);
    if (h1 * h0 > 0 && Math.abs(t1) < lim) { t0 = t1; h0 = h1; t1 = dir * lim; h1 = H(x + ux * t1, z + uz * t1); }
    if (h1 * h0 > 0) return;                                      // no waterline near here (an inland hollow, a bank, open water)
    for (let k = 0; k < 3 && Math.abs(h1) > 0.12 && h1 !== h0; k++) {
      let t2 = t1 - h1 * (t1 - t0) / (h1 - h0); if (!(Math.abs(t2 - t0) > 0.02 * Math.abs(t1 - t0) && Math.abs(t2 - t1) > 0.02 * Math.abs(t1 - t0))) t2 = (t0 + t1) / 2;
      const h2 = H(x + ux * t2, z + uz * t2);
      if (h2 * h0 > 0) { t0 = t2; h0 = h2; } else { t1 = t2; h1 = h2; }
    }
    if (Math.abs(h0) < Math.abs(h1)) { t1 = t0; h1 = h0; }
    if (Math.abs(h1) > 2.5) return;
    px = x + ux * t1; pz = z + uz * t1; ph = h1;
  } else if (Math.abs(h) > 1.2) return;
  const r1 = H(px + ux * 6, pz + uz * 6) - ph, r2 = H(px + ux * 14, pz + uz * 14) - ph, d1 = ph - H(px - ux * 25, pz - uz * 25);
  if (r1 < 0.05 && r2 < 0.05) return;                             // no land behind it
  const beach = (1 - sm(G.gentle[0], G.gentle[1], r1)) * (1 - sm(G.gentle[2], G.gentle[3], r2));
  const S = field.islandAt(px, pz), kind = S ? S.kind : 'home';
  // surf where the swell gets in: deep enough water off the shore, and a shore that faces out from its island (not a lagoon's)
  const cx = px - (S ? S.x : 0), cz = pz - (S ? S.z : 0), cl = Math.hypot(cx, cz) || 1, out_ = -(ux * cx + uz * cz) / cl;
  const surf = (G.surf[kind] ?? G.surf.default) * Math.max(G.sheltered, sm(G.open[0], G.open[1], d1) * sm(-0.35, 0.25, out_));
  // the beach's colour: the ground 4 m in from the water, as it is painted there
  const bh = Math.max(0.5, ph + r1 * 0.67), sl = Math.max(0, r1) / 6;
  field.paint(px + ux * 4, pz + uz * 4, bh, 1 / Math.sqrt(1 + sl * sl), _fs);
  out[o] = Math.round(Math.sqrt(Math.min(1, Math.max(0, _fs.r))) * 255); out[o + 1] = Math.round(Math.sqrt(Math.min(1, Math.max(0, _fs.g))) * 255); out[o + 2] = Math.round(Math.sqrt(Math.min(1, Math.max(0, _fs.b))) * 255);
  out[o + 3] = Math.round(beach * 63) * 4 + Math.round(Math.min(1, surf) * 3);
}
// ---------- rock on steep ground and weathered high ground (p14 review I-04, I-19) ----------
// The tiles are a smooth height field with one colour per vertex, so a fjord wall, a volcano's cone or a cliff band read as a
// soft smear of colour. Here the ground shader draws rock where the ground is steep, in the manner of the cliff kit's faces
// (cliff-kit.js strataMaterial, Puffin Stack): level beds a few metres deep with a dark line under each bed's lip, a light top
// on each bed, joints that step from bed to bed, and a large blotch, all on the ground's own colour (dark on Emberpeak, grey in
// the north, brown on Shearwater). Very steep turf gives way to bare rock. High grass (the downs, the tops) gets wind-burnt
// and heathy patches and lichened rock outcrops, so a summit is not one flat colour. The shape of the ground does not change;
// the fine marks fade out where a pixel covers more than they can hold.
// Since then (v 2, rock-look.js) the beds and joints are uneven and come from the ground texture, and turf breaks off over bare rock with a
// sharp ragged edge; ROCK_LOOK.v = 1 gives the text below, as it was.
export { ROCK_LOOK };
// the marks that run across the face (blocks, joints, streaks down the fall line) at u along the face, in bed k
const ROCK_HEAD = () => !ROCK_LOOK.on ? '' : rockV2() ? STONE_HEAD() : `
float twRockU(float u, float y, float k, float f, float bh, float fine) {
  float bu = u / 3.4 + bh * 7.0, t = 1.0;
  t *= mix(1.0, 0.9 + 0.18 * fract(sin(floor(bu) * 78.233 + k * 12.9898) * 43758.5453), fine);   // blocks between the joints
  float j = fract(bu);
  t *= 1.0 - 0.32 * fine * (1.0 - smoothstep(0.0, 0.035, min(j, 1.0 - j))) * smoothstep(0.05, 0.3, f);   // the joint, a dark crack
  t *= 0.8 + 0.28 * smoothstep(0.25, 0.75, twFsNoise(vec2(u * 0.075, y * 0.006 + 3.0)));            // dark streaks down the fall line
  t *= 0.92 + 0.16 * twFsNoise(vec2(u, y * 1.6) * 0.09 + 13.0);                                     // a large blotch
  return t;
}`;
const ROCK_FRAG = () => !ROCK_LOOK.on ? '' : rockV2() ? ROCK_FRAG2() : `
        if (vTwWorld.y > -0.5) {
          vec3 twRn = normalize(vTwNormal);
          float twRk = 1.0 - smoothstep(${gf(ROCK_LOOK.steep[1])}, ${gf(ROCK_LOOK.steep[0])}, twRn.y);
          float twGr = smoothstep(0.0, 0.06, diffuseColor.g - diffuseColor.r);                       // on turf
          float twRl = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
          if (twRk > 0.0) {
            // very steep turf: the rock shows through (a dark grey brown of the turf's own brightness)
            float twBare = twGr * ${gf(ROCK_LOOK.bareMax)} * (1.0 - smoothstep(${gf(ROCK_LOOK.bare[1])}, ${gf(ROCK_LOOK.bare[0])}, twRn.y));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(twRl) * vec3(0.95, 0.88, 0.78) * 0.62, twBare);
            float twY = vTwWorld.y;
            vec3 twW3 = fwidth(vTwWorld);
            float twFw = max(twW3.y, max(twW3.x, twW3.z));                                               // metres one pixel covers
            float twOff = 1.3 * sin(vTwWorld.x * 0.031 + vTwWorld.z * 0.017) + 0.8 * sin(vTwWorld.z * 0.043 - vTwWorld.x * 0.013) + 0.9 * twFsNoise(vTwWorld.xz * 0.05);
            float twQ = (twY + twOff) / ${gf(ROCK_LOOK.bed)}, twK = floor(twQ), twF = fract(twQ);
            float twBh = fract(sin(twK * 12.9898 + 4.1) * 43758.5453);
            float twBeds = 1.0 - smoothstep(0.5, 1.4, twFw);                                            // beds fade out far off
            float twFine = 1.0 - smoothstep(0.12, 0.45, twFw);                                          // ledges and joints sooner
            float twTone = mix(1.0, 0.86 + 0.24 * twBh, twBeds);                                        // each bed its own tone
            twTone *= 1.0 - 0.24 * twFine * smoothstep(0.84, 0.95, twF) * (1.0 - smoothstep(0.97, 1.0, twF));   // the shadow under each bed's lip
            twTone *= 1.0 + 0.1 * twFine * (1.0 - smoothstep(0.0, 0.08, twF));                          // the lit top of the bed below
            float twMq = (twY + twOff * 2.0) / ${gf(ROCK_LOOK.bed * 3.6)};                              // thick bands that hold from afar
            twTone *= 0.92 + 0.16 * fract(sin(floor(twMq) * 39.17 + 2.3) * 43758.5453);
            // across the face: along x on a face that looks along x, along z on one that looks along z, blended between
            float twWx = smoothstep(0.3, 0.7, twRn.x * twRn.x / max(twRn.x * twRn.x + twRn.z * twRn.z, 1e-4));
            twTone *= mix(twRockU(vTwWorld.x, twY, twK, twF, twBh, twFine), twRockU(vTwWorld.z, twY, twK, twF, twBh, twFine), twWx);
            diffuseColor.rgb *= mix(1.0, twTone, twRk);
          }
          float twHiH = smoothstep(${gf(ROCK_LOOK.high[0])}, ${gf(ROCK_LOOK.high[1])}, vTwWorld.y) * (1.0 - twRk) * (1.0 - smoothstep(0.5, 0.62, twRl));   // not on snow
          if (twHiH > 0.0) {
            float twN1 = twFsNoise(vTwWorld.xz * 0.045 + 31.0), twN2 = twFsNoise(vTwWorld.xz * 0.17 + 5.0), twN3 = twFsNoise(vTwWorld.xz * 0.6 + 2.0);
            diffuseColor.rgb *= 1.0 + twHiH * (0.2 * (twN1 - 0.5) + 0.12 * (twN3 - 0.5));               // the ground is never one flat colour up here
            float twHi = twHiH * twGr;                                                                    // on the turf:
            vec3 twStraw = vec3(twRl) * vec3(1.25, 1.12, 0.6), twHeath = diffuseColor.rgb * vec3(0.8, 0.7, 0.78);
            diffuseColor.rgb = mix(diffuseColor.rgb, twStraw, twHi * 0.5 * smoothstep(0.5, 0.62, twN1 * 0.65 + twN2 * 0.35));          // wind-burnt patches
            diffuseColor.rgb = mix(diffuseColor.rgb, twHeath, twHi * 0.6 * smoothstep(0.52, 0.64, (1.0 - twN1) * 0.6 + twN2 * 0.4));   // heath
            float twOut = smoothstep(0.67, 0.71, twN1 * 0.45 + twN2 * 0.4 + twN3 * 0.15 + 0.3 * (1.0 - twRn.y));   // lichened outcrops, more where it slopes
            vec3 twStone = vec3(0.35, 0.34, 0.31) * (0.8 + 0.4 * twN3) + vec3(0.14, 0.11, 0.02) * smoothstep(0.58, 0.7, twN3);
            diffuseColor.rgb = mix(diffuseColor.rgb, twStone, twHi * twOut);
          }
        }`;
// The sand's part of the shader. v 2 (tide-wet.js wetFrag2, wetSheen2) needs the shared ground texture; without it, or with WET_LOOK.v = 1, the text below, as it was.
const wetTex = () => (GROUND_DETAIL.on || SEABED_DETAIL.on ? 'uTwGdTex' : rockV2() ? 'uTwRockTex' : '');
const wetV2 = () => WET_LOOK.v === 2 && wetTex() !== '';
const WET_FRAG2 = () => wetFrag2({ tex: wetTex(), rock: rockV2(), reach: GROUND_DETAIL.on ? 'uTwGdK.y' : '1.0' });
const WET_FRAG1 = () => `        if (uWet.z > 0.0 && vTwWorld.y > uTwSea - 0.12 && vTwWorld.y < max(uTwSea + ${gf(WET_LOOK.seaDamp[1])}, max(uWet.x, 0.3) * ${gf(WET_LOOK.reach)} + ${gf(WET_LOOK.runup)})) {      // (all other ground is dry: twWetAt gives 0)
          float twLand = 1.0 - smoothstep(0.0, 0.07, diffuseColor.g - diffuseColor.r);        // not on grass
          twWetK = twWetAt(vTwWorld.y) * twLand * uWet.z * smoothstep(-0.12, 0.04, vTwWorld.y - uTwSea);
          float twLum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
          vec3 twDamp = max(mix(vec3(twLum), diffuseColor.rgb, 1.12), 0.0) * vec3(${WET_LOOK.damp.map(gf).join(', ')});   // darker and a touch richer, not grey (I-07)
          diffuseColor.rgb = mix(diffuseColor.rgb, twDamp, twWetK);
        }`;
const WET_SHEEN1 = () => `        if (twWetK > 0.01) {
          vec3 twV = normalize(cameraPosition - vTwWorld), twN = twNu, twR = reflect(-normalize(uWetSun), twN);
          float twSpec = pow(max(dot(twR, twV), 0.0), 22.0) * 0.7 + pow(1.0 - clamp(dot(twN, twV), 0.0, 1.0), 4.0) * 0.26;
          outgoingLight += vec3(0.9, 0.96, 1.0) * twSpec * twWetK * (1.0 - 0.8 * uWetNight);
        }`;
/** The sand's part of the ground's shader as it would be built now (tests/shore/wet-sand.mjs). */
export const wetText = () => (wetV2() ? WET_FRAG2() + wetSheen2() : WET_FRAG1() + WET_SHEEN1());
// Once per material: world.js makes a fresh set of tiles on the one terrain material at every region switch (setRegion), and
// a second patch would declare vTwShoreK, twWetK and the rest twice. The program cache key does not change with the patch, so
// that only showed when a region was entered before the home ground's program was built (index.html?region=coral).
const wetPatched = new WeakSet();
function patchWetSand(material) {
  if (wetPatched.has(material)) return;
  wetPatched.add(material);
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev.call(material, shader, renderer);
    Object.assign(shader.uniforms, WET_UNI, FAR_SHORE_UNI, GROUND_DETAIL.uniforms, SEABED_DETAIL.uniforms, GROUND_WAYS.uniforms, TILE_MORPH.uniforms, rockUniforms(), COLD_UNI);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + FAR_SHORE_VERT_HEAD + TILE_MORPH.vertHead())
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + TILE_MORPH.vertNormal())
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + FAR_SHORE_VERT + TILE_MORPH.vert());
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + WET_GLSL + FAR_SHORE_FRAG_HEAD + ROCK_HEAD() + (rockV2() ? COLD_HEAD() : '') + GROUND_DETAIL.fragHead() + SEABED_DETAIL.fragHead() + GROUND_WAYS.fragHead())
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 twDx = dFdx(vTwWorld), twDy = dFdy(vTwWorld), twNu = normalize(vTwNormal);   // for everything below: derivatives are taken once, before any branch
        float twWayK = 0.0;   // how much of the pixel is a footpath (ground-ways.js), for ground-detail.js
        // the ground texture's reads that two layers want are made once, by the first that needs one (below 0: not read yet): the mottling, and the strokes from above
        float twMo = -1.0; vec4 twBr = vec4(-1.0);${GROUND_WAYS.frag()}${rockV2() ? COLD_FRAG() + COLD_DEEP() : ''}${ROCK_FRAG()}${GROUND_DETAIL.frag()}${SEABED_DETAIL.frag()}
        float twWetK = 0.0;
${wetV2() ? WET_FRAG2() : WET_FRAG1()}
${wetTex() ? flatFrag({ tex: wetTex() }) : ''}
        ${FAR_SHORE_FRAG}`)
      .replace('#include <opaque_fragment>', `
${wetV2() ? wetSheen2() : WET_SHEEN1()}${wetTex() ? flatSheen() : ''}
        #include <opaque_fragment>`);
  };
  material.needsUpdate = true;
}
export function createTerrainTiles({ field, material, parent }) {
  patchWetSand(material);
  const group = new THREE.Group(); group.name = 'terrain'; parent.add(group);
  const index = tileIndex();
  const indexLow = tileIndexLow();
  const stats = { built: 0, live: 0, drawn: 0, queued: 0, buildMs: 0, disposed: 0, maxStepMs: 0, tileMs: 0, steps: 0, stepsOver4: 0, stepsOver8: 0, veil: null };
  const veil = createDropoffVeil(field.meshHeight); stats.veil = veil.stats;   // the shallow/deep seam: see above
  let frame = 0, now = 0;
  const color = new THREE.Color();
  const edgeV = (k) => { const side = (k / TV) | 0, t = k % TV; return side === 0 ? t : side === 1 ? t * TV + TN : side === 2 ? TN * TV + (TN - t) : (TN - t) * TV; };
  const morph = TILE_MORPH.on ? createTileMorph({ TN, SKIRT_N, edge: edgeV }) : null;   // splitting and merging tiles ease (openness, below)

  function makeNode(x, z, size, level, parentNode) {
    const n = { x, z, size, level, parent: parentNode, children: null, mesh: null, gen: null, minH: 0, maxH: 0, used: 0, req: -1, prio: 0, base: size >= BASE, open: 0, ease: null, set: null, seen: -1, rush: -1 };
    // quick height range from a 5 x 5 sample (refined when the tile is built)
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) { const h = field.meshHeight(x - size / 2 + size * i / 4, z - size / 2 + size * j / 4); if (h < lo) lo = h; if (h > hi) hi = h; }
    n.minH = lo; n.maxH = hi + Math.min(40, size * 0.02);
    n.land = touchesLand(n);
    return n;
  }
  function touchesLand(n) { // near any island's land (keeps islands finer on the horizon)
    if (field.mods !== false && Math.abs(n.x) < n.size / 2 + 120 && Math.abs(n.z) < n.size / 2 + 120) return true;   // the Key (a region package's field has none)
    for (const S of field.shapes) if (Math.abs(n.x - S.x) < n.size / 2 + S.landR && Math.abs(n.z - S.z) < n.size / 2 + S.landR) return true;
    return false;
  }

  function* build(n) {
    const s = n.size, cell = s / TN, x0 = n.x - s / 2, z0 = n.z - s / 2, W = TN + 3;
    const H = new Float32Array(W * W);
    for (let j = 0; j < W; j++) {
      const z = z0 + (j - 1) * cell;
      for (let i = 0; i < W; i++) { H[j * W + i] = field.meshHeight(x0 + (i - 1) * cell, z); if ((i & 15) === 15) yield; }
      yield;
    }
    const nv = TV * TV + SKIRT_N, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
    const shr = new Uint8Array(nv * 4), wantShore = cell >= 2 && FAR_SHORE.on;   // the shore from afar (finer tiles are only ever seen close by, where it is not drawn)
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < TV; j++) {
      for (let i = 0; i < TV; i++) {
        const v = j * TV + i, h = H[(j + 1) * W + i + 1], p = v * 3;
        const gx = (H[(j + 1) * W + i + 2] - H[(j + 1) * W + i]) / (2 * cell), gz = (H[(j + 2) * W + i + 1] - H[j * W + i + 1]) / (2 * cell);
        const il = 1 / Math.sqrt(gx * gx + 1 + gz * gz), ny = il;
        pos[p] = x0 + i * cell; pos[p + 1] = h; pos[p + 2] = z0 + j * cell;
        nor[p] = -gx * il; nor[p + 1] = ny; nor[p + 2] = -gz * il;
        field.paint(pos[p], pos[p + 2], h, ny, color);
        col[p] = color.r; col[p + 1] = color.g; col[p + 2] = color.b;
        // loose sand never lies steeper than about 31 degrees: a sand bank that drops a metre or two inside one cell (the landing on the Key) is lit as if it lay at
        // that slope, or the light on it changes from one triangle to the next and draws a row of sharp points. Shading only: the ground stays where it is
        if (ny < 0.857 && h > -0.3 && h < 4 && cell <= 2 && color.r > 0.42 && color.b < color.r * 0.56 && color.g < color.r) { const q = 0.6 / Math.sqrt(gx * gx + gz * gz); nor[p] = -gx * q * 0.857; nor[p + 1] = 0.857; nor[p + 2] = -gz * q * 0.857; }
        if (wantShore && h > -40) shoreAt(field, pos[p], pos[p + 2], h, gx, gz, Math.sqrt(gx * gx + gz * gz), cell, shr, v * 4);
        if (h < lo) lo = h; if (h > hi) hi = h;
        if ((i & 15) === 15) yield;
      }
      yield;
    }
    // skirt vertices
    const drop = 0.6 + cell * 1.2 + Math.min(30, (hi - lo) * 0.08);
    for (let k = 0; k < SKIRT_N; k++) {
      const v = edgeV(k), p = v * 3, q = (TV * TV + k) * 3;
      pos[q] = pos[p]; pos[q + 1] = pos[p + 1] - drop; pos[q + 2] = pos[p + 2];
      nor[q] = nor[p]; nor[q + 1] = nor[p + 1]; nor[q + 2] = nor[p + 2];
      col[q] = col[p] * 0.9; col[q + 1] = col[p + 1] * 0.9; col[q + 2] = col[p + 2] * 0.9;
      shr[(TV * TV + k) * 4] = shr[v * 4]; shr[(TV * TV + k) * 4 + 1] = shr[v * 4 + 1]; shr[(TV * TV + k) * 4 + 2] = shr[v * 4 + 2]; shr[(TV * TV + k) * 4 + 3] = shr[v * 4 + 3];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aShore', new THREE.BufferAttribute(shr, 4, true));
    if (morph) morph.attach(g, null);
    g.setIndex(index);
    const cy = (lo + hi) / 2 - drop / 2, hy = (hi - lo) / 2 + drop / 2;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(n.x, cy, n.z), Math.sqrt(s * s / 2 + hy * hy));
    g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, lo - drop, z0), new THREE.Vector3(x0 + s, hi, z0 + s));
    const m = new THREE.Mesh(g, material);
    m.matrixAutoUpdate = false; m.visible = false; m.receiveShadow = true;
    const cast = hi > 0.3 && s <= 256;            // only tiles with land above the water cast (the sea floor's relief is too gentle to show its own shadow)
    m.castShadow = cast && !sun;                  // with setSun() a half-resolution stand-in casts instead, and only inside the shadow box (update)
    m.name = 'tile'; m.userData.node = n;
    if (n.parent && n.parent.ease) letGo(n.parent, n);   // rebuilt while it eases: the new mesh shows as it is
    if (n.ease && (n.open === 0 || n.open === 1)) letGo(n);   // its children's sets hold the old ground: again
    if (n.mesh) { m.visible = n.mesh.visible; group.remove(n.mesh); dropGeo(n); stats.live--; stats.disposed++; }   // a rebuild after groundModsChanged: swap in place
    n.minH = lo; n.maxH = hi; n.mesh = m; n.full = g; n.cast = cast; n.x0 = x0; n.z0 = z0;
    group.add(m);
    stats.built++; stats.live++;
  }

  // ----- half resolution (performance) -----
  let sun = null, sunHalf = 90, lowSea = false, underwater = false;
  const UW_LOW_D = 240;   // m: with the camera under water nothing shows through the water beyond about 200 m, so tiles past this are half resolution
  const _sx = new THREE.Vector3(), _sy = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  function lowGeo(n) {   // the tile's own vertex buffers with the half-resolution index
    if (!n.low) {
      const g = n.full, l = new THREE.BufferGeometry();
      l.setAttribute('position', g.attributes.position); l.setAttribute('normal', g.attributes.normal); l.setAttribute('color', g.attributes.color); l.setAttribute('aShore', g.attributes.aShore);
      if (morph) morph.attach(l, n.set);
      l.setIndex(indexLow); l.boundingSphere = g.boundingSphere; l.boundingBox = g.boundingBox; n.low = l;
    }
    return n.low;
  }
  function dropGeo(n) {   // the tile's geometries and its stand-in shadow caster
    if (n.sh) { group.remove(n.sh); n.sh.dispose(); n.sh = null; }
    if (morph) { if (n.low) morph.detach(n.low); if (n.full) morph.detach(n.full); }
    if (n.low) { n.low.dispose(); n.low = null; }
    if (n.full) { n.full.dispose(); n.full = null; }
    n.isLow = false;
  }
  function inShadowBox(n) {   // does the tile's box reach into the sun's shadow box around the focus? (exact in the light's own axes)
    const hs = n.size / 2, hy = (n.maxH - n.minH) / 2, cx = n.x - fx, cy = n.minH + hy, cz = n.z - fz, r = sunHalf + 2;
    const u = cx * _sx.x + cz * _sx.z, eu = (Math.abs(_sx.x) + Math.abs(_sx.z)) * hs;
    if (u - eu > r || u + eu < -r) return false;
    const v = cx * _sy.x + cy * _sy.y + cz * _sy.z, ev = (Math.abs(_sy.x) + Math.abs(_sy.z)) * hs + Math.abs(_sy.y) * hy;
    return !(v - ev > r || v + ev < -r);
  }
  function refine(n) {   // per drawn tile, every frame: resolution and shadow stand-in (a few float operations, no allocation)
    const wantLow = (lowSea && n.maxH < -3) || (underwater && n.d > UW_LOW_D);
    if (wantLow !== !!n.isLow) { n.isLow = wantLow; n.mesh.geometry = wantLow ? lowGeo(n) : n.full; }
    if (!sun) return;
    if (n.mesh.castShadow) n.mesh.castShadow = false;
    const on = n.cast && inShadowBox(n);
    if (on && !n.sh) {
      const m = shadowOnly(lowGeo(n), material); m.name = 'tile-shadow';
      const e = n.mesh.matrix.elements;   // (the tile's own offset: non-zero after a shift of the moving origin)
      m.matrix.makeTranslation(e[12], -0.15 - n.size / TN * 0.12, e[14]);   // a little low, so the coarser grid never pokes through the ground it stands in for
      n.sh = m; group.add(m);
    }
    if (n.sh) {
      n.sh.visible = on;
      // While a tile eases the stand-in stays as it is: its vertices (every second one, same diagonals) are the parent's own, so it is
      // the parent's drawn surface, exactly what the tile shows at the start and never above it. lift is 0 unless the ground
      // changed between the two builds (tile-morph.js bake); then the stand-in goes under what is drawn, so the ground does not shade itself.
      if (morph) {
        const y = -0.15 - n.size / TN * 0.12 - (n.set ? n.set.lift * n.set.e : 0), e = n.sh.matrix.elements;
        if (e[13] !== y) { e[13] = y; n.sh.matrixWorldNeedsUpdate = true; }
      }
    }
  }

  // roots: a fixed grid of BASE tiles over the whole ROOT square (always kept)
  const roots = [];
  for (let z = -ROOT / 2 + BASE / 2; z < ROOT / 2; z += BASE) for (let x = -ROOT / 2 + BASE / 2; x < ROOT / 2; x += BASE) roots.push(makeNode(x, z, BASE, 0, null));
  const built = new Set(), want = [], drawn = [], lastDrawn = [];
  let fx = 0, fy = 0, fz = 0, current = null;

  let dH = 0, dD = 0;   // distTo results (no allocation per node)
  function distTo(n) {
    const dx = Math.max(0, Math.abs(fx - n.x) - n.size / 2), dz = Math.max(0, Math.abs(fz - n.z) - n.size / 2);
    dH = Math.sqrt(dx * dx + dz * dz);
    let vg = 0;
    if (fy > n.maxH) vg = (fy - n.maxH) * (n.maxH < 0 ? WATER_K : 1); else if (fy < n.minH) vg = n.minH - fy;
    dD = Math.sqrt(dH * dH + vg * vg);
  }
  function request(n, d) { if (n.req !== frame) { n.req = frame; n.prio = d / n.size; want.push(n); } }

  // ----- easing (tile-morph.js) -----
  // node.open: 0 = the node draws itself .. 1 = its children do; in between its children are drawn, part way from its own look to
  // theirs. A change waits until the four children's sets are filled (stepBuilds), and one level changes at a time: a child splits
  // only once its parent has fully opened, and closes before its parent does. Whatever was not on screen in the frame before
  // (first load, prime, a teleport, land coming into range) changes at once.
  const JUMP = 150, SETTLE = 8, UW_EASE = 240;   // m the focus moves in one frame that count as a teleport; s until tiles ease again at the latest
  const easing = new Set(), bakes = [];
  let instant = true, instantT = performance.now() / 1000, easeDt = 0;
  function letGo(n, only = null) {   // the sets of n's children go back to the pool (only: this child's stops being shown, the pool gets it at the end)
    for (const c of n.children) if (c.set && (!only || c === only)) { c.set = null; if (c.full) morph.attach(c.full, null); if (c.low) morph.attach(c.low, null); }
    if (only && n.ease.left === 0 && n.open > 0 && n.open < 1) return;
    for (const it of n.ease.sets) morph.give(it);
    n.ease.left = -1; n.ease = null; easing.delete(n);
  }
  function openness(n, want, d, seen) {   // true: draw the children
    const to = want ? 1 : 0;
    // the sea floor seen from above is a tint under the water (and at half resolution): it changes at once, unless the diver is near
    if (instant || !seen || !n.mesh || !n.children || (n.maxH < -3 && (lowSea || d > UW_EASE) && (n.open === 0 || n.open === 1))) { if (n.ease) letGo(n); n.open = to; return want; }
    if (n.open === to) { if (n.ease) letGo(n); return want; }
    if (!want) for (const c of n.children) if (c.open > 0) return true;   // finer levels close first
    let E = n.ease;
    if (!E) {
      const sets = morph.take4(); if (!sets) return n.open > 0;            // eight tiles are easing: this one stays as it is a little longer
      E = n.ease = { sets, left: 4 }; easing.add(n);
      for (let k = 0; k < 4; k++) bakes.push(n, E, k);
    }
    if (E.left > 0) return n.open > 0;
    if (n.open === 0 || n.open === 1) {
      n.children.forEach((c, k) => { c.set = E.sets[k]; morph.attach(c.full, c.set); if (c.low) morph.attach(c.low, c.set); });
      n.open = to ? 1e-6 : 1 - 1e-6;                                       // the first frame looks exactly like the one before
    } else n.open += (to ? 1 : -1) * easeDt / TILE_MORPH.secs * (n.rush === frame - 1 ? TILE_MORPH.rush : 1);
    if (n.open >= 1 || n.open <= 0) { n.open = to; letGo(n); return want; }
    const e = 1 - n.open * n.open * (3 - 2 * n.open);
    for (const it of E.sets) morph.setEase(it, e);
    return true;
  }
  function bakeNext() {   // one child's set (about 0.3 ms)
    const n = bakes[0], E = bakes[1], k = bakes[2]; bakes.splice(0, 3);
    if (n.ease !== E) return;
    const c = n.children[k];
    morph.bake(E.sets[k], n.full.attributes, c.full.attributes, k & 1, k >> 1); E.left--; stats.bakes = (stats.bakes || 0) + 1;
  }
  function select(n, hold = false) {
    n.used = now;
    distTo(n);
    const hd = dH, d = dD;
    if (hd > VIEW) return;
    let open = false;
    const split = n.size > MIN && d < n.size * (n.land && n.maxH > -3 ? SPLIT_LAND : n.maxH < -25 ? SPLIT_DEEP : SPLIT);
    if (split) {
      if (!n.children) { const q = n.size / 4, s = n.size / 2; n.children = [makeNode(n.x - q, n.z - q, s, n.level + 1, n), makeNode(n.x + q, n.z - q, s, n.level + 1, n), makeNode(n.x - q, n.z + q, s, n.level + 1, n), makeNode(n.x + q, n.z + q, s, n.level + 1, n)]; }
      let ready = true;
      for (const c of n.children) if (!c.mesh) { ready = false; request(c, d); }
      if (ready && !morph) { for (const c of n.children) select(c); return; }
      for (const c of n.children) c.used = now;
      if (ready && hold) n.parent.rush = frame;
      open = ready && !hold;
    }
    if (morph) {
      const seen = n.seen === frame - 1; n.seen = frame;
      if (openness(n, open, d, seen)) { const h = !(open && n.open === 1); for (const c of n.children) select(c, h); return; }
    }
    if (n.mesh) { n.d = d; drawn.push(n); if (n.stale) request(n, d); } else request(n, d);
  }

  function stepBuilds(budgetMs, free) {
    stats.buildMs = 0;
    if (!current && !bakes.length && !want.some((n) => (!n.mesh || n.stale) && n.req === frame)) return;   // nothing to build: no slice taken
    budgetMs = frameBudget.take('terrain', budgetMs, free);   // lod.js: the frame's one build ledger
    const t0 = performance.now();
    for (let k = 0; k < 2 && bakes.length; k++) bakeNext();   // (two a frame: four tiles are ready to ease in two frames)
    while (performance.now() - t0 < budgetMs) {
      if (!current) {
        let best = null;
        for (const n of want) if ((!n.mesh || n.stale) && n.req === frame && (!best || n.prio < best.prio)) best = n;
        if (!best) break;
        current = best; current.gen = build(best); current.seq0 = GROUND_SEQ;
      }
      const s0 = performance.now();
      const r = current.gen.next();
      const dtS = performance.now() - s0; if (dtS > stats.maxStepMs) stats.maxStepMs = dtS;
      stats.steps++; if (dtS > 4) stats.stepsOver4++; if (dtS > 8) stats.stepsOver8++;
      current.ms = (current.ms || 0) + dtS;
      if (r.done) { stats.tileMs = stats.tileMs * 0.9 + current.ms * 0.1; current.gen = null; current.ms = 0; current.stale = (current.dirtySeq || 0) > current.seq0; built.add(current); current = null; }
    }
    stats.buildMs = frameBudget.spend('terrain');
  }
  function disposeNode(n) {
    if (n.ease) letGo(n);
    if (n.children) { for (const c of n.children) disposeNode(c); n.children = null; }
    if (n.mesh) { group.remove(n.mesh); dropGeo(n); n.mesh = null; built.delete(n); stats.live--; stats.disposed++; }
    if (current === n) current = null;
  }
  function sweep() { // dispose subtrees nobody has used for a while
    const stale = now - 4;
    const visit = (n) => {
      if (!n.children) return;
      if (n.children.every((c) => c.used < stale)) { for (const c of n.children) disposeNode(c); n.children = null; return; }
      for (const c of n.children) visit(c);
    };
    for (const r of roots) visit(r);
  }

  let dirtySeen = GROUND_SEQ, priming = false, lastNow = 0;
  function markStale(n, D) {   // groundModsChanged: every built tile that touches the box rebuilds (it keeps drawing until its new mesh is ready)
    const hs = n.size / 2 + n.size / TN;
    if (n.x + hs < D.x0 || n.x - hs > D.x1 || n.z + hs < D.z0 || n.z - hs > D.z1) return;
    if (n.mesh || n === current) { n.stale = true; n.dirtySeq = D.seq; }
    if (n.children) for (const c of n.children) markStale(c, D);
  }
  // Tiles wholly behind nearer land (skyline.js). Their stand-in shadow casters stay. A tile that still eases from its parent's shape is always drawn.
  const offSky = SKYLINE.watch(() => {
    for (let i = 0; i < lastDrawn.length; i++) {
      const n = lastDrawn[i]; if (!n.mesh) continue; if (!SKYLINE.ok || n.ease) { n.mesh.visible = true; continue; }
      if (n.skyAt !== SKYLINE.serial || n.skyOf !== n.mesh) { n.skyAt = SKYLINE.serial; n.skyOf = n.mesh; n.skyHid = SKYLINE.hides(n.x, n.z, n.size * 0.7072, n.maxH + 0.5); }
      n.mesh.visible = !n.skyHid;
    }
  });
  function update(focus, budgetMs = 4, free = false) {
    coldTick();
    if (dirtySeen !== GROUND_SEQ && field.mods !== false) { for (const D of GROUND_DIRTY) if (D.seq > dirtySeen) for (const r of roots) markStale(r, D); dirtySeen = GROUND_SEQ; }   // (a region package's field has no home ground mods)
    frame++; now = performance.now() / 1000;
    if (morph) {
      if (priming || Math.abs(focus.x - fx) + Math.abs(focus.z - fz) > JUMP) { instant = true; instantT = now; }
      easeDt = Math.min(0.1, Math.max(0, now - lastNow)); lastNow = now;
    }
    fx = focus.x; fy = focus.y ?? 0; fz = focus.z;
    want.length = 0; drawn.length = 0;
    for (const r of roots) select(r);
    if (instant && ((!want.length && !priming) || now - instantT > SETTLE)) instant = false;   // settled: everything the place needs is built
    if (easing.size) for (const n of easing) if (n.seen !== frame) letGo(n);              // out of range: finished
    stepBuilds(budgetMs, free);
    for (const n of lastDrawn) { if (n.mesh) n.mesh.visible = false; if (n.sh) n.sh.visible = false; }
    lastDrawn.length = 0;
    if (sun) { _sx.crossVectors(_up, sun); if (_sx.lengthSq() < 1e-8) _sx.set(1, 0, 0); _sx.normalize(); _sy.crossVectors(sun, _sx); }   // the shadow camera's axes (three's lookAt)
    for (const n of drawn) if (n.mesh) { n.mesh.visible = true; refine(n); lastDrawn.push(n); }
    stats.drawn = drawn.length; stats.queued = want.length;
    if ((frame & 31) === 0) sweep();
    GROUND_WAYS.pick(fx, fz, free);   // which island's footpaths the ground draws
    veil.update(focus, stats.buildMs > 2 ? 0.25 : 0.6, free);   // its own small budget, smaller in a frame that built tiles (and booked in the ledger)
  }
  /** Build everything the focus needs right now (blocking): call once at start or after a teleport if a hitch is fine. */
  function prime(focus, maxMs = 4000) {
    const t0 = performance.now();
    for (const r of roots) if (!r.mesh) { const g = build(r); while (!g.next().done); built.add(r); }
    priming = true;
    for (let k = 0; k < 400 && performance.now() - t0 < maxMs; k++) { update(focus, 50, true); if (!want.length && !current) break; }
    priming = false;
    veil.prime(focus);
  }
  return { group, update, prime, stats, roots,
    /** The sun's direction (a live Vector3) and the half width of its shadow box: land tiles then cast through half-resolution
     *  stand-ins, and only the tiles that reach into the box. Without it every land tile up to 256 m casts with its full mesh. */
    setSun(dir, half = 90) { sun = dir; sunHalf = half; },
    /** true while the view is from above the water: sea-floor tiles (all below -3 m) are drawn at half resolution. */
    set lowSea(v) { lowSea = !!v; }, get lowSea() { return lowSea; },
    /** true while the camera is under water: tiles further than 240 m (hidden by the water) are drawn at half resolution. */
    set underwater(v) { underwater = !!v; }, get underwater() { return underwater; },
    dispose() { offSky(); for (const r of roots) disposeNode(r); parent.remove(group); veil.dispose(); GROUND_WAYS.release(); },
    /** The moving origin (Phase 11, 2.1). A tile's buffers hold the local metres of the frame it was built in; a shift moves
     *  every node's place by (-dx, -dz) and every built tile (and shadow stand-in) by its own matrix, so what is drawn stays
     *  where it is in the sea and new tiles build in the new frame. A build under way starts again. Shifts are whole multiples
     *  of BASE (4096 m), so the roots stay on their grid: roots that leave the ROOT square are freed and the square refilled. */
    shift(dx, dz) {
      if (current) { current.gen = null; current.ms = 0; current = null; }
      fx -= dx; fz -= dz;   // (the focus moves with the frame: not a teleport)
      const move = (n) => {
        n.x -= dx; n.z -= dz; if (n.x0 != null) { n.x0 -= dx; n.z0 -= dz; }
        for (const m of [n.mesh, n.sh]) if (m) { m.matrix.elements[12] -= dx; m.matrix.elements[14] -= dz; m.matrixWorldNeedsUpdate = true; }
        if (n.children) for (const c of n.children) move(c);
      };
      for (const r of roots) move(r);
      const key = (x, z) => x + ',' + z, free = new Map();
      for (let z = -ROOT / 2 + BASE / 2; z < ROOT / 2; z += BASE) for (let x = -ROOT / 2 + BASE / 2; x < ROOT / 2; x += BASE) free.set(key(x, z), [x, z]);
      const gone = [];
      for (let i = 0; i < roots.length; i++) { const k = key(roots[i].x, roots[i].z); if (free.has(k)) free.delete(k); else { disposeNode(roots[i]); gone.push(i); } }
      const fill = [...free.values()];
      for (let j = 0; j < gone.length; j++) roots[gone[j]] = makeNode(fill[j][0], fill[j][1], BASE, 0, null);
      stats.shifted = (stats.shifted || 0) + 1; stats.rootsRemade = (stats.rootsRemade || 0) + gone.length;
      veil.shift(dx, dz); GROUND_WAYS.place();
    },
    /** Stop drawing now and hand back the disposal in small steps (a root's subtree each, then the group and the veil) for the
     *  region loader's dispose queue (regions/dispose.js). The set must not be updated afterwards. */
    retire() {
      group.visible = false; current = null; offSky();
      const steps = roots.map((r) => () => disposeNode(r));
      steps.push(() => { parent.remove(group); veil.dispose(); });
      return steps;
    } };
}
