// Tidewright reef life: ambient, NON-catchable reef creatures and underwater atmosphere around the reef.
//   createReefLife({ scene, world, ocean, anchors, camera, profile?, features?, centre?, seed? })
//       -> { update(dt, t, playerPos, playerMode), anchors, stats, root, dispose() }   (home reef: profile 'home')
//   createReefSites({ scene, world, ocean, camera, budgetMs? })
//       -> { buildReefFor(zone) for zones.js, update(dt, t, focus) for standalone streaming, collide(p, r),
//            solidTop(x, z), sites(), measure(), stats }
//       Outer reefs (atoll outer reef, Lantern Cays): coral from reef.js buildReefFor plus a per-site life profile
//       (mantas, cleaners, garden eel fields, nurse sharks, parrotfish, spawning), built stepwise and disposed on unload.
// Nothing here is catchable and nothing touches sealife.js behaviour (it only reuses its mesh builder).
//
// Layout of this file:
//   1. small helpers (rng, matrix writer, geometry builder, material helper)
//   2. anchors: real ones from reef.js (ctx.anchors or world.reefAnchors) or a fallback built from world.js scenery
//   3. geometry for each creature
//   4. systems: swarms, clownfish, garden eels, morays, crabs, bottom critters, cleaner shrimp, puffers and boxfish,
//      octopus, turtles, stingrays, particles (bubbles, sand puffs, ink), plankton, light shafts
//   5. createReefLife()
// Conventions: y up, sea level y = 0, metres. Model space: nose toward +z.
// Performance: one InstancedMesh (one draw call) per creature kind, vertex animation in shaders, simulation only
// near the view, frustum tests per instance, no allocation per frame.
import { SEA as TIDE } from './sealevel.js';   // the tide: TIDE.y, the level of the sea now
import * as THREE from 'three';
import { SHARED, makeToonMaterial } from './shared.js';
import { SPECIES, buildSpeciesMesh, speciesById, weightOf } from './sealife.js';
import { ruleOf, handNetOnly } from './fight.js';
import { buildReefFor } from './reef.js';
import { frameBudget, REACH_K } from './lod.js';
import { zones as regionZones, life as regionLife, inShape } from './region.js';   // Phase 11 (2.5): the current region's zones (the atlas itself at home); Phase 12 (2.2): its life table
import { floorGrid, huntersNear, huntPush, HP3 } from './lifefloor.js';   // the kept sea floor, and the hunters the schools part round
import { morayGeometry, MORAY_KINDS, MORAY_GLSL, MORAY_JAW_Z, addMorayColours, setMorayColours } from './moray-look.js';   // the moray's body and colours

// ---------------------------------------------------------------------------------------------
// 0. Numbers: the reef's named schools (Phase 9, workstream F). One table, read by createSchools below.
// ---------------------------------------------------------------------------------------------
// The home reef is Caribbean (docs/SHOWCASE-REVIEW.md, Colin's decision). Its small fish are seven named species, every one
// in the field guide (species/), drawn together in ONE instanced mesh (one draw call): the body pattern of each kind is
// painted in the fragment shader from the fish's own body coordinates, so no extra meshes or textures.
//   id: field guide species id (a diver who looks at a school logs it as seen, like sharks.js and critters.js do)
//   len: body length in metres [min, max]; deep / slim: body height and width against the stock fish
//   mode: how the school lives (createSchools): cloud = a cloud close over the coral head (bluehead wrasse);
//     top = higher, near the top of the head, guarding it (sergeant majors); hang = a tight school hanging still beside
//     the head or under a ledge by day, out over the sand at night (grunts); hover = a loose group in mid-water that comes
//     to look at a slow diver (yellowtail snapper); rove = a herd that grazes from head to head (blue tang);
//     night = hidden by day, out over the reef at night (squirrelfish)
//   cols: [back, flank, belly, mark, fins, accent 1, accent 2, accent 3] (sRGB hex; see the shader for what each kind uses)
//   fork: depth of the tail fork (0 square .. 1 deep); eye: eye radius in body units; wig: tail beat amplitude x, freq x
//   kick: how close a diver comes before the fish move off (m, plus 0.55 per m/s of the diver's speed)
//   night: what the school does at night: 'shelter' (down into the coral), 'bury' (under the sand: gone), 'out' (over the
//     sand to feed), 'awake' (stays up), 'emerge' (only out at night)
export const REEF_FISH = {
  kinds: [
    { id: 'sergeantmajor', len: [0.12, 0.18], deep: 1.35, slim: 0.85, mode: 'top', night: 'shelter', kick: 1.1, fork: 0.35, eye: 0.034, wig: [1, 1],
      cols: ['#e8d23a', '#eef0e2', '#f6f7f2', '#15181c', '#d9d6b8', '#e8d23a', '#ffffff', '#ffffff'] },
    { id: 'blueheadwrasse', len: [0.08, 0.13], deep: 0.78, slim: 0.85, mode: 'cloud', night: 'bury', kick: 1.5, fork: 0, eye: 0.03, wig: [1.2, 1.25], male: 0.12,
      cols: ['#f2d22c', '#f6e470', '#f4f2e4', '#141618', '#f0d040', '#2a5ad8', '#bfe6f2', '#38b88a'] },
    { id: 'frenchgrunt', len: [0.18, 0.28], deep: 1.0, slim: 0.9, mode: 'hang', night: 'out', kick: 1.0, fork: 0.3, eye: 0.034, wig: [0.6, 0.7],
      cols: ['#7d9bbd', '#c4d4e2', '#eef2f2', '#f2cc2a', '#f0cc38', '#f2cc2a', '#ffffff', '#ffffff'] },
    { id: 'bluestripedgrunt', len: [0.22, 0.34], deep: 1.0, slim: 0.9, mode: 'hang', night: 'out', kick: 1.0, fork: 0.3, eye: 0.034, wig: [0.6, 0.7],
      cols: ['#d8b43a', '#e8c850', '#e2d8a8', '#2c4fa8', '#3c3a36', '#2c4fa8', '#ffffff', '#ffffff'] },
    { id: 'yellowtail', len: [0.28, 0.42], deep: 0.85, slim: 0.85, mode: 'hover', night: 'awake', kick: 1.2, fork: 0.65, eye: 0.033, wig: [0.8, 0.85],
      cols: ['#5f7fb4', '#c2d0e2', '#f2f4f6', '#f4cc1c', '#f6d21e', '#f2d23a', '#ffffff', '#ffffff'] },
    { id: 'atlanticbluetang', len: [0.16, 0.26], deep: 1.45, slim: 0.7, mode: 'rove', night: 'shelter', kick: 1.6, fork: 0.25, eye: 0.03, wig: [0.9, 0.9], juv: 0.12,
      cols: ['#2948b8', '#3a64d6', '#5a7ee0', '#1c2c7a', '#2640b0', '#f2d228', '#ffffff', '#ffffff'] },
    { id: 'squirrelfish', len: [0.18, 0.28], deep: 0.95, slim: 0.85, mode: 'night', night: 'emerge', kick: 1.4, fork: 0.45, eye: 0.052, wig: [0.8, 0.8],
      cols: ['#c82a26', '#e04a40', '#f2b4a8', '#f6d8cc', '#d83430', '#f2d84a', '#ffffff', '#ffffff'] },
  ],
  // How many fish on a coral head of radius r (m): [base, per metre of r]. Each head gets a wrasse cloud and sergeant
  // majors; every second head a grunt school (French grunts on even ones, mixed with a few bluestriped); every third head a
  // group of yellowtails; squirrelfish on every head (only seen at night). Blue tang herds rove the reef: `herds` of them.
  perHead: { cloud: [15, 6.5], top: [7, 2.5], hang: [18, 6], hover: [6, 1.5], night: [2, 1] },
  herds: 3, herdSize: [18, 26],
  hangMix: 0.3,          // share of bluestriped grunts in a French grunt school
  heads: 24, headGap: 6, // at most this many coral heads get schools, this far apart (m)
  far: 20,               // m: schools further than this from the camera (and not near the diver) are moved at 30 Hz
  sight: { r: 5, every: 90 },   // a diver within r m of a school (and looking at it) logs it seen, at most once per `every` s per species
  // A diver who comes within `near` m of a head's rock at more than `slow` m/s (or within `touch` m at any speed) sends the wrasse cloud
  // into the coral, one fish after another (`share` of them at most); when he hangs still they come back out over about `back` s.
  hide: { near: 3.4, touch: 0.7, slow: 0.45, share: 0.85, in: 1.0, back: 9 },
  // A cleaning station (the shrimps on the three biggest heads): every few seconds one fish of the head's school comes down, hangs
  // nose up over the shrimps and holds still for them. wait, stay: s; up: m over the head's top.
  clean: { stations: 3, wait: [6, 16], stay: [7, 12], up: 0.34 },
  near: { r: 6, max: 48 },   // m from the lens, and how many at most, that are drawn in their full shape
  rCap: 4,               // heads bigger than this (m) get no more fish (outer sites have heads up to 8 m)
  move: {
    rove: 0.45,          // m/s: a blue tang herd travelling between heads
    graze: [6, 15],      // s: how long a herd grazes one head
    leeGap: 2,           // m beyond the head's edge: a grunt school with no ledge hangs this far out on the lee side
    curious: { r: 10, slow: 1.0, keep: 3 },   // yellowtails come to look at a diver within r m moving under `slow` m/s, to `keep` m
    dash: { r: 3.5, slow: 1.5, time: 1.1, wait: [2.5, 5.5], pull: 14 },   // a sergeant major dashes at a slow diver within r m
  },
};

// ---------------------------------------------------------------------------------------------
// 1. Helpers
// ---------------------------------------------------------------------------------------------
const TAU = Math.PI * 2;
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapA = (a) => a - TAU * Math.round(a / TAU);
const lerpK = (rate, dt) => 1 - Math.exp(-rate * dt);
const turnTo = (a, target, maxStep) => { const d = wrapA(target - a); return a + clamp(d, -maxStep, maxStep); };
/** An animal (o.yaw, o.w its turn rate) turning toward target (null: no turn wanted) with an eased turn rate: at most wmax
 *  rad/s, the rate changing at most acc rad/s^2. turnTo's bang-bang rate jumped from 0 to full and back in one frame. */
function easeTurn(o, target, wmax, dt, acc = wmax * 4) {
  const want = target === null ? 0 : clamp(wrapA(target - o.yaw) * 3, -wmax, wmax);
  o.w += clamp(want - o.w, -acc * dt, acc * dt); o.yaw += o.w * dt;
}
/** Small reef fish moving to a target (T) the way fish do: the velocity eases (no step in speed at a new target), the
 *  fish turns toward where it is going with an eased turn rate (W, at most wmax rad/s), and it swims where it faces: the
 *  forward part of its velocity is used in full, the sideways part only as fin sculling (a third), so it never slides
 *  sideways or backwards at speed. k = i * 3; kv: how fast it closes the gap (1/s); vm: top speed (m/s); ka: velocity
 *  ease (1/s). Moves P, returns the speed it moved at. */
function finSteer(P, V, Y, W, i, T, kv, vm, ka, wmax, dt) {
  const k = i * 3;
  let vx = (T[k] - P[k]) * kv, vy = (T[k + 1] - P[k + 1]) * kv, vz = (T[k + 2] - P[k + 2]) * kv;
  const l = Math.hypot(vx, vy, vz); if (l > vm) { vx *= vm / l; vy *= vm / l; vz *= vm / l; }
  const e = lerpK(ka, dt); V[k] += (vx - V[k]) * e; V[k + 1] += (vy - V[k + 1]) * e; V[k + 2] += (vz - V[k + 2]) * e;
  const hs = Math.hypot(V[k], V[k + 2]);
  const want = hs > 0.04 ? clamp(wrapA(Math.atan2(V[k], V[k + 2]) - Y[i]) * 8, -wmax, wmax) : 0;
  W[i] += clamp(want - W[i], -wmax * 12 * dt, wmax * 12 * dt); Y[i] += W[i] * dt;
  const fx = Math.sin(Y[i]), fz = Math.cos(Y[i]), fw = V[k] * fx + V[k + 2] * fz, sd = V[k] * fz - V[k + 2] * fx;
  const f = Math.max(fw, 0), sc = sd * 0.33, mx = fx * f + fz * sc, mz = fz * f - fx * sc;
  P[k] += mx * dt; P[k + 1] += V[k + 1] * dt; P[k + 2] += mz * dt;
  return Math.hypot(mx, mz);
}

/** Writes a TRS matrix straight into an instance matrix array. Euler order YXZ: rx tilts the nose (negative = nose up). */
function writeTRS(a, o, x, y, z, yaw, rx, roll, sx, sy = sx, sz = sx) {
  const A = Math.cos(rx), B = Math.sin(rx), C = Math.cos(yaw), D = Math.sin(yaw), E = Math.cos(roll), F = Math.sin(roll);
  const ce = C * E, cf = C * F, de = D * E, df = D * F;
  a[o] = (ce + df * B) * sx; a[o + 1] = A * F * sx; a[o + 2] = (cf * B - de) * sx; a[o + 3] = 0;
  a[o + 4] = (de * B - cf) * sy; a[o + 5] = A * E * sy; a[o + 6] = (df + ce * B) * sy; a[o + 7] = 0;
  a[o + 8] = A * D * sz; a[o + 9] = -B * sz; a[o + 10] = A * C * sz; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}
function writeHidden(a, o) { for (let k = 0; k < 16; k++) a[o + k] = 0; a[o + 13] = -9999; a[o + 15] = 1; }

/** Merges three.js geometries into one with vertex colours and a free per-vertex vec4 `aP` (animation tags). */
class GeoBuilder {
  constructor() { this.pos = []; this.col = []; this.ap = []; this.idx = []; }
  add(geo, m, col, ap) {
    const P = geo.attributes.position, base = this.pos.length / 3, v = _gv, c = _gc;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); if (m) v.applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      const cc = typeof col === 'function' ? col(v, c) : col; this.col.push(cc.r, cc.g, cc.b);
      const a = typeof ap === 'function' ? ap(v) : ap || ZERO4; this.ap.push(a[0], a[1], a[2], a[3]);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
    else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
    geo.dispose();
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aP', new THREE.Float32BufferAttribute(this.ap, 4));
    g.setIndex(this.idx); g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}
const ZERO4 = [0, 0, 0, 0], _gv = new THREE.Vector3(), _gc = new THREE.Color();
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _sv = new THREE.Vector3(), _pv = new THREE.Vector3();
function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_pv.set(x, y, z), _q, _sv.set(sx, sy, sz));
}
const C = (h) => new THREE.Color(h);

