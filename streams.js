// Tidewright streams, waterfalls and pools (Phase 8, agent landforms). Text and places from docs/drafts/phase8-land.md
// section 3: Fern fall and Shingle run on Emberpeak, Spring cut on Whalebone. No stream water is drinkable; casks fill
// at a maintained supply.
//
// Hooks (the island files call these; nothing else needs to):
//   streamShape(I, base) -> shape        islands/<kind>.js shape(): cuts each stream's bed, its valley and its pools into
//                                        the island's ground (so groundAt, the terrain tiles, the far proxy and every prop
//                                        follow them) and paints the stony bed and the damp banks
//   yield* streamsBuild(K)               islands/<kind>.js build(), before finishIsland: the running water, the falls with
//                                        their spray, the pools, stones in the bed, ferns on the banks, the footbridge,
//                                        and the map's landmarks; scattered props and colliders are cleared off the water
// For other modules:
//   streamSites()                        [{ id, name, isle, kind, x, y, z, pool, fall, overlook, bridge, fauna, swim, note }]
//                                        where each stream's feature is, for trails (the Ravine steps end at Fern fall's
//                                        overlook), land animals (the stream fauna) and the field guide
//   poolOpen(id, { rainHours, checked }) the draft's swimming rule for a stream pool: { open, why } (plain sentence)
//   STREAMS                              the data table (every number here, at the top)
import * as THREE from 'three';
import { ISLANDS } from './atlas.js';
import { TAU, N, sm, mix, mulberry } from './islands/common.js';
import { makeChannel, LANDFORMS } from './islands/landform.js';
import { makeToonMaterial, SHARED } from './shared.js';
import * as SH from './shore.js';
import { touch } from './watertouch.js';   // the fresh water meeting the sea