/** Toon material with the shared underwater tint plus custom vertex/fragment snippets. uTime is available in both. */
function lifeMat(key, o = {}) {
  return makeToonMaterial({
    vertexColors: true, side: o.side ?? THREE.FrontSide, key: 'reef-' + key,
    onShader: (sh) => {
      if (o.uniforms) Object.assign(sh.uniforms, o.uniforms);
      sh.uniforms.uTime = SHARED.time;
      let vs = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime;\nattribute vec4 aP;\n${o.vdecl ?? ''}`);
      if (o.normal) vs = vs.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.normal}`);
      if (o.vert) vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vert}`);
      if (o.color) vs = vs.replace('#include <color_vertex>', `#include <color_vertex>\n${o.color}`);
      sh.vertexShader = vs;
      if (o.frag) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${o.fdecl ?? ''}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${o.frag}`);
    },
  });
}
function makeInstanced(geo, mat, n, name, { anim = 0, colors = false } = {}) {
  if (anim) { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * anim), anim); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aAnim', a); }
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < m.count; i++) writeHidden(m.instanceMatrix.array, i * 16);
  if (colors) { for (let i = 0; i < m.count; i++) m.setColorAt(i, _gc.setRGB(1, 1, 1)); }
  m.frustumCulled = false;   // instances move far from the geometry bounds; culling is done per instance here
  m.castShadow = false; m.receiveShadow = true; m.name = 'reeflife-' + name; m.renderOrder = 0;
  return m;
}
const NOISE_GLSL = /* glsl */`
float rlHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float rlSpots(vec3 p, float cell, float r) {
  vec3 c = floor(p / cell); vec3 f = p / cell - c - 0.5;
  vec3 o = vec3(rlHash(c), rlHash(c + 17.0), rlHash(c + 31.0)) - 0.5;
  return 1.0 - smoothstep(r * 0.75, r, length(f - o * 0.45));
}`;

// ---------------------------------------------------------------------------------------------
// 2. Anchors
// ---------------------------------------------------------------------------------------------
/** Up to n items of list (already sorted by preference), at least `gap` metres apart. */
function spread(list, n, gap) {
  const out = [];
  for (const p of list) { if (out.length >= n) break; let ok = true; for (const q of out) if ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 < gap * gap) { ok = false; break; } if (ok) out.push(p); }
  return out;
}
function validAnchors(a) { return a && Array.isArray(a.heads) && a.heads.length > 0; }
function normaliseAnchors(a, world, centre = null) {
  const out = { heads: [], holes: [], anemones: [], sand: [], ledges: [], caves: [], source: a.source ?? 'reef.js' };
  const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
  const gy = (x, z) => world.groundAt(x, z);
  for (const h of a.heads ?? []) out.heads.push({ x: num(h.x), y: num(h.y, gy(h.x, h.z) + 1), z: num(h.z), r: clamp(num(h.r, 2), 0.8, 8) });
  for (const h of a.holes ?? []) { const l = Math.hypot(num(h.nx), num(h.ny), num(h.nz, 1)) || 1; out.holes.push({ x: num(h.x), y: num(h.y, gy(h.x, h.z)), z: num(h.z), nx: num(h.nx) / l, ny: num(h.ny) / l, nz: num(h.nz, 1) / l }); }
  for (const h of a.anemones ?? []) out.anemones.push({ x: num(h.x), y: num(h.y, gy(h.x, h.z)), z: num(h.z), r: clamp(num(h.r, 0.4), 0.2, 1.5) });
  for (const h of a.sand ?? []) out.sand.push({ x: num(h.x), z: num(h.z), r: clamp(num(h.r, 3), 1, 10) });
  for (const h of a.ledges ?? []) out.ledges.push({ x: num(h.x), y: num(h.y, gy(h.x, h.z)), z: num(h.z), r: clamp(num(h.r, 1.5), 0.5, 6) });
  for (const h of a.caves ?? []) out.caves.push({ x: num(h.x), y: num(h.y, gy(h.x, h.z)), z: num(h.z), r: clamp(num(h.r, 1.5), 0.5, 6) });
  // Prefer anchors near the middle of the reef (where the dive starts), spread apart.
  const R = centre ?? world.reef ?? { x: out.heads[0]?.x ?? 0, z: out.heads[0]?.z ?? 0 };
  const near = (a, b) => Math.hypot(a.x - R.x, a.z - R.z) - Math.hypot(b.x - R.x, b.z - R.z);
  for (const k of ['heads', 'holes', 'anemones', 'sand', 'ledges', 'caves']) out[k].sort(near);
  // Fill gaps so every system has somewhere to live.
  if (!out.caves.length) for (const h of out.holes.slice(0, 3)) out.caves.push({ x: h.x, y: h.y, z: h.z, r: 1 });
  if (!out.ledges.length) for (const h of out.heads.slice(0, 6)) out.ledges.push({ x: h.x + h.r, y: gy(h.x + h.r, h.z), z: h.z, r: 1.2 });
  if (!out.holes.length) for (const h of out.heads.slice(0, 5)) { const x = h.x + h.r * 0.7, z = h.z; out.holes.push({ x, y: gy(x, z) + 0.2, z, nx: 1, ny: 0.1, nz: 0 }); }
  if (!out.sand.length) for (const h of out.heads.slice(0, 3)) out.sand.push({ x: h.x + h.r + 4, z: h.z, r: 3 });
  return out;
}

/**
 * Fallback anchors from the current world.js scenery: coral instances clustered into heads, anemone instances,
 * big rocks for holes and caves, steep spots for ledges, open flat spots for sand patches.
 */
function fallbackAnchors(scene, world, centre = null) {
  // world.reef reads null away from home (regiongate.js), so a region's own centre stands in; the Key's numbers only at home
  const R = world.reef ?? (centre ? { x: centre.x, z: centre.z, rx: 58, rz: 44 } : { x: 60, z: -84, rx: 58, rz: 44 });
  const inReef = (x, z, k) => ((x - R.x) / (R.rx * k)) ** 2 + ((z - R.z) / (R.rz * k)) ** 2 < 1;
  const coral = [], anem = [], rocks = [], grass = [];
  const root = scene.getObjectByName('world') ?? scene, m = new THREE.Matrix4(), col = new THREE.Color();
  root.traverse((o) => {
    if (!o.isInstancedMesh || typeof o.material?.customProgramCacheKey !== 'function') return;
    const key = o.material.customProgramCacheKey(), isAn = key.includes('anem'), solid = key.includes('tw-solid-'), weed = key.includes('grass') || key.includes('kelp');
    if (weed) {   // seagrass and kelp: not sand for garden eels or rays
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const e = m.elements; if (inReef(e[12], e[14], 1.6)) grass.push({ x: e[12], z: e[14], s: 0.8 }); }
      return;
    }
    if (!isAn && !solid) return;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m); const e = m.elements, x = e[12], y = e[13], z = e[14], s = Math.hypot(e[0], e[1], e[2]);
      if (!inReef(x, z, 1.4) || y > -1.2 || s <= 0) continue;
      if (isAn) { anem.push({ x, y, z, s }); continue; }
      if (!o.instanceColor) continue;
      o.getColorAt(i, col); const sat = Math.max(col.r, col.g, col.b) - Math.min(col.r, col.g, col.b);
      if (sat < 0.13) { if (s > 0.6) rocks.push({ x, y, z, s, mesh: o, id: i }); } else if (s > 0.55) coral.push({ x, y, z, s });
    }
  });
  const g = (x, z) => world.groundAt(x, z), dc = (p) => Math.hypot(p.x - R.x, (p.z - R.z) * 1.2);
  const spaced = (list, p, d) => { for (const q of list) if ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 < d * d) return false; return true; };
  const slope = (x, z) => Math.hypot(g(x + 1, z) - g(x - 1, z), g(x, z + 1) - g(x, z - 1)) / 2;

  // Heads: grid density of coral, then the densest well-spaced cells, refined to the local centroid.
  const cell = 5, cells = new Map();
  for (const c of coral) { const k = Math.floor(c.x / cell) + ',' + Math.floor(c.z / cell); (cells.get(k) ?? cells.set(k, []).get(k)).push(c); }
  const cand = [];
  for (const list of cells.values()) {
    if (list.length < 4) continue;
    let sx = 0, sz = 0, w = 0; for (const c of list) { sx += c.x * c.s; sz += c.z * c.s; w += c.s; }
    const cx = sx / w, cz = sz / w; let top = -99, sp = 0, n = 0;
    for (const c of coral) { const d2 = (c.x - cx) ** 2 + (c.z - cz) ** 2; if (d2 < 16) { top = Math.max(top, c.y + c.s * 0.75); sp += d2; n++; } }
    cand.push({ x: cx, z: cz, y: Math.min(-0.8, Math.max(top, g(cx, cz) + 0.6)), r: clamp(Math.sqrt(sp / Math.max(1, n)) * 1.1, 1.4, 3.6), score: n - dc({ x: cx, z: cz }) * 0.08 });
  }
  cand.sort((a, b) => b.score - a.score);
  const heads = [];
  for (const c of cand) { if (heads.length >= 16) break; if (spaced(heads, c, 8.5)) heads.push({ x: c.x, y: c.y, z: c.z, r: c.r }); }

  anem.sort((a, b) => dc(a) - dc(b));
  const anemones = [];
  for (const a of anem) { if (anemones.length >= 12) break; if (spaced(anemones, a, 3.2)) anemones.push({ x: a.x, y: a.y, z: a.z, r: clamp(a.s * 0.42, 0.25, 0.7) }); }

  const rng = mulberry(4242);
  rocks.sort((a, b) => dc(a) - dc(b));
  // Find the real rock surface with a ray (the blobs are irregular), so a moray's body hides inside the rock.
  const ray = new THREE.Raycaster(), hits = [], o3 = new THREE.Vector3(), d3 = new THREE.Vector3();
  const surface = (r, a, y) => {
    const nx = Math.sin(a), nz = Math.cos(a);
    o3.set(r.x + nx * r.s * 3, y, r.z + nz * r.s * 3); d3.set(-nx, 0, -nz); ray.set(o3, d3); ray.far = r.s * 3.2;
    hits.length = 0; r.mesh.raycast(ray, hits);
    let best = null; for (const h of hits) if (h.instanceId === r.id && (!best || h.distance < best.distance)) best = h;
    return best ? { x: best.point.x, z: best.point.z, nx, nz } : null;
  };
  const holes = [], caves = [];
  for (const r of rocks) {
    const d = -g(r.x, r.z);
    if (d < 2 || d > 16) continue;
    if (r.s > 1.5 && caves.length < 4 && spaced(caves, r, 10)) {   // the mouth of an overhang: at the foot of a big rock
      const sf = surface(r, rng() * TAU, g(r.x, r.z) + 0.3);
      if (sf) caves.push({ x: sf.x + sf.nx * 0.35, y: g(sf.x + sf.nx * 0.35, sf.z + sf.nz * 0.35), z: sf.z + sf.nz * 0.35, r: r.s * 0.6 });
    }
    if (r.s > 0.95 && holes.length < 10 && spaced(holes, r, 6)) {
      const a = rng() * TAU, y = g(r.x + Math.sin(a) * r.s, r.z + Math.cos(a) * r.s) + 0.25 + r.s * 0.12, sf = surface(r, a, y);
      if (sf) holes.push({ x: sf.x - sf.nx * 0.08, y, z: sf.z - sf.nz * 0.08, nx: sf.nx, ny: 0.12, nz: sf.nz });
    }
  }
  const obstacles = coral.concat(rocks, grass);
  const ledges = [], sand = [];
  for (let x = R.x - R.rx * 1.3; x < R.x + R.rx * 1.3; x += 2.5) for (let z = R.z - R.rz * 1.3; z < R.z + R.rz * 1.3; z += 2.5) {
    if (!inReef(x, z, 1.3)) continue;
    const h = g(x, z), d = -h; if (d < 2.2 || d > 13) continue;
    const sl = slope(x, z);
    if (sl > 0.32 && ledges.length < 10 && spaced(ledges, { x, z }, 8)) ledges.push({ x, y: h, z, r: 1.4 });
    if (sl < 0.12) {
      let clear = 9; for (const o of obstacles) { const dd = Math.hypot(o.x - x, o.z - z) - o.s * 0.9; if (dd < clear) clear = dd; }
      if (clear > 3) sand.push({ x, z, r: Math.min(clear - 0.6, 5.5), score: clear - dc({ x, z }) * 0.04 });
    }
  }
  sand.sort((a, b) => b.score - a.score);
  const sandSel = [];
  for (const s of sand) { if (sandSel.length >= 7) break; if (spaced(sandSel, s, 11)) sandSel.push({ x: s.x, z: s.z, r: s.r }); }
  return { heads, holes, anemones, sand: sandSel, ledges, caves, source: 'fallback (world.js scenery)' };
}

// ---------------------------------------------------------------------------------------------
// 3. Geometry
// ---------------------------------------------------------------------------------------------
function tinyFishGeo() {   // unit length, nose +z; aP.x = tail weight
  const b = new GeoBuilder(), w = C('#ffffff');
  const tail = (v) => [clamp((0.05 - v.z) / 0.55, 0, 1), 0, 0, 0];
  b.add(new THREE.SphereGeometry(1, 6, 4), M(0, 0, 0.08, 0, 0, 0, 0.12, 0.2, 0.36), (v, c) => c.setScalar(0.62 + clamp(-v.y * 2.2 + 0.25, 0, 0.45)), tail);
  b.add(new THREE.ConeGeometry(0.17, 0.3, 4), M(0, 0, -0.37, -Math.PI / 2, 0, 0, 0.12, 1, 1), C('#dcdcdc'), tail);
  b.add(new THREE.SphereGeometry(0.035, 3, 2), M(0.07, 0.05, 0.3), C('#101014'), ZERO4);
  b.add(new THREE.SphereGeometry(0.035, 3, 2), M(-0.07, 0.05, 0.3), C('#101014'), ZERO4);
  void w; return b.build();
}
function reefFishGeo() {   // the named schools' fish: unit length, nose +z. aP.x = tail weight, aP.w = part (0 body, 1 tail, 2 dorsal fin)
  const b = new GeoBuilder();
  const tail = (w) => (v) => [clamp((0.05 - v.z) / 0.55, 0, 1), 0, 0, w];
  // body: the pattern is painted from these coordinates in the shader (z -0.28 tail root .. 0.44 snout, y +-0.2)
  b.add(new THREE.SphereGeometry(1, 6, 4), M(0, 0, 0.08, 0, 0, 0, 0.12, 0.2, 0.36), (v, c) => c.setScalar(0.66 + clamp(-v.y * 2.0 + 0.25, 0, 0.4)), tail(0));
  // tail: a flat fan, wide end at the back (z -0.52); the fork is cut in the shader
  b.add(new THREE.ConeGeometry(0.17, 0.32, 4, 1, true), M(0, 0, -0.36, Math.PI / 2, 0, 0, 0.14, 1, 1), C('#dcdcdc'), tail(1));
  // dorsal fin: a low thin keel along the back
  b.add(new THREE.ConeGeometry(0.16, 0.12, 3, 1, true), M(0, 0.2, 0.06, 0, 0, 0, 0.12, 1, 1.4), C('#d0d0d0'), tail(2));
  return b.build();
}
/** The same fish as a diver sees it an arm's length away: a true profile (snout, brow, narrow tail root), round section, two breast fins, a belly fin. The pattern is painted from
 *  the same coordinates, so a fish does not change when it takes this shape. */
function reefFishNearGeo() {
  const b = new GeoBuilder(), RN = 9, SG = 10, pos = [], idx = [], tail = (w) => (v) => [clamp((0.05 - v.z) / 0.55, 0, 1), 0, 0, w];
  // [z, top, bottom, half width]
  const Q = [[-0.31, 0.045, -0.04, 0.018], [-0.22, 0.066, -0.06, 0.034], [-0.1, 0.132, -0.128, 0.068], [0.03, 0.188, -0.186, 0.1], [0.15, 0.194, -0.182, 0.112], [0.26, 0.162, -0.148, 0.102], [0.35, 0.106, -0.096, 0.074], [0.41, 0.05, -0.052, 0.042], [0.44, 0.008, -0.022, 0.014]];
  for (const [z, t, u, w] of Q) for (let j = 0; j < SG; j++) { const a = j / SG * TAU, s = Math.sin(a), c = Math.cos(a); pos.push(Math.sign(s) * Math.pow(Math.abs(s), 0.85) * w, (t + u) / 2 + c * (t - u) / 2, z); }
  for (let i = 0; i < RN - 1; i++) for (let j = 0; j < SG; j++) { const p = i * SG + j, q = i * SG + (j + 1) % SG; idx.push(p, p + SG, q, q, p + SG, q + SG); }
  for (let j = 1; j < SG - 1; j++) idx.push((RN - 1) * SG, (RN - 1) * SG + j, (RN - 1) * SG + j + 1);   // the lips
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  b.add(g, null, (v, c) => c.setScalar(0.66 + clamp(-v.y * 2.0 + 0.25, 0, 0.4)), tail(0));
  // a fin: a thin plate seen from both sides, pts in its own plane
  const fin = (P3, w, tone, off = 0) => { const n = P3.length, p = [], ix = []; for (const s of [off, -off]) for (const [x, y, z] of P3) p.push(x + s, y, z); for (let k = 1; k < n - 1; k++) { ix.push(0, k, k + 1); ix.push(n, n + k + 1, n + k); } const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); f.setIndex(ix); b.add(f, null, C(tone), tail(w)); };
  fin([[0, 0.02, -0.27], [0, 0.075, -0.36], [0, 0.165, -0.51], [0, 0.17, -0.52], [0, 0.0, -0.52], [0, -0.17, -0.52], [0, -0.165, -0.51], [0, -0.075, -0.36], [0, -0.02, -0.27]], 1, '#dcdcdc', 0.004);
  fin([[0, 0.17, 0.2], [0, 0.262, 0.12], [0, 0.25, 0.0], [0, 0.232, -0.12], [0, 0.16, -0.21], [0, 0.07, -0.2], [0, 0.1, 0.0]].reverse(), 2, '#d0d0d0', 0.004);   // back
  fin([[0, -0.1, 0.02], [0, -0.215, -0.05], [0, -0.2, -0.14], [0, -0.13, -0.21], [0, -0.05, -0.2]], 2, '#d0d0d0', 0.004);    // belly
  for (const s of [1, -1]) fin([[s * 0.1, -0.03, 0.17], [s * 0.135, 0.03, 0.08], [s * 0.17, -0.01, 0.02], [s * 0.165, -0.07, 0.03], [s * 0.115, -0.085, 0.13]], 2, '#e6e6e6', 0.003);
  return b.build();
}
function gardenEelGeo() {   // tube along +y 0..1 (instance scale = height), head at the top facing +z
  const b = new GeoBuilder(), body = C('#f3efe4');
  b.add(new THREE.CylinderGeometry(0.06, 0.05, 1, 6, 10, true).translate(0, 0.5, 0), null, body, (v) => [v.y, 0, 0, 0]);
  b.add(new THREE.SphereGeometry(0.068, 6, 4), M(0, 1.0, 0.015, 0, 0, 0, 1, 1.1, 1.25), body, (v) => [v.y, 0, 0, 0]);
  for (const s of [1, -1]) b.add(new THREE.SphereGeometry(0.022, 4, 3), M(s * 0.045, 1.03, 0.06), C('#111111'), (v) => [v.y, 0, 0, 1]);
  return b.build();
}
// The moray's body (moray-look.js, shared with critters.js): along z, snout tip at z = 0, body back to z = -1.6.
const MORAY_LEN = 1.6, MORAY_HINGE = (MORAY_JAW_Z * MORAY_LEN).toFixed(3);
function crabGeo() {   // faces +z, walks along local x. aP = (leg flag, gait offset, side, claw flag)
  const b = new GeoBuilder(), shell = C('#ffffff'), leg = C('#e6e0dc');
  b.add(new THREE.SphereGeometry(0.12, 9, 5, 0, TAU, 0, Math.PI * 0.55), M(0, 0.07, 0, 0, 0, 0, 1.25, 0.6, 0.95), shell, ZERO4);
  b.add(new THREE.CylinderGeometry(0.13, 0.12, 0.03, 9), M(0, 0.07, 0, 0, 0, 0, 1.15, 1, 0.85), C('#f4ece6'), ZERO4);
  for (const side of [1, -1]) {
    for (let k = 0; k < 4; k++) {
      const z0 = 0.05 - k * 0.045, gait = (k % 2) * Math.PI + (side > 0 ? 0 : Math.PI);
      const up = new THREE.CylinderGeometry(0.012, 0.014, 0.13, 4);
      b.add(up, M(side * 0.17, 0.1, z0, 0, 0, side * -1.05), leg, [1, gait, side, 0]);
      const dn = new THREE.CylinderGeometry(0.006, 0.011, 0.13, 4);
      b.add(dn, M(side * 0.26, 0.06, z0 - 0.01, 0, 0, side * 0.35), leg, [1, gait, side, 0]);
    }
    b.add(new THREE.CylinderGeometry(0.014, 0.016, 0.12, 4), M(side * 0.1, 0.08, 0.14, 1.0, 0, side * -0.6), leg, [0, 0, side, 1]);
    b.add(new THREE.SphereGeometry(0.045, 6, 4), M(side * 0.15, 0.1, 0.2, 0, 0, 0, 0.8, 0.65, 1.3), shell, [0, 0, side, 1]);
    b.add(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 3), M(side * 0.035, 0.12, 0.1), leg, ZERO4);
    b.add(new THREE.SphereGeometry(0.014, 4, 3), M(side * 0.035, 0.15, 0.1), C('#111111'), ZERO4);
  }
  return b.build();
}
function starfishGeo() {   // aP.x = distance from the centre (arm curl)
  const b = new GeoBuilder(), w = C('#ffffff'), tip = C('#e9e2da');
  const ap = (v) => [Math.hypot(v.x, v.z), 0, 0, 0];
  b.add(new THREE.SphereGeometry(0.07, 8, 4, 0, TAU, 0, Math.PI / 2), M(0, 0, 0, 0, 0, 0, 1, 0.45, 1), w, ap);
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * TAU;
    const cone = new THREE.ConeGeometry(0.05, 0.26, 5, 1, true).rotateZ(-Math.PI / 2).translate(0.13, 0, 0).scale(1, 0.5, 1).rotateY(a);
    b.add(cone, M(0, 0.015, 0), (v, c) => c.copy(w).lerp(tip, clamp(Math.hypot(v.x, v.z) / 0.26, 0, 1)), ap);
  }
  return b.build();
}
function urchinGeo() {   // aP.x = spine weight
  const b = new GeoBuilder(), rng = mulberry(9);
  b.add(new THREE.SphereGeometry(0.085, 8, 6), M(0, 0.06, 0, 0, 0, 0, 1, 0.8, 1), C('#ffffff'), ZERO4);
  for (let k = 0; k < 34; k++) {
    const u = rng() * 0.95, th = rng() * TAU, y = 0.15 + u * 0.85, r = Math.sqrt(1 - y * y), d = _gv.set(Math.cos(th) * r, y, Math.sin(th) * r);
    const len = 0.2 + rng() * 0.12, q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(d.x * 0.07, 0.06 + d.y * 0.06, d.z * 0.07), q, new THREE.Vector3(1, 1, 1));
    b.add(new THREE.ConeGeometry(0.008, len, 3).translate(0, len / 2, 0), m, C('#dddddd'), (v) => [clamp(Math.hypot(v.x, v.y - 0.06, v.z) / 0.3, 0, 1), k, 0, 0]);
  }
  return b.build();
}
function cucumberGeo() {   // along z, aP.x = z (peristalsis)
  const b = new GeoBuilder(), rng = mulberry(5);
  const cap = new THREE.CapsuleGeometry(0.075, 0.42, 4, 8).rotateX(Math.PI / 2);
  const P = cap.attributes.position;
  for (let i = 0; i < P.count; i++) { const k = 1 + (rng() - 0.5) * 0.18; P.setXYZ(i, P.getX(i) * k, P.getY(i) * k * 0.8, P.getZ(i)); }
  b.add(cap, M(0, 0.055, 0), C('#ffffff'), (v) => [v.z, 0, 0, 0]);
  for (let k = 0; k < 14; k++) { const z = -0.24 + rng() * 0.48, a = (rng() - 0.5) * 2.2; b.add(new THREE.ConeGeometry(0.014, 0.04, 4), M(Math.sin(a) * 0.07, 0.055 + Math.cos(a) * 0.055, z, 0, 0, -a), C('#f4ead8'), [z, 0, 0, 0]); }
  return b.build();
}
function nudibranchGeo() {   // along z. aP.x = frill flag, aP.y = second-colour mask, aP.z = angle around body
  const b = new GeoBuilder();
  b.add(new THREE.CapsuleGeometry(0.035, 0.13, 3, 8).rotateX(Math.PI / 2), M(0, 0.04, 0, 0, 0, 0, 1, 0.75, 1), C('#ffffff'), ZERO4);
  const skirt = new THREE.CylinderGeometry(0.052, 0.052, 0.012, 16, 1, false);
  b.add(skirt, M(0, 0.022, 0, 0, 0, 0, 1, 1, 2.0), C('#ffffff'), (v) => [Math.hypot(v.x, v.z / 2) > 0.045 ? 1 : 0, 1, Math.atan2(v.x, v.z), 0]);
  for (const s of [1, -1]) b.add(new THREE.ConeGeometry(0.01, 0.05, 4), M(s * 0.016, 0.085, 0.07, 0.3, 0, 0), C('#ffffff'), [0, 1, 0, 0]);
  for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; b.add(new THREE.ConeGeometry(0.007, 0.045, 3), M(Math.sin(a) * 0.016, 0.075, -0.07 + Math.cos(a) * 0.012, Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5), C('#ffffff'), [0, 1, 0, 0]); }
  return b.build();
}
function shrimpGeo() {   // along z; aP.x = antenna weight
  const b = new GeoBuilder(), red = C('#ff3d2a'), white = C('#fff8ee');
  for (let k = 0; k < 6; k++) {
    const t = k / 5, z = 0.05 - t * 0.12, y = 0.03 + Math.sin(t * 2.6) * 0.022, r = 0.024 * (1 - t * 0.55);
    b.add(new THREE.SphereGeometry(r, 6, 4), M(0, y, z, 0, 0, 0, 1, 1, 1.3), (v, c) => c.copy(Math.abs(v.x) < r * 0.28 && v.y > y + r * 0.3 ? white : red), ZERO4);
  }
  b.add(new THREE.ConeGeometry(0.02, 0.04, 4), M(0, 0.04, -0.09, Math.PI / 2, 0, 0, 1.5, 1, 0.5), white, ZERO4);   // tail fan
  for (const s of [1, -1]) {
    b.add(new THREE.CylinderGeometry(0.0025, 0.0025, 0.2, 3).translate(0, 0.1, 0), M(s * 0.008, 0.035, 0.065, 1.15, s * 0.35, 0), white, (v) => [clamp((v.z - 0.06) / 0.18, 0, 1), s, 0, 0]);
    for (let k = 0; k < 3; k++) b.add(new THREE.CylinderGeometry(0.003, 0.003, 0.05, 3), M(s * 0.02, 0.015, 0.03 - k * 0.025, 0, 0, s * 0.6), white, ZERO4);
    b.add(new THREE.SphereGeometry(0.006, 4, 3), M(s * 0.016, 0.05, 0.06), C('#0a0a0a'), ZERO4);
  }
  return b.build();
}
function octopusGeo() {
  // Body parts use real positions; arms are generated in the vertex shader from aArm = (arm, s, angle, radius).
  const pos = [], col = [], arm = [], idx = [];
  const pushGeo = (geo, m, c, tag) => {
    const P = geo.attributes.position, base = pos.length / 3;
    for (let i = 0; i < P.count; i++) { _gv.fromBufferAttribute(P, i).applyMatrix4(m); pos.push(_gv.x, _gv.y, _gv.z); col.push(c.r, c.g, c.b); arm.push(-1, tag, c.r > 0.99 && c.g > 0.99 ? 1 : 0, 0); }
    for (let i = 0; i < geo.index.count; i++) idx.push(base + geo.index.getX(i));
  };
  const w = C('#ffffff');
  pushGeo(new THREE.SphereGeometry(1, 10, 8), M(0, 0.1, 0.02, 0, 0, 0, 0.09, 0.08, 0.09), w, 0);
  pushGeo(new THREE.SphereGeometry(1, 10, 8), M(0, 0.17, -0.12, -0.5, 0, 0, 0.1, 0.095, 0.16), w, 1);
  for (const s of [1, -1]) {
    pushGeo(new THREE.SphereGeometry(0.026, 6, 4), M(s * 0.066, 0.15, 0.07), C('#f6e7a0'), 0);
    pushGeo(new THREE.SphereGeometry(0.014, 4, 3), M(s * 0.087, 0.155, 0.078, 0, 0, 0, 0.6, 0.35, 1), C('#111111'), 0);
  }
  const SEG = 12, SIDES = 6;
  for (let a = 0; a < 8; a++) {
    const base = pos.length / 3;
    for (let j = 0; j <= SEG; j++) {
      const s = j / SEG, r = 0.036 * Math.pow(1 - s, 0.8) + 0.004;
      for (let k = 0; k < SIDES; k++) { pos.push(0, 0.05, 0); col.push(1, 1, 1); arm.push(a, s, k / SIDES * TAU, r); }
    }
    for (let j = 0; j < SEG; j++) for (let k = 0; k < SIDES; k++) {
      const k2 = (k + 1) % SIDES, i0 = base + j * SIDES + k, i1 = base + j * SIDES + k2, i2 = base + (j + 1) * SIDES + k2, i3 = base + (j + 1) * SIDES + k;
      idx.push(i0, i2, i1, i0, i3, i2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aArm', new THREE.Float32BufferAttribute(arm, 4));
  g.setIndex(idx); g.computeVertexNormals();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.1, 0), 1.2);
  return g;
}

// Extra species from the species data (behaviour 'reef-life': visual only; not in SPECIES and never catchable).
const SP_STINGRAY = speciesById('reef-stingray');   // species/*.js (agent A)
const SP_PUFFER = speciesById('reef-puffer');   // species/*.js (agent A)
const SP_BOXFISH = speciesById('reef-boxfish');   // species/*.js (agent A)

// ---------------------------------------------------------------------------------------------
// 4. Systems
// ---------------------------------------------------------------------------------------------
// Frame context shared by all systems (filled once per frame, never reallocated).
function makeFrame() {
  return {
    dt: 0, t: 0, night: 0, dive: 0,
    dx: 0, dy: -999, dz: 0, din: false, dvx: 0, dvy: 0, dvz: 0, dsp: 0, dground: 0,
    cx: 0, cy: 0, cz: 0, fx: 0, fy: 0, fz: 0, camDist: 30, boost: 1, close: true, curYaw: 0.6,
    planes: null,
  };
}
const R_NEAR = 34;   // m from the view focus: full simulation of small creatures
const R_FAR = 95;    // m: big or swarming creatures still drawn (seen from the boat)

/** Distance from the diver (3D), or a big number if the diver is not in the water. */
function diverDist(F, x, y, z) { if (!F.din) return 1e3; const dx = x - F.dx, dy = y - F.dy, dz = z - F.dz; return Math.sqrt(dx * dx + dy * dy + dz * dz); }
function nearFocus(F, x, z, r) { const dx = x - F.fx, dz = z - F.fz; return dx * dx + dz * dz < r * r; }
function inView(F, x, y, z, r) {
  const P = F.planes;
  for (let i = 0; i < 6; i++) { const p = P[i]; if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < -r) return false; }
  return true;
}

// ---- the named schools: bluehead wrasse, sergeant majors, grunts, yellowtail, blue tang, squirrelfish ----------------
// (Phase 9: these replace the generic "tiny fish" clouds. REEF_FISH at the top of the file has every number.)
// The same seven parts played by fish of the far coral chain (species/farcoral.js and the shared Indo-Pacific ones), in the same order:
// over the head, the cloud on it, the still school and those mixed in, the hoverers, the roving herd, the night shift.
const INDO_KINDS = [
  { id: 'greenchromis', len: [0.07, 0.11], deep: 1.2, slim: 0.8, mode: 'top', night: 'shelter', kick: 1.1, fork: 0.6, eye: 0.036, wig: [1, 1],
    cols: ['#2fb89a', '#72dcc0', '#d8f8ee', '#46c8e0', '#5ad2b0', '#8ff0e0', '#ffffff', '#ffffff'] },
  { id: 'lyretailanthias', len: [0.08, 0.13], deep: 0.95, slim: 0.8, mode: 'cloud', night: 'bury', kick: 1.5, fork: 0.7, eye: 0.036, wig: [1.1, 1.1], male: 0.1,
    cols: ['#f08a2a', '#f6a23a', '#f8cfa0', '#e86a70', '#f6b04a', '#b43a9a', '#d868b8', '#f0b0c0'] },
  { id: 'bluestripesnapper', len: [0.2, 0.32], deep: 0.98, slim: 0.9, mode: 'hang', night: 'out', kick: 1.0, fork: 0.25, eye: 0.034, wig: [0.6, 0.7],
    cols: ['#f2d02a', '#f6dc3a', '#fbf0c0', '#3a7ae0', '#f6d440', '#ffffff', '#ffffff', '#ffffff'] },
  { id: 'pennantbanner', len: [0.14, 0.2], deep: 1.5, slim: 0.6, mode: 'hang', night: 'out', kick: 1.0, fork: 0.15, eye: 0.034, wig: [0.6, 0.6],
    cols: ['#f6f4ea', '#f8f6ee', '#fbfaf4', '#1c1c22', '#f2cc2a', '#f2cc2a', '#ffffff', '#ffffff'] },
  { id: 'redtoothtrigger', len: [0.24, 0.38], deep: 1.25, slim: 0.75, mode: 'hover', night: 'awake', kick: 1.2, fork: 0.8, eye: 0.028, wig: [0.8, 0.85],
    cols: ['#262a8a', '#3a44b0', '#5a68c8', '#3aa8a8', '#4aa8b8', '#4a86d8', '#ffffff', '#ffffff'] },
  { id: 'yellowtang', len: [0.14, 0.2], deep: 1.5, slim: 0.65, mode: 'rove', night: 'shelter', kick: 1.6, fork: 0.1, eye: 0.03, wig: [0.9, 0.9], juv: 0.0,
    cols: ['#f4d014', '#fadf28', '#fcec6a', '#f0c818', '#f6d820', '#f6d820', '#ffffff', '#ffffff'] },
  { id: 'soldierfish', len: [0.2, 0.28], deep: 1.1, slim: 0.85, mode: 'night', night: 'emerge', kick: 1.4, fork: 0.45, eye: 0.056, wig: [0.8, 0.8],
    cols: ['#c81e22', '#e0383a', '#f2a0a0', '#8a1014', '#a81418', '#f6f0f0', '#ffffff', '#ffffff'] },
];
const RF = REEF_FISH, RFK = RF.kinds;
const K_TOP = 0, K_CLOUD = 1, K_HANG = 2, K_HANG2 = 3, K_HOVER = 4, K_ROVE = 5, K_NIGHT = 6;   // places in the list of kinds
const rfCols = (ks) => ks.flatMap((k) => k.cols.map((h) => C(h))), rfParam = (ks) => ks.map((k) => new THREE.Vector4(k.fork, k.eye, k.wig[0], k.wig[1]));
// Sightings: index.html points this at state.emit('sighting', id) (journal.js logs the species as seen). One clock for
// every reef, so the home reef and the outer sites do not log the same species twice within `every` seconds.
const SIGHT = { fn: null, last: new Map() };
/** index.html: onReefSighting((speciesId) => state.emit('sighting', speciesId)). */
export function onReefSighting(fn) { SIGHT.fn = typeof fn === 'function' ? fn : null; }
function sighted(id, t) {
  if (!SIGHT.fn) return;
  const l = SIGHT.last.get(id);
  if (l !== undefined && t - l < RF.sight.every && t >= l) return;
  SIGHT.last.set(id, t);
  try { SIGHT.fn(id); } catch (e) { console.error(e); }
}
// What a spear can take here (index.html hands reefSpearNear to player.spearTargets): the grunts, yellowtail, squirrelfish and parrotfish round
// the heads, by the same rules as sealife.js's fish. They looked like fish to spear and could not be aimed at. The small ones for the hand net
// or the aquarium stay out of it, so a cloud of them never takes the aim from the fish behind. One taken is gone till its school has been out
// of sight and AWAY s have passed.
const AWAY = 420, SPEARED = new Set();   // SPEARED: every living reef's own spearNear
const spearSp = (id) => { const sp = speciesById(id); return sp && sp.catch && sp.catch.spear && !handNetOnly(sp) && ruleOf(sp) === 'keep' ? sp : null; };
/** The reef life within r of (x, y, z) that a spear can take, added to out (hits like critters.js spearNear's). */
export function reefSpearNear(x, y, z, r, out = []) { for (const f of SPEARED) f(x, y, z, r, out); return out; }
/** One hit record, kept with its fish. sp: its species; L: its length as drawn, which is its real one. */
function reefHit(sp, L, take) {
  const as = Object.create(sp, { show: { value: 1 } }), h = { species: sp, pop: { sp: as, n: 0, yaw: [0], scale: [L / sp.length], gone: [0], p: [0, 0, 0], v: [0, 0, 0], fl: [0, 0, 0] }, index: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, dist: 0,
    length: +L.toFixed(3), weight: +Math.max(0.01, weightOf(sp, L)).toFixed(3), radius: Math.max(0.1, Math.max(...(sp.body && sp.body.depth || [0.3])) * 0.65 * L), critter: true, reef: true, drawn: true, take() { h.pop.gone[0] = 1; take(); } };
  return h;
}
function reefPut(h, x, y, z, vx, vy, vz, yaw, d2, out) { const p = h.pop; p.gone[0] = 0; p.yaw[0] = yaw; p.p[0] = h.x = x; p.p[1] = h.y = y; p.p[2] = h.z = z; p.v[0] = h.vx = vx; p.v[1] = h.vy = vy; p.v[2] = h.vz = vz; h.dist = Math.sqrt(d2); out.push(h); }
const RF_GLSL_DECL = /* glsl */`
varying vec3 vRL; varying vec3 vRK;
uniform vec3 uRFC[${RFK.length * 8}]; uniform vec4 uRFP[${RFK.length}];`;
// Painted in the fragment shader from the fish's own body coordinates (vRL), its kind and variant (vRK.xy) and part (vRK.z).
const RF_FRAG = /* glsl */`{
  int rk = int(vRK.x + 0.5), rb = rk * 8; vec3 p = vRL; float part = vRK.z, var = vRK.y;
  vec4 prm = uRFP[rk];
  float u = clamp((p.z + 0.28) / 0.72, 0.0, 1.0);                       // 0 tail root .. 1 snout
  float zz = (p.z - 0.08) / 0.36, rlHalf = 0.2 * sqrt(max(0.04, 1.0 - zz * zz));
  float hn = clamp(p.y / rlHalf, -1.0, 1.0);                                // -1 belly .. 1 back, across this section of the body
  vec3 cBack = uRFC[rb], cFlank = uRFC[rb + 1], cBelly = uRFC[rb + 2], cMark = uRFC[rb + 3], cFin = uRFC[rb + 4];
  vec3 cA = uRFC[rb + 5], cB = uRFC[rb + 6], cC = uRFC[rb + 7];
  vec3 col = mix(cBelly, cFlank, smoothstep(-0.75, -0.1, hn));
  col = mix(col, cBack, smoothstep(0.15, 0.65, hn));
  if (part > 0.5) {
    col = cFin;
    if (part < 1.5) {   // the tail: cut the fork (a V from the back edge, deepest in the middle)
      if (p.z < -0.52 + 0.3 * prm.x * (1.0 - clamp(abs(p.y) / 0.17, 0.0, 1.0))) discard;
      if (rk == 1 && var > 1.0 - ${RFK[1].male.toFixed(3)} && abs(p.y) > 0.1) col = cMark;   // bluehead male: dark tail tips
      if (rk == 5 && var > 1.0 - ${RFK[5].juv.toFixed(3)}) col = cA;                          // young blue tang: yellow
    } else {
      if (rk == 6 && p.y > 0.235) col = cA;                                                    // squirrelfish: yellow dorsal tips
      if (rk == 5 && var > 1.0 - ${RFK[5].juv.toFixed(3)}) col = cA;
    }
  } else if (rk == 0) {   // sergeant major: yellow back, five black bars
    if (fract(u * 5.4 - 0.32) < 0.27 && u > 0.08 && u < 0.86 && hn > -0.8) col = cMark;
  } else if (rk == 1) {   // bluehead wrasse
    if (var > 1.0 - ${RFK[1].male.toFixed(3)}) {   // the big male: blue head, black-pale-black collar, green body
      col = u > 0.7 ? cA : u > 0.63 ? cMark : u > 0.56 ? cB : u > 0.5 ? cMark : cC;
    } else if (abs(hn - 0.02) < 0.17 && fract(u * 6.0) < 0.72) col = cMark;   // yellow phase: a broken black stripe
  } else if (rk == 2) {   // French grunt: yellow stripes, slanting below the midline
    float s = hn * 4.5 + (hn < 0.15 ? (0.5 - u) * 2.2 : 0.0);
    if (fract(s) < 0.42) col = cMark;
  } else if (rk == 3) {   // bluestriped grunt: thin blue stripes on yellow
    if (fract(hn * 5.0 + 0.25) < 0.2) col = cMark;
  } else if (rk == 4) {   // yellowtail snapper: a yellow stripe nose to tail, widening at the tail; yellow spots on the back
    if (abs(hn + 0.02) < 0.1 + (1.0 - u) * 0.18) col = cMark;
    else if (hn > 0.35 && fract(sin(dot(floor(vec2(u * 14.0, hn * 6.0)), vec2(12.9898, 78.233))) * 43758.5453) > 0.72) col = cA;
  } else if (rk == 5) {   // Atlantic blue tang: fine darker lines; the young are yellow
    if (var > 1.0 - ${RFK[5].juv.toFixed(3)}) col = mix(cA, cBelly, 0.15);
    else if (fract(hn * 6.0 + u * 2.0) < 0.12) col = cMark;
  } else if (rk == 6) {   // squirrelfish: red with pale stripes
    if (fract(hn * 3.6 + 0.2) < 0.28) col = cMark;
  }
  if (part < 0.5 && abs(p.x) > 0.045) {   // the eye
    float ed = length(vec2(p.y - 0.05, p.z - 0.34));
    if (ed < prm.y) col = ed < prm.y * 0.58 ? vec3(0.012) : (rk == 6 ? vec3(0.75, 0.2, 0.15) : vec3(0.85, 0.8, 0.55));
  }
  diffuseColor.rgb *= col;
}`;
// The far chain's fish: the same painting with their own marks (the part between the tail and the eye).
const RF_FRAG_INDO = (() => {
  const a = RF_FRAG.indexOf('    if (part < 1.5) {'), b = RF_FRAG.indexOf('  if (part < 0.5 && abs(p.x) > 0.045)');
  return RF_FRAG.slice(0, a) + /* glsl */`    if (part < 1.5) {
      if (p.z < -0.52 + 0.3 * prm.x * (1.0 - clamp(abs(p.y) / 0.17, 0.0, 1.0))) discard;
      if (rk == 1 && var > 1.0 - ${INDO_KINDS[1].male.toFixed(3)}) col = cC;
    } else if (rk == 3 && p.y > 0.2) col = cBelly;                 // bannerfish: the white streamer
    else if (rk == 1 && var > 1.0 - ${INDO_KINDS[1].male.toFixed(3)}) col = cB;
  } else if (rk == 0) {   // blue-green chromis: a shine of blue along the scales
    if (fract(hn * 4.0 + 0.3) < 0.3 && hn > -0.3) col = mix(col, cMark, 0.55);
  } else if (rk == 1) {   // sea goldie: orange, a rose line behind the eye; the few big males are purple
    if (var > 1.0 - ${INDO_KINDS[1].male.toFixed(3)}) col = mix(cB, cA, smoothstep(-0.4, 0.5, hn));
    else if (u > 0.55 && abs(hn - 0.12 - (u - 0.8) * 0.8) < 0.1) col = cMark;
  } else if (rk == 2) {   // bluestripe snapper: four blue stripes on yellow
    if (hn > -0.45 && u < 0.93 && fract(hn * 3.3 + 0.18) < 0.26) col = cMark;
  } else if (rk == 3) {   // pennant bannerfish: two broad black bands, yellow behind
    if (abs(u - 0.66 - hn * 0.05) < 0.085 || abs(u - 0.3 - hn * 0.1) < 0.09) col = cMark; else if (u < 0.22) col = cA;
  } else if (rk == 4) {   // redtooth triggerfish: deep blue, turning sea green toward the tail
    col = mix(col, cMark, (1.0 - smoothstep(0.03, 0.22, u)) * 0.7);
    if (u > 0.84 && abs(hn + 0.05) < 0.12) col = cA;
  } else if (rk == 6) {   // soldierfish: a dark bar behind the head
    if (abs(u - 0.62) < 0.05) col = cMark;
  }
` + RF_FRAG.slice(b);
})();

/** What the named schools are painted with (indo: the far chain's kinds). */
function swarmMat(indo) {
  const RFK = indo ? INDO_KINDS : RF.kinds;
  return lifeMat(indo ? 'swarm-indo' : 'swarm', {
    uniforms: { uSun: SHARED.sunDir, uNight: SHARED.night, uRFC: { value: rfCols(RFK) }, uRFP: { value: rfParam(RFK) } },
    vdecl: 'uniform vec3 uSun; uniform float uNight; attribute vec2 aKind;' + RF_GLSL_DECL,
    vert: `vec4 rfP = uRFP[int(aKind.x + 0.5)];
      float rlPh = uTime * 15.0 * rfP.w + dot(instanceMatrix[3].xyz, vec3(3.1, 5.3, 1.7));
      vRL = position; vRK = vec3(aKind, aP.w); if (aKind.y > 50.0) transformed *= 0.0;   // (drawn in full by the near mesh instead)
      transformed.x += sin(rlPh - position.z * 5.0) * 0.13 * aP.x * rfP.z;`,
    color: `{ vec3 rlSide = normalize(mat3(instanceMatrix)[0]);
      float rlG = pow(abs(dot(rlSide, normalize(uSun))), 5.0) * (1.0 - uNight);
      vColor.rgb *= 1.0 + 0.6 * rlG; }`,
    fdecl: RF_GLSL_DECL,
    frag: indo ? RF_FRAG_INDO : RF_FRAG,
  });
}
/** The far chain's named small fish as two meshes anyone may fill afresh each frame (regions/coral/shoals.js): far and near shapes, the kinds and paint of
 *  INDO_KINDS. begin(); add(kind, variant 0..1, x, y, z, yaw, pitch, length, near); end(). */
export function reefSwarm(parent, cap, nearCap) {
  const mat = swarmMat(true), make = (geo, n, name) => { const k = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); k.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aKind', k); const m = makeInstanced(geo, mat, n, name); m.count = 0; m.visible = false; parent.add(m); return { m, k, n: 0, cap: n, tris: (geo.index ? geo.index.count : geo.attributes.position.count) / 3 }; };
  const far = make(reefFishGeo(), cap, 'shoals'), near = make(reefFishNearGeo(), nearCap, 'shoals-near'), both = [far, near];
  return {
    kinds: INDO_KINDS, meshes: [far.m, near.m],
    begin() { far.n = near.n = 0; },
    add(kind, v, x, y, z, yaw, pitch, L, close) {
      const q = close && near.n < near.cap ? near : far; if (q.n >= q.cap) return false;
      const K = INDO_KINDS[kind]; writeTRS(q.m.instanceMatrix.array, q.n * 16, x, y, z, yaw, -pitch, 0, L * K.slim, L * K.deep, L); q.k.array[q.n * 2] = kind; q.k.array[q.n * 2 + 1] = v; q.n++; return true;
    },
    end() { for (const q of both) { q.m.count = q.n; q.m.visible = q.n > 0; if (q.n) { q.m.instanceMatrix.needsUpdate = true; q.k.needsUpdate = true; } } },
    get tris() { return far.n * far.tris + near.n * near.tris; },
    dispose() { for (const q of both) { q.m.removeFromParent(); q.m.geometry.dispose(); q.m.dispose(); } mat.dispose(); },
  };
}
/** The spear and the journal for fish drawn elsewhere by the same rules (shoals.js): speared.add(fn), .delete(fn); the species a spear can take; a hit; a sighting. */
export const reefSpear = { speared: SPEARED, speciesOf: spearSp, hit: reefHit, put: reefPut, sighted };

function createSchools(scene, A, world, rng, indo = false) {
  const RFK = indo ? INDO_KINDS : RF.kinds;
  const heads = spread(A.heads, RF.heads, RF.headGap), H = heads.length;
  const gy = (x, z) => world.groundAt(x, z), GRID = floorGrid(world), fq = GRID.q;
  // ---- groups (one school each) and their fish
  const groups = [];
  const addGroup = (kind, mode, h, count) => { count = Math.max(1, Math.round(count)); groups.push({ kind, mode, h, n: count }); };
  const per = (m, r) => RF.perHead[m][0] + RF.perHead[m][1] * Math.min(r, RF.rCap);
  for (let h = 0; h < H; h++) {
    const r = heads[h].r;
    addGroup(K_CLOUD, 'cloud', h, per('cloud', r));
    addGroup(K_TOP, 'top', h, per('top', r));
    if (h % 2 === 0) addGroup(K_HANG, 'hang', h, per('hang', r));
    if (h % 3 === 1) addGroup(K_HOVER, 'hover', h, per('hover', r));
    addGroup(K_NIGHT, 'night', h, per('night', r));
  }
  for (let k = 0; k < Math.min(RF.herds, H); k++) addGroup(K_ROVE, 'rove', (k * 7) % H, RF.herdSize[0] + rng() * (RF.herdSize[1] - RF.herdSize[0]));
  const G = groups.length;
  const STN = new Set(A.heads.slice().sort((a, b) => b.r - a.r).slice(0, RF.clean.stations));   // (the same three as createShrimp)
  let n = 0; for (const g of groups) { g.i0 = n; n += g.n; g.i1 = n; }
  const mat = swarmMat(indo);
  const geo = reefFishGeo();
  const kindAttr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 2), 2); kindAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aKind', kindAttr);
  const mesh = makeInstanced(geo, mat, n, 'swarm');
  scene.add(mesh);
  // the fish within RF.near.r of the lens, in their full shape: a second small mesh filled afresh every frame (the big one folds those away, and pays for them with a body of a ring less)
  const NC = Math.min(RF.near.max, Math.max(1, n)), nGeo = reefFishNearGeo(), nKind = new THREE.InstancedBufferAttribute(new Float32Array(NC * 2), 2); nKind.setUsage(THREE.DynamicDrawUsage); nGeo.setAttribute('aKind', nKind);
  const nearMesh = makeInstanced(nGeo, mat, NC, 'swarm-near'); nearMesh.count = 0; nearMesh.visible = false; scene.add(nearMesh);
  const nArr = nearMesh.instanceMatrix.array, NR = new Uint8Array(n); let nn = 0, kDirty = false;
  const P = new Float32Array(n * 3), V = new Float32Array(n * 3), O = new Float32Array(n * 3), Y = new Float32Array(n), S = new Float32Array(n), PH = new Float32Array(n);
  const WY = new Float32Array(n), KD = new Uint8Array(n), IN = new Uint8Array(n), PT = new Float32Array(n);   // IN: 1 = in its hole or under the sand, not drawn
  // per group: centre (cx, cy, cz), its home and night spots, alarm, spin, physics/shown flags, its own clock
  for (const g of groups) {
    const hd = heads[g.h], K = RFK[g.kind], r = hd.r;
    g.alarm = 0; g.phys = 0; g.shown = 0; g.dt = 0; g.spin = (rng() < 0.5 ? -1 : 1) * (0.05 + rng() * 0.06); g.def = -1; g.defT = 0; g.defWait = 0; g.cur = 0; g.inN = 0; g.fl = -1e3; g.flx = 1e9; g.flz = 1e9; g.flt = 0; g.rad = 0; g.hide = 0; g.cl = -1; g.clT = 0; g.clWait = 3 + (g.h % 5) * 1.7; g.stn = g.mode === 'top' && STN.has(hd);
    g.hx = hd.x; g.hy = hd.y; g.hz = hd.z; g.ext = r + 3;
    if (g.mode === 'top') { g.hy = Math.min(hd.y + 0.6 + r * 0.35, TIDE.y - 0.9); g.spin *= 0.6; }
    else if (g.mode === 'hang') {
      // by day: under the nearest ledge, else on the lee side of the head, near the bottom
      let best = null, bd = r + 6;
      for (const L of A.ledges) { const d = Math.hypot(L.x - hd.x, L.z - hd.z); if (d < bd) { bd = d; best = L; } }
      if (best) { g.hx = best.x; g.hz = best.z; } else { g.hx = hd.x - Math.sin(0.6) * (r + RF.move.leeGap); g.hz = hd.z - Math.cos(0.6) * (r + RF.move.leeGap); }
      g.hy = gy(g.hx, g.hz) + 0.8;
      // by night: out over the nearest sand, else 10 m out from the head
      let sn = null, sd = 26;
      for (const s of A.sand) { const d = Math.hypot(s.x - hd.x, s.z - hd.z); if (d < sd && d > r) { sd = d; sn = s; } }
      const ax = g.hx - hd.x, az = g.hz - hd.z, al = Math.hypot(ax, az) || 1;
      g.nx = sn ? sn.x : hd.x + ax / al * (r + 10); g.nz = sn ? sn.z : hd.z + az / al * (r + 10); g.ny = gy(g.nx, g.nz) + 0.6;
      g.ext = r + 5;
    } else if (g.mode === 'hover') { const a = rng() * TAU; g.hx = hd.x + Math.sin(a) * r * 0.5; g.hz = hd.z + Math.cos(a) * r * 0.5; g.hy = Math.min(hd.y + r + 2.2, TIDE.y - 1.5); g.ext = r + 6; }
    else if (g.mode === 'rove') { g.to = g.h; g.wait = 2 + rng() * 6; g.ext = 5; }
    else if (g.mode === 'night') g.spin *= 0.3;
    g.cx = g.hx; g.cy = g.hy; g.cz = g.hz; g.cull = g.ext;
    for (let i = g.i0; i < g.i1; i++) {
      let ux, uy, uz; do { ux = rng() * 2 - 1; uy = rng() * 2 - 1; uz = rng() * 2 - 1; } while (ux * ux + uy * uy + uz * uz > 1);
      const k = i * 3;
      if (g.mode === 'cloud') { O[k] = ux * (r * 1.0 + 0.5); O[k + 1] = 0.3 + (uy * 0.5 + 0.5) * (0.5 + r * 0.3); O[k + 2] = uz * (r * 1.0 + 0.5); }
      else if (g.mode === 'top') { O[k] = ux * (r * 1.3 + 1); O[k + 1] = uy * 0.5; O[k + 2] = uz * (r * 1.3 + 1); }
      else if (g.mode === 'hang') { const L = 1.0 + g.n * 0.05; O[k] = ux * L; O[k + 1] = uy * 0.42; O[k + 2] = uz * 0.6; }   // across the current, up, along it
      else if (g.mode === 'hover') { O[k] = ux * 2.4; O[k + 1] = uy * 1.0; O[k + 2] = uz * 2.4; }
      else if (g.mode === 'rove') { const L = 1.4 + g.n * 0.05; O[k] = ux * L; O[k + 1] = uy * 0.5; O[k + 2] = uz * L; }
      else { const a = rng() * TAU, rr = r * (0.85 + rng() * 0.45); O[k] = Math.sin(a) * rr; O[k + 1] = -0.35 * r + rng() * (0.35 * r + 0.5); O[k + 2] = Math.cos(a) * rr; }
      let kind = g.kind;
      if (g.mode === 'hang' && rng() < RF.hangMix) kind = K_HANG2;
      KD[i] = kind;
      const KK = RFK[kind];
      S[i] = KK.len[0] + rng() * (KK.len[1] - KK.len[0]); PH[i] = rng() * TAU; Y[i] = rng() * TAU;
      kindAttr.array[i * 2] = kind; kindAttr.array[i * 2 + 1] = rng();
      P[k] = g.cx + O[k]; P[k + 1] = g.cy + O[k + 1]; P[k + 2] = g.cz + O[k + 2];
      g.rad = Math.max(g.rad, Math.hypot(O[k], O[k + 2]));
    }
    void K;
  }
  kindAttr.needsUpdate = true;
  const arr = mesh.instanceMatrix.array;
  let frame = 0, now = 0;
  const ACT = { shelter: 0, out: 0, emerge: 0 };
  const TK = new Float32Array(n), HIT = [], KSP = RFK.map((k) => spearSp(k.id));   // TK: when a speared one may be back, 0: it is there
  return {
    spearNear(x, y, z, r, out) {
      for (const g of groups) {
        if (!g.shown || !(KSP[g.kind] || (g.mode === 'hang' && KSP[K_HANG2]))) continue; const gr = r + g.cull + 1.5; if ((g.cx - x) ** 2 + (g.cz - z) ** 2 > gr * gr) continue;
        for (let i = g.i0; i < g.i1; i++) { const sp = KSP[KD[i]]; if (!sp || TK[i] || IN[i]) continue; const k = i * 3, yy = Math.min(P[k + 1], -0.25), dx = P[k] - x, dy = yy - y, dz = P[k + 2] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > r * r) continue;
          reefPut(HIT[i] || (HIT[i] = reefHit(sp, S[i], () => { TK[i] = now + AWAY; writeHidden(arr, i * 16); mesh.instanceMatrix.needsUpdate = true; g.alarm = 1; if (g.cl === i) { g.cl = -1; heads[g.h].client = false; } })), P[k], yy, P[k + 2], V[k], V[k + 1], V[k + 2], Y[i], d2, out); }
      }
    },
    mesh, heads, groups, count: n, kinds: RFK.map((k) => k.id),
    /** fish of each species (for tests and stats) */
    tally() { const t = {}; for (let i = 0; i < n; i++) { const id = RFK[KD[i]].id; t[id] = (t[id] ?? 0) + 1; } return t; },
    update(F, rnd) {
      let any = false, dirty = false;
      frame++; nn = 0; now = F.t;
      ACT.shelter = sstep(0.35, 0.8, F.night); ACT.out = sstep(0.4, 0.85, F.night); ACT.emerge = sstep(0.45, 0.8, F.night);
      for (let gi = 0; gi < G; gi++) {
        const g = groups[gi], K = RFK[g.kind], hd = heads[g.h];
        g.dt += F.dt;
        const vis = nearFocus(F, g.cx, g.cz, R_FAR * REACH_K.k) && inView(F, g.cx, g.cy + 1, g.cz, g.cull);
        // what the night does to this school (0 by day .. 1 at night)
        const nt = K.night === 'emerge' ? ACT.emerge : K.night === 'out' ? ACT.out : K.night === 'awake' ? 0 : ACT.shelter;
        // wrasse go under the sand at dusk and squirrelfish come out of their holes: each at its own moment, by swimming there
        const den = K.night === 'bury' ? Math.max(nt, g.hide) : K.night === 'emerge' ? 1 - nt : -1;
        const gone = den > 0.999 && (g.inN === g.n || !g.shown);
        if (gone && den > 0.999) { g.inN = g.n; for (let i = g.i0; i < g.i1; i++) IN[i] = 1; }
        if (!vis || gone) { if (g.shown) { for (let i = g.i0; i < g.i1; i++) writeHidden(arr, i * 16); g.shown = 0; dirty = true; } if (!vis) { g.dt = 0; g.hide = 0; if (g.cl >= 0) { g.cl = -1; hd.client = false; } } continue; }
        const dd = diverDist(F, g.cx, g.cy, g.cz);
        const usePhys = F.din && dd < g.ext + 11;
        // far schools move at 30 Hz (every other frame, a double step); near ones and those round the diver every frame
        if (!usePhys && g.shown) { const cd = Math.hypot(F.cx - g.cx, F.cy - g.cy, F.cz - g.cz) - g.rad; if (cd > RF.far - 6 && (gi + frame) % (cd > 34 ? 3 : 2)) { any = true; continue; } }
        const dt = Math.min(g.dt, 0.1), fresh = !g.shown; g.dt = 0;
        g.shown = 1; any = true; dirty = true;
        // ---- the school as a whole
        const thr = g.mode === 'hang' ? 0.6 : g.mode === 'hover' ? 0.4 : 1;   // grunts and yellowtails let a slow diver come closer
        const threat = (dd < g.ext * 0.5 + 2 * thr ? (F.dsp > 1.3 ? 1 : 0.5 * thr) : dd < g.ext * 0.5 + 4.5 && F.dsp > 1.8 ? 0.7 : 0);
        g.alarm += ((threat > g.alarm ? threat : 0) - g.alarm) * lerpK(threat > g.alarm ? 4 : 0.35, dt);
        let tx = g.hx, ty = g.hy, tz = g.hz, follow = 0.25, tight = 1, drop = 0, face = F.curYaw, spread = 0.5;
        if (g.mode === 'cloud' || g.mode === 'top') {
          tight = (1 - 0.72 * nt) * (1 - 0.5 * g.alarm); drop = nt * (0.7 + hd.r * 0.25) + g.alarm * 0.35;
          if (g.mode === 'top') drop = nt * Math.max(0, g.hy - hd.y - 0.5) + g.alarm * 0.35;   // down to the head at night
        } else if (g.mode === 'hang') {
          tx = g.hx + (g.nx - g.hx) * nt; ty = g.hy + (g.ny - g.hy) * nt; tz = g.hz + (g.nz - g.hz) * nt; follow = 0.12;
          tight = (1 + 2.2 * nt) * (1 - 0.3 * g.alarm); spread = 0.15 + 0.9 * nt;
          if (g.alarm > 0.2 && F.din) { const ax = g.cx - F.dx, az = g.cz - F.dz, al = Math.hypot(ax, az) || 1; tx += ax / al * 2.5 * g.alarm; tz += az / al * 2.5 * g.alarm; follow = 0.6; }
        } else if (g.mode === 'hover') {
          // curious: a slow diver within 10 m draws the group to about 3 m off; a fast one sends it home
          const CU = RF.move.curious, curious = F.din && dd < CU.r && F.dsp < CU.slow && g.alarm < 0.3;
          g.cur += ((curious ? 1 : 0) - g.cur) * lerpK(curious ? 0.5 : 1.5, dt);
          if (g.cur > 0.01) { const ax = g.cx - F.dx, ay = g.cy - F.dy, az = g.cz - F.dz, al = Math.hypot(ax, ay, az) || 1, k = g.cur; tx += (F.dx + ax / al * CU.keep - tx) * k; ty += (Math.min(F.dy, -1.2) + ay / al * CU.keep - ty) * k; tz += (F.dz + az / al * CU.keep - tz) * k; }
          follow = 0.35; tight = 1 + 0.3 * nt; spread = 0.7;
          if (g.cur > 0.5 && F.din) face = Math.atan2(F.dx - g.cx, F.dz - g.cz);
        } else if (g.mode === 'rove') {
          const th = heads[g.to];
          const night = nt > 0.5;
          if (night) g.to = g.h;
          tx = th.x; tz = th.z; ty = th.y + th.r * 0.6 + 0.5 - nt * (th.r * 0.6 + 0.3);
          const d = Math.hypot(tx - g.cx, tz - g.cz);
          if (d < 1.8 && !night) { g.wait -= dt; ty = th.y + th.r * 0.45; if (g.wait <= 0) {   // grazed enough: on to a near head
            let pick = g.to; for (let k = 0; k < 6; k++) { const c = (rnd() * H) | 0, cd = Math.hypot(heads[c].x - th.x, heads[c].z - th.z); if (c !== g.to && cd < 28) { pick = c; break; } }
            g.to = pick; g.wait = RF.move.graze[0] + rnd() * (RF.move.graze[1] - RF.move.graze[0]); } }
          // travel at a steady pace, not a spring
          const ux = tx - g.cx, uz = tz - g.cz, ul = Math.hypot(ux, uz), sp = RF.move.rove * (1 + g.alarm);
          if (ul > 1.5) { tx = g.cx + ux / ul * Math.min(ul, sp * 4); tz = g.cz + uz / ul * Math.min(ul, sp * 4); }
          follow = 0.25; tight = (1 - 0.5 * nt) * (1 - 0.3 * g.alarm); spread = 0.6;
          if (ul > 1.5) face = Math.atan2(ux, uz);
        } else {   // night: squirrelfish come out of the holes
          tight = 1 - 0.3 * g.alarm; spread = 0.9;
        }
        g.cull = Math.max(g.ext, g.rad * Math.max(tight, 1) + 1);   // a spread night school is culled by its real size
        const ek = lerpK(follow, dt);
        g.cx += (tx - g.cx) * ek; g.cy += (ty - g.cy) * ek; g.cz += (tz - g.cz) * ek;
        // the floor under the school: the highest ground round its centre (sampled again when the school has moved)
        if (!(Math.abs(g.cx - g.flx) < 0.6 && Math.abs(g.cz - g.flz) < 0.6 && Math.abs(tight - g.flt) < 0.25)) {
          const e = Math.min(g.rad * Math.max(tight, 1), 9), h = e * 0.5;   // out to the school's edge (a night grunt school spreads wide)
          g.fl = Math.max(gy(g.cx, g.cz), gy(g.cx + e, g.cz), gy(g.cx - e, g.cz), gy(g.cx, g.cz + e), gy(g.cx, g.cz - e),
            gy(g.cx + h, g.cz + h), gy(g.cx - h, g.cz + h), gy(g.cx + h, g.cz - h), gy(g.cx - h, g.cz - h)) + 0.15;
          if (g.mode === 'cloud' || g.mode === 'top' || g.mode === 'night') g.fl = Math.max(g.fl, hd.y + 0.15);
          g.flx = g.cx; g.flz = g.cz; g.flt = tight;
        }
        // the wrasse cloud shrinks into the coral before a diver who comes on, and comes back out to one who hangs still
        if (g.mode === 'cloud') {
          const Hd = RF.hide, on = F.din && (dd < hd.r + Hd.touch || (dd < hd.r + Hd.near && F.dsp > Hd.slow));
          g.hide = clamp(g.hide + (on ? dt / Hd.in : -dt / Hd.back), 0, Hd.share);
        }
        // a client for the cleaner shrimps
        if (g.stn) {
          const CL = RF.clean; g.clT -= dt;
          if (g.cl >= 0 && (g.clT <= 0 || nt > 0.4 || g.alarm > 0.5)) { g.cl = -1; hd.client = false; g.clWait = CL.wait[0] + rnd() * (CL.wait[1] - CL.wait[0]); }
          else if (g.cl < 0 && (g.clWait -= dt) <= 0 && nt < 0.3 && g.alarm < 0.3) { g.cl = g.i0 + ((rnd() * g.n) | 0); g.clT = CL.stay[0] + rnd() * (CL.stay[1] - CL.stay[0]); }
        }
        // sergeant majors guard their patch: now and then one dashes at a diver who hangs close
        if (g.mode === 'top') {
          g.defWait -= dt; if (g.defT > 0) g.defT -= dt; else g.def = -1;
          const DA = RF.move.dash;
          if (usePhys && g.def < 0 && g.defWait <= 0 && dd < DA.r && F.dsp < DA.slow && nt < 0.5) { g.def = g.i0 + ((rnd() * g.n) | 0); g.defT = DA.time; g.defWait = DA.wait[0] + rnd() * (DA.wait[1] - DA.wait[0]); }
        }
        // the diver saw it: log the species (journal.js) for a school in view and close
        if (F.din && dd < RF.sight.r + g.ext * 0.4 && den < 0.6 && inView(F, g.cx, g.cy, g.cz, 0.5)) sighted(K.id, F.t);
        // ---- each fish
        const ang = (g.mode === 'cloud' || g.mode === 'top' || g.mode === 'night' || g.mode === 'hover') ? F.t * g.spin : 0;
        const rot = g.mode === 'hang' ? -F.curYaw : 0;   // a grunt school lies across the current (local x across, z along it)
        const cs = Math.cos(ang + rot), sn = Math.sin(ang + rot);
        g.phys = usePhys ? 1 : 0;
        const sc = F.boost, R2 = K.kick + 0.55 * F.dsp, kick = 1.1 + 0.9 * F.dsp;   // m/s: how fast a fish wants out of the diver's way
        const gyF = g.mode === 'hang' || g.mode === 'night';
        const hunts = huntersNear(g.cx, g.cz, g.rad + 1), hunted = hunts.length > 0;
        const kV = lerpK(usePhys || hunted ? 7 : 3.5, dt), graze = g.mode === 'rove' && nt < 0.5, pick = g.mode === 'cloud' || g.mode === 'top';
        const cruise = g.mode === 'rove' ? RF.move.rove * (1.5 + g.alarm) : 0.35 + 0.9 * g.alarm, t = F.t;
        let inN = 0;
        for (let i = g.i0; i < g.i1; i++) {
          const k = i * 3, ph = PH[i], KK = RFK[KD[i]], L = S[i];
          if (TK[i]) { if (!fresh || F.t < TK[i]) { inN++; writeHidden(arr, i * 16); continue; } TK[i] = 0; }   // speared: another takes its place while nobody looks
          const ox = O[k] * tight, oz = O[k + 2] * tight;
          let hX = g.cx + ox * cs - oz * sn + Math.sin(t * 0.7 + ph) * 0.18 * spread * 2;
          let hY = g.cy + O[k + 1] * (g.mode === 'cloud' ? 0.35 + 0.65 * tight : tight) - drop + Math.sin(t * 0.9 + ph * 1.3) * 0.1;
          let hZ = g.cz + ox * sn + oz * cs + Math.cos(t * 0.6 + ph) * 0.18 * spread * 2;
          if (gyF) hY = Math.max(hY, g.cy - 0.6);
          const fl = fq(P[k], P[k + 2]) + 0.1 + L * KK.deep * 0.2;   // the rock or sand right under it
          let feed = 0, vmax = cruise + 0.5;
          if (graze || pick) {   // now and then a fish breaks off for a bite: a peck at the rock (tangs), a dart at a crumb in the water
            const q = t * (graze ? 0.16 : 0.21) + ph * 1.7, nq = Math.floor(q), u = q - nq;
            if (u < (graze ? 0.42 : 0.12)) {
              const h1 = Math.sin(nq * 12.9 + ph * 78.2) * 43758.5, r1 = (h1 - Math.floor(h1)) * TAU;
              if (graze) { hY = fl + 0.03; feed = P[k + 1] < fl + 0.25 ? 1 : 0; hX += Math.sin(r1) * 0.3; hZ += Math.cos(r1) * 0.3; }
              else { hX += Math.sin(r1) * 0.45; hZ += Math.cos(r1) * 0.45; hY += Math.sin(r1 * 3) * 0.2; vmax += 0.5; }
            }
          }
          let home = 0; const client = i === g.cl;
          if (client) { hX = hd.x; hY = Math.max(fl, hd.y + RF.clean.up); hZ = hd.z; }
          if (den >= 0) {   // to bed: each fish at its own moment (its phase), down to a hole under its spot
            home = den > 0.04 + 0.86 * (ph / TAU) ? 1 : 0;
            if (IN[i]) {
              if (home) { inN++; if (fresh) writeHidden(arr, i * 16); continue; }
              IN[i] = 0; P[k] = hX; P[k + 2] = hZ; P[k + 1] = Math.min(fq(hX, hZ), gy(hX, hZ)) - L * 0.5; V[k] = V[k + 2] = 0; V[k + 1] = 0.35;   // out of the hole, nose up
            } else if (home) {
              if (fresh) { IN[i] = 1; inN++; writeHidden(arr, i * 16); continue; }
              hX = P[k] + V[k] * 0.4; hZ = P[k + 2] + V[k + 2] * 0.4; hY = Math.min(fl, P[k + 1]) - 1; vmax = Math.max(vmax, g.hide > nt ? 1.7 : 0.9);
              if (P[k + 1] < fl - 0.1 - L * 0.55 && P[k + 1] < gy(P[k], P[k + 2]) - L * 0.4) { IN[i] = 1; inN++; writeHidden(arr, i * 16); continue; }
            }
          }
          if (!home && hY < fl) hY = fl;
          if (hY < g.fl && g.mode === 'hover') hY = g.fl;
          if (fresh && !home && den < 0.02) { P[k] = hX; P[k + 1] = hY; P[k + 2] = hZ; V[k] = V[k + 1] = V[k + 2] = 0; Y[i] = face + Math.sin(ph * 7.3) * spread; WY[i] = 0; }   // (it was out of sight: it starts where it lives)
          // what it wants: back to its place in the school, away from a diver or a hunter
          let wx = (hX - P[k]) * 1.1, wy = (hY - P[k + 1]) * 1.1, wz = (hZ - P[k + 2]) * 1.1;
          { const m2 = wx * wx + wy * wy + wz * wz; if (m2 > vmax * vmax) { const f = vmax / Math.sqrt(m2); wx *= f; wy *= f; wz *= f; } }
          let scared = 0;
          if (usePhys) {
            const rx = P[k] - F.dx, ry = P[k + 1] - F.dy, rz = P[k + 2] - F.dz, d2 = rx * rx + ry * ry + rz * rz;
            if (i === g.def) {   // the guard: straight at the diver's mask, then back
              const d = Math.sqrt(d2) || 1; if (d > 0.55) { const pl = 2.6; wx = -rx / d * pl; wy = -ry / d * pl * 0.7; wz = -rz / d * pl; scared = 0.6; } else g.defT = Math.min(g.defT, 0.15);
            } else if (d2 < R2 * R2 && d2 > 1e-4) { const d = Math.sqrt(d2), q = 1 - d / R2, f = kick * Math.min(1, q * 1.6) / d; scared = Math.min(1, q * 2); wx += rx * f; wy += ry * f * 0.6; wz += rz * f; }
          }
          if (hunted && huntPush(hunts, P[k], P[k + 1], P[k + 2]) > 0) { wx += HP3[0] * 2.4; wy += HP3[1] * 2; wz += HP3[2] * 2.4; if (HP3[3] > scared) scared = HP3[3]; }
          const e = scared > 0 ? Math.min(1, kV * (1 + scared)) : kV;
          V[k] += (wx - V[k]) * e; V[k + 1] += (wy - V[k + 1]) * e; V[k + 2] += (wz - V[k + 2]) * e;
          // the nose follows the way it goes (at rest: the school's way), with an eased turn rate; and it goes where the nose points,
          // sculling only a little sideways
          const hs2 = V[k] * V[k] + V[k + 2] * V[k + 2], hs = Math.sqrt(hs2);
          let yT = face + Math.sin(ph * 7.3 + t * 0.3) * spread;
          const wv = clamp((hs - 0.05) / 0.12, 0, 1); if (wv > 0) yT += wrapA(Math.atan2(V[k], V[k + 2]) - yT) * wv;
          { const wm = 2.2 + 6 * scared, ac = (14 + 60 * scared) * dt, want = clamp(wrapA(yT - Y[i]) * 5, -wm, wm); WY[i] += clamp(want - WY[i], -ac, ac); Y[i] += WY[i] * dt; }
          const nx = Math.sin(Y[i]), nz = Math.cos(Y[i]), fw = Math.max(V[k] * nx + V[k + 2] * nz, 0), sd = clamp((V[k] * nz - V[k + 2] * nx) * 0.3, -0.12 - 0.5 * scared, 0.12 + 0.5 * scared);
          P[k] += (nx * fw + nz * sd) * dt; P[k + 1] += V[k + 1] * dt; P[k + 2] += (nz * fw - nx * sd) * dt;
          if (!home && P[k + 1] < fl) { P[k + 1] = Math.min(fl, P[k + 1] + (den < 0 ? 1.2 * dt + Math.max(0, fl - P[k + 1] - 0.25) : 0.5 * dt)); if (V[k + 1] < 0) V[k + 1] = 0; }   // over the rock, never into it (one coming out of its hole: up)
          if (client && !hd.client) { const cx = hX - P[k], cy = hY - P[k + 1], cz = hZ - P[k + 2]; if (cx * cx + cy * cy + cz * cz < 0.12) hd.client = true; }   // in its place: the shrimps set to work
          const pitch = home && P[k + 1] < fl + 0.4 ? -0.9 : feed ? -0.75 : client && hd.client ? 0.75 : clamp(V[k + 1] / Math.max(hs, 0.25) * 0.8, -0.7, 0.7);
          PT[i] += (pitch - PT[i]) * Math.min(1, dt * 6);
          writeTRS(arr, i * 16, P[k], Math.min(P[k + 1], -0.25), P[k + 2], Y[i], -PT[i], clamp(-WY[i] * 0.08, -0.35, 0.35), L * sc * KK.slim, L * sc * KK.deep, L * sc);
          const ex = P[k] - F.cx, ey = P[k + 1] - F.cy, ez = P[k + 2] - F.cz, nr = RF.near.r + NR[i] * 0.8, full = nn < NC && ex * ex + ey * ey + ez * ez < nr * nr ? 1 : 0;
          if (full) { for (let q = 0; q < 16; q++) nArr[nn * 16 + q] = arr[i * 16 + q]; nKind.array[nn * 2] = KD[i]; nKind.array[nn * 2 + 1] = kindAttr.array[i * 2 + 1] % 100; nn++; }
          if (full !== NR[i]) { NR[i] = full; kindAttr.array[i * 2 + 1] = kindAttr.array[i * 2 + 1] % 100 + full * 100; kDirty = true; }
        }
        g.inN = inN;
      }
      mesh.visible = any;
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
      if (kDirty) { kindAttr.needsUpdate = true; kDirty = false; }
      nearMesh.count = nn; nearMesh.visible = nn > 0; if (nn) { nearMesh.instanceMatrix.needsUpdate = true; nKind.needsUpdate = true; }
    },
  };
}

// ---- clownfish in anemones -------------------------------------------------------------------
function createClownfish(scene, A, rng) {
  const sp = SPECIES.find((s) => s.id === 'clownfish');
  const an = spread(A.anemones, 36, 2.5), list = [];
  for (let a = 0; a < an.length; a++) { const k = 2 + (rng() < 0.5 ? 1 : 0); for (let j = 0; j < k; j++) list.push(a); }
  const n = list.length;
  const mesh = buildSpeciesMesh(sp, Math.max(1, n));
  mesh.name = 'reeflife-clownfish'; mesh.castShadow = false;
  for (let i = 0; i < mesh.count; i++) writeHidden(mesh.instanceMatrix.array, i * 16);
  scene.add(mesh);
  const swim = mesh.geometry.getAttribute('aSwim'), sw = swim.array, arr = mesh.instanceMatrix.array;
  const P = new Float32Array(n * 3), T = new Float32Array(n * 3), Y = new Float32Array(n), timer = new Float32Array(n), dart = new Uint8Array(n), shown = new Uint8Array(n), S = new Float32Array(n);
  const V = new Float32Array(n * 3), W = new Float32Array(n);   // velocity and turn rate (finSteer)
  for (let i = 0; i < n; i++) {
    const a = an[list[i]];
    P[i * 3] = a.x; P[i * 3 + 1] = a.y + a.r; P[i * 3 + 2] = a.z; T.set([a.x, a.y + a.r, a.z], i * 3);
    timer[i] = rng() * 2; Y[i] = rng() * TAU; sw[i * 2] = rng() * TAU; sw[i * 2 + 1] = 1;
    S[i] = (sp.show ?? 1) * (0.85 + rng() * 0.3) * (i > 0 && list[i - 1] === list[i] ? 0.82 : 1.12);   // one bigger female per anemone
  }
  return {
    mesh, count: n,
    update(F, rnd) {
      let any = false, dirty = false;
      const dt = F.dt;
      for (let i = 0; i < n; i++) {
        const a = an[list[i]], k = i * 3;
        const vis = nearFocus(F, a.x, a.z, F.close ? R_NEAR + 10 : 0) && inView(F, a.x, a.y + 0.5, a.z, 2);
        if (!vis) { if (shown[i]) { writeHidden(arr, i * 16); shown[i] = 0; dirty = true; } continue; }
        shown[i] = 1; any = true; dirty = true;
        const dd = diverDist(F, a.x, a.y + 0.5, a.z);
        const hide = Math.max(clamp((5.5 - dd) / 2.5, 0, 1) * (F.dsp > 1.5 ? 1.3 : 1), sstep(0.4, 0.8, F.night) * 0.9);
        timer[i] -= dt;
        if (timer[i] <= 0) {
          const th = rnd() * TAU;
          if (hide > 0.35) { const rr = rnd() * a.r * 0.35; T[k] = a.x + Math.sin(th) * rr; T[k + 1] = a.y + 0.1 + a.r * 0.25 * (1 - hide); T[k + 2] = a.z + Math.cos(th) * rr; timer[i] = 0.4 + rnd() * 0.8; dart[i] = 0; }
          else if (rnd() < 0.28) { const rr = a.r + 0.4 + rnd() * 0.8; T[k] = a.x + Math.sin(th) * rr; T[k + 1] = a.y + a.r * 0.8 + 0.2 + rnd() * 0.6; T[k + 2] = a.z + Math.cos(th) * rr; timer[i] = 0.5 + rnd() * 0.7; dart[i] = 1; }
          else if (F.din && dd < 8 && rnd() < 0.3) {   // territorial: a short dash toward the intruder
            const ux = (F.dx - a.x) / dd, uz = (F.dz - a.z) / dd; T[k] = a.x + ux * (a.r + 0.6); T[k + 1] = a.y + a.r * 1.1; T[k + 2] = a.z + uz * (a.r + 0.6); timer[i] = 0.6 + rnd() * 0.5; dart[i] = 1;
          } else { const rr = a.r * (0.2 + rnd() * 0.7); T[k] = a.x + Math.sin(th) * rr; T[k + 1] = a.y + a.r * (0.7 + rnd() * 0.6); T[k + 2] = a.z + Math.cos(th) * rr; timer[i] = 0.8 + rnd() * 2; dart[i] = 0; }
        }
        if (hide > 0.6 && dart[i]) timer[i] = 0;   // abort a dart when someone comes close
        const spd = finSteer(P, V, Y, W, i, T, dart[i] ? 4.5 : hide > 0.35 ? 5 : 1.8, dart[i] ? 1.4 : 0.6, dart[i] ? 10 : 6, 7, dt);
        if (spd < 0.12 && F.din && dd < 7) {   // hovering: face the diver (eased, as finSteer turns)
          const want = clamp(wrapA(Math.atan2(F.dx - P[k], F.dz - P[k + 2]) - Y[i]) * 8, -3, 3);
          W[i] += clamp(want - W[i], -36 * dt, 36 * dt); Y[i] += W[i] * dt;
        }
        sw[i * 2] += dt * TAU * (1.3 + spd * 2.5); sw[i * 2 + 1] = 0.7 + Math.min(1.2, spd * 1.5);
        writeTRS(arr, i * 16, P[k], P[k + 1], P[k + 2], Y[i], clamp(-V[k + 1] * 0.4, -0.5, 0.5), 0, S[i]);
      }
      mesh.visible = any;
      if (dirty) { mesh.instanceMatrix.needsUpdate = true; swim.needsUpdate = true; }
    },
  };
}

// ---- garden eels in sand patches ---------------------------------------------------------------
function createGardenEels(scene, A, world, rng, field = null) {
  const cols = [], items = [];
  // a field (outer reef sites) is one wide colony; otherwise small colonies on the sand patches
  const patches = field ? [{ x: field.x, z: field.z, r: field.r, big: true }] : spread(A.sand, 6, 8);
  for (const s of patches) {
    const c = { x: s.x, z: s.z, r: s.big ? s.r : Math.min(s.r, 3.6), i0: items.length, i1: 0, shown: false, yaw: 0.6 + (rng() - 0.5) * 0.6 };
    const want = s.big ? Math.round(clamp(c.r * c.r * 0.55, 40, 170)) : Math.round(clamp(c.r * 5, 10, 22));
    for (let tries = 0; tries < want * 20 && items.length - c.i0 < want; tries++) {
      const a = rng() * TAU, rr = Math.sqrt(rng()) * c.r * 0.85, x = c.x + Math.sin(a) * rr, z = c.z + Math.cos(a) * rr;
      let ok = true; for (let j = c.i0; j < items.length; j++) if ((items[j].x - x) ** 2 + (items[j].z - z) ** 2 < 0.16) { ok = false; break; }
      if (ok) items.push({ x, z, y: world.groundAt(x, z) - 0.02, h: 0.5 + rng() * 0.3, splendid: rng() < 0.3 });
    }
    c.i1 = items.length; cols.push(c);
  }
  const n = items.length;
  const mat = lifeMat('geel', {
    vdecl: 'attribute vec4 aAnim; varying vec3 vRlP;',
    vert: `{ float h = aP.x, ext = aAnim.x;
      float y = h - (1.0 - ext) * 1.05;
      float vis = max(y, 0.0), ph = uTime * 1.25 + aAnim.y;
      float rim = y < -0.03 ? 0.0 : 1.0;
      transformed.xz *= rim;
      transformed.y = y;
      transformed.z += 0.22 * vis * vis + sin(ph + vis * 2.6) * 0.1 * vis * vis;
      transformed.x += cos(ph * 0.8 + vis * 2.0) * 0.07 * vis * vis; }
      vRlP = position;`,
    fdecl: `varying vec3 vRlP;\n${NOISE_GLSL}`,
    frag: 'diffuseColor.rgb *= 1.0 - 0.85 * rlSpots(vRlP * vec3(1.0, 0.4, 1.0), 0.035, 0.32) * step(vRlP.y, 0.97);',
  });
  const mesh = makeInstanced(gardenEelGeo(), mat, n, 'garden-eel', { anim: 2, colors: true });
  mesh.receiveShadow = true; scene.add(mesh);
  const anim = mesh.geometry.getAttribute('aAnim'), an = anim.array, arr = mesh.instanceMatrix.array;
  const ext = new Float32Array(n), wait = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const it = items[i], c = cols.find((q) => i >= q.i0 && i < q.i1);
    writeTRS(arr, i * 16, it.x, it.y, it.z, c.yaw + (rng() - 0.5) * 0.4, 0, 0, it.h);
    mesh.setColorAt(i, it.splendid ? C('#ffb066') : C('#ffffff'));
    ext[i] = 1; an[i * 2] = 1; an[i * 2 + 1] = rng() * TAU;
  }
  mesh.instanceColor.needsUpdate = true; mesh.instanceMatrix.needsUpdate = true;
  return {
    mesh, count: n,
    /** others: array of {x, y, z} things passing over (rays, turtles) */
    update(F, rnd, others) {
      let any = false;
      const dt = F.dt, nightTarget = 1 - 0.8 * sstep(0.4, 0.8, F.night);
      for (let ci = 0; ci < cols.length; ci++) {
        const c = cols[ci];
        const vis = F.close && nearFocus(F, c.x, c.z, R_NEAR + 10) && inView(F, c.x, world.groundAt(c.x, c.z) + 0.4, c.z, c.r + 1);
        if (!vis) { c.shown = false; continue; }
        c.shown = true; any = true;
        for (let i = c.i0; i < c.i1; i++) {
          const it = items[i];
          let threat = diverDist(F, it.x, it.y + 0.4, it.z) < 4.2 + Math.min(F.dsp, 2) * 1.2;
          for (let o = 0; o < others.length && !threat; o++) { const q = others[o]; if ((q.x - it.x) ** 2 + (q.z - it.z) ** 2 < 4 && q.y - it.y < 2.5) threat = true; }
          if (threat) wait[i] = 1.5 + rnd() * 3;
          else wait[i] -= dt;
          const target = wait[i] > 0 ? 0 : nightTarget;
          ext[i] += (target - ext[i]) * lerpK(target < ext[i] ? 5 : 0.7, dt);
          an[i * 2] = ext[i];
        }
      }
      mesh.visible = any;
      if (any) anim.needsUpdate = true;
    },
  };
}

// ---- moray eels in holes -------------------------------------------------------------------------
function createMorays(scene, A, world, rng) {
  // Where the terrain height field covers a hole's mouth, move the moray out along the hole normal until it is clear.
  const holes = [];
  for (const h of spread(A.holes, 12, 5)) {
    if (holes.length >= 8) break;
    let t = 0; while (t < 1.2 && world.groundAt(h.x + h.nx * t, h.z + h.nz * t) > h.y + h.ny * t - 0.12) t += 0.1;
    if (t >= 1.2) continue;
    holes.push({ x: h.x + h.nx * Math.max(0, t - 0.05), y: h.y + h.ny * Math.max(0, t - 0.05), z: h.z + h.nz * Math.max(0, t - 0.05), nx: h.nx, ny: h.ny, nz: h.nz, src: h });
  }
  const n = holes.length;
  const mat = lifeMat('moray', {
    side: THREE.DoubleSide,
    vdecl: 'attribute vec4 aAnim; ' + MORAY_GLSL.vdecl,
    vert: `{ vec3 p = transformed;
      if (aP.x > 0.0) {   // lower jaw (and half as far the mouth lining): rotate about the hinge
        float a = aAnim.y * 0.55 * aP.x; vec2 d = p.yz - vec2(0.0, -${MORAY_HINGE});
        p.yz = vec2(0.0, -${MORAY_HINGE}) + vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a));
      }
      p.z += aAnim.x * 1.15;
      p.z = max(p.z, -0.32);   // the part still inside the hole folds away
      float z0 = p.z, rlOut = clamp(z0, 0.0, 1.2);
      float inside = smoothstep(-0.3, 0.02, z0);
      p.xy *= mix(0.05, 1.0, inside);
      p.x += sin(uTime * 1.5 + aAnim.w - z0 * 3.0) * 0.035 * rlOut;
      float ya = aAnim.z * smoothstep(0.0, 0.9, z0);
      p.xz = vec2(p.x * cos(ya) + p.z * sin(ya), -p.x * sin(ya) + p.z * cos(ya));
      transformed = p; }`,
    color: MORAY_GLSL.vert,
    fdecl: MORAY_GLSL.fdecl, frag: MORAY_GLSL.frag,
  });
  const mesh = makeInstanced(addMorayColours(morayGeometry(MORAY_LEN), Math.max(1, n)), mat, n, 'moray', { anim: 4 });
  mesh.userData.noAvoid = true;   // held in its hole: avoid.js must not steer it (it lifted morays metres out of their holes)
  scene.add(mesh);
  const anim = mesh.geometry.getAttribute('aAnim'), an = anim.array, arr = mesh.instanceMatrix.array;
  const ext = new Float32Array(n), want = new Float32Array(n), timer = new Float32Array(n), scared = new Float32Array(n), look = new Float32Array(n), gape = new Float32Array(n), shown = new Uint8Array(n);
  for (let i = 0; i < n; i++) {   // green morays, every third a spotted one; lengths from the species data
    const h = holes[i], yaw = Math.atan2(h.nx, h.nz), rx = -Math.asin(clamp(h.ny, -0.8, 0.8));
    const kind = MORAY_KINDS[i % 3 === 2 ? 1 : 0], sz = (speciesById(kind.id) || {}).size || [1.2, 1.8];
    writeTRS(arr, i * 16, h.x, h.y, h.z, yaw, rx, 0, (sz[0] + (sz[1] - sz[0]) * rng()) / MORAY_LEN);
    setMorayColours(mesh.geometry, i, kind, 0.9 + (i % 4) * 0.06);
    want[i] = 0.4; timer[i] = rng() * 6; an[i * 4 + 3] = rng() * TAU;
  }
  const saved = new Float32Array(arr);   // the resting matrices (hidden ones are swapped in and out)
  for (let i = 0; i < n; i++) writeHidden(arr, i * 16);
  return {
    mesh, count: n, holes,
    update(F, rnd) {
      let any = false, dirty = false;
      const dt = F.dt, night = sstep(0.4, 0.8, F.night);
      for (let i = 0; i < n; i++) {
        const h = holes[i];
        const vis = F.close && nearFocus(F, h.x, h.z, R_NEAR + 10) && inView(F, h.x, h.y, h.z, 2);
        if (!vis) { if (shown[i]) { writeHidden(arr, i * 16); shown[i] = 0; dirty = true; } continue; }
        if (!shown[i]) { for (let k = 0; k < 16; k++) arr[i * 16 + k] = saved[i * 16 + k]; shown[i] = 1; dirty = true; }
        any = true;
        const hx = h.x + h.nx * 0.5, hz = h.z + h.nz * 0.5, dd = diverDist(F, hx, h.y, hz);
        timer[i] -= dt; scared[i] -= dt;
        if (dd < 2.3 || (dd < 5.5 && F.dsp > 1.7)) { scared[i] = 3 + rnd() * 4; gape[i] = 1; }
        if (timer[i] <= 0) { want[i] = night > 0.5 ? 0.8 + rnd() * 0.25 : 0.25 + rnd() * 0.4; timer[i] = 4 + rnd() * 9; }
        let target = want[i];
        if (scared[i] > 0) target = 0.0; else if (dd < 9) target = Math.max(target, 0.5);   // curious: lean out to watch
        ext[i] += (target - ext[i]) * lerpK(target < ext[i] ? 6 : 0.7, dt);
        // look toward the diver (relative to the hole's facing), else a slow scan
        let lookT = Math.sin(F.t * 0.35 + an[i * 4 + 3]) * 0.35;
        if (dd < 9 && scared[i] <= 0) { const yaw = Math.atan2(h.nx, h.nz); lookT = clamp(wrapA(Math.atan2(F.dx - h.x, F.dz - h.z) - yaw), -0.7, 0.7); }
        look[i] += (lookT - look[i]) * lerpK(2, dt);
        gape[i] = Math.max(0, gape[i] - dt * 0.8);
        const breath = 0.5 + 0.5 * Math.sin(F.t * TAU / 2.7 + an[i * 4 + 3]);
        an[i * 4] = ext[i]; an[i * 4 + 1] = 0.12 + 0.55 * breath * breath + gape[i] * 0.5; an[i * 4 + 2] = look[i];
      }
      mesh.visible = any;
      if (any) anim.needsUpdate = true;
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---- crabs ---------------------------------------------------------------------------------------
function createCrabs(scene, A, world, rng, fx) {
  const homes = [];
  for (const h of A.heads.slice(0, 10)) homes.push({ x: h.x, z: h.z, r: h.r + 0.8, rock: true });
  for (const s of A.sand.slice(0, 4)) homes.push({ x: s.x, z: s.z, r: s.r * 0.8, rock: false });
  for (const h of A.holes.slice(0, 6)) homes.push({ x: h.x + h.nx * 0.6, z: h.z + h.nz * 0.6, r: 1.2, rock: true });
  const n = Math.min(22, homes.length * 2);
  const mat = lifeMat('crab', {
    vdecl: 'attribute vec4 aAnim;',
    vert: `{ float ph = aAnim.x + aP.y, amp = aAnim.y;
      if (aP.x > 0.5) {   // legs: swing and lift
        float sw = sin(ph) * 0.35 * amp, lift = max(0.0, cos(ph)) * 0.035 * amp;
        vec2 r = vec2(transformed.x - aP.z * 0.11, transformed.z);
        transformed.x = aP.z * 0.11 + r.x * cos(sw) - r.y * sin(sw);
        transformed.z = r.x * sin(sw) + r.y * cos(sw);
        transformed.y += lift * smoothstep(0.03, 0.1, abs(transformed.x));
      }
      if (aP.w > 0.5) {   // claws: idle pinching, raised when threatened
        float raise = aAnim.z;
        transformed.y += (0.05 * raise + 0.008 * sin(uTime * 3.0 + aP.z)) * smoothstep(0.08, 0.2, transformed.z);
        transformed.z += 0.03 * raise;
      }
      transformed.y += sin(ph * 2.0) * 0.006 * amp; }`,
  });
  const mesh = makeInstanced(crabGeo(), mat, n, 'crab', { anim: 3, colors: true });
  scene.add(mesh);
  const anim = mesh.geometry.getAttribute('aAnim'), an = anim.array, arr = mesh.instanceMatrix.array;
  const st = [];
  const tints = [C('#e0472f'), C('#f07a2a'), C('#d65a8a'), C('#e8d6b0'), C('#c94030'), C('#7a5fd0')];
  for (let i = 0; i < n; i++) {
    const hm = homes[i % homes.length], a = rng() * TAU, rr = hm.r * (0.6 + rng() * 0.5), x = hm.x + Math.sin(a) * rr, z = hm.z + Math.cos(a) * rr;
    st.push({ hm, x, z, y: world.groundAt(x, z), yaw: rng() * TAU, tx: x, tz: z, side: 1, speed: 0, mode: 0, timer: rng() * 3, phase: rng() * TAU, claw: 0, scale: 0.75 + rng() * 0.6, shown: false, puff: 0 });
    mesh.setColorAt(i, hm.rock ? tints[i % 3 === 0 ? 2 : i % 2 ? 0 : 4] : i % 2 ? tints[3] : tints[1]);
  }
  mesh.instanceColor.needsUpdate = true;
  return {
    mesh, count: n, state: st,
    update(F, rnd) {
      let any = false, dirty = false;
      const dt = F.dt, active = 0.6 + 0.8 * F.night;   // crabs roam more at night
      for (let i = 0; i < n; i++) {
        const c = st[i];
        const vis = F.close && nearFocus(F, c.x, c.z, R_NEAR) && inView(F, c.x, c.y, c.z, 0.6);
        if (!vis) { if (c.shown) { writeHidden(arr, i * 16); c.shown = false; dirty = true; } continue; }
        c.shown = true; any = true; dirty = true;
        const dd = diverDist(F, c.x, c.y, c.z);
        c.timer -= dt;
        if (c.mode !== 2 && dd < 2.8 + F.dsp * 0.6) {   // flee sideways, away from the diver, toward cover
          const ax = c.x - F.dx, az = c.z - F.dz, l = Math.hypot(ax, az) || 1;
          c.tx = c.x + ax / l * 2.6; c.tz = c.z + az / l * 2.6; c.mode = 2; c.timer = 3;
          c.side = Math.cos(c.yaw) * ax / l - Math.sin(c.yaw) * az / l >= 0 ? 1 : -1;
        } else if (c.timer <= 0) {
          if (c.mode === 2 || c.mode === 3) { c.mode = c.mode === 2 ? 3 : 0; c.timer = c.mode === 3 ? 3 + rnd() * 4 : 0.5; }
          else if (c.mode === 0 && rnd() < 0.55 * active) {
            const a = rnd() * TAU, rr = c.hm.r * (0.5 + rnd() * 0.8 * active);
            c.tx = c.hm.x + Math.sin(a) * rr; c.tz = c.hm.z + Math.cos(a) * rr; c.mode = 1; c.timer = 6;
            const dx = c.tx - c.x, dz = c.tz - c.z, l = Math.hypot(dx, dz) || 1;
            c.side = Math.cos(c.yaw) * dx / l - Math.sin(c.yaw) * dz / l >= 0 ? 1 : -1;
          } else { c.mode = 0; c.timer = 1 + rnd() * 3 / active; }
        }
        let want = 0;
        if (c.mode === 1 || c.mode === 2) {
          const dx = c.tx - c.x, dz = c.tz - c.z, l = Math.hypot(dx, dz);
          if (l < 0.08) { c.timer = 0; }
          else {
            want = c.mode === 2 ? 1.5 : 0.32 * (0.8 + 0.4 * F.night);
            // body turns so that its side (local x * side) points along the path
            const yawT = Math.atan2(-dz * c.side, dx * c.side);
            c.yaw = turnTo(c.yaw, yawT, dt * (c.mode === 2 ? 8 : 2.5));
            const step = Math.min(l, c.speed * dt);
            c.x += dx / l * step; c.z += dz / l * step; c.y = fx.ground(c.x, c.z);
          }
        }
        c.speed += (want - c.speed) * lerpK(6, dt);
        c.phase += dt * c.speed * 30;
        c.claw += ((c.mode === 3 || (c.mode === 2 && dd < 2)) ? 1 - c.claw : -c.claw) * lerpK(5, dt);
        if (c.mode === 2 && c.speed > 0.8) { c.puff -= dt; if (c.puff <= 0) { c.puff = 0.12; fx.puff(c.x, c.y + 0.05, c.z, 0.35, 0.6); } }
        an[i * 3] = c.phase; an[i * 3 + 1] = Math.min(1, c.speed * 3); an[i * 3 + 2] = c.claw;
        writeTRS(arr, i * 16, c.x, c.y, c.z, c.yaw, 0, 0, c.scale);
      }
      mesh.visible = any;
      if (dirty) { mesh.instanceMatrix.needsUpdate = true; anim.needsUpdate = true; }
    },
  };
}

// ---- bottom critters: starfish, urchins, sea cucumbers, nudibranchs ------------------------------
function createBottom(scene, A, world, rng) {
  const g = (x, z) => world.groundAt(x, z);
  const around = (cx, cz, r0, r1) => { const a = rng() * TAU, r = r0 + rng() * (r1 - r0); return [cx + Math.sin(a) * r, cz + Math.cos(a) * r]; };
  const kinds = [];
  function kind(name, geo, mat, items, anim, colorOf, moving) {
    const n = items.length, mesh = makeInstanced(geo, mat, n, name, { anim, colors: true });
    scene.add(mesh);
    items.forEach((it, i) => mesh.setColorAt(i, colorOf(it, i)));
    mesh.instanceColor.needsUpdate = true;
    const k = { name, mesh, items, n, moving, shown: new Uint8Array(n), anim: anim ? mesh.geometry.getAttribute('aAnim') : null };
    kinds.push(k); return k;
  }
  // starfish
  const stars = [];
  for (const s of A.sand.slice(0, 5)) for (let j = 0; j < 2; j++) { const [x, z] = around(s.x, s.z, 0.5, s.r); stars.push({ x, z, yaw: rng() * TAU, s: 0.8 + rng() * 0.6, c: j }); }
  for (const h of A.heads.slice(0, 8)) { const [x, z] = around(h.x, h.z, h.r * 0.9, h.r + 1.2); stars.push({ x, z, yaw: rng() * TAU, s: 0.8 + rng() * 0.6, c: 2 + (stars.length % 2) }); }
  // more of both at the foot of the heads, where the sand meets the rock (their own dice, so that nothing else on the reef moves)
  const r2 = mulberry(9071), foot = (h, m) => { const a = r2() * TAU, q = h.r + m * r2(); return [h.x + Math.sin(a) * q, h.z + Math.cos(a) * q, a]; };
  for (const h of A.heads.slice(0, 12)) { const [x, z] = foot(h, 1.4); stars.push({ x, z, yaw: r2() * TAU, s: 0.8 + r2() * 0.7, c: (r2() * 4) | 0 }); }
  const starCols = [C('#3f74e8'), C('#ff6a3d'), C('#9b5fe0'), C('#ff9e3d')];
  kind('starfish', starfishGeo(), lifeMat('star', {
    vert: 'transformed.y += aP.x * aP.x * (0.25 + 0.15 * sin(uTime * 0.4 + instanceMatrix[3].x * 2.0 + atan(position.x, position.z) * 2.0));',
  }), stars, 0, (it) => starCols[it.c], false);
  // urchins: tucked against rock by day, out in the open at night
  const urch = [];
  for (const h of A.holes.slice(0, 8)) for (let j = 0; j < 2; j++) { const a = rng() * TAU; urch.push({ hx: h.x - h.nx * 0.2 + Math.sin(a) * 0.4, hz: h.z - h.nz * 0.2 + Math.cos(a) * 0.4, ox: h.nx * (1 + rng()), oz: h.nz * (1 + rng()), s: 0.8 + rng() * 0.5 }); }
  for (const l of A.ledges.slice(0, 6)) for (let j = 0; j < 2; j++) { const a = rng() * TAU; urch.push({ hx: l.x + Math.sin(a) * 0.5, hz: l.z + Math.cos(a) * 0.5, ox: Math.sin(a) * 1.1, oz: Math.cos(a) * 1.1, s: 0.8 + rng() * 0.5 }); }
  for (const u of urch) { u.x = u.hx; u.z = u.hz; u.yaw = rng() * TAU; }
  for (const h of A.heads.slice(0, 10)) { const [x, z, a] = foot(h, 0.3); urch.push({ x, z, hx: x, hz: z, ox: Math.sin(a) * 1.2, oz: Math.cos(a) * 1.2, s: 0.7 + r2() * 0.5, yaw: r2() * TAU }); }
  kind('urchin', urchinGeo(), lifeMat('urchin', {
    vert: 'transformed.xz += vec2(sin(uTime * 1.1 + aP.y * 1.7), cos(uTime * 0.9 + aP.y * 2.3)) * 0.035 * aP.x * aP.x;',
  }), urch, 0, (it, i) => (i % 3 === 0 ? C('#6e3488') : i % 3 === 1 ? C('#33293c') : C('#a03a44')), true);
  // sea cucumbers on sand: inch along with a peristaltic wave
  const cuc = [];
  for (const s of A.sand.slice(0, 5)) for (let j = 0; j < 2; j++) { const [x, z] = around(s.x, s.z, 0.3, s.r * 0.8); cuc.push({ x, z, cx: s.x, cz: s.z, r: s.r * 0.85, yaw: rng() * TAU, s: 0.9 + rng() * 0.5, sp: 0.012 + rng() * 0.01 }); }
  kind('cucumber', cucumberGeo(), lifeMat('cuc', {
    vdecl: 'varying vec3 vRlP;',
    vert: `{ float w = sin(aP.x * 22.0 - uTime * 1.4 + instanceMatrix[3].x); transformed.xy *= 1.0 + 0.12 * w; transformed.z *= 1.0 - 0.04 * w; }
      vRlP = position;`,
    fdecl: `varying vec3 vRlP;\n${NOISE_GLSL}`,
    frag: 'diffuseColor.rgb *= 0.75 + 0.5 * rlSpots(vRlP, 0.045, 0.4);',
  }), cuc, 0, (it, i) => (i % 3 === 0 ? C('#d9c49a') : i % 3 === 1 ? C('#3a2c26') : C('#7a4a2e')), true);
  // nudibranchs: bright, slow, frilly
  const nud = [];
  const nudSpots = A.ledges.slice(0, 6).concat(A.heads.slice(0, 6).map((h) => ({ x: h.x + h.r, z: h.z })));
  for (const l of nudSpots) { const [x, z] = around(l.x, l.z, 0.2, 1.2); nud.push({ x, z, cx: x, cz: z, r: 0.8, yaw: rng() * TAU, s: 1.6 + rng() * 0.6, sp: 0.03 + rng() * 0.02, pal: nud.length % 4 }); }
  const nudBody = [C('#8a4dff'), C('#2f6bff'), C('#fff4ea'), C('#141418')], nudEdge = [[1, 0.55, 0.1], [1, 0.85, 0.1], [1, 0.45, 0.15], [1, 0.75, 0.05]];
  const nk = kind('nudibranch', nudibranchGeo(), lifeMat('nudi', {
    vdecl: 'attribute vec4 aAnim;',
    vert: 'transformed.y += aP.x * sin(aP.z * 6.0 + uTime * 3.0) * 0.009; transformed.x *= 1.0 + aP.x * 0.12 * sin(aP.z * 5.0 - uTime * 2.0);',
    color: 'vColor.rgb = mix(vColor.rgb, aAnim.rgb, aP.x > 0.5 || (aP.y > 0.5 && aP.x < 0.5 && position.y > 0.06) ? 1.0 : 0.0);',
  }), nud, 3, (it) => nudBody[it.pal], true);
  for (let i = 0; i < nud.length; i++) nk.anim.array.set(nudEdge[nud[i].pal], i * 3);
  nk.anim.needsUpdate = true;
  for (const k of kinds) for (const it of k.items) { it.y = g(it.x, it.z); it.yt = 0; }
  return {
    kinds, count: kinds.reduce((s, k) => s + k.n, 0),
    update(F) {
      const dt = F.dt, night = sstep(0.35, 0.8, F.night);
      for (let ki = 0; ki < kinds.length; ki++) {
        const k = kinds[ki];
        let any = false, dirty = false;
        const arr = k.mesh.instanceMatrix.array;
        for (let i = 0; i < k.n; i++) {
          const it = k.items[i];
          const vis = F.close && nearFocus(F, it.x, it.z, R_NEAR) && inView(F, it.x, it.y, it.z, 0.5);
          if (!vis) { if (k.shown[i]) { writeHidden(arr, i * 16); k.shown[i] = 0; dirty = true; } continue; }
          any = true;
          if (k.moving) {
            if (k.name === 'urchin') {   // drift out of the crevice at night
              const tx = it.hx + it.ox * night, tz = it.hz + it.oz * night;
              if (Math.abs(tx - it.x) + Math.abs(tz - it.z) > 0.002 || !k.shown[i]) { it.x += (tx - it.x) * lerpK(0.4, dt); it.z += (tz - it.z) * lerpK(0.4, dt); it.y = world.groundAt(it.x, it.z); dirty = true; }
              else if (k.shown[i]) continue;
            } else {   // crawl slowly, turning back toward the middle of its patch
              const dx = it.cx - it.x, dz = it.cz - it.z;
              if (dx * dx + dz * dz > it.r * it.r) it.yaw = turnTo(it.yaw, Math.atan2(dx, dz), dt * 0.4);
              else it.yaw += Math.sin(F.t * 0.1 + i) * dt * 0.15;
              const sp = it.sp * (k.name === 'cucumber' ? 1 : 0.7 + night * 0.6);
              it.x += Math.sin(it.yaw) * sp * dt; it.z += Math.cos(it.yaw) * sp * dt;
              it.yt -= dt; if (it.yt <= 0) { it.y = world.groundAt(it.x, it.z); it.yt = 0.5; }
              dirty = true;
            }
          } else if (k.shown[i]) continue;
          k.shown[i] = 1; dirty = true;
          writeTRS(arr, i * 16, it.x, it.y, it.z, it.yaw, 0, 0, it.s);
        }
        k.mesh.visible = any;
        if (dirty) k.mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

// ---- cleaner shrimp stations ------------------------------------------------------------------------
function createShrimp(scene, A, rng) {
  const heads = A.heads.slice().sort((a, b) => b.r - a.r).slice(0, 3), list = [];
  for (const h of heads) for (let j = 0; j < 5; j++) { const a = j / 5 * TAU + rng() * 0.5, r = h.r * (0.25 + rng() * 0.25); list.push({ h, x: h.x + Math.sin(a) * r, z: h.z + Math.cos(a) * r, y: h.y - 0.05 - rng() * 0.25, yaw: a + Math.PI, ph: rng() * TAU, ox: 0, oz: 0 }); }
  const n = list.length;
  const mat = lifeMat('shrimp', {
    vert: 'transformed.y += aP.x * aP.x * sin(uTime * 4.0 + aP.y * 1.3 + instanceMatrix[3].x * 3.0) * 0.05; transformed.x += aP.x * aP.x * cos(uTime * 3.1 + aP.y) * 0.04;',
  });
  const mesh = makeInstanced(shrimpGeo(), mat, n, 'shrimp');
  scene.add(mesh);
  const arr = mesh.instanceMatrix.array, shown = new Uint8Array(n);
  return {
    mesh, count: n, heads,
    update(F) {
      let any = false, dirty = false;
      const dt = F.dt;
      for (let i = 0; i < n; i++) {
        const s = list[i];
        const vis = F.close && nearFocus(F, s.x, s.z, R_NEAR) && inView(F, s.x, s.y, s.z, 0.4);
        if (!vis) { if (shown[i]) { writeHidden(arr, i * 16); shown[i] = 0; dirty = true; } continue; }
        shown[i] = 1; any = true; dirty = true;
        const dd = diverDist(F, s.x, s.y, s.z), keen = dd < 3 ? 1 : 0, busy = s.h.client ? 1 : 0;   // "come and be cleaned": they step toward the diver and sway
        const tx = keen ? clamp((F.dx - s.x) * 0.15, -0.35, 0.35) : 0, tz = keen ? clamp((F.dz - s.z) * 0.15, -0.35, 0.35) : 0;
        s.ox += (tx - s.ox) * lerpK(2, dt); s.oz += (tz - s.oz) * lerpK(2, dt);
        const sway = Math.sin(F.t * (keen ? 6 : busy ? 4.5 : 1.6) + s.ph) * (keen ? 0.5 : busy ? 0.4 : 0.18);   // (busy: a fish hangs over them to be cleaned)
        const yaw = keen ? Math.atan2(F.dx - s.x, F.dz - s.z) + sway : s.yaw + sway;
        writeTRS(arr, i * 16, s.x + s.ox, s.y + Math.abs(Math.sin(F.t * 2 + s.ph)) * 0.02 * (1 + keen * 2), s.z + s.oz, yaw, -0.2, sway * 0.3, 1.5);
      }
      mesh.visible = any;
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---- pufferfish and boxfish: slow bumbling hoverers ----------------------------------------------------
function createBumblers(scene, A, world, rng, sp, count, canPuff) {
  const heads = A.heads, n = Math.min(count, heads.length);
  const mesh = buildSpeciesMesh(sp, Math.max(1, n));
  mesh.name = 'reeflife-' + sp.id; mesh.castShadow = false;
  for (let i = 0; i < mesh.count; i++) writeHidden(mesh.instanceMatrix.array, i * 16);
  scene.add(mesh);
  const swim = mesh.geometry.getAttribute('aSwim'), sw = swim.array, arr = mesh.instanceMatrix.array;
  const st = [];
  for (let i = 0; i < n; i++) {
    const h = heads[(i * 3 + (canPuff ? 1 : 2)) % heads.length];
    st.push({ h, x: h.x + h.r, y: h.y + 0.5, z: h.z, yaw: rng() * TAU, tx: h.x, ty: h.y + 0.5, tz: h.z, timer: 0, speed: 0, w: 0, inflate: 0, puffT: 0, s: (sp.show ?? 1) * (0.9 + rng() * 0.25), shown: false, wob: rng() * TAU });
    sw[i * 2] = rng() * TAU; sw[i * 2 + 1] = 1;
  }
  return {
    mesh, count: n, state: st,
    update(F, rnd) {
      let any = false, dirty = false;
      const dt = F.dt, rest = sstep(0.4, 0.8, F.night);
      for (let i = 0; i < n; i++) {
        const f = st[i];
        const vis = nearFocus(F, f.x, f.z, F.close ? R_NEAR + 15 : 0) && inView(F, f.x, f.y, f.z, 1);
        if (!vis) { if (f.shown) { writeHidden(arr, i * 16); f.shown = false; dirty = true; } continue; }
        f.shown = true; any = true; dirty = true;
        const dd = diverDist(F, f.x, f.y, f.z);
        f.timer -= dt;
        if (canPuff && dd < 1.6 && (F.dsp > 1.0 || dd < 1.0) && f.puffT <= 0) f.puffT = 6;
        f.puffT -= dt;
        f.inflate += ((f.puffT > 0 ? 1 : 0) - f.inflate) * lerpK(f.puffT > 0 ? 7 : 0.8, dt);
        if (f.timer <= 0) {
          f.timer = 3 + rnd() * 5;
          if (rest > 0.5) { f.tx = f.h.x + f.h.r * 0.8; f.tz = f.h.z; f.ty = Math.max(world.groundAt(f.tx, f.tz) + 0.35, f.h.y - 0.6); }
          else if (rnd() < 0.15) { const h2 = heads[(rnd() * heads.length) | 0]; if (Math.hypot(h2.x - f.h.x, h2.z - f.h.z) < 22) f.h = h2; }
          if (rest <= 0.5) { const a = rnd() * TAU, r = f.h.r + 0.5 + rnd() * 1.5; f.tx = f.h.x + Math.sin(a) * r; f.tz = f.h.z + Math.cos(a) * r; f.ty = f.h.y + 0.2 + rnd() * 1.0; }
        }
        let tx = f.tx, ty = f.ty, tz = f.tz, maxSp = 0.35 * (1 - rest * 0.8);
        if (dd < 3 || f.puffT > 0) { const l = Math.max(dd, 0.1); tx = f.x + (f.x - F.dx) / l * 2; tz = f.z + (f.z - F.dz) / l * 2; maxSp = f.inflate > 0.5 ? 0.25 : 0.6; }
        const dx = tx - f.x, dy = ty - f.y, dz = tz - f.z, l = Math.hypot(dx, dz);
        const wantSp = l > 0.3 ? maxSp : 0;
        f.speed += (wantSp - f.speed) * lerpK(1.5, dt);
        let yawT = l > 0.3 ? Math.atan2(dx, dz) : f.yaw + Math.sin(F.t * 0.4 + f.wob) * 0.6;
        if (dd > 2.5 && dd < 6 && f.puffT <= 0 && rest < 0.5) yawT = Math.atan2(F.dx - f.x, F.dz - f.z);   // curious: turns to look
        { const want = clamp(wrapA(yawT - f.yaw) * 3, -1.6, 1.6); f.w += clamp(want - f.w, -8 * dt, 8 * dt); f.yaw += f.w * dt; }   // eased turn rate
        f.x += Math.sin(f.yaw) * f.speed * dt; f.z += Math.cos(f.yaw) * f.speed * dt;
        { const vm = Math.max(0.1, f.speed * 0.6); f.y += clamp(dy * lerpK(0.8, dt), -vm * dt, vm * dt) + Math.sin(F.t * 1.3 + f.wob) * 0.05 * dt; }   // it rises and sinks slowly, finning, not straight up past its own speed
        f.y = Math.max(f.y, world.groundAt(f.x, f.z) + 0.25);
        sw[i * 2] += dt * TAU * (0.9 + f.speed * 2.5) * (1 - rest * 0.6); sw[i * 2 + 1] = 0.8 + f.speed * 1.5;
        const inf = f.inflate, s = f.s;
        writeTRS(arr, i * 16, f.x, f.y, f.z, f.yaw, Math.sin(F.t * 0.9 + f.wob) * 0.12, Math.sin(F.t * 1.1 + f.wob) * 0.08, s * (1 + 0.85 * inf), s * (1 + 0.85 * inf), s * (1 + 0.3 * inf));
      }
      mesh.visible = any;
      if (dirty) { mesh.instanceMatrix.needsUpdate = true; swim.needsUpdate = true; }
    },
  };
}

// ---- octopus ---------------------------------------------------------------------------------------------
function createOctopus(scene, A, world, rng, fx) {
  const R0 = A.heads[0];   // anchors are sorted: the first head is near the middle of the reef
  const morayHoles = spread(A.holes, 12, 5);   // keep out of the morays' holes
  const dens = spread(A.holes.filter((h) => !morayHoles.includes(h)), 12, 4).map((h) => ({ x: h.x + h.nx * 0.7, z: h.z + h.nz * 0.7, r: 0.6, hx: h.x, hz: h.z }))
    .concat(A.caves.map((c) => ({ x: c.x + (c.nx ?? 0) * 0.5, z: c.z + (c.nz ?? 0) * 0.5, r: 1 })), A.ledges)
    .filter((d) => Math.hypot(d.x - R0.x, d.z - R0.z) < 40);
  if (!dens.length) dens.push({ x: R0.x + R0.r + 0.5, z: R0.z, r: 1 });
  const U = { uCol: { value: new THREE.Color('#8f8577') }, uMottle: { value: 0.6 }, uWalk: { value: 0 }, uJet: { value: 0 }, uCurl: { value: 1 }, uGait: { value: 0 } };
  const mat = makeToonMaterial({
    vertexColors: true, side: THREE.DoubleSide, key: 'reef-octopus',
    onShader: (sh) => {
      Object.assign(sh.uniforms, U);
      sh.uniforms.uTime = SHARED.time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime; uniform float uWalk; uniform float uJet; uniform float uCurl; uniform float uGait;
          attribute vec4 aArm; varying vec3 vOP; varying float vSkin;`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          vec3 octP = position; vSkin = 1.0;
          if (aArm.x < 0.0) {
            vSkin = aArm.z;
            if (aArm.y > 0.5) { vec3 c = vec3(0.0, 0.17, -0.12); octP = c + (position - c) * (1.0 + 0.07 * sin(uTime * 2.4)) ; octP.z -= uJet * 0.05; }
          } else {
            float i = aArm.x, s = aArm.y;
            float th = i * 0.785398 + 0.392699;
            float w = sin(uGait + i * 1.9 - s * 3.0);
            float th2 = th + w * 0.3 * uWalk + sin(uTime * 0.7 + i * 2.3) * 0.08 + uCurl * s * s * 1.6;
            vec2 dir = vec2(sin(th2), cos(th2));
            float rr = 0.06 + s * 0.5 * (1.0 - 0.45 * uCurl);
            float yy = 0.03 - 0.025 * s + s * s * s * 0.12 * uCurl + max(0.0, w) * 0.06 * uWalk * s;
            vec3 spread = vec3(dir.x * rr, yy, dir.y * rr);
            vec3 jet = vec3(dir.x * (0.04 + 0.05 * s), 0.12 + dir.y * (0.03 + 0.04 * s), 0.02 + s * 0.6) + vec3(sin(uTime * 9.0 + i) * 0.02 * s, 0.0, 0.0);
            vec3 c = mix(spread, jet, uJet);
            vec3 tang = normalize(mix(vec3(dir.x, -0.05, dir.y), vec3(0.0, 0.0, 1.0), uJet));
            vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), tang)); vec3 up = cross(tang, side);
            vec3 nn = cos(aArm.z) * side + sin(aArm.z) * up;
            octP = c + nn * aArm.w; objectNormal = nn;
          }
          vOP = octP;`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = octP;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uCol; uniform float uMottle; varying vec3 vOP; varying float vSkin;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float rlN = sin(vOP.x * 31.0 + sin(vOP.z * 23.0)) * sin(vOP.z * 27.0 + sin(vOP.y * 37.0 + vOP.x * 9.0));
          vec3 rlSkin = uCol * (1.0 + uMottle * 0.5 * rlN);
          diffuseColor.rgb = mix(diffuseColor.rgb, rlSkin, vSkin);`);
    },
  });
  const mesh = new THREE.Mesh(octopusGeo(), mat);
  mesh.name = 'reeflife-octopus'; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.scale.setScalar(1.35);
  scene.add(mesh);
  const d0 = dens[0] ?? A.heads[0];
  const o = { x: d0.x, z: d0.z, y: world.groundAt(d0.x, d0.z), yaw: rng() * TAU, mode: 'den', timer: 5 + rng() * 10, den: 0, tx: 0, tz: 0, vx: 0, vy: 0, vz: 0, pitch: 0, w: 0, jetT: 0, alarm: 0, gait: 0, walk: 0, jet: 0, curl: 1 };
  const target = new THREE.Color(), cRock = C('#9a7d66'), cSand = C('#cdb68a'), cCoral = C('#b0745a'), cPale = C('#f2e9de'), cDark = C('#6e2620'), cHunt = C('#9a4a3a');
  const lastD = { x: 0, z: 0, ok: false };
  function pickDen(rnd, far) {
    let best = o.den, bd = far ? -1 : 1e9;
    for (let k = 0; k < 6; k++) {
      const j = (rnd() * dens.length) | 0, d = Math.hypot(dens[j].x - o.x, dens[j].z - o.z);
      if (j === o.den) continue;
      if (far ? d > bd && d < 30 : d > 4 && d < bd && d < 18) { bd = d; best = j; }
    }
    return best;
  }
  function sandNear(x, z) { let k = 0; for (let si = 0; si < A.sand.length; si++) { const s = A.sand[si]; const d = Math.hypot(s.x - x, s.z - z); if (d < s.r + 1) k = Math.max(k, 1 - d / (s.r + 1)); } return k; }
  return {
    mesh, state: o,
    update(F, rnd) {
      const dt = F.dt, night = sstep(0.4, 0.8, F.night);
      const dd = diverDist(F, o.x, o.y + 0.2, o.z);
      // approach speed of the diver toward the octopus
      let closing = 0;
      if (F.din && dd < 8) { const ux = (o.x - F.dx) / dd, uy = (o.y - F.dy) / dd, uz = (o.z - F.dz) / dd; closing = F.dvx * ux + F.dvy * uy + F.dvz * uz; }
      if (o.mode !== 'jet' && (dd < 1.3 || (dd < 5 && closing > 1.5))) {
        o.mode = 'jet'; o.jetT = 1.6;
        const l = Math.max(dd, 0.1), ux = (o.x - F.dx) / l, uz = (o.z - F.dz) / l;
        o.vx = ux * 5.5; o.vz = uz * 5.5; o.vy = 1.1;
        fx.ink(o.x, o.y + 0.25, o.z); fx.puff(o.x, o.y + 0.05, o.z, 0.8, 2.5); fx.puff(o.x, o.y + 0.05, o.z, 0.8, 2.5);
        o.alarm = 1;
      }
      o.timer -= dt;
      let walkT = 0, jetT = 0, curlT = 0, pitchT = 0, turned = false;
      if (o.mode === 'jet') {
        jetT = 1; o.jetT -= dt;
        const drag = Math.exp(-1.4 * dt); o.vx *= drag; o.vz *= drag; o.vy = o.vy * drag - 0.6 * dt;
        o.x += o.vx * dt; o.z += o.vz * dt; o.y += o.vy * dt;
        const gy = world.groundAt(o.x, o.z); if (o.y < gy + 0.1) { o.y = gy + 0.1; o.vy = 0; }
        o.y = Math.min(o.y, TIDE.y - 0.5);
        easeTurn(o, Math.atan2(-o.vx, -o.vz), 8, dt, 60); turned = true;   // mantle first
        pitchT = 0.5;
        if (o.jetT <= 0) { o.mode = 'settle'; o.timer = 8 + rnd() * 8; fx.puff(o.x, gy + 0.05, o.z, 0.6, 1.6); }
      } else if (o.mode === 'settle') {
        curlT = 0.8;
        const gy = world.groundAt(o.x, o.z); o.y += (gy - o.y) * lerpK(3, dt);
        if (o.timer <= 0) { o.mode = 'crawl'; o.den = pickDen(rnd, false); }
      } else if (o.mode === 'den') {
        curlT = 1;
        const d = dens[o.den]; o.x += (d.x - o.x) * lerpK(1, dt); o.z += (d.z - o.z) * lerpK(1, dt); o.y = world.groundAt(o.x, o.z);
        if (F.din && dd < 8) { easeTurn(o, Math.atan2(F.dx - o.x, F.dz - o.z), 0.8, dt); turned = true; }   // eyes on the diver
        if (o.timer <= 0) {
          o.mode = 'crawl'; o.den = pickDen(rnd, night > 0.5);
          if (night > 0.5 && rnd() < 0.5) { const h = A.heads[(rnd() * A.heads.length) | 0]; o.tx = h.x + h.r + 0.5; o.tz = h.z; o.hunt = true; } else o.hunt = false;
        }
      } else {   // crawl
        walkT = 1;
        const d = dens[o.den], tx = o.hunt ? o.tx : d.x, tz = o.hunt ? o.tz : d.z;
        const dx = tx - o.x, dz = tz - o.z, l = Math.hypot(dx, dz);
        if (l < 0.4) { o.mode = 'den'; o.timer = night > 0.5 ? 4 + rnd() * 6 : 18 + rnd() * 30; if (o.hunt) { o.hunt = false; } }
        else {
          easeTurn(o, Math.atan2(dx, dz), 1.2, dt); turned = true;
          const sp = 0.35 + 0.2 * night;
          o.x += Math.sin(o.yaw) * sp * dt; o.z += Math.cos(o.yaw) * sp * dt;
          o.y += (world.groundAt(o.x, o.z) - o.y) * lerpK(6, dt);
          o.gait += dt * 5;
        }
      }
      if (!turned) easeTurn(o, null, 8, dt, 20);   // (a turn under way runs down, it does not stop dead)
      o.pitch += (pitchT - o.pitch) * lerpK(jetT ? 10 : 4, dt);   // (it was set: a 0.5 rad step at the start and the end of a jet)
      o.walk += (walkT - o.walk) * lerpK(3, dt); o.jet += (jetT - o.jet) * lerpK(jetT ? 10 : 2, dt); o.curl += (curlT - o.curl) * lerpK(1.5, dt);
      // colour: match the bottom; flash pale then dark when alarmed; reddish when hunting at night
      const sn = sandNear(o.x, o.z);
      target.copy(cRock).lerp(cSand, sn);
      if (o.mode === 'crawl' && !sn) target.lerp(cCoral, 0.4);
      if (night > 0.5 && o.mode === 'crawl') target.lerp(cHunt, 0.6);
      o.alarm = Math.max(0, o.alarm - dt * 0.5);
      // at home in its den with a diver hovering close: it pours itself back into the crevice until things are quiet
      const hideT = o.mode === 'den' && F.din && (dd < 2.6 || (dd < 4.5 && closing > 0.4)) ? 1 : 0;
      if (hideT) o.hideHold = 4; else o.hideHold = Math.max(0, (o.hideHold ?? 0) - dt);
      o.hide = (o.hide ?? 0) + (((hideT || o.hideHold > 0) && o.mode === 'den' ? 1 : 0) - (o.hide ?? 0)) * lerpK(hideT ? 2.5 : 0.6, dt);
      if (o.hide > 0.3) target.lerp(cDark, 0.3);
      if (o.alarm > 0) target.copy(o.alarm > 0.8 ? cPale : cDark);
      U.uCol.value.lerp(target, lerpK(o.alarm > 0 ? 8 : 1.2, dt));
      U.uMottle.value += ((o.mode === 'jet' ? 0.1 : sn > 0.5 ? 0.35 : 0.75) - U.uMottle.value) * lerpK(2, dt);
      U.uWalk.value = o.walk; U.uJet.value = o.jet; U.uCurl.value = o.curl * (1 - o.jet); U.uGait.value = o.gait;
      const dn = dens[o.den], hk = o.hide ?? 0;
      mesh.position.set(o.x + (dn && dn.hx != null ? (dn.hx - o.x) * 0.8 * hk : 0), o.y - 0.12 * hk, o.z + (dn && dn.hz != null ? (dn.hz - o.z) * 0.8 * hk : 0));
      mesh.scale.setScalar(1.35 * (1 - 0.72 * hk)); mesh.rotation.set(o.pitch * o.jet * -0.6, o.yaw, 0, 'YXZ');
      mesh.visible = nearFocus(F, o.x, o.z, F.close ? R_NEAR + 10 : 0) && inView(F, o.x, o.y, o.z, 1.5);
      lastD.ok = true; lastD.x = o.x; lastD.z = o.z;
    },
  };
}

// ---- turtles ---------------------------------------------------------------------------------------------
function createTurtles(scene, A, world, rng, fx, count = 2) {
  const sp = SPECIES.find((s) => s.id === 'turtle');
  const mesh = buildSpeciesMesh(sp, count);
  mesh.name = 'reeflife-turtle'; mesh.castShadow = true;
  scene.add(mesh);
  const swim = mesh.geometry.getAttribute('aSwim'), sw = swim.array, arr = mesh.instanceMatrix.array;
  const heads = A.heads, rests = A.ledges.concat(A.caves);
  const st = [];
  for (let i = 0; i < count; i++) {
    const h = heads[(i * 5) % heads.length];
    st.push({ x: h.x + 3, y: h.y + 1, z: h.z, yaw: rng() * TAU, pitch: 0, roll: 0, speed: 0.5, w: 0, mode: 'travel', h, timer: 0, air: 30 + rng() * 60, stroke: 1, s: 1.05 + rng() * 0.2, bubbleT: 0 });
    sw[i * 2] = rng() * TAU;
  }
  const out = st;   // read by garden eels (things passing over)
  function nextHead(t, rnd) { for (let k = 0; k < 8; k++) { const h = heads[(rnd() * heads.length) | 0]; const d = Math.hypot(h.x - t.x, h.z - t.z); if (h !== t.h && d > 5 && d < 28) return h; } return heads[(rnd() * heads.length) | 0]; }
  return {
    mesh, state: st, others: out,
    update(F, rnd) {
      let any = false;
      const dt = F.dt, night = sstep(0.4, 0.8, F.night);
      for (let i = 0; i < count; i++) {
        const t = st[i];
        const gy = world.groundAt(t.x, t.z);
        t.timer -= dt; t.air -= dt; if (t.lookCool > 0) t.lookCool -= dt;
        const dd = diverDist(F, t.x, t.y, t.z);
        let tx = t.h.x, ty = t.h.y + 0.9, tz = t.h.z, sp = 0.55, stroke = 1, pitchT = 0;
        if (t.mode !== 'rise' && t.mode !== 'breathe' && t.air <= 0 && night < 0.5) { t.mode = 'rise'; }
        if (night > 0.5 && t.mode !== 'sleep' && t.mode !== 'rise' && t.mode !== 'breathe') { t.mode = 'tosleep'; const r = rests[i % Math.max(1, rests.length)] ?? t.h; t.rest = r; }
        if (night <= 0.5 && (t.mode === 'sleep' || t.mode === 'tosleep')) { t.mode = 'travel'; t.air = Math.min(t.air, 8); }
        switch (t.mode) {
          case 'travel': {
            const l = Math.hypot(tx - t.x, tz - t.z);
            if (l < 1.8) { t.mode = 'graze'; t.timer = 6 + rnd() * 10; }
            break;
          }
          case 'graze': {
            tx = t.h.x + Math.sin(F.t * 0.2 + i) * t.h.r * 0.5; tz = t.h.z + Math.cos(F.t * 0.2 + i) * t.h.r * 0.5;
            ty = t.h.y + 0.35 + Math.max(0, Math.sin(F.t * 1.7 + i)) * 0.12; sp = 0.08; stroke = 0.3; pitchT = -0.35;   // nose down, pecking
            // a quiet diver close by: it lifts its head and looks for a few seconds, then goes back to grazing
            if (F.din && dd < 6 && F.dsp < 1.2 && !(t.look > 0) && !(t.lookCool > 0)) { t.look = 3 + rnd() * 2; t.lookCool = 14 + rnd() * 10; }
            if (t.look > 0) { t.look -= dt; pitchT = 0.35; sp = 0; stroke = 0.15; tx = t.x + (F.dx - t.x) * 0.2; tz = t.z + (F.dz - t.z) * 0.2; }
            if (t.timer <= 0) { t.h = nextHead(t, rnd); t.mode = 'travel'; }
            break;
          }
          case 'rise': {
            tx = t.x + Math.sin(t.yaw) * 4; tz = t.z + Math.cos(t.yaw) * 4; ty = -0.35; sp = 0.7; stroke = 1;
            if (t.y > TIDE.y - 0.75) { t.mode = 'breathe'; t.timer = 3 + rnd() * 2.5; }
            break;
          }
          case 'breathe': {
            tx = t.x + Math.sin(t.yaw); tz = t.z + Math.cos(t.yaw); ty = -0.3; sp = 0.12; stroke = 0.4; pitchT = 0.3;
            if (t.timer <= 0) { t.mode = 'travel'; t.air = 70 + rnd() * 70; t.h = nextHead(t, rnd); fx.bubbles(t.x, t.y - 0.3, t.z, 6); }
            break;
          }
          case 'tosleep': {
            tx = t.rest.x; tz = t.rest.z; ty = world.groundAt(tx, tz) + 0.35; sp = 0.4;
            if (Math.hypot(tx - t.x, tz - t.z) < 0.8) t.mode = 'sleep';
            break;
          }
          case 'sleep': { tx = t.rest.x; tz = t.rest.z; ty = world.groundAt(tx, tz) + 0.3; sp = 0; stroke = 0.08; break; }
        }
        // a diver close by: veer away calmly
        if (dd < 3.5 && t.mode !== 'sleep') { const l = Math.max(dd, 0.1); tx = t.x + (t.x - F.dx) / l * 4; tz = t.z + (t.z - F.dz) / l * 4; sp = 0.9; stroke = 1; if (t.mode === 'graze') { t.mode = 'travel'; t.h = nextHead(t, rnd); } }
        const dx = tx - t.x, dz = tz - t.z, l = Math.hypot(dx, dz);
        const oldYaw = t.yaw;
        easeTurn(t, l > 0.2 && (sp > 0 || t.look > 0) ? Math.atan2(dx, dz) : null, t.look > 0 ? 1.2 : 0.6, dt);
        t.speed += (sp - t.speed) * lerpK(0.8, dt);
        t.x += Math.sin(t.yaw) * t.speed * dt; t.z += Math.cos(t.yaw) * t.speed * dt;
        const vy = clamp((ty - t.y) * 0.8, -0.5, 0.6);
        t.y += vy * dt;
        t.y = clamp(t.y, gy + 0.3, -0.25);
        t.pitch += ((t.mode === 'graze' || t.mode === 'breathe' ? pitchT : Math.atan2(vy, Math.max(t.speed, 0.2)) * 0.8) - t.pitch) * lerpK(1.5, dt);
        t.roll += (clamp(-wrapA(t.yaw - oldYaw) / Math.max(dt, 1e-4) * 0.6, -0.4, 0.4) - t.roll) * lerpK(2, dt);
        t.stroke += (stroke - t.stroke) * lerpK(1.2, dt);
        sw[i * 2] += dt * TAU * 0.55 * (0.4 + t.stroke * 0.9); sw[i * 2 + 1] = t.stroke;
        if (t.mode === 'breathe') { t.bubbleT -= dt; if (t.bubbleT <= 0) { t.bubbleT = 0.6; fx.ripple(t.x + Math.sin(t.yaw) * 0.5, t.z + Math.cos(t.yaw) * 0.5); } }
        const vis = nearFocus(F, t.x, t.z, R_FAR) && inView(F, t.x, t.y, t.z, 1.5);
        if (vis) any = true;
        const sc = t.s * (1 + (F.boost - 1) * 0.35);
        if (vis) writeTRS(arr, i * 16, t.x, t.y, t.z, t.yaw, -t.pitch, t.roll, sc); else writeHidden(arr, i * 16);
      }
      mesh.visible = any;
      mesh.instanceMatrix.needsUpdate = true; swim.needsUpdate = true;
    },
  };
}