// =====================================================================================================================
// The table. pts: [bearing (rad, 0 = +z, pi/2 = +x), distance from the island centre (m)] from the source to the mouth.
// w, wall, inc, grade, falls, pools, water: see islands/landform.js makeChannel. look: water colour, spray, bed stones.
// =====================================================================================================================
export const STREAMS = [
  { id: 'fern-fall', name: 'Fern fall', isle: 'volcano', kind: 'fall',
    pts: [[2.6, 112], [2.63, 138], [2.66, 163], [2.69, 186], [2.71, 204], [2.72, 214], [2.73, 230], [2.74, 252], [2.7, 276], [2.66, 298], [2.63, 318]],
    w: [1.8, 3.2], wall: [1.1, 0.9], inc: [1.3, 3.4], grade: 0.03, water: 0.16, rough: 0.9,
    falls: [{ at: 0.42, drop: 12 }], pools: [{ at: 0.48, r: 6.2, depth: 2.2 }],
    look: { water: '#3f8f94', deep: '#163c40', foam: 0.9, mist: true, stones: 26, ferns: 70 },
    fauna: ['Spotted stream goby (Sicydium punctatum)', 'Freshwater fan shrimp (Atya innocous)'],
    swim: 'never', note: 'A white ribbon over black rock into a dark pool, with a steady low roar. No swimming below the fall: the water churns over rock. No drinking.' },
  { id: 'shingle-run', name: 'Shingle run', isle: 'volcano', kind: 'run',
    pts: [[-1.06, 146], [-1.1, 164], [-1.15, 180], [-1.21, 195], [-1.28, 207], [-1.35, 216], [-1.42, 223], [-1.48, 229], [-1.54, 236], [-1.58, 246], [-1.6, 256]],
    w: [1.7, 2.8], wall: [0.45, 0.3], inc: [1.1, 1.7], grade: 0.02, water: 0.13, rough: 0.5,
    falls: [], pools: [{ at: 0.46, r: 7, depth: 1.3 }], bridge: { at: 0.37, len: 7.5 },
    look: { water: '#5fb7b0', deep: '#2b6f6c', foam: 0.35, mist: false, stones: 40, ferns: 45 },
    fauna: ['Yellow-nosed shrimp (Xiphocaris elongata)', 'Mountain mullet (Agonostomus monticola)'],
    swim: 'checked', note: 'A clear stream ticks over small stones and widens into a quiet pool below the footbridge. Swim in the marked pool once the landing keeper opens it after a water check; it closes after heavy rain. No drinking.' },
  { id: 'spring-cut', name: 'Spring cut', isle: 'whalebone', kind: 'spring',
    pts: [[-1.6, 178], [-1.61, 200], [-1.62, 222], [-1.64, 244], [-1.66, 262], [-1.68, 280], [-1.7, 300], [-1.7, 318]],
    w: [1.1, 1.5], wall: [0.9, 0.7], inc: [0.6, 2.6], grade: 0.02, water: 0.08, rough: 0.6,
    falls: [], pools: [{ at: 0.6, r: 3.4, depth: 0.45 }],
    look: { water: '#6fb9ad', deep: '#3f7f77', foam: 0.2, mist: false, stones: 18, ferns: 40 },
    fauna: ['River prawn (Macrobrachium faustinum)', 'River nerite (Neritina punctulata)'],
    swim: 'never', note: 'A spring-fed runnel in a sheltered gully, trickling through gravel into a shallow pocket above the shore. Too shallow to swim; untreated water.' },
  // A winterbourne on Gullhaven: it rises in the grassy valley west of the harbour mouth, runs down it over flints and drops off the lip of the low cliff
  // into the sea, where a boat making for the harbour passes it. It has no name, so no map, guide or trail lists it.
  { id: 'west-bourne', name: null, isle: 'cliffs', kind: 'spring',
    pts: [[-0.5698, 304.0], [-0.5570, 321.6], [-0.5542, 336.3], [-0.5604, 351.8], [-0.5451, 362.6], [-0.5121, 369.4], [-0.5010, 383.1], [-0.5120, 398.0], [-0.4986, 409.9], [-0.4647, 415.0], [-0.4457, 424.5], [-0.4504, 438.8], [-0.4428, 450.4], [-0.4216, 457.0], [-0.4136, 465.2], [-0.4093, 477.4], [-0.4052, 489.6]],
    w: [0.8, 1.7], wall: [0.6, 0.8], inc: [0.7, 1.4], grade: 0.02, water: 0.1, rough: 0.4,
    falls: [{ at: 0.886, drop: 3.2 }], pools: [{ at: 0.5, r: 2.8, depth: 0.4 }],
    look: { water: '#7fc0b4', deep: '#4a8c86', foam: 0.5, chalk: true, slide: 3.2, mist: false, stones: 26, ferns: 46 },
    fauna: [], swim: 'never', note: '' },
];
export const STREAM_TUNING = {
  heavyRainHours: 6,      // Shingle run's pool closes for this long after heavy rain
  flowSpeed: 1.4,         // m/s the streaks run down a stream (times 6 over a fall)
  overlookOffset: 16,
  fernSlope: 0.6,         // ferns on the banks: the steepest ground they take, and the most the ground may vary under one (m)
  fernRange: 0.4,
  overlookSearch: 30,     // samples (2 m each) below the fall searched for a clear view of it     // m: the overlook stands a quarter of this back from the ravine's rim, across from the fall
};

const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));
const polar = (I, th, d) => [I.x + Math.sin(th) * d, I.z + Math.cos(th) * d];

/** The draft's swimming rule. rainHours: hours since the last heavy rain (Infinity if none); checked: the keeper's water check. */
export function poolOpen(id, { rainHours = Infinity, checked = true } = {}) {
  const S = STREAMS.find((q) => q.id === id && q.name);
  if (!S) return { open: false, why: 'There is no pool by that name.' };
  if (S.swim === 'never') return { open: false, why: S.id === 'fern-fall' ? 'No swimming below Fern fall: the water churns over rock.' : `${S.name} is too shallow to swim.` };
  if (rainHours < STREAM_TUNING.heavyRainHours) return { open: false, why: `The ${S.name} pool is closed after heavy rain.` };
  if (!checked) return { open: false, why: `The ${S.name} pool opens once the landing keeper has checked the water.` };
  return { open: true, why: `The ${S.name} pool is open for swimming. The water is not for drinking.` };
}