// ---- stingrays -------------------------------------------------------------------------------------------
function createRays(scene, A, world, rng, fx, count = 2) {
  const mesh = buildSpeciesMesh(SP_STINGRAY, count);
  mesh.name = 'reeflife-stingray'; mesh.castShadow = false;
  scene.add(mesh);
  const swim = mesh.geometry.getAttribute('aSwim'), sw = swim.array, arr = mesh.instanceMatrix.array;
  const eelSand = spread(A.sand, 6, 8), free = A.sand.filter((s) => !eelSand.includes(s));   // leave the garden eel colonies alone
  const sand = free.length >= 3 ? free.slice(0, 12) : A.sand.length ? A.sand : A.heads.map((h) => ({ x: h.x + h.r + 3, z: h.z, r: 2 }));
  const st = [];
  for (let i = 0; i < count; i++) {
    const s = sand[(i * 2) % sand.length];
    st.push({ x: s.x, z: s.z, y: world.groundAt(s.x, s.z) - 0.02, yaw: rng() * TAU, speed: 0, mode: 'rest', timer: 8 + rng() * 20, tx: s.x, tz: s.z, flap: 0, bury: 1, s: 1 + rng() * 0.25, patch: s, pitch: 0, w: 0, fy: 0, flee: 0, vy: 0, pt: 0 });
    sw[i * 2] = rng() * TAU;
  }
  return {
    mesh, state: st, others: st,
    update(F, rnd) {
      let any = false;
      const dt = F.dt, night = sstep(0.4, 0.8, F.night);
      for (let i = 0; i < count; i++) {
        const r = st[i];
        const gy = world.groundAt(r.x, r.z), dd = diverDist(F, r.x, r.y, r.z);
        r.timer -= dt;
        if (r.mode === 'rest' && (dd < 3.6 + F.dsp || r.timer <= 0)) {
          r.mode = 'lift'; r.timer = 1.2; fx.puff(r.x, gy + 0.05, r.z, 1.2, 3); fx.puff(r.x, gy + 0.05, r.z, 1.2, 3);
          if (dd < 6) { r.fy = Math.atan2(r.x - F.dx, r.z - F.dz); r.flee = 1; } else r.flee = 0;   // (it turns away as it lifts, not in one frame)
        }
        let ty = gy + 0.55, sp = 0.75, flap = 1, bury = 0;
        if (r.mode === 'lift') { sp = r.flee ? 1.8 : 0.8; flap = 1.4; if (r.timer <= 0) { r.mode = 'glide'; r.timer = 15 + rnd() * 20 * (1 + night); const s = sand[(rnd() * sand.length) | 0]; r.patch = s; r.tx = s.x; r.tz = s.z; } }
        else if (r.mode === 'glide') {
          if (r.timer <= 0 && Math.hypot(r.tx - r.x, r.tz - r.z) < 1.5) { r.mode = 'settle'; r.timer = 2.2; }
          else if (Math.hypot(r.tx - r.x, r.tz - r.z) < 1.5) { const a = rnd() * TAU, s = r.patch; r.tx = s.x + Math.sin(a) * s.r * 0.6; r.tz = s.z + Math.cos(a) * s.r * 0.6; if (rnd() < 0.3) { r.patch = sand[(rnd() * sand.length) | 0]; } }
          flap = 0.5 + 0.5 * Math.max(0, Math.sin(F.t * 0.5 + i * 2));   // flap, glide, flap
        } else if (r.mode === 'settle') {
          ty = gy - 0.02; sp = 0.15; flap = 1.2;
          if (r.timer <= 0) { r.mode = 'rest'; r.timer = (25 + rnd() * 30) * (1 - 0.6 * night); fx.puff(r.x, gy + 0.03, r.z, 1.0, 2.2); }
        } else { ty = gy - 0.02; sp = 0; flap = 0; bury = 1; }
        {   // the turn rate eases in and out
          const away = r.mode === 'lift' && r.flee, wm = away ? 2.5 : 0.7;
          const want = r.mode === 'rest' ? 0 : clamp(wrapA((away ? r.fy : Math.atan2(r.tx - r.x, r.tz - r.z)) - r.yaw) * 2, -wm, wm);
          r.w += clamp(want - r.w, -4 * dt, 4 * dt); r.yaw += r.w * dt;
        }
        r.speed += (sp - r.speed) * lerpK(1.2, dt);
        r.x += Math.sin(r.yaw) * r.speed * dt; r.z += Math.cos(r.yaw) * r.speed * dt;
        const ny = world.groundAt(r.x, r.z);
        r.vy += (clamp((Math.max(ty, ny - 0.02) - r.y) * 1.5, -0.6, 0.8) - r.vy) * lerpK(4, dt); const vy = r.vy;   // (eased: a lift starts with a beat of the wings, not at full climb)
        r.y = Math.max(r.y + vy * dt, ny - 0.04);
        r.pt += (Math.atan2(vy, Math.max(r.speed, 0.3)) * 0.6 - r.pt) * lerpK(3, dt); r.pitch += (r.pt - r.pitch) * lerpK(3, dt);
        r.flap += (flap - r.flap) * lerpK(2, dt); r.bury += (bury - r.bury) * lerpK(1, dt);
        sw[i * 2] += dt * TAU * SP_STINGRAY.swim.freq * (0.5 + r.flap); sw[i * 2 + 1] = r.flap;
        const vis = nearFocus(F, r.x, r.z, R_FAR) && inView(F, r.x, r.y, r.z, 1.5);
        if (vis) any = true;
        const sc = r.s * (1 + (F.boost - 1) * 0.35);
        // resting: flattened and sunk a little so the sand covers its edges
        if (vis) writeTRS(arr, i * 16, r.x, r.y + r.bury * 0.03, r.z, r.yaw, -r.pitch, 0, sc, sc * (1 - 0.2 * r.bury), sc); else writeHidden(arr, i * 16);
      }
      mesh.visible = any;
      mesh.instanceMatrix.needsUpdate = true; swim.needsUpdate = true;
    },
  };
}