// ---------------------------------------------------------------------------------------------------------------------
// Shape hook
// ---------------------------------------------------------------------------------------------------------------------
const HEIGHT = new Map();   // island id -> the carved height, for the overlook's line of sight
const CHANNELS = new Map();   // island id -> the channels, worked out once from the island's ground before the cut
function channelsFor(I, H0) {
  let list = CHANNELS.get(I.id);
  if (!list) {
    list = STREAMS.filter((S) => S.isle === I.id).map((S) => {
      const C = makeChannel({ ...S, pts: S.pts.map(([th, d]) => polar(I, th, d)) }, H0);
      C.def = S; return C;
    });
    CHANNELS.set(I.id, list);
  }
  return list;
}

const CHALK = new THREE.Color('#b9b4a4'), CHALKBED = new THREE.Color('#a39f90'), GRAVEL = new THREE.Color('#5f5a52'), DAMP = new THREE.Color('#3e4a2c'), WETROCK = new THREE.Color('#1f1d1d');
const _q = { d: 0, s: 0, i: 0 };
/** Wraps an island shape: its height gets the streams cut in, its colour the stony beds and damp banks. */
export function streamShape(I, base) {
  const H0 = (x, z) => { const h = base.height(x, z); return h == null || !Number.isFinite(h) ? -40 : h; };
  if (!LANDFORMS.on) return base;
  const chans = channelsFor(I, H0);
  if (!chans.length) return base;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const C of chans) { x0 = Math.min(x0, C.box[0]); z0 = Math.min(z0, C.box[1]); x1 = Math.max(x1, C.box[2]); z1 = Math.max(z1, C.box[3]); }
  const bh = base.height, bc = base.color;
  const height = (x, z) => {
    const h = bh(x, z);
    if (h == null || !Number.isFinite(h) || x < x0 || x > x1 || z < z0 || z > z1) return h;
    let v = h; for (let i = 0; i < chans.length; i++) v = chans[i].carve(x, z, v);
    return v;
  };
  const color = (x, z, h, ny, out) => {
    bc(x, z, h, ny, out);
    if (x < x0 || x > x1 || z < z0 || z > z1) return out;
    for (let j = 0; j < chans.length; j++) {
      const C = chans[j], b = C.box, bed = C.def.look.chalk ? CHALKBED : GRAVEL, spray = C.def.look.chalk ? CHALK : WETROCK; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      const q = C.near(x, z, _q);
      if (q.d < Infinity) {
        const w = C.W[q.i];
        out.lerp(DAMP, sm(w + 10, w + 1.5, q.d) * 0.5 * sm(0.4, 0.75, ny));              // damp soil and moss up the banks
        out.lerp(bed, sm(w * 1.05, w * 0.6, q.d) * 0.8);                              // the small stones of the bed
      }
      for (const F of C.falls) { const e = Math.hypot(x - F.x, z - F.z); if (e < 14) out.lerp(spray, sm(14, 4, e) * sm(0.85, 0.5, ny) * 0.8); }   // spray-dark rock round a fall
      for (const Q of C.pools) { const e = Math.hypot(x - Q.x, z - Q.z); if (e < Q.r * 1.5) out.lerp(bed, sm(Q.r * 1.5, Q.r * 0.95, e) * 0.7); }
    }
    return out;
  };
  HEIGHT.set(I.id, height);
  return Object.assign(Object.create(base), base, { height, color, streams: chans });
}

/** Where each stream's feature is (for trails, land animals and the field guide). Heights from the island's own shape. */
export function streamSites(kinds = null) {
  const out = [];
  for (const S of STREAMS) {
    if (!S.name) continue;
    const I = ISL[S.isle];
    const C = CHANNELS.get(I.id)?.find((c) => c.def === S) || null;
    const site = { id: S.id, name: S.name, isle: S.isle, kind: S.kind, fauna: S.fauna.slice(), swim: S.swim, note: S.note, drink: false };
    if (!C) { const [x, z] = polar(I, S.pts[(S.pts.length / 2) | 0][0], S.pts[(S.pts.length / 2) | 0][1]); out.push({ ...site, x, y: null, z, pool: null, fall: null, overlook: null, bridge: null, built: false }); continue; }
    const Q = C.pools[0] || null, F = C.falls[0] || null;
    const pool = Q ? { x: Q.x, y: Q.level, z: Q.z, r: Q.r } : null;
    const fall = F ? { x: F.x, z: F.z, top: F.top, foot: F.foot } : null;
    let overlook = null;
    const Hh = HEIGHT.get(I.id);
    if (F && Hh) { // across the ravine from the fall, just back from its rim, where the line of sight to the fall is clear
      const ty = (F.top + F.foot) / 2;
      for (let j = Math.min(C.n - 1, F.i + 3); j < Math.min(C.n, F.i + 3 + STREAM_TUNING.overlookSearch) && !overlook; j++) {
        const k0 = Math.max(0, j - 1), k1 = Math.min(C.n - 1, j + 1), dx = C.P[k1][0] - C.P[k0][0], dz = C.P[k1][1] - C.P[k0][1], l = Math.hypot(dx, dz) || 1;
        for (const side of [1, -1]) {
          const px = -dz / l * side, pz = dx / l * side, o0 = C.W[j] + Math.max(0, C.ground[j] - C.bed[j]) / C.A[j];
          const o = o0 + STREAM_TUNING.overlookOffset * 0.25, x = C.P[j][0] + px * o, z = C.P[j][1] + pz * o, ey = Hh(x, z) + 1.6;
          if (ey - 1.6 < (C.pools[0]?.level ?? F.foot) + 4) continue;
          let clear = true;
          for (let t = 0.02; t < 0.9 && clear; t += 0.01) if (Hh(x + (F.x - x) * t, z + (F.z - z) * t) > ey + (ty - ey) * t) clear = false;
          if (clear) { overlook = { x, z, faces: Math.atan2(F.x - x, F.z - z) }; break; }
        }
      }
    }
    let bridge = null;
    if (S.bridge) { const i = Math.min(C.n - 2, Math.round(S.bridge.at * (C.n - 1))), dx = C.P[i + 1][0] - C.P[i][0], dz = C.P[i + 1][1] - C.P[i][1], l = Math.hypot(dx, dz) || 1; bridge = { x: C.P[i][0], z: C.P[i][1], y: C.bed[i] + C.water, ax: -dz / l, az: dx / l, len: S.bridge.len }; }
    const k = F ? F.i : Q ? Q.i : (C.n / 2) | 0;
    out.push({ ...site, x: C.P[k][0], y: C.bed[k] + C.water, z: C.P[k][1], pool, fall, overlook, bridge, built: true });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Build hook: the water and the dressing for the near island
// ---------------------------------------------------------------------------------------------------------------------
let WMAT = null;
export function waterMaterial() {   // (the north's falls run in it too: regions/north/islands/fjordland.js)
  if (WMAT) return WMAT;
  WMAT = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'stream-water', onShader: (sh) => {
    sh.uniforms.uStreamT = SHARED.time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFlow;\nvarying vec3 vFlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = aFlow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uStreamT; varying vec3 vFlow;
      float stH(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float stN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(stH(i), stH(i + vec2(1, 0)), f.x), mix(stH(i + vec2(0, 1)), stH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float along = vFlow.x, across = vFlow.y, sp = vFlow.z;
          float t = uStreamT * ${STREAM_TUNING.flowSpeed.toFixed(2)};
          float still = 1.0 - step(0.01, sp);
          vec2 q = vec2(across * 2.2, along * 0.9 - t * max(sp, 0.08));
          float streak = smoothstep(0.62, 0.9, stN(q * vec2(1.0, 0.45)) * 0.6 + stN(q * 2.3 + 5.0) * 0.4);
          float ring = still * smoothstep(0.8, 0.95, sin(length(vTwWorld.xz - floor(vTwWorld.xz / 6.0) * 6.0 - 3.0) * 4.0 - uStreamT * 1.5)) * 0.12;
          float foam = clamp((sp - 1.6) / 3.0, 0.0, 1.0);
          float churn = smoothstep(0.35, 0.75, stN(vec2(across * 3.0, along * 0.6 - t * 6.0)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.98, 1.0) * (1.0 + 0.75 * smoothstep(7.2, 7.9, sp)), clamp(streak * 0.45 * (1.0 - still) + foam * (0.55 + 0.45 * churn) + ring, 0.0, 1.0));
          float edge = 1.0 - smoothstep(0.7, 1.0, abs(across));
          diffuseColor.a = mix(0.78, 0.95, foam) * edge * mix(1.0, 0.92, still);
        }`);
  } });
  WMAT.transparent = true; WMAT.depthWrite = false; WMAT.polygonOffset = true; WMAT.polygonOffsetFactor = -1; WMAT.polygonOffsetUnits = -2;
  return WMAT;
}

function waterGeometry(chans) {
  const pos = [], col = [], flow = [], idx = [], c = new THREE.Color(), cd = new THREE.Color();
  const vert = (x, y, z, cr, a, b, s) => { pos.push(x, y, z); col.push(cr.r, cr.g, cr.b); flow.push(a, b, s); return pos.length / 3 - 1; };
  for (const C of chans) {
    const L = C.def.look, P = C.P, n = C.n, wc = new THREE.Color(L.water), dc = new THREE.Color(L.deep);
    const inPool = (i) => C.pools.some((Q) => Math.abs(C.s[i] - Q.s) < Q.r * 0.8);
    let prev = -1;
    for (let i = 0; i < n; i++) {
      let lv = C.bed[i] + C.water; if (L.slide) for (const F of C.falls) { const e = C.s[i] - F.s; if (e > -3 && e < L.slide) lv = Math.max(lv, e < 0 ? F.top + 0.3 * sm(-3, -1.6, e) : mix(F.top + 0.3, F.foot, (e / L.slide) ** 1.6)); }   // a low fall leans on its rock, clear of the ground's coarse cells
      const out = lv < 0.05, y = Math.max(out ? -0.7 : -9, lv);
      if ((out && prev < 0) || inPool(i)) { prev = -1; continue; }            // past the mouth, or under a pool's still water; the water runs on to just under the sea's level, so low tide shows no gap
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = P[b][0] - P[a][0], dz = P[b][1] - P[a][1], l = Math.hypot(dx, dz) || 1;
      const px = -dz / l, pz = dx / l, w = C.W[i] * 0.85;
      const drop = i < n - 1 ? (C.bed[i] - C.bed[i + 1]) / Math.max(0.2, C.s[i + 1] - C.s[i]) : 0, dropB = i > 0 ? (C.bed[i - 1] - C.bed[i]) / Math.max(0.2, C.s[i] - C.s[i - 1]) : 0;
      const sp = 1 + 5 * sm(0.15, 1.2, Math.max(drop, dropB)) + L.foam * sm(0.04, 0.12, drop);
      c.copy(wc).lerp(dc, 0.25);
      const l0 = vert(P[i][0] + px * w, y, P[i][1] + pz * w, c, C.s[i], -1, sp), r0 = vert(P[i][0] - px * w, y, P[i][1] - pz * w, c, C.s[i], 1, sp);
      if (prev >= 0) idx.push(prev, l0, prev + 1, prev + 1, l0, r0);
      prev = out ? -1 : l0;
    }
    for (const Q of C.pools) { // still water: a disc at the pool's level, dark in the middle
      const centre = vert(Q.x, Q.level, Q.z, cd.copy(dc), 0, 0, 0), K = 28, ring = [];
      for (let k = 0; k <= K; k++) { const a = (k / K) * TAU, r = Q.r * (1.04 + 0.05 * N(Math.cos(a) * 2 + Q.x * 0.01, Math.sin(a) * 2)); ring.push(vert(Q.x + Math.sin(a) * r, Q.level, Q.z + Math.cos(a) * r, c.copy(wc), 0, 0.8, 0)); }
      for (let k = 0; k < K; k++) idx.push(centre, ring[k], ring[k + 1]);
    }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((v, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx); g.computeBoundingSphere();
  return g;
}

/** islands/<kind>.js build: `yield* streamsBuild(K)` before finishIsland. */
export function* streamsBuild(K) {
  const chans = K.shape.streams; if (!chans || !chans.length) return;
  const S = SH, I = K.I, b = K.builder, H = K.H, rng = mulberry(I.seed * 7121 + 3);
  // 1. nothing scattered stands in the water or on the bed
  const _n = { d: 0, s: 0, i: 0 };
  const wet = (x, z, pad) => {
    for (const C of chans) {
      const q = C.near(x, z, _n); if (q.d < C.W[q.i] + pad && C.bed[q.i] + C.water > -0.2) return true;
      for (const Q of C.pools) if (Math.hypot(x - Q.x, z - Q.z) < Q.r + pad) return true;
    }
    return false;
  };
  for (const [, l] of K.sc.items) { let w = 0; for (let o = 0; o < l.length; o += 13) { if (!wet(l[o], l[o + 2], 0.8)) { if (w !== o) for (let k = 0; k < 13; k++) l[w + k] = l[o + k]; w += 13; } } l.length = w; }
  for (const [key, l] of [...K.sc.items]) if (!l.length) K.sc.items.delete(key);
  for (let i = K.obstacles.length - 1; i >= 0; i--) { const o = K.obstacles[i]; if (wet(o.x, o.z, 0.4)) K.obstacles.splice(i, 1); }
  yield 'stream-clear';
  // 2. the water
  const g = waterGeometry(chans);
  if (g) { const m = new THREE.Mesh(g, waterMaterial()); m.name = 'stream-water'; m.renderOrder = 2; m.receiveShadow = false; m.castShadow = false; K.group.add(m); K.disposers.push(() => g.dispose()); }
  yield 'stream-water';
  // 3. stones in the bed, boulders at the falls, ferns on the banks
  const ROCK = ['#4a4444', '#5a524e', '#3d3838', '#6a625c'].map((c) => S.C(c)), PALE = ['#8a8478', '#9b9486', '#77716a'].map((c) => S.C(c));
  for (const C of chans) {
    const L = C.def.look, dark = C.def.isle === 'volcano' && C.def.kind === 'fall';
    for (let k = 0; k < L.stones; k++) {
      const i = 1 + ((rng() * (C.n - 2)) | 0), y0 = C.bed[i] + C.water; if (y0 < 0.1) continue;
      const a = Math.max(0, i - 1), bb = Math.min(C.n - 1, i + 1), dx = C.P[bb][0] - C.P[a][0], dz = C.P[bb][1] - C.P[a][1], l = Math.hypot(dx, dz) || 1;
      if (K.pace.due()) { yield; K.pace.resume(); }
      const off = (rng() * 2 - 1) * C.W[i] * 1.1, x = C.P[i][0] - dz / l * off, z = C.P[i][1] + dx / l * off, s = 0.25 + rng() * (dark ? 0.9 : 0.45);
      K.sc.addOn(H, ['rockA', 'rockB', 'rockC'][(rng() * 3) | 0], x, z, { s, sy: 0.5 + rng() * 0.3, ry: rng() * TAU, c: (dark ? ROCK : PALE)[(rng() * 3) | 0] });
    }
    for (const F of C.falls) for (let k = 0; k < 7; k++) { // boulders fallen into the plunge pool's edge
      const a = rng() * TAU, d = 5 + rng() * 4, x = F.x + F.dx * 4 + Math.sin(a) * d, z = F.z + F.dz * 4 + Math.cos(a) * d, s = 0.8 + rng() * 1.2;
      K.sc.addOn(H, 'rockB', x, z, { s, sy: 0.7, ry: rng() * TAU, c: ROCK[(rng() * 4) | 0] }); K.obstacles.push({ x, z, r: s * 0.8 });
    }
    for (let k = 0, tries = 0; k < L.ferns && tries < L.ferns * 6; tries++) {
      if (K.pace.due()) { yield; K.pace.resume(); }
      const i = (rng() * C.n) | 0, side = rng() < 0.5 ? -1 : 1, a = Math.max(0, i - 1), bb = Math.min(C.n - 1, i + 1), dx = C.P[bb][0] - C.P[a][0], dz = C.P[bb][1] - C.P[a][1], l = Math.hypot(dx, dz) || 1;
      const off = side * (C.W[i] + 1.5 + rng() * 6), x = C.P[i][0] - dz / l * off, z = C.P[i][1] + dx / l * off, y = H(x, z);
      if (y < 1 || wet(x, z, 0.6) || S.slopeAt(H, x, z) > STREAM_TUNING.fernSlope) continue;
      let lo = y, hi = y; for (let a = 0; a < 6; a++) { const h = H(x + Math.sin(a * 1.047) * 0.8, z + Math.cos(a * 1.047) * 0.8); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      if (hi - lo > STREAM_TUNING.fernRange) continue;                                  // not on the steep bank of the cut
      if (K.sc.addOn(H, rng() < 0.75 ? 'fern' : 'shrubB', x, z, { s: 0.7 + rng() * 0.7, ry: rng() * TAU }) != null) k++;
    }
  }
  yield 'stream-dress';
  // 4. the footbridge (Shingle run): planks on two stringers, hand rail on one side, walkable
  for (const C of chans) {
    const B = C.def.bridge; if (!B) continue;
    const i = Math.min(C.n - 2, Math.round(B.at * (C.n - 1))), dx = C.P[i + 1][0] - C.P[i][0], dz = C.P[i + 1][1] - C.P[i][1], l = Math.hypot(dx, dz) || 1;
    const ax = -dz / l, az = dx / l, cx = C.P[i][0], cz = C.P[i][1], half = B.len / 2;
    const yA = H(cx + ax * half, cz + az * half), yB = H(cx - ax * half, cz - az * half), y = Math.max(yA, yB, C.bed[i] + C.water + 0.6) + 0.15;
    const ry = Math.atan2(ax, az), PL = S.C('#8c6a48'), PL2 = S.C('#76563a'), POST = S.C('#5e4230');
    for (let k = 0; k < 14; k++) { const u = -half + (k + 0.5) * (B.len / 14); S.box(b, cx + ax * u, y - 0.05, cz + az * u, 1.4, 0.07, B.len / 14 * 0.86, k % 2 ? PL : PL2, ry); }
    for (const sd of [-0.6, 0.6]) S.box(b, cx + dx / l * sd, y - 0.18, cz + dz / l * sd, 0.12, 0.16, B.len + 0.6, POST, ry);
    for (const e of [-1, 1]) { const px = cx + ax * e * (half + 0.2) + dx / l * 0.7, pz = cz + az * e * (half + 0.2) + dz / l * 0.7, gy = H(px, pz); S.cyl(b, px, gy - 0.3, pz, 0.07, y + 1.2 - gy, POST); K.obstacles.push({ x: px, z: pz, r: 0.12 }); }
    S.box(b, cx + dx / l * 0.7, y + 0.85, cz + dz / l * 0.7, 0.07, 0.07, B.len + 0.4, PL2, ry);
    for (let u = -half - 0.4; u <= half + 0.4; u += 0.6) { const x = cx + ax * u, z = cz + az * u; K.walk.push({ x0: x - 0.7, x1: x + 0.7, z0: z - 0.7, z1: z + 0.7, y }); }
    K.landmarks.push({ name: 'Shingle run footbridge', x: cx, y, z: cz });
  }
  yield 'stream-bridge';
  // 5. spray at the falls, landmarks for the map
  for (const C of chans) {
    for (const F of C.falls) {
      if (C.def.look.mist) {
        const fx = F.x + F.dx * 1.5, fz = F.z + F.dz * 1.5, p = S.plume(fx, F.foot + 0.2, fz, { count: 22, rise: 7, spread: 3.5, size: 4.5, life: 3.2, opacity: 0.4 });
        K.group.add(p.obj); K.updaters.push((dt, t) => p.update(dt, t)); K.disposers.push(() => p.dispose());
      }
    }
    let e = C.n - 1; for (let i = 1; i < C.n; i++) if (C.bed[i] + C.water < 0.1) { e = i; break; }   // where it runs out into the sea
    { const p = C.P[Math.max(0, e - 2)], q = C.P[e], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; K.disposers.push(touch.source({ x: q[0], z: q[1], dx: (q[0] - p[0]) / l, dz: (q[1] - p[1]) / l, w: C.W[e] })); }
    const Q = C.pools[0], F = C.falls[0], k = F ? F.i : Q ? Q.i : (C.n / 2) | 0;
    if (C.def.name) K.landmarks.push({ name: C.def.name, x: C.P[k][0], y: C.bed[k] + C.water, z: C.P[k][1] });
  }
  K.anchors.streams = streamSites().filter((s) => s.isle === I.id);
}

/**
 * Rock pools on an island's wave-cut platforms (islands/landform.js bench): islands/<kind>.js build, after the shore is
 * dressed. defs: [{ th (bearing of the platform, rad), n (how many pools) }]; skip(x, z) keeps them off docks and the like.
 * The pools are the shore's own tide pools (shore.js tidePool: they fill at low tide), sited on the level rock just above
 * the waterline, at least 6 m apart and clear of the pools the shore already has.
 */
export function* rockPools(K, defs, skip = null) {
  const S = SH, I = K.I, H = K.H, rng = mulberry(I.seed * 5309 + 11), pools = (K.anchors.tidePools ??= []);
  const pts = yield* S.coastPointsG(K.lines, H, 2.4, 6, K.pace), cols = ['#4e4a46', '#5d5852', '#3f3c3a', '#6a645c'].map((c) => S.C(c));
  for (const D of defs) {
    const cand = [];
    for (let p = 0; p < pts.length; p += 4) {
      const x = pts[p], z = pts[p + 1], nx = pts[p + 2], nz = pts[p + 3], th = Math.atan2(x - I.x, z - I.z);
      if (Math.abs(Math.atan2(Math.sin(th - D.th), Math.cos(th - D.th))) > 0.16) continue;
      for (const d of [2.5, 4, 6, 8]) { const px = x + nx * d, pz = z + nz * d, y = H(px, pz); if (y > 0.2 && y < 0.75) { cand.push([px, pz, rng()]); break; } }
    }
    cand.sort((a, b) => a[2] - b[2]);
    let made = 0;
    for (const [px, pz] of cand) {
      if (made >= D.n) break;
      if ((skip && skip(px, pz)) || pools.some((q) => Math.hypot(q.x - px, q.z - pz) < 6)) continue;
      const r = 0.9 + rng() * 0.9, site = S.flattestSite(H, px, pz, r);
      if (site.range > 0.35) continue;
      S.tidePool(K.sc, rng, site.x, site.y, site.z, r, cols, H); pools.push({ x: site.x, y: site.y, z: site.z, r: 1.2 }); made++;
      if (K.pace.due()) { yield; K.pace.resume(); }
    }
  }
  yield 'rock-pools';
}