// ---- reef personalities: extra visitors at the outer reef sites and the home reef ----------------------------
// Parrotfish: green and rose, beaks for scraping coral. They graze head to head and leave little clouds of white sand.
const SP_PARROT = speciesById('reef-parrotfish');   // species/*.js (agent A)
// Nurse shark: tawny, blunt-headed, small eyes; spends the day piled under ledges, pumping water over its gills.
const SP_NURSE = speciesById('reef-nurse');   // species/*.js (agent A)
const SP_CLEANER_COLS = [C('#3fa8ff'), C('#2b6fe0'), C('#8fd8ff')];

// parrotfish graze heads; puffs of sand behind them; asleep in a crevice at night
function createParrotfish(scene, A, world, rng, fx, count = 4) {
  const n = Math.max(1, Math.min(count, A.heads.length * 2));
  const mesh = buildSpeciesMesh(SP_PARROT, n);
  mesh.name = 'reeflife-parrotfish'; mesh.castShadow = false;
  for (let i = 0; i < n; i++) writeHidden(mesh.instanceMatrix.array, i * 16);
  scene.add(mesh);
  const swim = mesh.geometry.getAttribute('aSwim'), sw = swim.array, arr = mesh.instanceMatrix.array;
  const heads = spread(A.heads, 12, 4), beds = A.holes.concat(A.caves, A.ledges);
  const st = [];
  for (let i = 0; i < n; i++) {
    const h = heads[i % heads.length];
    st.push({ x: h.x + h.r, y: h.y + 0.6, z: h.z, yaw: rng() * TAU, pitch: 0, speed: 0.4, mode: 'swim', h, timer: rng() * 4, tx: h.x, ty: h.y, tz: h.z, poop: 8 + rng() * 20, w: 0, jv: 0, pt: 0, s: 0.85 + rng() * 0.45, flee: 0, bed: beds[i % Math.max(1, beds.length)] });
    sw[i * 2] = rng() * TAU; sw[i * 2 + 1] = 1;
  }
  function biteSpot(p, rnd) { const h = p.h, a = rnd() * TAU, r = h.r * (0.3 + rnd() * 0.6), x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r; p.tx = x; p.tz = z; p.ty = Math.min(world.groundAt(x, z), h.y) + 0.22; }
  const SP = spearSp('stoplightparrot'), LEN = SP_PARROT.length; let now = 0;   // (what these are, in the field guide)
  return {
    mesh, count: n, state: st,
    spearNear(x, y, z, r, out) {
      if (SP) for (const p of st) { if (p.away || !p.seen) continue; const dx = p.x - x, dy = p.y - y, dz = p.z - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > r * r) continue;
        reefPut(p.hit || (p.hit = reefHit(SP, Math.min(LEN * p.s, SP.size ? SP.size[1] : 9), () => { p.away = now + AWAY; })), p.x, p.y, p.z, Math.sin(p.yaw) * p.speed, 0, Math.cos(p.yaw) * p.speed, p.yaw, d2, out); }
    },
    update(F, rnd) {
      let any = false; now = F.t;
      const dt = F.dt, night = sstep(0.45, 0.75, F.night);
      for (let i = 0; i < n; i++) {
        const p = st[i], dd = diverDist(F, p.x, p.y, p.z);
        p.timer -= dt; p.flee = Math.max(0, p.flee - dt);
        if (dd < 3.2 + F.dsp * 1.2 && F.dsp > 0.9 && p.flee <= 0) { p.flee = 3; const l = Math.max(dd, 0.1); p.tx = p.x + (p.x - F.dx) / l * 6; p.tz = p.z + (p.z - F.dz) / l * 6; p.ty = p.y + 0.5; p.mode = 'swim'; p.timer = 3; }
        let sp = 0.5, flap = 1, pitchT = 0, jt = 0;
        if (night > 0.5 && p.bed && p.flee <= 0) {   // tuck into a crevice for the night
          p.tx = p.bed.x + (p.bed.nx ?? 0) * 0.4; p.tz = p.bed.z + (p.bed.nz ?? 0) * 0.4; p.ty = (p.bed.y ?? world.groundAt(p.tx, p.tz)) + 0.15; sp = 0.3; flap = 0.3;
          if (Math.hypot(p.tx - p.x, p.tz - p.z) < 0.4) { sp = 0; flap = 0.08; }
          p.mode = 'sleep';
        } else if (p.mode === 'sleep') { p.mode = 'swim'; p.timer = 0; }
        else if (p.flee > 0) { sp = 2.2; flap = 2; }
        else if (p.mode === 'swim') {
          if (p.timer <= 0 || Math.hypot(p.tx - p.x, p.tz - p.z) < 0.5) {
            if (Math.hypot(p.h.x - p.x, p.h.z - p.z) < p.h.r + 1.5 && rnd() < 0.7) { p.mode = 'bite'; biteSpot(p, rnd); p.timer = 2 + rnd() * 3; }
            else { if (rnd() < 0.4) p.h = heads[(rnd() * heads.length) | 0]; const a = rnd() * TAU; p.tx = p.h.x + Math.sin(a) * p.h.r; p.tz = p.h.z + Math.cos(a) * p.h.r; p.ty = p.h.y + 0.5 + rnd() * 0.8; p.timer = 4 + rnd() * 4; }
          }
        } else if (p.mode === 'bite') {   // nose down on the coral, short scraping jerks
          const d = Math.hypot(p.tx - p.x, p.tz - p.z); sp = d > 0.35 ? 0.4 : 0.02; pitchT = 0.55; flap = 0.6;
          if (d < 0.35) { const j = Math.max(0, Math.sin(F.t * 6 + i)); jt = -0.12 * j; pitchT += 0.1 * j; }   // pull back off each bite, nose nodding
          if (p.timer <= 0) {
            p.mode = 'swim'; p.timer = 1.5 + rnd() * 2; const a = rnd() * TAU; p.tx = p.x + Math.sin(a) * 3; p.tz = p.z + Math.cos(a) * 3; p.ty = p.y + 0.5;
            p.poop -= 1;
            if (p.poop <= 0 && F.close && nearFocus(F, p.x, p.z, R_NEAR)) { p.poop = 3 + rnd() * 4; fx.puff(p.x - Math.sin(p.yaw) * 0.4, p.y - 0.05, p.z - Math.cos(p.yaw) * 0.4, 0.35, 3); }
          }
        }
        const dx = p.tx - p.x, dz = p.tz - p.z, l = Math.hypot(dx, dz);
        // the turn rate eases in and out (no snap round onto a new target); the bite pull-back is a velocity, not a per-frame shove
        const wm = p.flee > 0 ? 6 : 2.2, want = l > 0.05 && sp > 0.01 ? clamp(wrapA(Math.atan2(dx, dz) - p.yaw) * 4, -wm, wm) : 0;
        p.w += clamp(want - p.w, -18 * dt, 18 * dt); p.yaw += p.w * dt;
        p.speed += (sp - p.speed) * lerpK(2.5, dt); p.jv += (jt - p.jv) * lerpK(8, dt);
        const v = p.speed + p.jv; p.x += Math.sin(p.yaw) * v * dt; p.z += Math.cos(p.yaw) * v * dt;
        // climbs and dives are swum, nose first: the climb rate is held to the forward speed and the body pitches into it
        // (negative pitch is nose up)
        const hs = Math.max(Math.abs(v), 0.1), vm = Math.max(0.12, hs * 0.8), gy = world.groundAt(p.x, p.z), vy = clamp((p.ty - p.y) * 1.2, -vm, vm);
        p.y = clamp(p.y + vy * dt, gy + 0.18, TIDE.y - 0.4);
        p.pt += ((pitchT || clamp(-Math.atan2(vy, hs), -0.6, 0.6)) - p.pt) * lerpK(4, dt); p.pitch += (p.pt - p.pitch) * lerpK(4, dt);
        sw[i * 2] += dt * TAU * SP_PARROT.swim.freq * (0.4 + flap * 0.8); sw[i * 2 + 1] = flap;
        const vis = nearFocus(F, p.x, p.z, F.close ? R_NEAR + 16 : 0) && inView(F, p.x, p.y, p.z, 1);
        p.seen = vis; if (p.away && !vis && F.t > p.away) p.away = 0;
        if (vis && !p.away) { any = true; writeTRS(arr, i * 16, p.x, p.y, p.z, p.yaw, p.pitch, 0, p.s); } else writeHidden(arr, i * 16);
      }
      mesh.visible = any;
      mesh.instanceMatrix.needsUpdate = true; swim.needsUpdate = true;
    },
  };
}

// mantas circling a cleaning station; one at a time hangs over it while the cleaner wrasse pick it over
function createMantas(scene, S, world, rng, fx, count = 3) {
  const sp = SPECIES.find((s) => s.id === 'manta');
  const mesh = buildSpeciesMesh(sp, count);
  mesh.name = 'reeflife-manta'; mesh.castShadow = true;
  scene.add(mesh);
  const swim = mesh.geometry.getAttribute('aSwim'), sw = swim.array, arr = mesh.instanceMatrix.array;
  const st = [];
  for (let i = 0; i < count; i++) {
    const a = i / count * TAU, R0 = 6 + i * 1.8;
    st.push({ a, R0, x: S.x + Math.sin(a) * R0, y: S.y + 2 + i * 0.7, z: S.z + Math.cos(a) * R0, yaw: a + Math.PI / 2, w: 0, pitch: 0, roll: 0, speed: 1.1, mode: 'circle', timer: 6 + rng() * 10 + i * 7, dir: i & 1 ? -1 : 1, s: 0.85 + rng() * 0.3, flap: 1, away: 0 });
    sw[i * 2] = rng() * TAU; sw[i * 2 + 1] = 1;
  }
  S.client = -1; S.cx = S.x; S.cy = S.y; S.cz = S.z; S.cyaw = 0;
  const top = S.y;
  return {
    mesh, count, state: st, station: S,
    update(F, rnd) {
      let any = false;
      const dt = F.dt;
      for (let i = 0; i < count; i++) {
        const m = st[i], dd = diverDist(F, m.x, m.y, m.z);
        m.timer -= dt;
        // a diver charging at them: wheel away and stay off for a while (they come back when it is calm)
        if (dd < 4.5 && F.dsp > 1.4 && m.mode !== 'away') { m.mode = 'away'; m.timer = 10 + rnd() * 6; if (S.client === i) S.client = -1; const l = Math.max(dd, 0.1); m.ax = (m.x - F.dx) / l; m.az = (m.z - F.dz) / l; }
        let tx, ty, tz, spd = 1.1, flap = 1;
        if (m.mode === 'circle') {
          m.a += m.dir * dt * (spd / m.R0);
          tx = S.x + Math.sin(m.a) * m.R0; tz = S.z + Math.cos(m.a) * m.R0; ty = top + 2 + Math.sin(F.t * 0.21 + i * 2) * 1.2 + i * 0.6;
          if (m.timer <= 0) {
            if (S.client < 0 && rnd() < 0.6) { m.mode = 'hover'; m.timer = 9 + rnd() * 8; S.client = i; }
            else if (F.din && dd < 14 && F.dsp < 0.8 && rnd() < 0.5) { m.mode = 'pass'; m.timer = 8; }   // curious: a slow pass over a calm diver
            else m.timer = 6 + rnd() * 8;
          }
        } else if (m.mode === 'hover') {   // hanging over the bommie, wings barely moving
          tx = S.x + Math.sin(F.t * 0.15 + i) * 0.6; tz = S.z + Math.cos(F.t * 0.13 + i) * 0.6; ty = top + 1.35; spd = 0.25; flap = 0.35;
          if (m.timer <= 0) { m.mode = 'circle'; m.timer = 10 + rnd() * 12; S.client = -1; m.a = Math.atan2(m.x - S.x, m.z - S.z); }
        } else if (m.mode === 'pass') {
          tx = F.dx + Math.sin(m.yaw) * 2; tz = F.dz + Math.cos(m.yaw) * 2; ty = Math.min(F.dy + 2.2, -1.2); spd = 0.9; flap = 0.7;
          if (m.timer <= 0 || !F.din || F.dsp > 1.4) { m.mode = 'circle'; m.timer = 12 + rnd() * 10; m.a = Math.atan2(m.x - S.x, m.z - S.z); }
        } else {   // away
          tx = m.x + m.ax * 6; tz = m.z + m.az * 6; ty = top + 4; spd = 2.2; flap = 1.6;
          if (Math.hypot(m.x - S.x, m.z - S.z) > 22) { m.ax = -m.ax * 0.3; m.az = -m.az * 0.3; }
          if (m.timer <= 0) { m.mode = 'circle'; m.timer = 8 + rnd() * 8; m.a = Math.atan2(m.x - S.x, m.z - S.z); }
        }
        const dx = tx - m.x, dz = tz - m.z, l = Math.hypot(dx, dz), oy = m.yaw;
        easeTurn(m, l > 0.15 ? Math.atan2(dx, dz) : null, m.mode === 'away' ? 1.4 : 0.7, dt);
        m.speed += ((m.mode === 'hover' ? Math.min(spd, l * 0.5) : spd) - m.speed) * lerpK(0.8, dt);
        m.x += Math.sin(m.yaw) * m.speed * dt; m.z += Math.cos(m.yaw) * m.speed * dt;
        const gy = world.groundAt(m.x, m.z), vy = clamp((ty - m.y) * 0.6, -0.6, 0.6);
        m.y = clamp(m.y + vy * dt, gy + 1.0, TIDE.y - 1.0);
        m.pitch += (Math.atan2(vy, Math.max(m.speed, 0.3)) * 0.7 - m.pitch) * lerpK(1.5, dt);
        m.roll += (clamp(-wrapA(m.yaw - oy) / Math.max(dt, 1e-4) * 0.9, -0.6, 0.6) - m.roll) * lerpK(1.5, dt);
        m.flap += (flap - m.flap) * lerpK(1, dt);
        sw[i * 2] += dt * TAU * sp.swim.freq * (0.3 + m.flap * 0.8); sw[i * 2 + 1] = m.flap;
        if (S.client === i) { S.cx = m.x; S.cy = m.y; S.cz = m.z; S.cyaw = m.yaw; }
        const vis = nearFocus(F, m.x, m.z, R_FAR) && inView(F, m.x, m.y, m.z, 3);
        if (vis) { any = true; writeTRS(arr, i * 16, m.x, m.y, m.z, m.yaw, -m.pitch, m.roll, m.s * (1 + (F.boost - 1) * 0.25)); } else writeHidden(arr, i * 16);
      }
      mesh.visible = any;
      mesh.instanceMatrix.needsUpdate = true; swim.needsUpdate = true;
    },
  };
}
const cleanerMat = () => lifeMat('cleaner', { vert: `float rlPh = uTime * 22.0 + dot(instanceMatrix[3].xyz, vec3(3.1, 5.3, 1.7));
      transformed.x += sin(rlPh - position.z * 5.0) * 0.16 * aP.x;` });
/** The prewarm (performance package E): the cleaner wrasse as a reef site draws them (instanced, instance colours), so the
 *  first dive at a cleaning station links nothing. Made once and kept (a disposed material would release its program). */
let WARM = null;
export function reefLifeWarm() { return WARM || (WARM = [makeInstanced(tinyFishGeo(), cleanerMat(), 1, 'warm-cleaner', { colors: true })]); }
function createCleaners(scene, S, rng, n = 14) {
  const mat = cleanerMat();
  const mesh = makeInstanced(tinyFishGeo(), mat, n, 'cleaner', { colors: true });
  scene.add(mesh);
  const arr = mesh.instanceMatrix.array, P = new Float32Array(n * 3), T = new Float32Array(n * 3), Y = new Float32Array(n), tm = new Float32Array(n);
  const V = new Float32Array(n * 3), W = new Float32Array(n);   // velocity and turn rate (finSteer)
  for (let i = 0; i < n; i++) { P[i * 3] = S.x; P[i * 3 + 1] = S.y + 0.3; P[i * 3 + 2] = S.z; tm[i] = rng(); Y[i] = rng() * TAU; mesh.setColorAt(i, SP_CLEANER_COLS[i % 3]); }
  mesh.instanceColor.needsUpdate = true;
  return {
    mesh, count: n,
    update(F, rnd) {
      const vis = F.close && nearFocus(F, S.x, S.z, R_NEAR + 10) && inView(F, S.x, S.y + 1, S.z, 6);
      mesh.visible = vis; if (!vis) return;
      const dt = F.dt, busy = S.client >= 0 && Math.hypot(S.cx - S.x, S.cz - S.z) < 3 && S.cy - S.y < 2.5;
      for (let i = 0; i < n; i++) {
        const k = i * 3; tm[i] -= dt;
        if (tm[i] <= 0) {   // hop to a new spot: on the client's underside, or over the bommie top
          tm[i] = 0.3 + rnd() * 0.9;
          if (busy && i < n - 3) { const a = rnd() * TAU, r = rnd() * 1.1; T[k] = S.cx + Math.sin(a) * r; T[k + 1] = S.cy - 0.22; T[k + 2] = S.cz + Math.cos(a) * r * 0.8; }
          else { const a = rnd() * TAU, r = rnd() * S.r * 0.6; T[k] = S.x + Math.sin(a) * r; T[k + 1] = S.y + 0.25 + rnd() * 0.5; T[k + 2] = S.z + Math.cos(a) * r; }
        }
        finSteer(P, V, Y, W, i, T, 6, 1.0, 10, 10, dt);
        writeTRS(arr, i * 16, P[k], P[k + 1], P[k + 2], Y[i], 0, 0, 0.09);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// nurse sharks resting under ledges; now and then one gets up for a slow lap, more often at night
function createNurseSharks(scene, rests, world, rng, fx) {
  const n = Math.min(3, rests.length);
  const mesh = buildSpeciesMesh(SP_NURSE, Math.max(1, n));
  mesh.name = 'reeflife-nurseshark'; mesh.castShadow = true;
  for (let i = 0; i < mesh.count; i++) writeHidden(mesh.instanceMatrix.array, i * 16);
  scene.add(mesh);
  const swim = mesh.geometry.getAttribute('aSwim'), sw = swim.array, arr = mesh.instanceMatrix.array;
  const st = [];
  for (let i = 0; i < n; i++) {
    const r = rests[i];
    st.push({ r, x: r.x, y: r.y + 0.12, z: r.z, yaw: r.yaw, w: 0, pitch: 0, speed: 0, mode: 'rest', timer: 30 + rng() * 60 + i * 25, s: 0.85 + rng() * 0.3, flap: 0.15, lap: 0, cx: r.x, cz: r.z });
    sw[i * 2] = rng() * TAU;
  }
  return {
    mesh, count: n, state: st,
    update(F, rnd) {
      let any = false;
      const dt = F.dt, night = sstep(0.4, 0.8, F.night);
      for (let i = 0; i < n; i++) {
        const s = st[i], dd = diverDist(F, s.x, s.y, s.z);
        s.timer -= dt * (1 + 2 * night);
        if (s.mode === 'rest' && (dd < 1.4 || (dd < 3 && F.dsp > 1.3))) {   // poked or charged: off it goes, with a puff of sand
          s.mode = 'lap'; s.timer = 25 + rnd() * 15; s.lap = Math.atan2(s.x - F.dx, s.z - F.dz); s.cx = s.r.x; s.cz = s.r.z; fx.puff(s.x, s.r.y + 0.05, s.z, 1.0, 4);
        } else if (s.mode === 'rest' && s.timer <= 0) { s.mode = 'lap'; s.timer = 20 + rnd() * 25; s.lap = s.yaw; s.cx = s.r.x; s.cz = s.r.z; fx.puff(s.x, s.r.y + 0.05, s.z, 0.8, 3); }
        let tx = s.r.x, tz = s.r.z, ty = s.r.y + 0.12, sp = 0, flap = 0.12;
        if (s.mode === 'lap') {   // a lazy loop around the ledges, low over the sand
          s.lap += dt * 0.09; tx = s.cx + Math.sin(s.lap) * 12; tz = s.cz + Math.cos(s.lap) * 12; ty = world.groundAt(tx, tz) + 0.6; sp = 0.7; flap = 0.9;
          if (s.timer <= 0) s.mode = 'return';
        } else if (s.mode === 'return') {
          sp = 0.55; flap = 0.7; ty = s.r.y + 0.25;
          if (Math.hypot(tx - s.x, tz - s.z) < 0.6) { s.mode = 'settle'; s.timer = 2.5; }
        } else if (s.mode === 'settle') {
          sp = 0.12; flap = 0.4; easeTurn(s, s.r.yaw, 0.8, dt);
          if (s.timer <= 0) { s.mode = 'rest'; s.timer = 60 + rnd() * 90; fx.puff(s.x, s.r.y + 0.04, s.z, 0.7, 2); }
        }
        if (s.mode !== 'settle') { const dx = tx - s.x, dz = tz - s.z; easeTurn(s, s.mode !== 'rest' && Math.hypot(dx, dz) > 0.2 ? Math.atan2(dx, dz) : null, 0.9, dt); }
        s.speed += (sp - s.speed) * lerpK(1, dt);
        s.x += Math.sin(s.yaw) * s.speed * dt; s.z += Math.cos(s.yaw) * s.speed * dt;
        const gy = world.groundAt(s.x, s.z), vy = clamp((ty - s.y) * 0.8, -0.4, 0.4);
        s.y = Math.max(s.y + vy * dt, gy + 0.1);
        s.pitch += (Math.atan2(vy, Math.max(s.speed, 0.3)) * 0.5 - s.pitch) * lerpK(1.5, dt);
        s.flap += (flap - s.flap) * lerpK(1, dt);
        sw[i * 2] += dt * TAU * SP_NURSE.swim.freq * (0.25 + s.flap); sw[i * 2 + 1] = s.flap;
        const vis = nearFocus(F, s.x, s.z, R_FAR) && inView(F, s.x, s.y, s.z, 1.6);
        // resting: the body swells a little with each gill pump
        const pump = s.mode === 'rest' ? 1 + 0.025 * Math.sin(F.t * 1.6 + i * 2) : 1;
        if (vis) { any = true; writeTRS(arr, i * 16, s.x, s.y, s.z, s.yaw, -s.pitch, 0, s.s, s.s * pump, s.s); } else writeHidden(arr, i * 16);
      }
      mesh.visible = any;
      mesh.instanceMatrix.needsUpdate = true; swim.needsUpdate = true;
    },
  };
}

// coral spawning: on warm nights the corals near the diver let go of slow pink and cream bundles that drift up
function createSpawning(A, fx, rng, strength = 1, phase = 0) {
  let acc = 0;
  const heads = A.heads;
  return {
    update(F) {
      const night = sstep(0.55, 0.85, F.night);
      if (night <= 0 || !F.din || !heads.length) return;
      // it comes and goes through the night, a little differently on every reef
      const k = night * strength * Math.max(0, Math.sin(F.t * 0.011 + phase));
      acc += F.dt * k * 7;
      while (acc > 1) {
        acc -= 1;
        const h = heads[(rng() * Math.min(heads.length, 24)) | 0];
        if ((h.x - F.dx) ** 2 + (h.z - F.dz) ** 2 > 22 * 22) continue;
        const a = rng() * TAU, r = rng() * h.r;
        fx.bundle(h.x + Math.sin(a) * r, h.y + 0.1, h.z + Math.cos(a) * r);
      }
    },
  };
}

// ---- particles: bubbles, sand puffs, ink -------------------------------------------------------------------
function createParticles(scene, A, world, rng) {
  const N = 640;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), size = new Float32Array(N), col = new Float32Array(N * 4), kindA = new Float32Array(N);
  for (let i = 0; i < N; i++) pos[i * 3 + 1] = -9999;
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aCol', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aKind', new THREE.BufferAttribute(kindA, 1).setUsage(THREE.DynamicDrawUsage));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const U = { uScale: { value: 600 }, uAbs: SHARED.uwAbs, uFogs: SHARED.uwFog, uUw: SHARED.uw };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `uniform vec3 uAbs; uniform vec3 uFogs[3]; uniform vec4 uUw; attribute float aSize; attribute vec4 aCol; attribute float aKind; uniform float uScale;
      varying vec4 vCol; varying float vKind;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = max(aSize * uScale / max(-mv.z, 0.1), aSize > 0.0 ? 1.5 : 0.0); vCol = aCol; vKind = aKind;
        // stirred-up sand and the rest take the water's colour with depth and distance, like all else down there (they were drawn as in air: orange clouds in blue water)
        if (uUw.x > 0.5) { vCol.rgb *= exp(-max(-(modelMatrix * vec4(position, 1.0)).y, 0.0) * uAbs); vCol.rgb = mix(vCol.rgb, uFogs[1], 1.0 - exp(mv.z * uUw.y)); } }`,
    fragmentShader: `varying vec4 vCol; varying float vKind;
      void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
        float a;
        if (vKind < 0.5) { a = smoothstep(1.0, 0.75, r) * (0.25 + 0.75 * smoothstep(0.45, 0.95, r)); a += smoothstep(0.12, 0.0, dot(q - vec2(-0.35, 0.35), q - vec2(-0.35, 0.35))) * 0.9; }
        else a = (1.0 - r) * (1.0 - r);
        gl_FragColor = vec4(vCol.rgb, vCol.a * a); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.name = 'reeflife-particles'; pts.frustumCulled = false; pts.renderOrder = -1;
  pts.onBeforeRender = (renderer, _s, camera) => { renderer.getDrawingBufferSize(_buf); U.uScale.value = _buf.y * camera.projectionMatrix.elements[5] * 0.5; };
  scene.add(pts);
  const P = new Float32Array(N * 3), V = new Float32Array(N * 3), age = new Float32Array(N), life = new Float32Array(N), s0 = new Float32Array(N), s1 = new Float32Array(N), kind = new Uint8Array(N), a0 = new Float32Array(N), wob = new Float32Array(N);
  let head = 0, alive = 0;
  function spawn(k, x, y, z, vx, vy, vz, lf, sa, sb, r, g, b, a) {
    const i = head; head = (head + 1) % N;
    if (life[i] <= 0) alive++;
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; V[i * 3] = vx; V[i * 3 + 1] = vy; V[i * 3 + 2] = vz;
    age[i] = 0; life[i] = lf; s0[i] = sa; s1[i] = sb; kind[i] = k; a0[i] = a; wob[i] = rng() * TAU;
    col[i * 4] = r; col[i * 4 + 1] = g; col[i * 4 + 2] = b; kindA[i] = k;
  }
  const sandCol = new THREE.Color('#e3cfa0').convertLinearToSRGB();   // (written straight to the screen, so in display values)
  // (Crevices and caves used to puff streams of bubbles here. Rock does not breathe out air, and the streams read as rings
  // floating up round the rocks, so they are gone; the draws stay so every creature placed after this keeps its place.)
  for (let i = 0, n = A.holes.length + A.caves.length; i < n; i++) rng();
  return {
    points: pts,
    get alive() { return alive; },
    bubbles(x, y, z, n) { for (let k = 0; k < n; k++) spawn(0, x + (rng() - 0.5) * 0.2, y + rng() * 0.2, z + (rng() - 0.5) * 0.2, 0, 0.3 + rng() * 0.3, 0, 30, 0.05 + rng() * 0.05, 0.08, 0.92, 0.98, 1, 0.75); },
    puff(x, y, z, spread, n) {
      for (let k = 0; k < n; k++) {
        const a = rng() * TAU, v = (0.2 + rng() * 0.5) * spread;
        spawn(1, x + (rng() - 0.5) * 0.3, y, z + (rng() - 0.5) * 0.3, Math.sin(a) * v, 0.15 + rng() * 0.25, Math.cos(a) * v, 2.2 + rng() * 1.5, 0.25 * spread, 0.9 * spread + 0.4, sandCol.r, sandCol.g, sandCol.b, 0.55);
      }
    },
    ink(x, y, z) { for (let k = 0; k < 9; k++) spawn(2, x + (rng() - 0.5) * 0.3, y + (rng() - 0.5) * 0.2, z + (rng() - 0.5) * 0.3, (rng() - 0.5) * 0.5, (rng() - 0.3) * 0.25, (rng() - 0.5) * 0.5, 7 + rng() * 3, 0.35, 2.0 + rng() * 0.8, 0.05, 0.04, 0.07, 0.85); },
    ripple(x, z) { spawn(1, x, -0.15, z, 0, 0, 0, 1.2, 0.2, 0.8, 0.95, 0.98, 1, 0.35); },
    bundle(x, y, z) { const pk = rng() < 0.6; spawn(3, x, y, z, (rng() - 0.5) * 0.05, 0.05 + rng() * 0.05, (rng() - 0.5) * 0.05, 40 + rng() * 20, 0.05 + rng() * 0.03, 0.07, pk ? 1 : 1, pk ? 0.55 : 0.92, pk ? 0.72 : 0.78, 0.95); },
    update(F) {
      const dt = F.dt;
      if (!alive) { pts.visible = false; return; }
      pts.visible = true;
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        age[i] += dt;
        const k = i * 3;
        if (age[i] >= life[i] || (kind[i] === 0 && P[k + 1] > -0.08)) { life[i] = 0; alive--; size[i] = 0; pos[k + 1] = -9999; continue; }
        const u = age[i] / life[i];
        if (kind[i] === 3) { V[k + 1] = Math.min(V[k + 1] + dt * 0.02, 0.16); P[k] += Math.sin(age[i] * 1.3 + wob[i]) * 0.05 * dt; P[k + 2] += Math.cos(age[i] * 1.1 + wob[i]) * 0.05 * dt; if (P[k + 1] > -0.1) life[i] = age[i]; }
        else if (kind[i] === 0) { V[k + 1] = Math.min(V[k + 1] + dt * 0.5, 1.2); P[k] += Math.sin(age[i] * 7 + wob[i]) * 0.12 * dt; P[k + 2] += Math.cos(age[i] * 6 + wob[i]) * 0.12 * dt; }
        else { const dr = Math.exp(-(kind[i] === 2 ? 0.8 : 2.2) * dt); V[k] *= dr; V[k + 2] *= dr; V[k + 1] = V[k + 1] * dr - (kind[i] === 1 ? 0.12 : 0.01) * dt; }
        P[k] += V[k] * dt; P[k + 1] += V[k + 1] * dt; P[k + 2] += V[k + 2] * dt;
        pos[k] = P[k]; pos[k + 1] = P[k + 1]; pos[k + 2] = P[k + 2];
        size[i] = kind[i] === 3 ? s0[i] : kind[i] === 0 ? s0[i] * (1 + (P[k + 1] < 0 ? -P[k + 1] * -0.02 + 0.3 * u : 0)) : s0[i] + (s1[i] - s0[i]) * Math.sqrt(u);
        col[i * 4 + 3] = a0[i] * (kind[i] === 0 ? 1 : kind[i] === 3 ? Math.min(1, (1 - u) * 4) : (1 - u) * (1 - u));
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.aSize.needsUpdate = true; geo.attributes.aCol.needsUpdate = true; geo.attributes.aKind.needsUpdate = true;
    },
  };
}
const _buf = new THREE.Vector2();

// ---- plankton motes (all on the GPU) ------------------------------------------------------------------------
function createPlankton(scene, rng) {
  const N = 1600, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = rng() * 28; pos[i * 3 + 1] = rng() * 14; pos[i * 3 + 2] = rng() * 28; seed[i] = rng(); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const U = { uTime: SHARED.time, uNight: SHARED.night, uCenter: { value: new THREE.Vector3() }, uDiver: { value: new THREE.Vector4(0, -999, 0, 0) }, uScale: { value: 600 }, uVis: { value: 0 }, uFloor: { value: -20 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aSeed; uniform float uTime; uniform float uNight; uniform vec3 uCenter; uniform vec4 uDiver; uniform float uScale; uniform float uVis; uniform float uFloor;
      varying float vA; varying vec3 vC;
      void main() {
        vec3 box = vec3(28.0, 14.0, 28.0);
        vec3 p = position + vec3(sin(uTime * 0.11 + aSeed * 40.0) * 0.6 + uTime * 0.05, sin(uTime * 0.17 + aSeed * 23.0) * 0.4 + uTime * 0.012, cos(uTime * 0.13 + aSeed * 31.0) * 0.6);
        vec3 lo = uCenter - vec3(box.x * 0.5, box.y * 0.7, box.z * 0.5);
        p = lo + mod(p - lo, box);
        vec3 e = min(p - lo, lo + box - p) / box;
        float edge = smoothstep(0.0, 0.12, min(e.x, e.z)) * smoothstep(0.0, 0.1, e.y);
        float under = smoothstep(-0.05, -0.6, p.y) * smoothstep(uFloor - 0.5, uFloor + 0.5, p.y);
        float d = length(p - uDiver.xyz);
        float stir = smoothstep(2.2, 0.4, d) * clamp(uDiver.w, 0.0, 1.5);
        float tw = 0.6 + 0.4 * sin(uTime * (1.0 + aSeed * 3.0) + aSeed * 50.0);
        vA = uVis * edge * under * (mix(0.22, 0.8 * tw, uNight) + stir * mix(0.2, 1.2, uNight));
        vC = mix(vec3(0.85, 0.95, 1.0), vec3(0.35, 1.0, 0.85), uNight);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = min(max((0.035 + aSeed * 0.03) * uScale / max(-mv.z, 0.1), 1.6) * (1.0 + stir * uNight), uScale * 0.014);   // (dive camera: capped, and faded right at the lens)
        vA *= smoothstep(0.35, 1.5, -mv.z);
      }`,
    fragmentShader: `varying float vA; varying vec3 vC;
      void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0 || vA < 0.003) discard; gl_FragColor = vec4(vC * vA * (1.0 - r), 1.0); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.name = 'reeflife-plankton'; pts.frustumCulled = false; pts.renderOrder = -1;
  pts.onBeforeRender = (renderer, _s, camera) => { renderer.getDrawingBufferSize(_buf); U.uScale.value = _buf.y * camera.projectionMatrix.elements[5] * 0.5; };
  scene.add(pts);
  return {
    points: pts,
    update(F) {
      U.uVis.value = F.cy < 0.3 ? sstep(0.15, 0.8, F.dive) : 0;
      pts.visible = U.uVis.value > 0.01 && F.fy < 0.5;
      U.uCenter.value.set(F.fx, Math.min(F.fy, -1), F.fz);
      U.uFloor.value = F.dground;
      U.uDiver.value.set(F.dx, F.din ? F.dy : -999, F.dz, F.dsp);
    },
  };
}

// ---- light shafts from the surface (god rays) ----------------------------------------------------------------
function createLightShafts(scene, rng) {
  const K = 16, pos = [], ray = [], uv = [], idx = [];
  for (let k = 0; k < K; k++) {
    const ox = (rng() - 0.5) * 36, oz = (rng() - 0.5) * 36, w = 0.8 + rng() * 2.2, ph = rng() * TAU, base = k * 4;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(0, 0, 0); ray.push(ox, oz, w, ph); uv.push(u, v); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aRay', new THREE.Float32BufferAttribute(ray, 4)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const U = { uTime: SHARED.time, uSun: SHARED.sunDir, uCenter: { value: new THREE.Vector3() }, uInt: { value: 0 }, uLen: { value: 16 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aRay; uniform float uTime; uniform vec3 uSun; uniform vec3 uCenter; uniform float uLen;
      varying vec2 vUv; varying float vF;
      void main() {
        vec2 tile = vec2(36.0);
        vec2 o = aRay.xy + vec2(sin(uTime * 0.05 + aRay.w) * 2.0, cos(uTime * 0.04 + aRay.w) * 2.0);
        vec2 rel = mod(o - uCenter.xz + tile * 0.5, tile) - tile * 0.5;
        vec3 top = vec3(uCenter.x + rel.x, -0.05, uCenter.z + rel.y);
        vec3 axis = normalize(vec3(-uSun.x * 0.4, -1.0, -uSun.z * 0.4));
        vec3 toCam = normalize(cameraPosition - top);
        vec3 side = normalize(cross(axis, toCam));
        float w = aRay.z * (1.0 + uv.y * 0.8);
        vec3 p = top + axis * uv.y * uLen + side * (uv.x - 0.5) * w;
        vUv = uv;
        vF = (0.55 + 0.45 * sin(uTime * 0.6 + aRay.w * 3.0)) * smoothstep(18.0, 6.0, length(rel));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform float uInt; varying vec2 vUv; varying float vF;
      void main() { float a = sin(3.14159 * vUv.x); a *= a; a *= pow(max(1.0 - vUv.y, 0.0), 1.6) * smoothstep(0.0, 0.08, vUv.y);
        gl_FragColor = vec4(vec3(0.75, 0.95, 1.0) * a * vF * uInt, 1.0); }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'reeflife-lightshafts'; mesh.frustumCulled = false; mesh.renderOrder = -1;
  scene.add(mesh);
  return {
    mesh,
    update(F) {
      const sunUp = sstep(0.1, 0.45, SHARED.sunDir.value.y);
      U.uInt.value = 0.16 * sunUp * (1 - F.night) * sstep(0.3, 0.9, F.dive) * (F.cy < 0.3 ? 1 : 0);   // (from under water only: from the helm's reef view they were pale smears over the bottom)
      mesh.visible = U.uInt.value > 0.003;
      U.uCenter.value.set(F.fx, 0, F.fz);
      U.uLen.value = clamp(-F.dground, 4, 18);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// 5. createReefLife
// ---------------------------------------------------------------------------------------------
// Reef personalities: which creatures live on which reef and how many (see reef.js PERSONALITY for the coral side).
const PROFILES = {
  home: { puffers: 3, boxfish: 3, turtles: 2, rays: 2, parrot: 4, octopus: true, spawn: 1, atmosphere: true },
  // outer reef sites (reef.js themes)
  spurs: { puffers: 2, boxfish: 1, turtles: 1, rays: 1, parrot: 6, octopus: true, spawn: 1.3 },
  station: { puffers: 1, boxfish: 1, turtles: 0, rays: 2, parrot: 2, octopus: false, mantas: 3, spawn: 0.6 },
  wall: { puffers: 2, boxfish: 2, turtles: 1, rays: 0, parrot: 3, octopus: true, spawn: 1 },
  fans: { puffers: 1, boxfish: 1, turtles: 0, rays: 1, parrot: 1, octopus: false, spawn: 0.8 },
  eels: { puffers: 1, boxfish: 1, turtles: 2, rays: 2, parrot: 2, octopus: false, spawn: 0.5 },
  ledges: { puffers: 1, boxfish: 2, turtles: 1, rays: 1, parrot: 3, octopus: true, nurse: true, spawn: 0.8 },
  heart: { puffers: 1, boxfish: 1, turtles: 1, rays: 1, parrot: 2, octopus: false, spawn: 2 },
  anchor: { puffers: 2, boxfish: 1, turtles: 1, rays: 1, parrot: 2, octopus: true, spawn: 0.8 },
  // Phase 12 (2.2): a region's own sites (region.js life(): stations and lagoons). bigOnly: only the big animals, none of the
  // home reef's small fish and critters (the Caribbean schools, eels, crabs ...), which a far region does not have.
  // the far coral chain's dive sites (regions/coral/reefs.js): Indo-Pacific fish (INDO_KINDS); no Caribbean parrotfish, eel or moray
  'indo-wall': { indo: true, puffers: 2, boxfish: 1, turtles: 1, rays: 0, octopus: true, spawn: 1 },
  'indo-spurs': { indo: true, puffers: 2, boxfish: 2, turtles: 1, rays: 1, octopus: true, spawn: 1.3 },
  'indo-heart': { indo: true, puffers: 1, boxfish: 2, turtles: 0, rays: 1, octopus: true, spawn: 1.4 },
  'indo-gate': { indo: true, puffers: 1, boxfish: 0, turtles: 1, rays: 0, octopus: false, spawn: 0.6 },
  'region-station': { mantas: 3, bigOnly: true },
  'region-lagoon': { turtles: 3, bigOnly: true },
};
// The diver as seen by every reef (the home reef's update records it; outer sites read it).
const DIVER = { x: 0, y: -999, z: 0, mode: 'helm', set: false };

/**
 * Ambient reef creatures and atmosphere.
 * ctx: { scene, world, ocean, anchors?, camera, profile?, features?, centre?, seed? }. Anchors: ctx.anchors, else
 * world.reefAnchors (reef.js), else a fallback built from world.js scenery (same shape: { heads, holes, anemones, sand,
 * ledges, caves }). profile: a PROFILES key ('home' by default); features: an outer site's features (mantas' station,
 * nurse shark rests, eel field). Everything is added under one group (api.root) that dispose() removes and frees.
 * update(dt, t, playerPos, playerMode): call once per frame after the camera has been placed. playerPos: the player's
 * world position (Vector3-like); playerMode: 'dive' | 'swim' | 'walk' | 'helm' | 'crew' (only 'dive' and 'swim' scare things).
 */
export function createReefLife(ctx = {}) {
  const gen = createReefLifeGen(ctx); let r = gen.next(); while (!r.done) r = gen.next(); return r.value;
}
/** The same, built a system at a time (a generator: each step stays small, for streaming). */
export function* createReefLifeGen({ scene, world, ocean, anchors, camera, profile = 'home', features = {}, centre = null, seed = 31337 } = {}) {
  void ocean;
  const PR = PROFILES[profile] ?? PROFILES.home, home = profile === 'home';
  const given = validAnchors(anchors) ? anchors : home && validAnchors(world.reefAnchors) ? world.reefAnchors : null;
  const A = normaliseAnchors(given ?? fallbackAnchors(scene, world, centre), world, centre);
  if (home) world.reefApi?.setView?.(camera);   // the home reef's coral LOD follows this camera (reef.js)
  if (!A.heads.length) { const R0 = world.reef ?? centre ?? { x: 60, z: -84 }; A.heads.push({ x: R0.x, y: world.groundAt(R0.x, R0.z) + 1, z: R0.z, r: 2 }); }   // world.reef is null away from home
  const root = new THREE.Group(); root.name = 'reeflife' + (home ? '' : '-' + profile); scene.add(root);
  const rng = mulberry(seed), rnd = mulberry(seed * 7 + 777);
  const F = makeFrame();
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), dir = new THREE.Vector3();
  F.planes = frustum.planes;

  const fx = { ground: (x, z) => world.groundAt(x, z) };
  const particles = createParticles(root, A, world, rng);
  fx.puff = particles.puff; fx.ink = particles.ink; fx.bubbles = particles.bubbles; fx.ripple = particles.ripple; fx.bundle = particles.bundle;
  yield;
  const small = !PR.bigOnly;   // (Phase 12: a region site's big animals alone; every other profile builds exactly as before)
  const swarms = small ? createSchools(root, A, world, rng, !!PR.indo) : null; yield;   // the named schools (REEF_FISH)
  // Clownfish are Indo-Pacific; every reef here is Caribbean, so none live in the anemones unless a profile says clown: true
  const clown = PR.clown ? createClownfish(root, A, rng) : null; yield;
  const eels = small ? createGardenEels(root, A, world, rng, features.eelField ?? null) : null; yield;
  const morays = small && !PR.indo ? createMorays(root, A, world, rng) : null; yield;
  const crabs = small ? createCrabs(root, A, world, rng, fx) : null; yield;
  const bottom = small ? createBottom(root, A, world, rng) : null; yield;
  const shrimp = small ? createShrimp(root, A, rng) : null; yield;
  const puffers = PR.puffers ? createBumblers(root, A, world, rng, SP_PUFFER, PR.puffers, true) : null; yield;
  const boxfish = PR.boxfish ? createBumblers(root, A, world, rng, SP_BOXFISH, PR.boxfish, false) : null; yield;
  const octopus = PR.octopus ? createOctopus(root, A, world, rng, fx) : null; yield;
  const turtles = PR.turtles ? createTurtles(root, A, world, rng, fx, PR.turtles) : null; yield;
  const rays = PR.rays ? createRays(root, A, world, rng, fx, PR.rays) : null; yield;
  const parrot = PR.parrot ? createParrotfish(root, A, world, rng, fx, PR.parrot) : null; yield;
  const mantas = PR.mantas && features.station ? createMantas(root, features.station, world, rng, fx, PR.mantas) : null;
  const cleaners = mantas ? createCleaners(root, features.station, rng) : null; yield;
  const nurse = PR.nurse && features.rest?.length ? createNurseSharks(root, features.rest, world, rng, fx) : null; yield;
  const spawning = small ? createSpawning(A, fx, mulberry(seed + 5), PR.spawn ?? 1, (seed % 97) * 0.37) : null;
  const plankton = PR.atmosphere ? createPlankton(root, rng) : null;
  const shafts = PR.atmosphere ? createLightShafts(root, rng) : null;
  const passers = [];   // things that make garden eels duck: rays and turtles (refilled per frame, fixed size)
  if (rays) for (const s of rays.state) passers.push(s);
  if (turtles) for (const s of turtles.state) passers.push(s);
  if (nurse) for (const s of nurse.state) passers.push(s);
  const systems = { swarms, clown, eels, morays, crabs, bottom, shrimp, puffers, boxfish, octopus, turtles, rays, parrot, mantas, cleaners, nurse, particles, plankton, shafts };
  const list = [swarms, clown, morays, crabs, shrimp, puffers, boxfish, octopus, turtles, rays, parrot, mantas, cleaners, nurse].filter(Boolean);

  let lastX = 0, lastY = 0, lastZ = 0, started = false, kickT = 0, cpuAvg = 0;
  const stats = { cpuMs: 0, cpuAvg: 0, anchors: A.source, profile, counts: {} };
  stats.counts = { swarmFish: swarms?.count ?? 0, schools: swarms?.tally() ?? {}, clownfish: clown?.count ?? 0, gardenEels: eels?.count ?? 0, morays: morays?.count ?? 0, crabs: crabs?.count ?? 0,
    bottom: bottom?.count ?? 0, shrimp: shrimp?.count ?? 0, puffers: puffers?.count ?? 0, boxfish: boxfish?.count ?? 0, octopus: octopus ? 1 : 0, turtles: PR.turtles ?? 0, rays: PR.rays ?? 0,
    parrotfish: parrot?.count ?? 0, mantas: mantas?.count ?? 0, cleaners: cleaners?.count ?? 0, nurseSharks: nurse?.count ?? 0 };

  const near = (x, y, z, r, out) => { if (root.userData.asleep) return; const h = A.heads[0]; if (h && (h.x - x) ** 2 + (h.z - z) ** 2 > (R_FAR + 140) ** 2) return; if (swarms) swarms.spearNear(x, y, z, r, out); if (parrot) parrot.spearNear(x, y, z, r, out); };
  SPEARED.add(near);
  const api = {
    anchors: A, stats, root, systems, profile,
    update(dt, t, playerPos, playerMode) {
      const t0 = performance.now();
      dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
      F.dt = dt; F.t = Number.isFinite(t) ? t : F.t + dt; F.night = SHARED.night.value; F.dive = SHARED.diveMix.value;
      // diver (outer sites are updated without one and use what the home reef saw this frame)
      if (playerPos) { DIVER.x = playerPos.x; DIVER.y = playerPos.y; DIVER.z = playerPos.z; DIVER.mode = playerMode; DIVER.set = true; }
      else if (DIVER.set) { playerPos = DIVER; playerMode = DIVER.mode; }
      const px = playerPos?.x ?? 0, py = playerPos?.y ?? 0, pz = playerPos?.z ?? 0;
      F.din = (playerMode === 'dive' || playerMode === 'swim') && Number.isFinite(px + py + pz);
      if (started && dt > 0) {
        const vx = (px - lastX) / dt, vy = (py - lastY) / dt, vz = (pz - lastZ) / dt;
        if (vx * vx + vy * vy + vz * vz > 400) { F.dvx = F.dvy = F.dvz = 0; }   // a teleport is not motion
        else { const k = lerpK(6, dt); F.dvx += (vx - F.dvx) * k; F.dvy += (vy - F.dvy) * k; F.dvz += (vz - F.dvz) * k; }
      }
      started = true; lastX = px; lastY = py; lastZ = pz;
      F.dx = px; F.dy = py; F.dz = pz; F.dsp = F.din ? Math.hypot(F.dvx, F.dvy, F.dvz) : 0;
      // camera, view focus and frustum
      camera.updateMatrixWorld();
      pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
      F.cx = camera.position.x; F.cy = camera.position.y; F.cz = camera.position.z;
      if (F.din) { F.fx = px; F.fy = py; F.fz = pz; }
      else {
        camera.getWorldDirection(dir);
        const k = dir.y < -0.05 ? Math.min((-4 - F.cy) / dir.y, 250) : 0;
        F.fx = F.cx + dir.x * Math.max(k, 0); F.fy = -4; F.fz = F.cz + dir.z * Math.max(k, 0);
      }
      // far from this reef: nothing to simulate or draw (outer sites sleep until you come close)
      const h0 = A.heads[0], far = (F.fx - h0.x) ** 2 + (F.fz - h0.z) ** 2 > (R_FAR + 140) ** 2;
      if (far && !home) { if (!root.userData.asleep) { root.visible = false; root.userData.asleep = true; } return; }
      if (root.userData.asleep) { root.visible = true; root.userData.asleep = false; }
      F.dground = world.groundAt(F.fx, F.fz);
      F.camDist = Math.hypot(F.cx - F.fx, F.cy - F.fy, F.cz - F.fz);
      F.close = F.camDist < 75;
      F.boost = clamp(1 + (F.camDist - 32) / 40, 1, 3.2);
      F.curYaw = 0.6 + Math.sin(F.t * 0.013) * 0.5;   // a slow tidal current all the hoverers face into

      // diver kicking near the bottom stirs up sand
      if (F.din && playerMode === 'dive' && F.dsp > 0.9) {
        const gy = world.groundAt(px, pz);
        if (py - gy < 1.3) { kickT -= dt * F.dsp; if (kickT <= 0) { kickT = 0.5; particles.puff(px - F.dvx * 0.3, gy + 0.05, pz - F.dvz * 0.3, 0.6, 2); } }
      }
      for (let i = 0; i < list.length; i++) list[i].update(F, rnd);
      if (eels) eels.update(F, rnd, passers);
      if (bottom) bottom.update(F);
      if (spawning) spawning.update(F);
      particles.update(F);
      if (plankton) plankton.update(F);
      if (shafts) shafts.update(F);

      const ms = performance.now() - t0;
      cpuAvg += (ms - cpuAvg) * 0.05;
      stats.cpuMs = ms; stats.cpuAvg = cpuAvg;
    },
    dispose() {
      SPEARED.delete(near); root.parent?.remove(root);
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); if (o.isInstancedMesh) o.dispose(); });
    },
  };
  return api;
}

/**
 * The outer reefs (Palm Ring, Lantern Cays): reef.js builds each zone's dive sites near the focus, and every site that
 * loads gets its own reef life (built a step at a time, disposed with the site).
 *   createReefSites({ scene, world, ocean, camera }) -> {
 *     buildReefFor(zone)   the zones.js hook: returns { object, update(dt, t, focus), dispose() } for an atlas reef zone
 *     update(dt, t, focus) for pages without zones.js: streams every outer reef zone itself (do not use both)
 *     collide(p, r)        pushes a diver out of the sites' rock; chain it into world.reefCollide
 *     sites(), measure(), stats
 *   }
 */
export function createReefSites({ scene, world, ocean, camera, budgetMs = 3, corals = null } = {}) {
  const zonesLive = new Map();   // zone id -> { R (reef.js manager), group, lives: Map(site -> life) }
  const stats = { zones: 0, sites: 0, lifeBuilds: 0, stepMs: 0 };
  function forZone(zone) {
    if (zonesLive.has(zone.id)) return zonesLive.get(zone.id).handle;
    const group = new THREE.Group(); group.name = 'reefs-' + zone.id;
    const R = buildReefFor(zone, { groundAt: (x, z) => world.groundAt(x, z), parent: group, budgetMs });
    if (!R) return regionLifeFor(zone);   // Phase 12 (2.2): a region zone reef.js does not dress may hold the region's own sites
    const Z = { R, group, lives: new Map(), pending: [], dress: new Map() };
    // Phase 12 (2.1): a region zone dressed by corals.js (R.regionReef) keeps the region's own life sites (2.2) beside the coral
    // (in the one sea the reef may be built before its region's life table is the current one: then it is asked again when that changes)
    let RL = null, asked = null; const askLife = () => { asked = regionLife(); RL = R.regionReef ? regionLifeFor(zone) : null; if (RL) { group.add(RL.object); if (Z.handle) Z.handle.sites = RL.sites; } }; askLife();
    R.onLoad((site) => {
      Z.pending.push({ site, gen: createReefLifeGen({ scene: group, world, ocean, camera, anchors: site.anchors, profile: site.theme, features: site.features, centre: site, seed: 1000 + (Math.abs(site.x * 13 + site.z * 7) | 0) % 9000 }) });
      if (corals) Z.dress.set(site, corals.dressSite(site));   // corals.js: extra coral kinds on this site (agent P)
    });
    R.onUnload((site) => { const L = Z.lives.get(site); if (L) { L.dispose(); Z.lives.delete(site); } Z.pending = Z.pending.filter((p) => p.site !== site); Z.dress.get(site)?.dispose(); Z.dress.delete(site); });
    const _f = { x: 0, z: 0 };
    Z.handle = {
      object: group, reef: R,
      sites: RL ? RL.sites : [],   // Phase 12 (2.1): the joined region life sites, as regionLifeFor's own handle lists them
      update(dt, t, focus) {
        _f.x = focus.x; _f.z = focus.z;
        const t0 = performance.now();
        R.update(dt, _f, camera, DIVER.set && (DIVER.mode === 'dive' || DIVER.mode === 'swim') ? DIVER : null);
        // finish any reef life waiting to be built, within what is left of the budget (taken from the frame's ledger, lod.js)
        if (Z.pending.length) frameBudget.run('reef-life:' + zone.id, Math.max(0, budgetMs - (performance.now() - t0)), (ms) => {
          const t1 = performance.now();
          while (Z.pending.length && performance.now() - t1 < ms) {
            const p = Z.pending[0], ts = performance.now(), r = p.gen.next(); stats.stepMs = Math.max(stats.stepMs, performance.now() - ts);
            if (r.done) { Z.lives.set(p.site, r.value); Z.pending.shift(); stats.lifeBuilds++; }
          }
        }, { d: Math.hypot(Z.pending[0].site.x - _f.x, Z.pending[0].site.z - _f.z) });
        for (const L of Z.lives.values()) L.update(dt, t, null, null);
        if (!RL && R.regionReef && regionLife() !== asked) askLife();
        if (RL) RL.update(dt, t, focus);
      },
      dispose() { if (RL) RL.dispose(); for (const L of Z.lives.values()) L.dispose(); Z.lives.clear(); Z.pending.length = 0; for (const d of Z.dress.values()) d.dispose(); Z.dress.clear(); R.dispose(); zonesLive.delete(zone.id); },
    };
    zonesLive.set(zone.id, Z);
    return Z.handle;
  }
  // corals.js reefs (agent P): each reef that loads gets the reef life that suits its type, built a step at a time
  const coralLives = new Map(), coralPending = [];
  if (corals) {
    corals.onLoad((site) => { coralPending.push({ site, gen: createReefLifeGen({ scene: site.group, world, ocean, camera, anchors: site.lifeAnchors ?? site.anchors, profile: site.life ?? 'spurs', features: site.features, centre: site, seed: 3000 + site.seed }) }); });
    corals.onUnload((site) => { const L = coralLives.get(site); if (L) { L.dispose(); coralLives.delete(site); } const i = coralPending.findIndex((p) => p.site === site); if (i >= 0) coralPending.splice(i, 1); });
  }
  // Phase 12 (2.2): a region's own life sites (region.js life(): stations, lagoons) inside a zone reef.js has no plan for. Each
  // site's life is built a step at a time (the frame ledger) within LOAD m of the focus and disposed past DROP m. Seeded by the
  // site's own seed, so every player's station and turtles start the same.
  const regionLives = new Map();   // zone id -> handle
  function regionLifeFor(zone) {
    if (regionLives.has(zone.id)) return regionLives.get(zone.id);
    const plan = regionLifeSites(zone);
    if (!plan.length) return null;
    const group = new THREE.Group(); group.name = 'reeflife-region-' + zone.id;
    const LOAD = 360, DROP = 520, sites = plan.map((P) => ({ P, life: null, gen: null }));
    const handle = {
      object: group, sites,
      update(dt, t, focus) {
        for (const S of sites) {
          const d = Math.hypot(S.P.x - focus.x, S.P.z - focus.z);
          if (!S.life && !S.gen && d < LOAD) S.gen = createReefLifeGen(regionLifeArgs(S.P, group, world, ocean, camera));
          else if ((S.life || S.gen) && d > DROP) { if (S.life) S.life.dispose(); S.life = null; S.gen = null; }
          if (S.gen) frameBudget.run('reef-life:' + S.P.id, budgetMs, (ms) => {
            const t0 = performance.now();
            while (S.gen && performance.now() - t0 < ms) { const r = S.gen.next(); if (r.done) { S.life = r.value; S.gen = null; stats.lifeBuilds++; } }
          }, { d });
          if (S.life) S.life.update(dt, t, null, null);
        }
      },
      dispose() { for (const S of sites) { if (S.life) S.life.dispose(); S.life = null; S.gen = null; } group.parent?.remove(group); regionLives.delete(zone.id); },
    };
    regionLives.set(zone.id, handle);
    return handle;
  }
  // standalone streaming (pages without zones.js)
  const own = [];
  return {
    stats,
    buildReefFor: forZone,
    update(dt, t, focus) {
      for (const Zn of regionZones()) {
        if (Zn.kind !== 'reef' || Zn.id === 'reef-home') continue;
        const d = Math.hypot(focus.x - Zn.x, focus.z - Zn.z) - (Zn.r ?? Math.max(Zn.rx, Zn.rz));
        let o = own.find((q) => q.id === Zn.id);
        if (!o && d < 600) { const h = forZone(Zn); if (h) { scene.add(h.object); own.push(o = { id: Zn.id, h }); } }
        else if (o && d > 900) { scene.remove(o.h.object); o.h.dispose(); own.splice(own.indexOf(o), 1); o = null; }
        if (o) o.h.update(dt, t, focus);
      }
    },
    /** corals.js: stream its reefs (corals.update) and run their reef life; call once per frame after the home reef life */
    updateCorals(dt, t, focus) {
      if (!corals) return;
      corals.update(dt, t, focus);
      if (coralPending.length) frameBudget.run('coral-life', budgetMs, (ms) => {   // lod.js: the frame's one build ledger
        const t0 = performance.now();
        while (coralPending.length && performance.now() - t0 < ms) { const p = coralPending[0], r = p.gen.next(); if (r.done) { coralLives.set(p.site, r.value); coralPending.shift(); stats.lifeBuilds++; } }
      }, { d: Math.hypot(coralPending[0].site.x - focus.x, coralPending[0].site.z - focus.z) });
      for (const L of coralLives.values()) L.update(dt, t, null, null);
    },
    collide(p, r = 0.45) { let hit = false; for (const Z of zonesLive.values()) if (Z.R.collide(p, r)) hit = true; return hit; },
    solidTop(x, z, h) { for (const Z of zonesLive.values()) h = Z.R.solidTop(x, z, h); return h; },
    /** Phase 12 (2.2): the region's own life sites now loaded: [{ id, kind, x, z, counts }] */
    regionSites() { const out = []; for (const H of regionLives.values()) for (const S of H.sites) if (S.life) out.push({ id: S.P.id, kind: S.P.kind, x: S.P.x, z: S.P.z, counts: S.life.stats.counts, life: S.life }); return out; },
    sites() { const out = []; for (const Z of zonesLive.values()) for (const s of Z.R.sites) out.push({ id: s.id, name: s.name, theme: s.theme, x: s.x, z: s.z, y: s.y, r: s.r, state: s.state, features: s.features ? Object.keys(s.features) : [], life: Z.lives.has(s) ? Z.lives.get(s).stats.counts : null }); return out; },
    measure() { let tris = 0, full = 0; for (const Z of zonesLive.values()) { const m = Z.R.measure(); tris += m.tris; full += m.full; } return { tris, full }; },
  };
}

// ---------------------------------------------------------------------------------------------
// Phase 12 (2.2): a region's own life sites, from its package's life table (region.js life()):
//   stations [{ id, name, x, z, r, mantas, seed }]   a cleaning station on a bommie: mantas circle it and take turns to hang
//                                                    over it while the cleaners work (createMantas, createCleaners)
//   lagoons  [{ id, name, x, z, r, heads, turtles, seed, lagoon: { x, z, r } }]   turtles grazing between `heads` bommies
// At home the life table has neither, so nothing here is ever built there.
// ---------------------------------------------------------------------------------------------
/** The region life sites inside `zone` (a zones record) for the current region: [{ kind: 'station' | 'lagoon', id, x, z, ... }]. */
export function regionLifeSites(zone) {
  const L = regionLife(), out = [];
  if (!L || !zone) return out;
  const inZone = (p) => (zone.r != null ? Math.hypot(p.x - zone.x, p.z - zone.z) <= zone.r : inShape(zone, p.x, p.z));
  for (const S of L.stations || []) if (Number.isFinite(S.x) && Number.isFinite(S.z) && inZone(S)) out.push({ kind: 'station', ...S });
  for (const S of L.lagoons || []) if (Number.isFinite(S.x) && Number.isFinite(S.z) && inZone(S)) out.push({ kind: 'lagoon', ...S });
  return out;
}
/** createReefLifeGen's arguments for one region site: its anchors and features on the ground as built, its profile and seed. */
export function regionLifeArgs(P, scene, world, ocean, camera) {
  const g = (x, z) => world.groundAt(x, z), rng = mulberry((P.seed || 1) * 7919 + 17);
  const heads = [], sand = [];
  let features = {}, profile = 'region-lagoon';
  if (P.kind === 'station') {
    // the bommie's crown, a ring of smaller heads round its foot and sand between them
    const y = g(P.x, P.z);
    heads.push({ x: P.x, y: y + 0.5, z: P.z, r: P.r || 4 });
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + rng() * 0.5, d = 10 + rng() * 6, x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d; heads.push({ x, y: g(x, z) + 1, z, r: 2 }); }
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU, d = 14, x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d; sand.push({ x, z, r: 3 }); }
    features = { station: { x: P.x, y, z: P.z, r: P.r || 4 } };
    profile = 'region-station';
  } else {
    // bommies scattered over the lagoon floor round the site's centre (the first one at the centre)
    const n = Math.max(3, P.heads || 8), R = P.r || 25;
    heads.push({ x: P.x, y: g(P.x, P.z) + 1.2, z: P.z, r: 2.5 });
    for (let i = 1; i < n; i++) { const a = rng() * TAU, d = R * (0.35 + 0.65 * Math.sqrt(rng())), x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d; heads.push({ x, y: g(x, z) + 1.2, z, r: 1.8 + rng() * 1.2 }); }
    for (let i = 0; i < 4; i++) { const a = rng() * TAU, d = R * rng(), x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d; sand.push({ x, z, r: 4 }); }
  }
  const PR = PROFILES[profile];
  const prof = P.kind === 'station' ? Object.assign({}, PR, { mantas: P.mantas ?? PR.mantas }) : Object.assign({}, PR, { turtles: P.turtles ?? PR.turtles });
  PROFILES[profile + ':' + P.id] = prof;   // (the site's own counts; the generator reads its profile by key)
  return { scene, world, ocean, camera, anchors: { heads, sand, source: 'region' }, profile: profile + ':' + P.id, features, centre: { x: P.x, z: P.z }, seed: P.seed || 1 };
}
