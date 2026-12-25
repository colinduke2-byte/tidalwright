// Tidewright island life (Phase 3, agent M): animals native to each island, on land, on the rocks and in the air.
//   createIslandLife({ scene, world, camera, state, ocean }) -> { update(dt, t, focus, mode), stats, group, dispose() }
// Nothing here is catchable. Life is streamed per island: when the player comes within about 600 m of an island's shore
// a survey samples world.groundAt (and the island's own props from islands/*.js when they are loaded) over a few frames,
// then the island's animals are placed; beyond about 850 m everything for that island is dropped.
//
// Layout of this file:
//   1. helpers (rng, matrix writers, geometry builder)
//   2. the creature shader: one toon material per body plan with vertex animation driven by three per-instance vec4s
//   3. body plans (kits): bird, wader, crab, hermit crab, lizard, seal, goat, turtle, mudskipper, butterfly; fireflies;
//      splashes
//   4. behaviours (brains): crawlers, geckos, lizards, seals, turtles, goats, butterflies, perching, wheeling, soaring and
//      diving birds, waders and shorebird flocks
//   5. the island survey and the per-island recipes (who lives where)
//   6. sound: a few procedural calls per island (WebAudio, gentle, only after a user gesture)
//   7. createIslandLife()
// Conventions: y up, sea level y = 0, metres; model space faces +z. Headings: forward = (sin a, 0, cos a).
// Performance: one InstancedMesh per body plan (all species of that plan share it through a palette), all islands share
// them, instances are compacted every frame (only visible, in-frustum animals are drawn), behaviour runs only near the
// player, no allocation per frame.
import { SEA as TIDE } from './sealevel.js';   // the tide: TIDE.y, the level of the sea now
import { SEA } from './animalwater.js';
import * as THREE from 'three';
import { audio } from './audio.js';
import { BendTracker, turnRef } from './swimbend.js';
import { SHARED, makeToonMaterial } from './shared.js';
import { ISLANDS, CLIMATE } from './atlas.js';
import { frameBudget } from './lod.js';
import { landHas, farmSteps } from './landlife.js';   // landlife.js's own iguanas, geckos and land hermit crabs: ours step aside where it has them; and the island's worked land (null without a plan)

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
const hyp = Math.hypot;

/** TRS straight into a matrix array. Euler order YXZ: rx tilts the nose (negative = nose up), roll about the nose. */
function writeTRS(a, o, x, y, z, yaw, rx, roll, s) {
  const A = Math.cos(rx), B = Math.sin(rx), C = Math.cos(yaw), D = Math.sin(yaw), E = Math.cos(roll), F = Math.sin(roll);
  const ce = C * E, cf = C * F, de = D * E, df = D * F;
  a[o] = (ce + df * B) * s; a[o + 1] = A * F * s; a[o + 2] = (cf * B - de) * s; a[o + 3] = 0;
  a[o + 4] = (de * B - cf) * s; a[o + 5] = A * E * s; a[o + 6] = (df + ce * B) * s; a[o + 7] = 0;
  a[o + 8] = A * D * s; a[o + 9] = -B * s; a[o + 10] = A * C * s; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}
/** Matrix from a forward and an up vector (both unit, roughly perpendicular): model +z -> fwd, +y -> up. */
function writeBasis(a, o, x, y, z, fx, fy, fz, ux, uy, uz, s) {
  let rx = uy * fz - uz * fy, ry = uz * fx - ux * fz, rz = ux * fy - uy * fx; const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
  const vx = fy * rz - fz * ry, vy = fz * rx - fx * rz, vz = fx * ry - fy * rx;   // re-orthogonalised up
  a[o] = rx * s; a[o + 1] = ry * s; a[o + 2] = rz * s; a[o + 3] = 0;
  a[o + 4] = vx * s; a[o + 5] = vy * s; a[o + 6] = vz * s; a[o + 7] = 0;
  a[o + 8] = fx * s; a[o + 9] = fy * s; a[o + 10] = fz * s; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _sv = new THREE.Vector3(), _pv = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_pv.set(x, y, z), _q, _sv.set(sx, sy, sz));
}
/** Matrix that takes a unit cylinder (y from -0.5 to 0.5) onto the segment a -> b. */
function segM(a, b, rx = 1, rz = rx) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length() || 1e-4;
  _q.setFromUnitVectors(_up, d.clone().divideScalar(L));
  return new THREE.Matrix4().compose(_pv.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, _sv.set(rx, L, rz));
}
function quad(p0, p1, p2, p3) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p0, ...p1, ...p2, ...p3], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
const sph = (w = 8, h = 6) => new THREE.SphereGeometry(1, w, h);
const cyl = (sides = 5, r0 = 1, r1 = 1) => new THREE.CylinderGeometry(r1, r0, 1, sides, 1);   // radiusTop r1, bottom r0
const cone = (sides = 6) => new THREE.ConeGeometry(1, 1, sides);

/**
 * Merges three.js geometries into one body plan. Per vertex: colour (a grey shade), aP = (side, phase/param, role,
 * palette slot) and aQ = pivot (shoulder, hip, tail root, beak base). Roles: 0 body, 1 wing or flipper, 2 neck,
 * 3 head, 4 tail, 5 leg, 6 claw, 8 beak (on the head).
 */
class Body {
  constructor() { this.pos = []; this.col = []; this.ap = []; this.aq = []; this.idx = []; }
  add(geo, m, o = {}) {
    const P = geo.attributes.position, base = this.pos.length / 3, v = _gv;
    const slot = o.slot ?? 0, role = o.role ?? 0, side = o.side ?? 0, k = o.k ?? 0, pv = o.pivot ?? ZERO3;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); if (m) v.applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      const s = typeof o.shade === 'function' ? o.shade(v) : (o.shade ?? 1); this.col.push(s, s, s);
      this.ap.push(side, typeof k === 'function' ? k(v) : k, role, typeof slot === 'function' ? slot(v) : slot); this.aq.push(pv[0], pv[1], pv[2]);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
    else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
    geo.dispose();
    return this;
  }
  /** The same part on both sides: f(side) -> [geo, matrix, opts]. */
  pair(f) { for (const s of [-1, 1]) { const [g, m, o] = f(s); this.add(g, m, { ...o, side: s }); } return this; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aP', new THREE.Float32BufferAttribute(this.ap, 4));
    g.setAttribute('aQ', new THREE.Float32BufferAttribute(this.aq, 3));
    g.setIndex(this.idx); g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}
const ZERO3 = [0, 0, 0], _gv = new THREE.Vector3();

// ---------------------------------------------------------------------------------------------
// 2. The creature shader
// ---------------------------------------------------------------------------------------------
// Per instance: iA = (beat phase, beat amplitude, fold, sweep), iB = (wing span, beak or big-claw size, neck length,
// species), iC = (head pitch or claw raise, leg phase, leg swing, tail yaw). Per kit (uniforms): uPal (6 colours per
// species), uNeck (neck root), uHeadOff (head offset from the neck root), uWave (body wave: lateral, vertical, k, head z),
// uMode (winged 0/1, legs 0 walker / 1 sprawler, leg tuck in flight, dihedral base), uRet (retract head, legs, claws).
const PAL_SLOTS = 6;
const ANIM_GLSL = /* glsl */`
vec2 faRot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
void faAnim(inout vec3 p, inout vec3 n) {
  float side = aP.x; int role = int(aP.z + 0.5);
  float lk = uLegK[int(iB.w + 0.5)];
  float winged = uMode.x;
  if (role == 1) {                                     // wing, flipper or butterfly wing (shoulder at aQ)
    vec3 q = p - aQ; vec3 m = n;
    q.x *= iB.x;
    float ax = abs(q.x);
    q.y += winged * iA.w * (0.2 * min(ax, 0.22) - 0.7 * max(ax - 0.22, 0.0));   // gliding gull bend (M shape)
    float fa = side * (sin(iA.x) * iA.y + (1.0 - winged) * iA.w + uMode.w);
    q.xy = faRot(q.xy, fa); m.xy = faRot(m.xy, fa);
    if (uExt.x > 0.5) {                                // seal and turtle on land: the fore flippers pull in step, then lift and reach forward
      float sw = sin(iC.y) * iC.z * uExt2.z;
      q.zx = faRot(q.zx, side * sw); m.zx = faRot(m.zx, side * sw);
      float fl = side * max(0.0, -cos(iC.y)) * iC.z * uExt2.z * 0.7;
      q.xy = faRot(q.xy, fl); m.xy = faRot(m.xy, fl);
    }
    float fo = iA.z * winged;
    float ya = side * fo * 1.45;
    q.zx = faRot(q.zx, ya); m.zx = faRot(m.zx, ya);
    q *= 1.0 - 0.42 * fo; q.y += fo * 0.02;
    p = aQ + q; n = m;
  } else if (role == 2 || role == 3 || role == 8) {    // neck, head, beak: pitch about the neck root
    if (role == 8) { vec3 b = p - aQ; b.z *= iB.y; b.xy *= mix(1.0, iB.y, 0.3); p = aQ + b; }
    vec3 q = p - uNeck;
    if (role == 2) q.yz *= iB.z; else q += (iB.z - 1.0) * uHeadOff;
    q.yz = faRot(q.yz, iC.x); n.yz = faRot(n.yz, iC.x);
    q *= 1.0 - iA.z * uRet.x * (1.0 - winged);
    p = uNeck + q;
  } else if (role == 4) {                              // tail: yaw about its root
    vec3 q = p - aQ; q.zx = faRot(q.zx, iC.w); n.zx = faRot(n.zx, iC.w); p = aQ + q;
  } else if (role == 5) {                              // legs: walker swings about x, sprawler about y with a lift
    vec3 q = p - aQ; float ph = iC.y + aP.y;
    if (uMode.y < 0.5) { float a = sin(ph) * iC.z + (1.0 - iA.z) * uMode.z * winged; q.yz = faRot(q.yz, a); n.yz = faRot(n.yz, a); }
    else if (uExt.x > 1.5 && iD.w > 0.5) {             // sideways scuttle: the feet reach and pull along the body's x axis; each foot lifts while it reaches
      float a = sin(ph) * iC.z * 0.9; q.xy = faRot(q.xy, a); n.xy = faRot(n.xy, a);
      float f = clamp(abs(q.x) / 0.6, 0.0, 1.0); q.y += max(0.0, -cos(ph)) * iC.z * 0.22 * f * f;
      float r = cos(ph) * iC.z * 0.12; q.zx = faRot(q.zx, r); n.zx = faRot(n.zx, r);
    }
    else { float a = sin(ph) * iC.z; q.zx = faRot(q.zx, a); n.zx = faRot(n.zx, a); float l = max(0.0, cos(ph)) * iC.z * 0.7 * side; q.xy = faRot(q.xy, l); n.xy = faRot(n.xy, l); }
    q.y *= lk;
    q *= 1.0 - iA.z * uRet.y * (1.0 - winged);
    p = aQ + q;
  } else if (role == 6) {                              // claws: the right one can be big (fiddler), raised by iC.x
    vec3 q = p - aQ;
    if (side > 0.0) q *= iB.y;
    float a = -iC.x * (side > 0.0 || iB.z > 1.5 ? 1.0 : 0.3);
    q.yz = faRot(q.yz, a); n.yz = faRot(n.yz, a);
    q *= 1.0 - iA.z * uRet.z;
    p = aQ + q;
  }
  p.y -= (1.0 - lk) * uHipY;
  vec2 wd = uWave.xy;
  if (uExt.x > 0.5 && uExt.x < 1.5) {                  // seal and turtle: breathing, fore-body lift, turn bend, hump or swim wave
    if (role == 0) {                                   // chest and belly swell on each breath
      float b = iD.x * uExt.w; p.x *= 1.0 + b; p.y = uExt.y + (p.y - uExt.y) * (1.0 + b * 1.4);
    }
    float w = smoothstep(uExt.z, uExt.z + 0.75, p.z), th = iD.y * uExt2.y * w;   // the chest and head lift off the ground, the spine bends up
    vec2 v = faRot(vec2(p.z - uExt.z, p.y - uExt.y), th); p.z = uExt.z + v.x; p.y = uExt.y + v.y;
    n.zy = faRot(n.zy, th);
    float d = min(p.z - uExt.z, 0.0); p.x += iD.z * uExt2.x * d * d;               // a turn curves the hind end toward the turn
    if (uExt2.w > 0.5) wd = mix(vec2(uWave.x, uWave.y), vec2(uWave.y, uWave.x), iD.w);   // hump on land (vertical), side to side in the water
  }
  float wv = sin(p.z * uWave.z - iA.x) * iA.y * max(uWave.w - p.z, 0.0);
  float wy = wv;
  if (uExt.x > 0.5 && uExt.x < 1.5 && uExt2.w > 0.5) wy = mix(max(wv, 0.0) * 1.4, wv, iD.w);   // on land the hump only arches up: the belly never sinks into the rock
  p.x += wv * wd.x; p.y += wy * wd.y;
}`;

function creatureMat(key, kit) {
  return makeToonMaterial({
    vertexColors: true, side: THREE.DoubleSide, key: 'fauna-' + key,
    onShader: (sh) => {
      Object.assign(sh.uniforms, kit.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
attribute vec4 aP; attribute vec3 aQ; attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD;
uniform vec4 uExt; uniform vec4 uExt2;
uniform vec3 uPal[${kit.pal.length}]; uniform float uLegK[${kit.legK.length}]; uniform float uHipY; uniform vec3 uNeck; uniform vec3 uHeadOff; uniform vec4 uWave; uniform vec4 uMode; uniform vec3 uRet;
${ANIM_GLSL}`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 faP = position; faAnim(faP, objectNormal);')
        .replace('#include <begin_vertex>', 'vec3 transformed = faP;')
        .replace('#include <color_vertex>', `#include <color_vertex>\nvColor.xyz *= uPal[int(iB.w + 0.5) * ${PAL_SLOTS} + int(aP.w + 0.5)];`);
    },
  });
}

/** One InstancedMesh per body plan; instances are compacted each frame (begin, push..., end). */
class Kit {
  constructor(name, body, species, opts = {}) {
    this.name = name; this.cap = opts.cap ?? 64; this.n = 0; this.species = {}; this.drawR = opts.drawR ?? 200;
    const pal = [];
    species.forEach((s, i) => { this.species[s.id] = i; for (let k = 0; k < PAL_SLOTS; k++) pal.push(new THREE.Color(s.pal[k] ?? s.pal[0])); });
    this.pal = pal; this.legK = species.map((s) => s.leg ?? 1);
    this.uniforms = {
      uLegK: { value: this.legK }, uHipY: { value: opts.hipY ?? 0 },
      uPal: { value: pal }, uNeck: { value: new THREE.Vector3(...(opts.neck ?? [0, 0, 0])) }, uHeadOff: { value: new THREE.Vector3(...(opts.headOff ?? [0, 0, 0])) },
      uWave: { value: new THREE.Vector4(...(opts.wave ?? [0, 0, 0, 0])) }, uMode: { value: new THREE.Vector4(...(opts.mode ?? [0, 0, 0, 0])) }, uRet: { value: new THREE.Vector3(...(opts.ret ?? [0, 0, 0])) },
      uExt: { value: new THREE.Vector4(...(opts.ext ?? [0, 0, 0, 0])) }, uExt2: { value: new THREE.Vector4(...(opts.ext2 ?? [0, 0, 0, 0])) },
    };
    this.useD = (opts.ext ?? [0])[0] > 0;
    const geo = body.build(), n = this.cap;
    this.tris = geo.index.count / 3;
    for (const k of ['iA', 'iB', 'iC', 'iD']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); this[k] = a; }
    this.mat = creatureMat(name, this);
    const m = new THREE.InstancedMesh(geo, this.mat, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false;
    m.frustumCulled = false; m.castShadow = !!opts.shadow; m.receiveShadow = true; m.name = 'fauna-' + name;
    this.mesh = m; this.radius = opts.radius ?? 1;
  }
  begin() { this.n = 0; }
  push(ag) {
    if (this.n >= this.cap) return false;
    const i = this.n++, o = i * 16, a = this.mesh.instanceMatrix.array, k = i * 4;
    if (ag.basis) { const b = ag.basis; writeBasis(a, o, ag.x, ag.y, ag.z, b[0], b[1], b[2], b[3], b[4], b[5], ag.s); }
    else writeTRS(a, o, ag.x, ag.y + ag.dy, ag.z, ag.yaw, ag.rx, ag.roll + ag.rollG, ag.s);
    const A = this.iA.array, B = this.iB.array, Cc = this.iC.array;
    A[k] = ag.ph; A[k + 1] = ag.amp; A[k + 2] = ag.fold; A[k + 3] = ag.sweep;
    B[k] = ag.span; B[k + 1] = ag.beak; B[k + 2] = ag.neck; B[k + 3] = ag.sp;
    Cc[k] = ag.hp; Cc[k + 1] = ag.lph; Cc[k + 2] = ag.lamp; Cc[k + 3] = ag.tail;
    if (this.useD) { const D = this.iD.array; D[k] = ag.br; D[k + 1] = ag.lift; D[k + 2] = ag.bend; D[k + 3] = ag.latk; }
    return true;
  }
  end() {
    const m = this.mesh; m.count = this.n; m.visible = this.n > 0;
    if (this.n) { m.instanceMatrix.needsUpdate = true; this.iA.needsUpdate = true; this.iB.needsUpdate = true; this.iC.needsUpdate = true; if (this.useD) this.iD.needsUpdate = true; }
  }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}

// ---------------------------------------------------------------------------------------------
// 3. Body plans
// ---------------------------------------------------------------------------------------------
// Each returns { body, species, opts }. Species palettes: 6 colours each, slot meaning per plan (see comments).
const PLANS = {
  // Seabirds (gull scale: body 0.5 m, span 1.3 m; feet at y = 0). Slots: body, wing, wing tip, beak, head, legs.
  bird() {
    const b = new Body(), sh = (v) => (v.y < 0.17 ? 1.08 : 1);
    b.add(sph(9, 6), M(0, 0.2, 0, 0.08, 0, 0, 0.095, 0.09, 0.22), { slot: 0, shade: sh });
    b.add(sph(8, 4), M(0, 0.235, -0.03, 0.08, 0, 0, 0.088, 0.05, 0.17), { slot: 1 });                       // mantle
    b.add(cyl(6, 0.05, 0.042), segM([0, 0.24, 0.14], [0, 0.28, 0.2]), { slot: 0, role: 2 });                  // neck
    b.add(sph(7, 5), M(0, 0.29, 0.22, 0, 0, 0, 0.058, 0.058, 0.07), { slot: 4, role: 3 });                    // head
    b.add(sph(4, 3), M(0.042, 0.3, 0.245, 0, 0, 0, 0.012), { slot: 5, role: 3, shade: 0.15 });                 // eyes
    b.add(sph(4, 3), M(-0.042, 0.3, 0.245, 0, 0, 0, 0.012), { slot: 5, role: 3, shade: 0.15 });
    b.add(cone(5), M(0, 0.284, 0.315, Math.PI / 2, 0, 0, 0.02, 0.1, 0.016), { slot: 3, role: 8, pivot: [0, 0.284, 0.268] }); // beak
    b.add(new THREE.BoxGeometry(0.1, 0.014, 0.13), M(0, 0.205, -0.26, -0.05), { slot: 2, role: 4, pivot: [0, 0.205, -0.2] }); // tail
    b.pair((s) => [cyl(4, 0.011, 0.011), segM([s * 0.035, 0.15, 0.0], [s * 0.035, 0.012, 0.02]), { slot: 5, role: 5, pivot: [s * 0.035, 0.15, 0], k: s > 0 ? Math.PI : 0 }]);
    b.pair((s) => [new THREE.BoxGeometry(0.05, 0.01, 0.06), M(s * 0.035, 0.006, 0.035), { slot: 5, role: 5, pivot: [s * 0.035, 0.15, 0], k: s > 0 ? Math.PI : 0 }]);
    // wings: three panels per side (the last one is the tip colour), shoulder at (0.06, 0.25, 0.05)
    const W = [[0.06, 0.09, -0.1], [0.28, 0.08, -0.12], [0.46, 0.04, -0.1], [0.66, -0.06, -0.09]];
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const [x0, l0, t0] = W[i], [x1, l1, t1] = W[i + 1], y = 0.25;
      b.add(quad([s * x0, y, l0], [s * x1, y, l1], [s * x1, y, t1], [s * x0, y, t0]), null, { slot: i === 2 ? 2 : 1, role: 1, side: s, pivot: [s * 0.06, 0.25, 0.05], k: x1 / 0.66 });
    }
    return { body: b, opts: { neck: [0, 0.24, 0.13], headOff: [0, 0.05, 0.09], mode: [1, 0, 1.3, 0], radius: 0.7, hipY: 0.15 }, species: [
      { id: 'gull', pal: ['#f4f4f0', '#a9b4bd', '#2a2a2e', '#f2c230', '#f8f8f4', '#e8b07a'] },
      { id: 'tern', pal: ['#f6f6f2', '#cfd8de', '#6b7278', '#f07a2a', '#26262a', '#f07a2a'] },
      { id: 'frigate', pal: ['#1d1d24', '#26262e', '#141418', '#8a8e96', '#1d1d24', '#2a2a30'] },
      { id: 'booby', pal: ['#f2efe6', '#6b4a32', '#4b3424', '#d9c24a', '#6b4a32', '#4fa3d9'] },
      { id: 'gannet', pal: ['#f7f6f0', '#f1efe8', '#1c1c20', '#9fb2c0', '#efd890', '#3a3a40'] },
      { id: 'pelican', pal: ['#8d8a82', '#7b7368', '#3a3632', '#d9a55a', '#f1e6c0', '#3a3632'], leg: 0.75 },
      { id: 'cormorant', pal: ['#1c1d22', '#2b2a24', '#15161a', '#c8a050', '#1c1d22', '#1c1d22'], leg: 0.6 },
      { id: 'albatross', pal: ['#f8f8f6', '#4a4a52', '#2e2e34', '#f0b0a0', '#f8f8f6', '#e8b0a8'] },
      { id: 'skua', pal: ['#6b5440', '#5a4534', '#3a2c22', '#2a2a2a', '#5e4a38', '#2a2a2a'] },
      { id: 'hawk', pal: ['#e8dcc0', '#7a5a3a', '#3e2c1e', '#3a3a3a', '#e6dccb', '#e8c040'] },
    ] };
  },
  // Wading birds (heron scale: 1 m tall). Slots: body, wing, wing tip, beak, neck and head, legs.
  wader() {
    const b = new Body();
    b.pair((s) => [cyl(4, 0.012, 0.014), segM([s * 0.05, 0.6, 0], [s * 0.05, 0.01, 0.02]), { slot: 5, role: 5, pivot: [s * 0.05, 0.6, 0], k: s > 0 ? Math.PI : 0 }]);
    b.pair((s) => [new THREE.BoxGeometry(0.06, 0.01, 0.1), M(s * 0.05, 0.005, 0.05), { slot: 5, role: 5, pivot: [s * 0.05, 0.6, 0], k: s > 0 ? Math.PI : 0 }]);
    b.add(sph(9, 6), M(0, 0.68, -0.02, 0.25, 0, 0, 0.11, 0.12, 0.25), { slot: 0 });
    const N = [[0, 0.73, 0.16], [0, 0.86, 0.21], [0, 0.97, 0.16], [0, 1.06, 0.2]];
    for (let i = 0; i < 3; i++) b.add(cyl(5, 0.034 - i * 0.004, 0.03 - i * 0.004), segM(N[i], N[i + 1]), { slot: 4, role: 2 });
    b.add(sph(7, 5), M(0, 1.07, 0.23, 0, 0, 0, 0.045, 0.045, 0.06), { slot: 4, role: 3 });
    b.add(sph(4, 3), M(0.032, 1.08, 0.25, 0, 0, 0, 0.01), { slot: 4, role: 3, shade: 0.12 });
    b.add(sph(4, 3), M(-0.032, 1.08, 0.25, 0, 0, 0, 0.01), { slot: 4, role: 3, shade: 0.12 });
    b.add(cone(5), M(0, 1.062, 0.35, Math.PI / 2, 0, 0, 0.018, 0.17, 0.014), { slot: 3, role: 8, pivot: [0, 1.062, 0.27] });
    b.add(new THREE.BoxGeometry(0.1, 0.02, 0.12), M(0, 0.62, -0.27, 0.35), { slot: 1, role: 4, pivot: [0, 0.63, -0.22] });
    const W = [[0.06, 0.12, -0.12], [0.34, 0.11, -0.15], [0.6, 0.06, -0.14], [0.86, -0.04, -0.12]];
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const [x0, l0, t0] = W[i], [x1, l1, t1] = W[i + 1], y = 0.74;
      b.add(quad([s * x0, y, l0], [s * x1, y, l1], [s * x1, y, t1], [s * x0, y, t0]), null, { slot: i === 2 ? 2 : 1, role: 1, side: s, pivot: [s * 0.06, 0.74, 0.08], k: x1 / 0.86 });
    }
    return { body: b, opts: { neck: [0, 0.73, 0.16], headOff: [0, 0.34, 0.07], mode: [1, 0, 1.4, 0], radius: 1.2, hipY: 0.6 }, species: [
      { id: 'heron', pal: ['#9aa3ad', '#7f8894', '#2e3440', '#e0b840', '#dfe3e6', '#6b6450'] },
      { id: 'egret', pal: ['#fbfbf8', '#f3f3ee', '#eaeae4', '#f2c230', '#fbfbf8', '#1c1c1c'] },
      { id: 'sandpiper', pal: ['#f2ede0', '#9a8466', '#5a4a3a', '#222222', '#a8957a', '#3a3a32'], leg: 0.38 },
      { id: 'plover', pal: ['#f6f2e6', '#cbb48c', '#7a6a52', '#e08a3a', '#e2d6ba', '#e8a050'], leg: 0.3 },
    ] };
  },
  // Crabs (built 1 m wide; ghost crab scale 0.1). Slots: carapace, legs, claws, eye stalks, eyes, spare.
  crab() {
    const b = new Body();
    b.add(sph(9, 5), M(0, 0.36, 0, 0, 0, 0, 0.48, 0.2, 0.38), { slot: 0, shade: (v) => (v.y < 0.33 ? 0.85 : 1) });
    b.pair((s) => [cyl(4, 0.035, 0.03), segM([s * 0.16, 0.46, 0.26], [s * 0.2, 0.68, 0.32]), { slot: 3, role: 3 }]);
    b.pair((s) => [sph(5, 4), M(s * 0.2, 0.7, 0.32, 0, 0, 0, 0.065, 0.09, 0.065), { slot: 4, role: 3 }]);
    const Z = [0.2, 0.06, -0.08, -0.21];
    for (const s of [-1, 1]) Z.forEach((z, i) => {
      const hip = [s * 0.4, 0.36, z], knee = [s * 0.78, 0.66, z * 1.6 + 0.02], foot = [s * 0.98, 0.0, z * 2.6 - 0.04];
      const o = { slot: 1, role: 5, side: s, pivot: hip, k: (i % 2) * Math.PI + (s > 0 ? Math.PI / 2 : 0) };
      b.add(cyl(5, 0.085, 0.07), segM(hip, knee), o); b.add(cyl(4, 0.065, 0.02), segM(knee, foot), o);
    });
    b.pair((s) => [cyl(4, 0.06, 0.06), segM([s * 0.24, 0.33, 0.32], [s * 0.36, 0.36, 0.56]), { slot: 2, role: 6, pivot: [s * 0.24, 0.33, 0.32] }]);
    b.pair((s) => [sph(6, 4), M(s * 0.38, 0.37, 0.72, 0, s * 0.2, 0, 0.11, 0.1, 0.18), { slot: 2, role: 6, pivot: [s * 0.24, 0.33, 0.32] }]);
    b.pair((s) => [cone(4), M(s * 0.42, 0.36, 0.92, Math.PI / 2, 0, 0, 0.05, 0.16, 0.05), { slot: 2, role: 6, pivot: [s * 0.24, 0.33, 0.32] }]);
    return { body: b, opts: { neck: [0, 0.45, 0.24], mode: [0, 1, 0, 0], ret: [0.85, 0.5, 0.4], radius: 1.4, ext: [2, 0, 0, 0] }, species: [
      { id: 'ghost', pal: ['#e6d8ba', '#ddcfae', '#efe3c8', '#d8cbb0', '#1a1a1a'] },
      { id: 'sally', pal: ['#d8402a', '#e8702a', '#f08a3a', '#4a7ab0', '#1a1a1a'] },
      { id: 'fiddler', pal: ['#4a3a30', '#7a5a42', '#f2d47a', '#7a6a50', '#111111'] },
      { id: 'coconut', pal: ['#5a3c8a', '#c06a3a', '#4a2e70', '#c06a3a', '#111111'] },
      { id: 'shore', pal: ['#7d8a62', '#94a078', '#a8b088', '#8a9a7a', '#111111'] },
      { id: 'red', pal: ['#a8382a', '#b85a3a', '#c86a48', '#a8382a', '#111111'] },
    ] };
  },
  // Hermit crabs (built with a 1 m shell; scale 0.06). Slots: shell, body and legs, claws, eye stalks, eyes, shell band.
  hermit() {
    const b = new Body();
    const shellSh = (v) => 0.85 + 0.25 * (0.5 + 0.5 * Math.sin(v.y * 22 + v.z * 9));
    b.add(sph(9, 7), M(0, 0.42, -0.08, 0, 0, 0, 0.4, 0.38, 0.46), { slot: 0, shade: shellSh });
    b.add(sph(8, 6), M(0.03, 0.66, -0.34, -0.6, 0, 0, 0.26, 0.24, 0.28), { slot: 5, shade: shellSh });
    b.add(cone(7), M(0.05, 0.8, -0.56, -0.9, 0, 0, 0.16, 0.34, 0.16), { slot: 0, shade: shellSh });
    b.add(sph(7, 5), M(0, 0.3, 0.34, 0, 0, 0, 0.22, 0.17, 0.16), { slot: 1, role: 3 });
    b.pair((s) => [cyl(4, 0.03, 0.03), segM([s * 0.07, 0.36, 0.42], [s * 0.1, 0.56, 0.5]), { slot: 3, role: 3 }]);
    b.pair((s) => [sph(4, 3), M(s * 0.1, 0.58, 0.5, 0, 0, 0, 0.05), { slot: 4, role: 3 }]);
    [0.36, 0.26, 0.14].forEach((z, i) => b.pair((s) => {
      const hip = [s * 0.16, 0.28, z], g = new THREE.BufferGeometry();
      const a = cyl(4, 0.05, 0.035); const m = segM(hip, [s * 0.5, 0.02, z + 0.12]);
      void g; return [a, m, { slot: 1, role: 5, pivot: hip, k: i * 2.1 + (s > 0 ? 1 : 0) }];
    }));
    b.pair((s) => [sph(5, 4), M(s * 0.2, 0.24, 0.52, 0, 0, 0, s < 0 ? 0.13 : 0.09, s < 0 ? 0.11 : 0.08, s < 0 ? 0.17 : 0.12), { slot: 2, role: 6, pivot: [s * 0.12, 0.26, 0.4] }]);
    return { body: b, opts: { neck: [0, 0.3, 0.2], mode: [0, 1, 0, 0], ret: [0.9, 0.95, 0.95], radius: 1 }, species: [
      { id: 'whelk', pal: ['#efe3cf', '#c8452e', '#8a3a6a', '#c8452e', '#111111', '#c8a070'] },
      { id: 'turban', pal: ['#8a6a4a', '#d0603a', '#b04040', '#d0603a', '#111111', '#e8d8b8'] },
      { id: 'pink', pal: ['#f0b8a8', '#b84a3a', '#9a3a5a', '#b84a3a', '#111111', '#fbe4d8'] },
    ] };
  },
  // Lizards (built 1 m nose to tail tip; gecko scale 0.14). Slots: body, tail, crest, mouth, head, legs.
  lizard() {
    const b = new Body(), mottle = (v) => 0.88 + 0.2 * Math.sin(v.x * 40 + v.z * 31) * Math.sin(v.z * 23);
    b.add(sph(9, 6), M(0, 0.09, 0, 0, 0, 0, 0.09, 0.06, 0.22), { slot: 0, shade: mottle });
    b.add(sph(6, 4), M(0, 0.1, 0.19, 0, 0, 0, 0.065, 0.055, 0.08), { slot: 0, role: 2 });
    b.add(sph(7, 5), M(0, 0.115, 0.29, 0.1, 0, 0, 0.058, 0.05, 0.095), { slot: 4, role: 3, shade: mottle });
    b.pair((s) => [sph(4, 3), M(s * 0.04, 0.135, 0.31, 0, 0, 0, 0.014), { slot: 3, role: 3, shade: 0.2 }]);
    const T = [[0, 0.085, -0.18], [0, 0.07, -0.42], [0, 0.05, -0.66], [0, 0.035, -0.86]];
    for (let i = 0; i < 3; i++) b.add(cyl(5, 0.06 - i * 0.02, 0.045 - i * 0.017), segM(T[i], T[i + 1]), { slot: 1, role: 4, pivot: [0, 0.085, -0.16], shade: mottle });
    for (let i = 0; i < 9; i++) { const z = 0.24 - i * 0.075; b.add(cone(3), M(0, 0.15 - Math.abs(z) * 0.08, z, 0, 0, 0, 0.012, 0.05, 0.02), { slot: 2, role: z > 0.15 ? 2 : 0 }); }
    for (const s of [-1, 1]) for (const [fz, ph] of [[0.13, 0], [-0.13, Math.PI]]) {
      const hip = [s * 0.07, 0.08, fz], elbow = [s * 0.17, 0.08, fz + 0.02], foot = [s * 0.2, 0.0, fz + 0.06];
      const o = { slot: 5, role: 5, side: s, pivot: hip, k: ph + (s > 0 ? Math.PI : 0) };
      b.add(cyl(4, 0.022, 0.02), segM(hip, elbow), o); b.add(cyl(4, 0.02, 0.014), segM(elbow, foot), o);
      b.add(new THREE.BoxGeometry(0.05, 0.008, 0.04), M(foot[0], 0.004, foot[2] + 0.01), o);
    }
    return { body: b, opts: { neck: [0, 0.1, 0.17], headOff: [0, 0.015, 0.12], wave: [1, 0, 7, 0.3], mode: [0, 1, 0, 0], ret: [0, 0.6, 0], radius: 1, shadow: true }, species: [
      { id: 'iguana', pal: ['#3a3a3c', '#2e2e30', '#6a6662', '#7a4a40', '#4a4644', '#323234'] },
      { id: 'iguanaRed', pal: ['#55372f', '#3e2e2c', '#7a5a50', '#7a4a40', '#5a4038', '#3a2c28'] },
      { id: 'gecko', pal: ['#8ab04a', '#7aa040', '#8ab04a', '#c0d070', '#9ac05a', '#7aa040'] },
      { id: 'geckoTan', pal: ['#c8a878', '#b89868', '#c8a878', '#e0c898', '#d0b080', '#b89868'] },
    ] };
  },
  // Seals (1.6 m). Slots: body, flippers, belly, muzzle, head, eyes.
  seal() {
    const b = new Body();
    const prof = [[0.02, -0.86], [0.09, -0.74], [0.18, -0.5], [0.27, -0.18], [0.3, 0.05], [0.27, 0.28], [0.19, 0.46], [0.13, 0.56]];
    const lat = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), 10).rotateX(Math.PI / 2);
    const spots = (v) => (v.y < 0.16 ? 1.18 : 1) * (0.9 + 0.16 * Math.sin(v.x * 21 + v.z * 13) * Math.sin(v.z * 17 - v.x * 5));
    b.add(lat, M(0, 0.25, 0, 0, 0, 0, 1, 0.82, 1), { slot: 0, shade: spots });
    b.add(sph(9, 7), M(0, 0.35, 0.64, 0, 0, 0, 0.165, 0.15, 0.17), { slot: 4, role: 3, shade: spots });
    b.add(sph(7, 5), M(0, 0.31, 0.78, 0.15, 0, 0, 0.09, 0.075, 0.08), { slot: 3, role: 3 });
    b.add(sph(4, 3), M(0, 0.33, 0.855, 0, 0, 0, 0.028, 0.022, 0.02), { slot: 5, role: 3 });
    b.pair((s) => [sph(5, 4), M(s * 0.085, 0.4, 0.73, 0, 0, 0, 0.03), { slot: 5, role: 3 }]);
    b.pair((s) => [quad([s * 0.18, 0.15, 0.34], [s * 0.42, 0.02, 0.2], [s * 0.4, 0.02, 0.08], [s * 0.18, 0.13, 0.2]), null, { slot: 1, role: 1, pivot: [s * 0.18, 0.14, 0.27] }]);
    b.pair((s) => [quad([s * 0.02, 0.21, -0.82], [s * 0.2, 0.2, -1.08], [s * 0.06, 0.2, -1.12], [0, 0.21, -0.86]), null, { slot: 1, role: 4, pivot: [0, 0.21, -0.82] }]);
    return { body: b, opts: { neck: [0, 0.3, 0.48], headOff: [0, 0.04, 0.15], wave: [0.12, 1, 4, 0.6], mode: [0, 0, 0, 0], radius: 1.6, shadow: true, ext: [1, 0.25, -0.1, 0.07], ext2: [0.4, 0.62, 1, 1] }, species: [
      { id: 'grey', pal: ['#8a8a86', '#6e6c68', '#b8b2a6', '#5a5550', '#8a8a86', '#141414'] },
      { id: 'dark', pal: ['#5e544c', '#463e38', '#8a7e72', '#3e3630', '#5e544c', '#141414'] },
      { id: 'pale', pal: ['#b0aca2', '#8e8a82', '#cfc9bc', '#6a6660', '#b0aca2', '#141414'] },
    ] };
  },
  // Goats (shoulder 0.7 m). Slots: body, belly, tail, horns, head, hooves.
  goat() {
    const b = new Body();
    b.add(sph(9, 6), M(0, 0.64, 0, 0, 0, 0, 0.17, 0.19, 0.38), { slot: 0, shade: (v) => (v.y < 0.55 ? 0.9 : 1) });
    b.add(cyl(5, 0.08, 0.06), segM([0, 0.72, 0.28], [0, 0.88, 0.42]), { slot: 0, role: 2 });
    b.add(sph(7, 5), M(0, 0.9, 0.5, 0.7, 0, 0, 0.075, 0.085, 0.15), { slot: 4, role: 3 });
    b.pair((s) => [cone(4), M(s * 0.05, 1.02, 0.43, -0.9, 0, s * 0.25, 0.02, 0.16, 0.02), { slot: 3, role: 3 }]);
    b.pair((s) => [new THREE.BoxGeometry(0.1, 0.03, 0.05), M(s * 0.1, 0.95, 0.45, 0, 0, s * -0.4), { slot: 4, role: 3 }]);
    b.pair((s) => [sph(4, 3), M(s * 0.055, 0.94, 0.53, 0, 0, 0, 0.014), { slot: 5, role: 3, shade: 0.4 }]);
    b.add(cone(4), M(0, 0.76, 0.56, Math.PI, 0, 0, 0.025, 0.1, 0.025), { slot: 4, role: 3, shade: 0.8 });
    b.add(cone(4), M(0, 0.78, -0.37, -0.6, 0, 0, 0.03, 0.1, 0.03), { slot: 2, role: 4, pivot: [0, 0.74, -0.35] });
    for (const [lx, lz, ph] of [[-1, 1, 0], [1, 1, Math.PI], [-1, -1, Math.PI], [1, -1, 0]]) {
      const hip = [lx * 0.1, 0.6, lz * 0.26], o = { slot: 0, role: 5, side: lx, pivot: hip, k: ph };
      b.add(cyl(4, 0.03, 0.04), segM(hip, [lx * 0.1, 0.06, lz * 0.26]), o);
      b.add(new THREE.BoxGeometry(0.06, 0.07, 0.07), M(lx * 0.1, 0.035, lz * 0.26 + 0.01), { ...o, slot: 5 });
    }
    return { body: b, opts: { neck: [0, 0.72, 0.28], headOff: [0, 0.18, 0.22], mode: [0, 0, 0, 0], radius: 1, shadow: true }, species: [
      { id: 'white', pal: ['#ece8de', '#ddd8cc', '#ece8de', '#8a7a62', '#f2eee4', '#3a3430'] },
      { id: 'brown', pal: ['#8a5a36', '#7a4e30', '#8a5a36', '#4a3a2a', '#9a6a44', '#2a2420'] },
      { id: 'pied', pal: ['#2a2624', '#2a2624', '#2a2624', '#6a5a4a', '#ece8de', '#1a1614'] },
    ] };
  },
  // Sea turtles (1 m shell). Slots: shell, plastron, scute rims, beak, skin, eyes.
  turtle() {
    const b = new Body(), scute = (v) => 0.85 + 0.25 * Math.abs(Math.sin(v.x * 9) * Math.sin(v.z * 8));
    b.add(sph(10, 6), M(0, 0.16, 0, 0, 0, 0, 0.42, 0.17, 0.52), { slot: 0, shade: scute });
    b.add(sph(8, 4), M(0, 0.1, 0, 0, 0, 0, 0.39, 0.06, 0.48), { slot: 1 });
    b.add(cyl(5, 0.07, 0.06), segM([0, 0.13, 0.4], [0, 0.15, 0.55]), { slot: 4, role: 2 });
    b.add(sph(7, 5), M(0, 0.16, 0.62, 0, 0, 0, 0.085, 0.075, 0.115), { slot: 4, role: 3, shade: scute });
    b.pair((s) => [sph(4, 3), M(s * 0.06, 0.18, 0.66, 0, 0, 0, 0.016), { slot: 5, role: 3 }]);
    b.pair((s) => [quad([s * 0.28, 0.1, 0.32], [s * 0.82, 0.06, 0.08], [s * 0.76, 0.06, -0.04], [s * 0.3, 0.1, 0.18]), null, { slot: 4, role: 1, pivot: [s * 0.28, 0.1, 0.26] }]);
    b.pair((s) => [quad([s * 0.18, 0.1, -0.4], [s * 0.42, 0.08, -0.62], [s * 0.3, 0.08, -0.68], [s * 0.12, 0.1, -0.46]), null, { slot: 4, role: 4, pivot: [0, 0.1, -0.42] }]);
    return { body: b, opts: { neck: [0, 0.13, 0.4], headOff: [0, 0.03, 0.2], mode: [0, 0, 0, 0], ret: [0.4, 0, 0], radius: 1, shadow: true, ext: [1, 0.12, -0.05, 0.025], ext2: [0, 0.3, 1, 0] }, species: [
      { id: 'green', pal: ['#5e6a3a', '#e6d8a0', '#3e4a26', '#3a3a2a', '#7a8a5a', '#141414'] },
      { id: 'hawksbill', pal: ['#7a5632', '#e8d8a8', '#4a3420', '#3a3a2a', '#8a7a5a', '#141414'] },
    ] };
  },
  // Mudskippers (built 1 m long; scale 0.14). Slots: body, fins, dorsal fin, -, eyes, belly.
  mudskipper() {
    const b = new Body();
    b.add(sph(8, 5), M(0, 0.13, 0.05, 0, 0, 0, 0.12, 0.11, 0.34), { slot: 0, shade: (v) => 0.85 + 0.25 * Math.sin(v.z * 30 + v.x * 20) });
    b.add(cone(5), M(0, 0.1, -0.35, -Math.PI / 2, 0, 0, 0.07, 0.3, 0.06), { slot: 0, role: 4, pivot: [0, 0.11, -0.25] });
    b.add(quad([0, 0.12, -0.45], [0, 0.26, -0.68], [0, 0.0, -0.68], [0, 0.08, -0.45]), null, { slot: 1, role: 4, pivot: [0, 0.11, -0.25] });
    b.add(quad([0, 0.22, 0.05], [0, 0.4, -0.02], [0, 0.36, -0.2], [0, 0.22, -0.18]), null, { slot: 2 });
    b.pair((s) => [sph(5, 4), M(s * 0.05, 0.25, 0.27, 0, 0, 0, 0.055), { slot: 4, role: 3 }]);
    b.pair((s) => [quad([s * 0.1, 0.08, 0.16], [s * 0.26, 0.0, 0.22], [s * 0.26, 0.0, 0.08], [s * 0.1, 0.08, 0.06]), null, { slot: 1, role: 1, pivot: [s * 0.1, 0.08, 0.1] }]);
    return { body: b, opts: { neck: [0, 0.2, 0.2], wave: [0.6, 0, 6, 0.3], mode: [0, 0, 0, 0], radius: 1 }, species: [
      { id: 'mudskipper', pal: ['#6a6048', '#5a5040', '#4a8ac0', '#000000', '#c8b880', '#000000'] },
    ] };
  },
  // Butterflies (built 1 m span; scale 0.09). Slots: body, forewing, hindwing.
  butterfly() {
    const b = new Body();
    b.add(cyl(4, 0.035, 0.03), segM([0, 0, -0.3], [0, 0, 0.25]), { slot: 0 });
    b.pair((s) => [quad([s * 0.02, 0, 0.12], [s * 0.42, 0, 0.42], [s * 0.52, 0, 0.0], [s * 0.02, 0, -0.04]), null, { slot: 1, role: 1, pivot: [0, 0, 0] }]);
    b.pair((s) => [quad([s * 0.02, 0, -0.04], [s * 0.4, 0, -0.06], [s * 0.3, 0, -0.42], [s * 0.02, 0, -0.24]), null, { slot: 2, role: 1, pivot: [0, 0, 0] }]);
    return { body: b, opts: { mode: [0, 0, 0, 0], radius: 0.6 }, species: [
      { id: 'blue', pal: ['#222222', '#2a7af0', '#1a5ac8'] },
      { id: 'orange', pal: ['#222222', '#f08a20', '#d86a10'] },
      { id: 'yellow', pal: ['#333333', '#f6e05a', '#f0c840'] },
      { id: 'white', pal: ['#333333', '#f4f4ee', '#e4e4dc'] },
    ] };
  },
};
const KIT_CAPS = { bird: 160, wader: 48, crab: 200, hermit: 80, lizard: 72, seal: 32, goat: 16, turtle: 16, mudskipper: 40, butterfly: 48 };
const KIT_DRAW = { bird: 700, wader: 300, crab: 70, hermit: 50, lizard: 120, seal: 400, goat: 300, turtle: 250, mudskipper: 60, butterfly: 50 };

/** Fireflies: additive points that blink (synchronised on the mangroves, a touch of mystery). */
function createFireflies(cap = 160) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(cap * 3), ph = new Float32Array(cap * 2);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aPh', new THREE.BufferAttribute(ph, 2).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: SHARED.time, uNight: SHARED.night, uScale: { value: 600 } },
    vertexShader: /* glsl */`attribute vec2 aPh; uniform float uTime; uniform float uNight; uniform float uScale; varying float vB;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float s = sin(uTime * aPh.y + aPh.x);
        vB = pow(max(s, 0.0), 6.0) * smoothstep(0.35, 0.8, uNight);
        gl_PointSize = (0.06 + 0.1 * vB) * uScale / max(-mv.z, 0.5);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`varying float vB;
      void main() { vec2 c = gl_PointCoord - 0.5; float d = length(c); float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vec3(0.75, 1.0, 0.35) * (0.15 + 1.3 * vB) * a, 1.0); }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.name = 'fauna-fireflies'; pts.renderOrder = 3;
  g.setDrawRange(0, 0);
  return { obj: pts, pos, ph, cap, n: 0, g, mat,
    begin() { this.n = 0; },
    push(x, y, z, phase, speed) { if (this.n >= cap) return; const i = this.n++; pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; ph[i * 2] = phase; ph[i * 2 + 1] = speed; },
    end() { g.setDrawRange(0, this.n); pts.visible = this.n > 0; if (this.n) { g.attributes.position.needsUpdate = true; g.attributes.aPh.needsUpdate = true; } },
    dispose() { g.dispose(); mat.dispose(); pts.removeFromParent(); },
  };
}

/** Splashes where birds plunge and seals slip in: a crown and a ring, fading out (additive). */
function createSplashes(cap = 14) {
  const crown = new THREE.CylinderGeometry(0.45, 0.12, 0.9, 10, 1, true).translate(0, 0.45, 0);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(crown, mat, cap); mesh.count = 0; mesh.frustumCulled = false; mesh.name = 'fauna-splash';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  const S = Array.from({ length: cap }, () => ({ x: 0, y: 0, z: 0, s: 1, age: 9 }));
  const col = new THREE.Color();
  return { mesh, tris: 20,
    add(x, y, z, s) { let best = S[0]; for (const p of S) if (p.age > best.age) best = p; best.x = x; best.y = y; best.z = z; best.s = s; best.age = 0; },
    update(dt) {
      let n = 0; const a = mesh.instanceMatrix.array;
      for (const p of S) {
        if (p.age > 1.1) continue; p.age += dt;
        const k = p.age / 1.1, w = p.s * (0.6 + 1.4 * k), h = p.s * (1.2 * Math.sin(Math.min(1, k * 1.6) * Math.PI) + 0.05);
        const o = n * 16; a.fill(0, o, o + 16); a[o] = w; a[o + 5] = h; a[o + 10] = w; a[o + 12] = p.x; a[o + 13] = p.y; a[o + 14] = p.z; a[o + 15] = 1;
        mesh.setColorAt(n, col.setScalar(0.85 * (1 - k) * (1 - k)));
        n++;
      }
      mesh.count = n; mesh.visible = n > 0;
      if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
    },
    dispose() { crown.dispose(); mat.dispose(); mesh.dispose?.(); mesh.removeFromParent(); },
  };
}

// ---------------------------------------------------------------------------------------------
// 4. Behaviours
// ---------------------------------------------------------------------------------------------
// Every animal is a plain object (see makeAgent) with a brain(a, dt, E). E is the shared per-frame environment:
// player position and fear scale, time of day, ground and sea height, splash and call hooks.
function makeAgent(kit, spId, brain, x, y, z, o) {
  return Object.assign({
    kit, sp: kit.species[spId] ?? 0, spId, brain, x, y, z, yaw: 0, rx: 0, roll: 0, s: 1, pitch: 0,
    ph: 0, amp: 0, fold: 0, sweep: 0, span: 1, beak: 1, neck: 1, hp: 0, lph: 0, lamp: 0, tail: 0,
    vis: true, st: 'idle', tm: 0, hx: x, hy: y, hz: z, tx: x, ty: y, tz: z, v: 0, basis: null, always: false,
    dp: 1e9, d3: 1e9, flapT: 0, flapping: false, oa: 0, P: null, br: 0, lift: 0, bend: 0, latk: 0, rollG: 0, dy: 0, farm: null, act: 0, at: 0, ato: 0, rollTo: 1, slide: 0, roll2: 0, flick: 0, fast: false,
  }, o);
}
const R = Math.random;   // behaviour randomness only (placement uses the island's seeded rng)

/** Walk or scuttle toward (tx, tz) on the ground. Returns true on arrival. */
function stepTo(a, tx, tz, spd, dt, E, side) {
  const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
  if (d < 0.04) { a.lamp += (0 - a.lamp) * lerpK(8, dt); return true; }
  const st = Math.min(d, spd * dt), ux = dx / d, uz = dz / d;
  if (a.farm && a.farm.hit(a.x + ux * st, a.z + uz * st, 0.15)) { a.lamp += (0 - a.lamp) * lerpK(8, dt); return true; }   // a wall, a building or the crop: this is as far as it goes
  a.x += ux * st; a.z += uz * st;
  const head = Math.atan2(ux, uz) + (side ? side * Math.PI / 2 : 0);
  a.yaw = turnTo(a.yaw, head, dt * (side ? 9 : 5));
  a.lph += st / (a.stride * a.s) * Math.PI; a.lamp += (a.legAmp - a.lamp) * lerpK(10, dt);
  return d - st < 0.04;
}
/** Pitch and roll to lie along the ground (L: half length, W: half width, in metres). */
function alignGround(a, E, dt, L, W, rate = 6) {
  const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
  const gf = E.g(a.x + sy * L, a.z + cy * L), gb = E.g(a.x - sy * L, a.z - cy * L), gr = E.g(a.x + cy * W, a.z - sy * W), gl = E.g(a.x - cy * W, a.z + sy * W);
  a.rx += (-clamp(Math.atan2(gf - gb, 2 * L), -0.6, 0.6) - a.rx) * lerpK(rate, dt);
  a.roll += (clamp(Math.atan2(gr - gl, 2 * W), -0.5, 0.5) - a.roll) * lerpK(rate, dt);
  return Math.max((gf + gb) * 0.5, (gr + gl) * 0.5);
}
function groundY(a, E, dt, rate = 10) {
  const g = a.perchY != null && hyp(a.x - a.hx, a.z - a.hz) < 0.35 ? a.perchY : E.g(a.x, a.z);
  a.y += (g - a.y) * lerpK(rate, dt);
}
const pickSpot = (a) => { const L = a.P.spots; if (!L || !L.length) return null; return L[(R() * L.length) | 0]; };

// Crabs, hermit crabs and mudskippers. P: { spots, speed, shy, hide: 'hole'|'shell'|'water'|'threat'|'none',
// loco: 'side'|'fwd'|'hop', noct (0 = any time, else hidden by day), water: {x, z}, wave: fiddler claw }
function crawler(a, dt, E) {
  if (a.hopOff) { a.y -= a.hopOff; a.hopOff = 0; }   // the hop is drawn on top of the ground height, never accumulated
  const P = a.P, fear = P.shy * E.fearK, scared = a.dp < fear;
  const dayHide = P.noct && E.night < a.nt;
  if (P.wave) a.hp = Math.max(0, Math.sin(E.t * 2.6 + a.oa)) ** 3 * 1.3 * (a.st === 'idle' ? 1 : 0.2);
  else if (a.st === 'idle' && P.hide !== 'threat') a.hp = 0.15 * Math.max(0, Math.sin(E.t * 1.3 + a.oa)) ** 8;
  const hop = P.loco === 'hop';
  a.latk = P.loco === 'side' ? 1 : 0;   // sideways walkers use the reach-and-pull leg stroke along the body's width (see faAnim)
  a.rollG = P.loco === 'side' && a.lamp > 0.05 ? Math.sin(a.lph * 2) * 0.045 * Math.min(1, a.lamp * 2) : 0;   // the body rocks over the planted feet
  switch (a.st) {
    case 'idle':
      a.tm -= dt; a.lamp += (0 - a.lamp) * lerpK(6, dt);
      if (dayHide) { a.st = 'flee'; break; }
      if (a.tm <= 0) { const p = pickSpot(a); if (p) { a.tx = p.x + (R() - 0.5) * 1.5; a.tz = p.z + (R() - 0.5) * 1.5; a.st = 'walk'; a.side = R() < 0.5 ? -1 : 1; } else a.tm = 3; }
      break;
    case 'walk': {
      const arr = stepTo(a, a.tx, a.tz, P.speed * (hop ? Math.max(0, Math.sin(a.lph)) * 2 : 1), dt, E, P.loco === 'side' ? a.side : 0);
      if (hop) a.lph += dt * 7;
      if (arr) { a.st = 'idle'; a.tm = 1 + R() * (P.idle ?? 5); }
      break;
    }
    case 'flee': {
      const w = P.hide === 'water' && P.water ? P.water : P.hole || a.home;
      const arr = stepTo(a, w.x, w.z, P.speed * (hop ? 2.4 * Math.max(0.2, Math.sin(a.lph)) : 2.6), dt, E, P.loco === 'side' ? (a.side || 1) : 0);
      if (hop) a.lph += dt * 11;
      if (arr) { a.st = 'hidden'; a.tm = 5 + R() * 8; if (P.hide === 'water') E.splash(a.x, E.sea(a.x, a.z), a.z, 0.25 * a.s / 0.1); }
      break;
    }
    case 'hidden':
      a.tm -= dt; a.vis = false;
      if (a.tm <= 0 && !scared && !dayHide && a.dp > fear * 1.6) {
        a.vis = true; a.st = 'emerge'; a.tm = 0.9;
        if (P.hide === 'water' && P.water) { a.x = P.water.x; a.z = P.water.z; const p = pickSpot(a); if (p) { a.tx = p.x; a.tz = p.z; a.st = 'walk'; } }
        else { const h = P.hole || a.home; a.x = h.x; a.z = h.z; a.y = E.g(a.x, a.z) - 0.6 * a.s; }
      }
      return;
    case 'emerge': a.tm -= dt; if (a.tm <= 0) { a.st = 'idle'; a.tm = 2 + R() * 3; } break;
    case 'tucked':
      a.tm -= dt; a.fold += (1 - a.fold) * lerpK(12, dt); a.lamp = 0;
      if (a.tm <= 0 && a.dp > fear * 1.4) { a.st = 'untuck'; a.tm = 1; }
      return void groundY(a, E, dt);
    case 'untuck': a.tm -= dt; a.fold += (0 - a.fold) * lerpK(4, dt); if (a.tm <= 0) { a.fold = 0; a.st = 'idle'; a.tm = 1 + R() * 3; } break;
    case 'threat': {
      const dx = a.x - E.px, dz = a.z - E.pz, d = Math.hypot(dx, dz) || 1;
      a.yaw = turnTo(a.yaw, Math.atan2(-dx, -dz), dt * 3); a.hp += (1.0 - a.hp) * lerpK(6, dt);
      if (d < fear * 0.8) { a.x += dx / d * 0.12 * dt; a.z += dz / d * 0.12 * dt; a.lph += dt * 6; a.lamp = 0.3; } else a.lamp *= 0.9;
      if (a.dp > fear * 1.5) { a.st = 'idle'; a.tm = 1 + R() * 2; a.hp = 0; }
      break;
    }
  }
  if (scared && (a.st === 'idle' || a.st === 'walk' || a.st === 'emerge' || a.st === 'untuck')) {
    if (P.hide === 'shell') { a.st = 'tucked'; a.tm = 3 + R() * 4; }
    else if (P.hide === 'threat') a.st = 'threat';
    else if (P.hide !== 'none') { a.st = 'flee'; a.side = R() < 0.5 ? -1 : 1; }
  }
  if (a.st === 'flee' && P.hide === 'hole' && hyp(a.x - (P.hole || a.home).x, a.z - (P.hole || a.home).z) < 0.3) { a.y -= dt * 2.4 * a.s; }
  else if (a.st === 'emerge') a.y += (E.g(a.x, a.z) - a.y) * lerpK(3, dt);
  else groundY(a, E, dt);
  if (hop && (a.st === 'walk' || a.st === 'flee')) { a.hopOff = Math.abs(Math.sin(a.lph)) * 0.16 * a.s / 0.14; a.y += a.hopOff; a.tail = Math.sin(a.lph * 2) * 0.5; a.amp = 0.05; a.ph = a.lph; }
}

// Geckos on a wall: (u, v) on the wall plane W = { ox, oy, oz, ux, uz, nx, nz, w, h }.
function gecko(a, dt, E) {
  const W = a.W, P = a.P;
  const scared = a.dp < P.shy * E.fearK;
  let mv = false;
  if (a.st === 'idle') {
    a.tm -= dt; a.hp = 0.25 * Math.sin(E.t * 0.7 + a.oa);
    if (a.tm <= 0) { a.tu = clamp(a.u + (R() - 0.5) * 1.6, 0.1, W.w - 0.1); a.tv = clamp(a.v + (R() - 0.5) * 1.2, 0.2, W.h - 0.1); a.st = 'dart'; }
    if (scared) { a.tu = a.u < W.w / 2 ? -0.15 : W.w + 0.15; a.tv = a.v; a.st = 'flee'; }
  }
  if (a.st === 'dart' || a.st === 'flee') {
    const du = a.tu - a.u, dv = a.tv - a.v, d = Math.hypot(du, dv), sp = a.st === 'flee' ? 1.6 : 0.9, st = Math.min(d, sp * dt);
    if (d > 0.01) { a.u += du / d * st; a.v += dv / d * st; a.th = Math.atan2(du, dv); mv = true; a.lph += st / 0.03; }
    if (d - st < 0.01) { if (a.st === 'flee') { a.st = 'hidden'; a.tm = 8 + R() * 10; } else { a.st = 'idle'; a.tm = 1.5 + R() * 5 * (E.night > 0.5 ? 0.4 : 1); } }
  }
  if (a.st === 'hidden') { a.tm -= dt; a.vis = false; if (a.tm <= 0 && !scared) { a.vis = true; a.st = 'dart'; a.tu = clamp(a.u, 0.2, W.w - 0.2); a.tv = clamp(a.v + (R() - 0.5), 0.3, W.h - 0.2); } return; }
  a.vis = true; a.lamp += ((mv ? 0.7 : 0) - a.lamp) * lerpK(12, dt);
  a.amp = mv ? 0.15 : 0.03; a.ph = a.lph * 0.5;
  const c = Math.cos(a.th), s = Math.sin(a.th), b = a.basis;
  b[0] = s * W.ux; b[1] = c; b[2] = s * W.uz; b[3] = W.nx; b[4] = 0; b[5] = W.nz;
  a.x = W.ox + W.ux * a.u + W.nx * 0.012; a.y = W.oy + a.v; a.z = W.oz + W.uz * a.u + W.nz * 0.012;
}

// Marine iguanas: bask on the black rock, now and then walk down and swim along the shore, flee a few metres.
function iguana(a, dt, E) {
  const P = a.P, scared = a.dp < P.shy * E.fearK;
  switch (a.st) {
    case 'idle':
      a.tm -= dt; a.lamp *= 0.9; a.amp += (0 - a.amp) * lerpK(3, dt); a.fold += (0 - a.fold) * lerpK(3, dt);
      a.hp = -0.25 * Math.max(0, Math.sin(E.t * 0.9 + a.oa)) ** 12;           // the odd head bob
      a.yaw = turnTo(a.yaw, a.hyaw, dt * 0.5);
      if (a.tm <= 0) {
        if (P.water && P.swimmer && E.hour > 10 && E.hour < 16 && R() < 0.35) { a.st = 'toSea'; }
        else { const p = pickSpot(a); if (p && R() < 0.5) { a.tx = p.x; a.tz = p.z; a.st = 'walk'; } else a.tm = 6 + R() * 14; }
      }
      break;
    case 'walk': if (stepTo(a, a.tx, a.tz, 0.35, dt, E, 0)) { a.st = 'idle'; a.tm = 8 + R() * 20; a.hx = a.x; a.hz = a.z; a.perchY = null; } break;
    case 'flee': if (stepTo(a, a.tx, a.tz, 1.4, dt, E, 0)) { a.st = 'idle'; a.tm = 4 + R() * 6; a.hyaw = a.yaw; a.hx = a.x; a.hz = a.z; a.perchY = null; } break;
    case 'toSea': if (stepTo(a, P.water.x, P.water.z, 0.5, dt, E, 0)) { a.st = 'swim'; a.tm = 25 + R() * 40; a.oa = Math.atan2(a.x - P.swim.x, a.z - P.swim.z); E.splash(a.x, E.sea(a.x, a.z), a.z, 0.35); } break;
    case 'swim': {
      a.tm -= dt; a.oa += dt * 0.12 * (a.sideS || 1);
      const tx = P.swim.x + Math.sin(a.oa) * P.swim.r, tz = P.swim.z + Math.cos(a.oa) * P.swim.r;
      const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz) || 1;
      a.yaw = turnTo(a.yaw, Math.atan2(dx, dz), dt * 1.2);
      a.x += Math.sin(a.yaw) * 0.45 * dt; a.z += Math.cos(a.yaw) * 0.45 * dt; void d;
      a.y = E.sea(a.x, a.z) - 0.07; a.fold += (1 - a.fold) * lerpK(3, dt); a.amp += (0.14 - a.amp) * lerpK(3, dt); a.ph += dt * 5; a.hp = -0.25;
      if (a.tm <= 0) a.st = 'ashore';
      return;
    }
    case 'ashore':
      a.ph += dt * 5;
      if (stepTo(a, P.water.x, P.water.z, 0.45, dt, E, 0)) { a.st = 'walk'; a.tx = a.hx0; a.tz = a.hz0; a.perchY = null; a.hx = a.hx0; a.hz = a.hz0; }
      a.y = Math.max(E.g(a.x, a.z), E.sea(a.x, a.z) - 0.07);
      return;
  }
  if (scared && P.stay && a.st === 'idle') {   // up on a boulder: don't climb down, lift the head and watch you
    const dx = E.px - a.x, dz = E.pz - a.z;
    a.yaw = turnTo(a.yaw, Math.atan2(dx, dz), dt * 0.8); a.hp = 0.3; a.tm = Math.max(a.tm, 3);
  } else if (scared && (a.st === 'idle' || a.st === 'walk')) {
    const dx = a.x - E.px, dz = a.z - E.pz, d = Math.hypot(dx, dz) || 1, k = 3 + R() * 3;
    a.tx = a.x + dx / d * k; a.tz = a.z + dz / d * k;
    if (E.g(a.tx, a.tz) < -0.2 || E.g(a.tx, a.tz) > a.y + 2.5) { a.tx = a.x + dz / d * k; a.tz = a.z - dx / d * k; }
    a.st = 'flee';
  }
  groundY(a, E, dt, 8);
  if (a.perchY == null || hyp(a.x - a.hx, a.z - a.hz) > 0.35) alignGround(a, E, dt, 0.3 * a.s, 0.12 * a.s, 8); else { a.rx *= 0.9; a.roll *= 0.9; }
}

// Breathing as a pattern: runs of n breaths of T seconds, then a pause (seals and turtles hold their breath between runs). 0..1.
const breathAt = (t, T, n, pause) => { const c = t % (T * n + pause); if (c >= T * n) return 0; return Math.sin(Math.PI * (c % T) / T) ** 2; };
/** Caterpillar gait of a seal or turtle out of the water: both fore flippers pull together (flipper phase a.lph, reach a.lamp), the
 *  body surges as they pull, the chest rises while they reach, a hump runs along the spine (humpAmp, seals), the hind flippers drag
 *  and sway. Returns the pull (0..1) of this instant: multiply it into the forward speed so the body only moves while the flippers push. */
function hauled(a, dt, rate, humpAmp, reach) {
  a.lph += dt * rate; if (a.lph > 6283.185) a.lph -= 6283.185;
  const c = Math.cos(a.lph), pull = c > 0 ? c ** 1.3 : 0;
  a.lamp += (reach - a.lamp) * lerpK(10, dt); a.amp += (humpAmp - a.amp) * lerpK(8, dt); a.ph = a.lph - 1.1; a.latk = 0; a.bend *= 1 - Math.min(1, dt * 6);
  a.lift += (0.36 - 0.18 * c - a.lift) * lerpK(10, dt); a.tail = Math.sin(a.lph + 1.6) * 0.35;
  return pull;
}
/** Out of the gait: flippers and hump settle, the chest comes down to `lift`. */
function settleHauled(a, dt, lift = 0) {
  a.lamp += (0 - a.lamp) * lerpK(6, dt); a.amp += (0 - a.amp) * lerpK(3, dt); a.lift += (lift - a.lift) * lerpK(4, dt); a.tail *= 0.9; a.latk = 0;
}
/** Turn rate of a swimmer -> a.bend (-1..1), smoothed (shared maths with the fish: swimbend.js). */
function turnBend(a, dt, length) { return (a.bend = (a.bt ??= new BendTracker(1)).step(0, a.yaw, dt, turnRef(length) * 0.4)); }   // an orbit is a gentle turn: a body curves visibly well before the tightest turn

// Seals hauled out on the granite: breathe in runs with pauses, lift their heads, roll onto a side to scratch, stretch, bark, hump
// into the sea when you come close (caterpillar gait, fore flippers pulling together), slide in, swim with the hind end swinging side
// to side and the body curving into turns, watch you from the water, haul out again once you have gone.
function seal(a, dt, E) {
  const P = a.P, fear = P.shy * E.fearK * (E.boat ? 1.6 : 1), scared = a.dp < fear;
  const afloat = a.st === 'swim' || a.st === 'return';
  a.br += (breathAt(E.t + a.oa * 3, afloat ? 2.4 : 4.4, afloat ? 3 : 4, afloat ? 4 : 9) - a.br) * lerpK(7, dt);
  if (a.st !== 'idle') a.act = 0;
  if (!afloat) a.bend *= 1 - Math.min(1, dt * 6);
  switch (a.st) {
    case 'idle': {
      a.tm -= dt; a.ph += dt * 0.8; a.latk = 0;
      const alert = a.dp < fear * 2.2 || a.bark > 0;
      const lift = Math.max(0, Math.sin(E.t * 0.23 + a.oa)) ** 4;
      let hp = a.bark > 0 ? -0.75 : -0.45 * lift + 0.1, up = a.bark > 0 ? 0.9 : alert ? 0.55 : 0.5 * lift, lamp = 0, amp = 0.01, roll = 0, tail = 0;
      if (a.bark > 0) { a.bark -= dt; } else if (R() < dt / (a.dp < fear * 2.2 ? 6 : 25)) { a.bark = 0.9; E.call('seal', a.x, a.y, a.z); }
      if (a.act === 0) { a.ato -= dt; if (a.ato <= 0 && !alert) { a.act = R() < 0.55 ? 1 : 2; a.at = 0; a.rollTo = R() < 0.5 ? -1 : 1; } }
      else {                                                      // scratch: roll onto a side and work the top flipper; stretch: arch the back, head back, wriggle
        const T = a.act === 1 ? 7 : 3.4; a.at += dt; const u = a.at / T, env = sstep(0, 0.22, u) * (1 - sstep(0.78, 1, u));
        if (a.act === 1) { roll = a.rollTo * 0.8 * env; a.lph += dt * 6 * env; lamp = 0.55 * env; hp = hp * (1 - env) + 0.25 * env; up *= 1 - env; }
        else { up = 0.95 * env; hp = hp * (1 - env) - 0.55 * env; amp = 0.01 + 0.07 * env * Math.abs(Math.sin(a.at * 3.1)); tail = 0.5 * env * Math.sin(a.at * 4.3); }
        if (alert || a.at >= T) { a.act = 0; a.ato = 14 + R() * 30; }
      }
      a.hp += (hp - a.hp) * lerpK(5, dt); a.lift += (up - a.lift) * lerpK(4, dt); a.lamp += (lamp - a.lamp) * lerpK(6, dt); a.amp += (amp - a.amp) * lerpK(3, dt); a.tail += (tail - a.tail) * lerpK(6, dt);
      a.rollG += (roll - a.rollG) * lerpK(3.5, dt); a.dy = 0.2 * a.s * (1 - Math.cos(a.rollG));   // lying on a side raises the body off the rock
      if (a.dp < fear * 2.2) a.yaw = turnTo(a.yaw, Math.atan2(E.px - a.x, E.pz - a.z) * 0.3 + a.hyaw * 0.7, dt * 0.4);
      a.x += (a.hx - a.x) * lerpK(4, dt); a.z += (a.hz - a.z) * lerpK(4, dt);
      const gy = Math.max(E.g(a.x, a.z), alignGround(a, E, dt, 0.6 * a.s, 0.25 * a.s)); a.y += (gy - a.y) * lerpK(4, dt);
      if (scared || (a.tm <= 0 && R() < 0.15)) { a.st = 'flee'; if (scared) E.call('seal', a.x, a.y, a.z); }
      else if (a.tm <= 0) a.tm = 20 + R() * 30;
      return;
    }
    case 'flee': {
      const dx = P.water.x - a.x, dz = P.water.z - a.z, d = Math.hypot(dx, dz) || 1, pull = hauled(a, dt, 7.5, 0.12, 0.8), sp = 3 * (0.1 + 0.9 * pull);
      a.hp += (-0.2 - 0.12 * Math.cos(a.lph) - a.hp) * lerpK(8, dt);
      a.rollG += (0 - a.rollG) * lerpK(6, dt); a.dy = 0.2 * a.s * (1 - Math.cos(a.rollG));
      a.yaw = turnTo(a.yaw, Math.atan2(dx, dz), dt * 3);
      a.x += Math.sin(a.yaw) * sp * dt; a.z += Math.cos(a.yaw) * sp * dt;
      const g = E.g(a.x, a.z), sea = E.sea(a.x, a.z);
      a.y += (Math.max(g, sea - 0.2) - a.y) * lerpK(10, dt);
      if (g > sea - 0.3) alignGround(a, E, dt, 0.6 * a.s, 0.25 * a.s, 8);
      if (g < sea - 0.5 || d < 0.6) { a.st = 'swim'; a.tm = 20 + R() * 25; a.rx = 0; a.roll = 0; E.splash(a.x, sea, a.z, 0.9); a.oa = Math.atan2(a.x - P.swim.x, a.z - P.swim.z); a.slide = 1; }
      return;
    }
    case 'swim': case 'return': {
      a.tm -= dt;
      let tx, tz;
      if (a.st === 'swim') {
        a.oa += dt * 0.08 * (a.sideS || 1); tx = P.swim.x + Math.sin(a.oa) * P.swim.r; tz = P.swim.z + Math.cos(a.oa) * P.swim.r;
        if (a.dive > 0) { a.dive -= dt; a.vis = a.dive < 0.05; } else if (R() < dt / 12) { a.dive = 3 + R() * 5; E.splash(a.x, E.sea(a.x, a.z), a.z, 0.5); }
        if (a.tm <= 0 && a.dp > fear * 2.2) a.st = 'return';
      } else { tx = P.water.x; tz = P.water.z; a.dive = 0; a.vis = true; }
      const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz) || 1;
      const look = a.st === 'swim' && a.dp < 60 && !(a.dive > 0);
      a.yaw = turnTo(a.yaw, look && d < 3 ? Math.atan2(E.px - a.x, E.pz - a.z) : Math.atan2(dx, dz), dt * 1.2);
      const sp = look && d < 3 ? 0.1 : 1.3; a.x += Math.sin(a.yaw) * sp * dt; a.z += Math.cos(a.yaw) * sp * dt;
      // swimming: the hind end sweeps side to side (wave and hind flippers), the fore flippers are swept back, the stroke quickens with
      // speed, the body curves into a turn, now and then a lazy barrel roll; the first moments after the slide are nose down
      const moving = sp > 0.5; a.latk += (1 - a.latk) * lerpK(8, dt);
      a.ph += dt * (moving ? 5.2 : 1.4); a.lph = 1.57; a.lamp += ((moving ? 0.6 : 0.25) - a.lamp) * lerpK(4, dt);
      a.amp += ((moving ? 0.13 : 0.04) - a.amp) * lerpK(3, dt); a.tail = Math.sin(a.ph - 1.3) * (moving ? 0.5 : 0.15);
      a.lift += ((look ? 0.5 : 0.12) - a.lift) * lerpK(3, dt); turnBend(a, dt, 1.6 * a.s);
      const sea = E.sea(a.x, a.z); a.y = Math.max(E.g(a.x, a.z) + 0.1, sea - 0.28);
      a.hp += ((look ? -0.55 : -0.3) - a.hp) * lerpK(4, dt); a.rx += ((look ? -0.25 : -0.1 - 0.08 * Math.sin(a.ph * 0.5)) - a.rx) * lerpK(3, dt);
      if (a.slide > 0) { a.slide -= dt * 1.5; a.rx -= 0.35 * a.slide; }
      if (a.st === 'swim' && !(a.dive > 0) && !look && !(a.roll2 > 0) && R() < dt / 25) a.roll2 = 1;
      if (a.roll2 > 0) { a.rollG += dt * 2.4; if (a.rollG >= TAU) { a.rollG = 0; a.roll2 = 0; } } else a.rollG += (0 - a.rollG) * lerpK(4, dt);
      a.dy = 0;
      if (a.st === 'return' && d < 1.2) { a.st = 'climb'; a.rx = 0; a.rollG = 0; a.roll2 = 0; }
      return;
    }
    case 'climb': {
      const pull = hauled(a, dt, 6, 0.1, 0.75); a.hp += (-0.15 - 0.1 * Math.cos(a.lph) - a.hp) * lerpK(8, dt); a.rollG = 0; a.dy = 0;
      const dx = a.hx - a.x, dz = a.hz - a.z, d = Math.hypot(dx, dz);
      if (d < 0.04) { a.st = 'idle'; a.tm = 15 + R() * 20; a.hyaw = a.yaw; a.ato = 6 + R() * 15; }
      else { const st = Math.min(d, 1.6 * (0.1 + 0.9 * pull) * dt); a.x += dx / d * st; a.z += dz / d * st; a.yaw = turnTo(a.yaw, Math.atan2(dx, dz), dt * 5); }
      a.y += (Math.max(E.g(a.x, a.z), E.sea(a.x, a.z) - 0.2) - a.y) * lerpK(8, dt); alignGround(a, E, dt, 0.6 * a.s, 0.25 * a.s, 8);
      if (scared) a.st = 'flee';
      return;
    }
  }
}

// Sea turtles basking in the shallows: breathe, lift their heads, now and then haul out a metre or two onto the sand (the fore
// flippers pull together, the body lurches, the neck stretches), rest there, and shuffle back into the water. They slide off into
// deeper water when you come near (a hurried shuffle first if they are on the sand), and come back later.
function turtle(a, dt, E) {
  const P = a.P, scared = a.dp < P.shy * E.fearK * (E.boat ? 1.5 : 1);
  const crawl = a.st === 'up' || a.st === 'down';
  a.br += (breathAt(E.t + a.oa * 3, crawl || a.st === 'rest' ? 3.6 : 5.5, 3, 12) - a.br) * lerpK(6, dt);
  if (a.st === 'idle' || a.st === 'rest') {
    const onSand = a.st === 'rest';
    a.amp += (0 - a.amp) * lerpK(2, dt); a.fold += (0 - a.fold) * lerpK(2, dt); settleHauled(a, dt, onSand ? 0.12 : 0);
    const look = Math.max(0, Math.sin(E.t * 0.31 + a.oa)) ** 6; a.hp = -0.3 * look - (onSand ? 0.08 : 0); a.neck += ((onSand ? 1.12 : 1) + 0.25 * look - a.neck) * lerpK(3, dt);
    a.y += (Math.max(E.g(a.x, a.z), alignGround(a, E, dt, 0.45 * a.s, 0.35 * a.s)) - a.y) * lerpK(4, dt);
    if (onSand && !(a.flick > 0) && R() < dt / 14) a.flick = 1;   // now and then a flipper flick to settle the sand
    if (a.flick > 0) { a.flick -= dt * 1.2; a.lph += dt * 9; a.lamp = 0.5 * Math.sin(Math.PI * clamp(a.flick, 0, 1)); }
    if (scared) { if (onSand) { a.st = 'down'; a.fast = true; } else { a.st = 'swim'; a.rx = 0; a.roll = 0; a.tx = P.deep.x; a.tz = P.deep.z; } }
    else if (onSand) { a.tm -= dt; if (a.tm <= 0) { a.st = 'down'; a.fast = false; } }
    else if (P.beach) { a.tm -= dt; if (a.tm <= 0) a.st = 'up'; }
    return;
  }
  if (crawl) {                                                      // up the beach, or back down to the water: the lurching crawl
    const down = a.st === 'down', tx = down ? a.hx : P.beach.x, tz = down ? a.hz : P.beach.z, fast = a.fast;
    const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz) || 1;
    const g0 = E.g(a.x, a.z), wet = g0 < E.sea(a.x, a.z) - 0.2;   // still afloat: flap along (the swimming stroke); on the sand: the lurching crawl
    a.yaw = turnTo(a.yaw, Math.atan2(dx, dz), dt * 1.6);
    if (wet) {
      a.ph += dt * 2.4; a.amp += (0.7 - a.amp) * lerpK(3, dt); a.lamp += (0 - a.lamp) * lerpK(5, dt); a.lift += (0 - a.lift) * lerpK(4, dt); a.tail *= 0.9; a.neck += (1 - a.neck) * lerpK(3, dt); a.hp += (0 - a.hp) * lerpK(3, dt);
      const st = Math.min(d, 0.9 * dt); a.x += dx / d * st; a.z += dz / d * st; a.rx *= 0.9; a.roll *= 0.9;
      const g = E.g(a.x, a.z), sea = E.sea(a.x, a.z); a.y += (Math.max(g + 0.05, Math.min(sea - 0.35, g + 0.6)) - a.y) * lerpK(4, dt);
    } else {
      const pull = hauled(a, dt, fast ? 9 : 5.2, 0, fast ? 0.7 : 0.55); a.amp = 0;
      a.hp += (-0.12 - 0.14 * Math.cos(a.lph) - a.hp) * lerpK(6, dt); a.neck += (1.2 - a.neck) * lerpK(3, dt);
      const st = Math.min(d, (fast ? 1.5 : 0.7) * (0.06 + 0.94 * pull) * dt); a.x += dx / d * st; a.z += dz / d * st;
      a.y += (Math.max(E.g(a.x, a.z), alignGround(a, E, dt, 0.45 * a.s, 0.35 * a.s)) - a.y) * lerpK(6, dt);
    }
    if (d < 0.25) { if (down) { a.st = 'idle'; a.tm = 20 + R() * 40; a.fast = false; } else { a.st = 'rest'; a.tm = 25 + R() * 35; } }
    else if (scared && !down) { a.st = 'down'; a.fast = true; }
    return;
  }
  a.ph += dt * 2.4; a.amp += (0.7 - a.amp) * lerpK(3, dt); a.lamp += (0 - a.lamp) * lerpK(5, dt); a.lift += (0 - a.lift) * lerpK(4, dt); a.tail *= 0.9; a.neck += (1 - a.neck) * lerpK(3, dt); a.hp += (0 - a.hp) * lerpK(3, dt);
  if (a.st === 'swim' || a.st === 'back') {
    const tx = a.st === 'swim' ? P.deep.x : a.hx, tz = a.st === 'swim' ? P.deep.z : a.hz;
    const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz) || 1;
    a.yaw = turnTo(a.yaw, Math.atan2(dx, dz), dt * 1.5); const sp = Math.min(d, 1.1 * dt);
    a.x += Math.sin(a.yaw) * sp; a.z += Math.cos(a.yaw) * sp;
    const g = E.g(a.x, a.z), sea = E.sea(a.x, a.z);
    a.y += (Math.max(g + 0.05, Math.min(sea - 0.35, g + 0.6)) - a.y) * lerpK(4, dt);
    if (a.st === 'swim' && d < 1) { a.st = 'away'; a.tm = 25 + R() * 30; a.vis = false; }
    if (a.st === 'back' && d < 0.3) { a.st = 'idle'; a.amp = 0.2; a.tm = 15 + R() * 30; }
  } else if (a.st === 'away') { a.tm -= dt; a.vis = false; if (a.tm <= 0 && a.dp > P.shy * 3) { a.vis = true; a.st = 'back'; a.x = P.deep.x; a.z = P.deep.z; } }
}

// Goats in a field (H.plot, a plot of the farm): each stays in the plot it was put in. E below is only for the ground and the player.
const GOAT_R = 0.45;
/** A new place to graze near the herd, inside the plot and reached without leaving it: false when a few looks find none. */
function goatGraze(a, H, E) {
  for (let k = 0; k < 8; k++) {
    const x = H.x + (R() - 0.5) * 14, z = H.z + (R() - 0.5) * 14; if (E.g(x, z) <= 2 || !goatWay(a, x, z)) continue;
    a.tx = x; a.tz = z; return true;
  }
  return false;
}
function goatWay(a, x, z) { const F = a.farm, p = a.H.plot, n = Math.ceil(hyp(x - a.x, z - a.z)); for (let i = 1; i <= n; i++) if (!F.stay(p, a.x + (x - a.x) * i / n, a.z + (z - a.z) * i / n, GOAT_R)) return false; return true; }
/** Where to run from the player: the way (of nine) that ends farthest from them, as far as the plot goes. Looked for when it takes fright, not every frame. */
function goatBolt(a, H, E, k) {
  const F = a.farm, away = Math.atan2(a.x - E.px, a.z - E.pz); let best = a.dp + 1.5, ok = false;
  for (let q = 0; q < 9; q++) {
    const r = away + (q & 1 ? 1 : -1) * Math.ceil(q / 2) * 0.55 * (a.sideS || 1), s = Math.sin(r), c = Math.cos(r); let d = 0; while (d < k && F.stay(H.plot, a.x + s * (d + 1), a.z + c * (d + 1), GOAT_R)) d++;
    const x = a.x + s * d, z = a.z + c * d, m = hyp(x - E.px, z - E.pz); if (d > 1 && m > best) { best = m; a.tx = x; a.tz = z; ok = true; }
  }
  return ok;
}

// Goats on the uplands: graze in a loose herd, look up, trot away when you come close. Herd H = { x, z, spots, t }.
function goat(a, dt, E) {
  const P = a.P, H = a.H, scared = a.dp < P.shy * E.fearK;
  switch (a.st) {
    case 'idle': {                                                        // grazing
      a.tm -= dt; a.lamp *= 0.9;
      const graze = a.dp > P.shy * 2.2; a.hp += ((graze ? 1.45 : -0.15) - a.hp) * lerpK(3, dt); a.neck += ((graze ? 1.25 : 1) - a.neck) * lerpK(3, dt);
      if (!graze) a.yaw = turnTo(a.yaw, Math.atan2(E.px - a.x, E.pz - a.z), dt * 1.2);
      if (a.tm <= 0) { if (H.plot) { if (goatGraze(a, H, E)) a.st = 'walk'; } else { a.tx = H.x + (R() - 0.5) * 14; a.tz = H.z + (R() - 0.5) * 14; if (E.g(a.tx, a.tz) > 2) a.st = 'walk'; } a.tm = 3 + R() * 8; }
      break;
    }
    case 'walk': a.hp += (0.2 + 0.1 * Math.sin(a.lph) * a.lamp / Math.max(0.1, a.legAmp) - a.hp) * lerpK(6, dt); a.neck += (1 - a.neck) * lerpK(3, dt); if (stepTo(a, a.tx, a.tz, 0.6, dt, E, 0)) { a.st = 'idle'; a.tm = 4 + R() * 10; } break;
    case 'flee': a.hp = -0.2 + 0.14 * Math.sin(a.lph); a.neck = 1; if (stepTo(a, a.tx, a.tz, 3.4, dt, E, 0)) { a.st = 'idle'; a.tm = 5 + R() * 6; if (R() < 0.5) E.call('goat', a.x, a.y, a.z); } break;
  }
  if (H.plot) {
    a.at -= dt;
    if (scared && a.st !== 'flee' && a.at <= 0) { a.at = 0.7; if (goatBolt(a, H, E, 14 + R() * 8)) { a.st = 'flee'; const x = H.x + (a.tx - H.x) * 0.3, z = H.z + (a.tz - H.z) * 0.3; if (a.farm.stay(H.plot, x, z, GOAT_R)) { H.x = x; H.z = z; } } }   // (cornered, it stands and looks at you)
  } else if (scared && a.st !== 'flee') {
    const dx = a.x - E.px, dz = a.z - E.pz, d = Math.hypot(dx, dz) || 1, k = 14 + R() * 8;
    let tx = a.x + dx / d * k, tz = a.z + dz / d * k;
    if (E.g(tx, tz) < 2.5) { tx = a.x + dz / d * k * (a.sideS || 1); tz = a.z - dx / d * k * (a.sideS || 1); }
    if (E.g(tx, tz) >= 2.5) { a.tx = tx; a.tz = tz; a.st = 'flee'; H.x += (tx - H.x) * 0.3; H.z += (tz - H.z) * 0.3; }
  }
  a.y += (E.g(a.x, a.z) - a.y) * lerpK(12, dt); alignGround(a, E, dt, 0.35 * a.s, 0.12 * a.s); a.roll *= 0.5;
  const gm = Math.min(1, a.lamp / Math.max(0.1, a.legAmp));   // moving: the body rocks and bobs with the stride (a walk is a four-beat roll, a trot a bounce)
  a.rollG = Math.sin(a.lph) * (a.st === 'flee' ? 0.03 : 0.05) * gm; a.dy = Math.abs(Math.cos(a.lph)) * (a.st === 'flee' ? 0.035 : 0.012) * a.s * gm;
}
function herdTick(H, dt, E) {
  H.t -= dt;
  if (H.t <= 0 && H.spots.length) { const p = H.spots[(R() * H.spots.length) | 0]; if (hyp(p.x - H.x0, p.z - H.z0) < 60) { H.x = p.x; H.z = p.z; } H.t = 40 + R() * 60; }
}

// Butterflies flutter round their bush by day.
function butterfly(a, dt, E) {
  if (E.night > a.nt || E.rain > 0.4) { a.vis = false; return; }
  a.vis = true;
  const t = E.t, k = a.oa, px = a.x, pz = a.z;
  const fx = a.dp < 2.5 ? (a.x - E.px) / (a.dp + 0.1) * (2.5 - a.dp) : 0, fz = a.dp < 2.5 ? (a.z - E.pz) / (a.dp + 0.1) * (2.5 - a.dp) : 0;
  a.fx = (a.fx || 0) + (fx - (a.fx || 0)) * lerpK(2, dt); a.fz = (a.fz || 0) + (fz - (a.fz || 0)) * lerpK(2, dt);
  a.x = a.hx + Math.sin(t * 0.43 + k) * 1.8 + Math.sin(t * 1.7 + k * 3) * 0.5 + a.fx;
  a.z = a.hz + Math.cos(t * 0.37 + k * 2) * 1.8 + Math.cos(t * 1.3 + k) * 0.5 + a.fz;
  a.y = E.g(a.x, a.z) + 0.6 + 0.45 * Math.sin(t * 0.9 + k) + 0.15 * Math.sin(t * 5.3 + k) + (a.farm ? 1.3 * a.farm.over(a.x, a.z) : 0);   // (over a field wall, not through it)
  if (Math.abs(a.x - px) + Math.abs(a.z - pz) > 1e-4) a.yaw = Math.atan2(a.x - px, a.z - pz);
  a.ph += dt * (17 + 6 * Math.sin(t * 2 + k)); a.amp = 0.95; a.sweep = 0.55; a.roll = 0.2 * Math.sin(t * 3 + k);
}

// ---- birds ----
// Flight: steer toward a target with a turn-rate limit, bank into turns, flap in bursts or glide (F = flight params:
// speed, hz, flapAmp, glide 0..1, bend (gliding wing bend), turn). Steam columns in E.rep are avoided.
function fly(a, tx, ty, tz, spd, dt, E, flapK = 0, clear = 0) {
  let climb = false;
  if (clear > 0) {   // cruising: keep `clear` metres above the land below and a couple of seconds ahead (no skimming hills)
    const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw), la = Math.max(8, a.v * 1.5);
    const gh = Math.max(E.g(a.x, a.z), E.g(a.x + sy * la, a.z + cy * la), E.g(a.x + sy * la * 2, a.z + cy * la * 2), E.g(a.x + sy * la * 3.5, a.z + cy * la * 3.5));
    if (gh > 0 && ty < gh + clear) { ty = gh + clear; climb = true; }
  }
  let dx = tx - a.x, dz = tz - a.z; const dy = ty - a.y, dh = Math.hypot(dx, dz) || 1e-3, F = a.F;
  const rep = E.rep;
  if (rep) for (let i = 0; i < rep.length; i++) {
    const r = rep[i]; if (a.y > r.top) continue;
    const rx = a.x - r.x, rz = a.z - r.z, d = Math.hypot(rx, rz) || 1, reach = r.r + 14;
    if (d < reach) { const k = (reach - d) / reach * 3 * dh; dx += rx / d * k; dz += rz / d * k; }
  }
  const want = Math.atan2(dx, dz), dyaw = clamp(wrapA(want - a.yaw) * 2.2, -F.turn, F.turn);
  a.yaw += dyaw * dt;
  a.pitch += (clamp(Math.atan2(dy, climb ? clamp(dh, 3, 12) : Math.max(dh, 3)), -0.8, 0.6) - a.pitch) * lerpK(3, dt);
  a.v += (spd - a.v) * lerpK(1.2, dt);
  const cp = Math.cos(a.pitch);
  a.x += Math.sin(a.yaw) * cp * a.v * dt; a.z += Math.cos(a.yaw) * cp * a.v * dt; a.y += Math.sin(a.pitch) * a.v * dt;
  const floor = Math.max(E.g(a.x, a.z), E.sea(a.x, a.z)) + 0.6;
  if (a.y < floor && a.st !== 'dive') a.y = floor;
  a.roll += (clamp(-dyaw * 0.5, -0.95, 0.95) - a.roll) * lerpK(4, dt);
  a.rx += (-a.pitch * 0.8 - a.rx) * lerpK(5, dt);
  a.flapT -= dt;
  if (a.flapT <= 0) { a.flapping = !a.flapping; a.flapT = a.flapping ? 0.5 + R() * 1.4 : (0.4 + R() * 2.5) * (0.3 + F.glide * 3); }
  const flap = flapK > 0 || a.pitch > 0.18 || a.v < spd * 0.75 || (a.flapping && F.glide < 0.95);
  a.amp += ((flap ? F.flapAmp * (1 + flapK * 0.4) : 0) - a.amp) * lerpK(5, dt);
  a.ph += dt * TAU * F.hz * (1 + flapK * 0.4);
  a.sweep += ((flap ? 0.1 : F.bend) - a.sweep) * lerpK(3, dt);
  a.fold += (0 - a.fold) * lerpK(6, dt);
  a.hp += ((a.flyHp ?? 0) - a.hp) * lerpK(4, dt); a.neck += ((a.flyNeck ?? 1) - a.neck) * lerpK(4, dt);
  a.lamp = 0; a.tail = a.roll * 0.3;
  return Math.hypot(dh, dy);
}
function settleBird(a, dt, x, y, z, yaw) {
  a.x += (x - a.x) * lerpK(10, dt); a.y += (y - a.y) * lerpK(10, dt); a.z += (z - a.z) * lerpK(10, dt);
  a.fold += (1 - a.fold) * lerpK(5, dt); a.amp += (0 - a.amp) * lerpK(5, dt); a.sweep *= 0.9;
  a.roll += (0 - a.roll) * lerpK(6, dt); a.rx += ((a.standRx ?? 0) - a.rx) * lerpK(6, dt); a.yaw = turnTo(a.yaw, yaw, dt * 3); a.tail *= 0.9;
}
function orbitTarget(a, O, dt, out) {
  a.oa += dt * (a.ow || 0.1);
  out.x = O.x + Math.sin(a.oa) * a.orR; out.z = O.z + Math.cos(a.oa) * a.orR; out.y = a.orY + Math.sin(a.oa * 2.3 + a.hy) * (O.dy ?? 3);
  return out;
}
const _T = { x: 0, y: 0, z: 0 };

// Perching birds (gulls on the dock, pelicans on the ruin, gannets on ledges, cormorants on rocks, skuas on the moor).
// P: { perches, orbit {x, z, r, y, dy}, shy, restless (takeoffs per second when undisturbed), style: 'dry'|'sky'|'' }
function percher(a, dt, E) {
  const P = a.P, pr = a.perch, fear = P.shy * E.fearK;
  switch (a.st) {
    case 'idle': {
      settleBird(a, dt, pr.x, pr.y, pr.z, a.lookYaw ?? pr.yaw);
      if (R() < dt / 5) a.lookYaw = pr.yaw + (R() - 0.5) * 1.6;
      const style = P.style;
      if (style === 'dry' && a.drying) { a.fold = 0.3; a.amp = 0.75; a.ph = Math.PI / 2 + 0.18 * Math.sin(E.t * 1.4 + a.oa); a.sweep = 0.8; }   // wings held up and out to dry, the hands hanging
      if (a.preen > 0) { a.preen -= dt; a.hp += (1.1 - a.hp) * lerpK(8, dt); }
      else if (style === 'sky' && a.skyT > 0) { a.skyT -= dt; a.hp += (-1.0 - a.hp) * lerpK(6, dt); }
      else { a.hp += (0.05 * Math.sin(E.t * 0.6 + a.oa) - a.hp) * lerpK(4, dt); if (R() < dt / 14) a.preen = 0.8 + R(); if (style === 'sky' && R() < dt / 10) { a.skyT = 1.5 + R() * 2; E.call(P.call, a.x, a.y, a.z); } }
      if (P.call && R() < dt / (P.callEvery ?? 20)) E.call(P.call, a.x, a.y, a.z);
      if (R() < dt / 40) a.drying = !a.drying;
      if (a.d3 < fear || R() < dt * (P.restless ?? 0)) {
        a.st = 'takeoff'; a.tm = 1.4; pr.occ = null; if (a.d3 < fear && P.call) E.call(P.call, a.x, a.y, a.z);
        const dx = a.x - E.px, dz = a.z - E.pz, d = Math.hypot(dx, dz) || 1;
        a.yaw = a.d3 < fear ? Math.atan2(dx, dz) : a.yaw; a.v = 2; a.pitch = 0.5; a.flapT = 2; a.flapping = true;
        a.tx = a.x + dx / d * 8; a.tz = a.z + dz / d * 8; a.ty = a.y + 6;
      }
      return;
    }
    case 'takeoff': a.tm -= dt; fly(a, a.tx, a.ty, a.tz, a.F.speed * 0.7, dt, E, 1); if (a.tm <= 0) { a.st = 'fly'; a.tm = 12 + R() * 25; a.oa = Math.atan2(a.x - P.orbit.x, a.z - P.orbit.z); } return;
    case 'fly': {
      a.tm -= dt; orbitTarget(a, P.orbit, dt, _T); fly(a, _T.x, _T.y, _T.z, a.F.speed, dt, E, 0, 6);
      if (a.tm <= 0) {
        let best = null; const free = P.perches;
        if (!a.perch.occ && hyp(a.perch.x - E.px, a.perch.y - E.py, a.perch.z - E.pz) > fear * 2) best = a.perch;
        else for (let i = 0; i < 6 && free.length; i++) { const p = free[(R() * free.length) | 0]; if (!p.occ && hyp(p.x - E.px, p.y - E.py, p.z - E.pz) > fear * 2) { best = p; break; } }
        if (best) { a.perch = best; best.occ = a; a.st = 'land'; } else a.tm = 6 + R() * 8;
      }
      return;
    }
    case 'land': {
      const d = hyp(pr.x - a.x, pr.y - a.y, pr.z - a.z);
      const app = Math.min(1, d / 14);   // aim a little above the perch until close
      fly(a, pr.x, pr.y + 0.3 + app * 3, pr.z, clamp(d * 0.55, 2.2, a.F.speed), dt, E, d < 6 ? 1 : 0);
      if (d < 1.0) { a.st = 'idle'; a.preen = 0; }
      if (hyp(pr.x - E.px, pr.y - E.py, pr.z - E.pz) < fear * 1.2) { pr.occ = null; a.st = 'fly'; a.tm = 8 + R() * 10; }
      return;
    }
  }
}

// Wheeling and soaring birds (frigatebirds, albatross, hawk, gannets over the colony). P: { orbit, mode: 'soar'|'hover'|'' }
function wheeler(a, dt, E) {
  const P = a.P;
  if (P.mode === 'hover' && a.st === 'hover') {
    a.tm -= dt; a.v += (0.5 - a.v) * lerpK(2, dt);
    a.x += Math.sin(a.yaw) * a.v * dt; a.z += Math.cos(a.yaw) * a.v * dt; a.y += Math.sin(E.t * 2 + a.oa) * 0.2 * dt;
    a.amp += (0.7 - a.amp) * lerpK(5, dt); a.ph += dt * TAU * 5; a.rx += (-0.45 - a.rx) * lerpK(3, dt); a.roll *= 0.95; a.fold = 0; a.sweep = 0; a.hp = 0.5;
    if (a.tm <= 0) { a.st = 'fly'; if (P.call) E.call(P.call, a.x, a.y, a.z); }
    return;
  }
  orbitTarget(a, P.orbit, dt, _T);
  if (P.mode === 'soar') _T.y = P.orbit.y + Math.sin(a.oa * 3 + a.hy) * P.orbit.dy;                       // dynamic soaring
  fly(a, _T.x, _T.y, _T.z, a.F.speed, dt, E, 0, P.mode === 'soar' ? 14 : 10);
  if (P.mode === 'soar') a.roll = clamp(a.roll * 1.6 + Math.sin(a.oa * 3 + a.hy + 1.2) * 0.5, -1.2, 1.2);
  if (P.mode === 'hover' && R() < dt / 25) { a.st = 'hover'; a.tm = 2.5 + R() * 3; }
  if (P.call && R() < dt / (P.callEvery ?? 30)) E.call(P.call, a.x, a.y, a.z);
}

// Plunge divers (terns, boobies, gannets, pelicans): patrol over water, hover (terns), fold and plunge, splash, come up.
// P: { orbit (patrol), hover, float (pelicans rest on the water after a dive), every (seconds between dives) }
function diver(a, dt, E) {
  const P = a.P;
  switch (a.st) {
    case 'idle': case 'fly': {
      a.st = 'fly'; a.tm -= dt; orbitTarget(a, P.orbit, dt, _T); fly(a, _T.x, _T.y, _T.z, a.F.speed, dt, E, 0, 6);
      if (a.tm <= 0) {
        a.tm = P.every * (0.5 + R());
        if (E.g(a.x, a.z) < -1.2 && a.dp > 8 && a.y > 5) { a.st = P.hover ? 'hover' : 'dive'; a.ht = 0.6 + R() * 0.8; a.v = Math.min(a.v, 12); }
      }
      return;
    }
    case 'hover':
      a.ht -= dt; a.v += (0.3 - a.v) * lerpK(4, dt); a.x += Math.sin(a.yaw) * a.v * dt; a.z += Math.cos(a.yaw) * a.v * dt;
      a.amp += (0.8 - a.amp) * lerpK(6, dt); a.ph += dt * TAU * 6; a.rx += (-0.6 - a.rx) * lerpK(4, dt); a.roll *= 0.9; a.hp = 0.7;
      if (a.ht <= 0) a.st = 'dive';
      return;
    case 'dive': {
      a.v += (18 - a.v) * lerpK(2, dt); a.pitch += (-1.35 - a.pitch) * lerpK(4, dt);
      const cp = Math.cos(a.pitch); a.x += Math.sin(a.yaw) * cp * a.v * dt; a.z += Math.cos(a.yaw) * cp * a.v * dt; a.y += Math.sin(a.pitch) * a.v * dt;
      a.rx = -a.pitch; a.roll *= 0.9; a.fold += (0.62 - a.fold) * lerpK(6, dt); a.amp *= 0.85; a.sweep = 0; a.hp = 0.1;
      const sea = E.sea(a.x, a.z);
      if (a.y <= sea + 0.1) { E.splash(a.x, sea, a.z, 0.5 * a.s); a.st = 'under'; a.tm = 0.7 + R() * 0.8; a.vis = false; if (P.call && R() < 0.3) E.call(P.call, a.x, a.y, a.z); }
      return;
    }
    case 'under': a.tm -= dt; a.vis = false; if (a.tm <= 0) { a.vis = true; a.y = E.sea(a.x, a.z); a.pitch = 0; a.rx = 0; if (P.float) { a.st = 'float'; a.tm = 4 + R() * 6; } else { a.st = 'up'; a.tm = 1.5; a.v = 3; } } return;
    case 'float':
      a.tm -= dt; a.y = E.sea(a.x, a.z) - 0.14 * a.s; a.fold += (1 - a.fold) * lerpK(6, dt); a.amp *= 0.9; a.rx = 0.05; a.roll = 0.08 * Math.sin(E.t * 1.3 + a.oa); a.hp = -0.2;
      a.yaw += dt * 0.1;
      if (a.tm <= 0 || a.dp < P.shy * E.fearK) { a.st = 'up'; a.tm = 2; a.v = 2; }
      return;
    case 'up': a.tm -= dt; fly(a, a.x + Math.sin(a.yaw) * 20, a.y + 8, a.z + Math.cos(a.yaw) * 20, a.F.speed * 0.8, dt, E, 1); if (a.tm <= 0) { a.st = 'fly'; a.tm = P.every * (0.5 + R()); a.oa = Math.atan2(a.x - P.orbit.x, a.z - P.orbit.z); } return;
  }
}

// Herons and egrets: stalk the shallows, freeze, stab; fly off when disturbed; egrets roost in the mangroves at dusk.
// P: { spots (shallow points over the island), shy, roosts (egrets), speed }
function wader(a, dt, E) {
  const P = a.P, fear = P.shy * E.fearK * (E.boat ? 1.4 : 1), wantRoost = P.roosts && P.roosts.length && (E.hour > a.roostH || E.hour < a.wakeH);
  const ground = (k = 8) => { a.y += (E.g(a.x, a.z) - a.y) * lerpK(k, dt); };
  const standPose = (hp, neck) => { a.hp += (hp - a.hp) * lerpK(10, dt); a.neck += (neck - a.neck) * lerpK(8, dt); a.fold += (1 - a.fold) * lerpK(6, dt); a.amp *= 0.85; a.roll *= 0.9; a.rx *= 0.9; a.sweep *= 0.9; };
  switch (a.st) {
    case 'idle': case 'freeze':
      a.st = 'freeze'; a.tm -= dt; standPose(0.45, 0.82); a.lamp *= 0.85; ground();
      if (a.tm <= 0) { if (R() < 0.45) { a.st = 'strike'; a.tm = 0.55; } else { const p = pickNear(a, P.spots, 14); if (p && E.g((p.x + a.x) / 2, (p.z + a.z) / 2) > -0.35) { a.tx = p.x; a.tz = p.z; a.st = 'stalk'; } a.tm = 2 + R() * 5; } }   // (stalk only where the way there is shallow: no wading through channels)
      break;
    case 'stalk': standPose(0.25, 1.08); if (stepTo(a, a.tx, a.tz, P.speed, dt, E, 0)) { a.st = 'freeze'; a.tm = 2 + R() * 5; } ground(); break;
    case 'strike': {
      a.tm -= dt; const k = 0.55 - a.tm;
      if (k < 0.18) { a.hp += (1.35 - a.hp) * lerpK(30, dt); a.neck += (1.7 - a.neck) * lerpK(30, dt); }
      else { a.hp += (0.2 - a.hp) * lerpK(8, dt); a.neck += (1.0 - a.neck) * lerpK(8, dt); }
      if (k > 0.16 && !a.splashed) { a.splashed = true; const f = 0.55 * a.s; E.splash(a.x + Math.sin(a.yaw) * f, E.sea(a.x, a.z), a.z + Math.cos(a.yaw) * f, 0.12 * a.s); }
      if (a.tm <= 0) { a.splashed = false; a.st = R() < 0.35 ? 'swallow' : 'freeze'; a.tm = R() < 0.35 ? 0.9 : 2 + R() * 3; }
      ground(); break;
    }
    case 'swallow': a.tm -= dt; standPose(-0.7, 1.15); if (a.tm <= 0) { a.st = 'freeze'; a.tm = 3 + R() * 4; } ground(); break;
    case 'takeoff': a.tm -= dt; fly(a, a.tx, a.y + 5, a.tz, a.F.speed * 0.6, dt, E, 1); if (a.tm <= 0) a.st = 'fly'; break;
    case 'fly': {
      const d = fly(a, a.tx, a.ty + Math.min(6, hyp(a.tx - a.x, a.tz - a.z) * 0.15), a.tz, clamp(hyp(a.tx - a.x, a.tz - a.z) * 0.6, 2, a.F.speed), dt, E, 0);
      if (d < 1.2) { a.st = a.roosting ? 'roost' : 'freeze'; a.tm = 2 + R() * 3; a.y = a.ty; }
      break;
    }
    case 'roost':
      settleBird(a, dt, a.tx, a.ty, a.tz, a.yaw); a.hp += (0.15 - a.hp) * lerpK(4, dt); a.neck += (0.6 - a.neck) * lerpK(4, dt);
      if (!wantRoost && a.dp > fear) { const p = pickNear(a, P.spots, 120); if (p) { a.roosting = false; a.tx = p.x; a.tz = p.z; a.ty = E.g(p.x, p.z); a.st = 'takeoff'; a.tm = 1.2; } }
      return;
  }
  if (a.st !== 'takeoff' && a.st !== 'fly' && a.st !== 'roost') {
    if (wantRoost && !a.roosting) {
      const r = P.roosts[a.roostI % P.roosts.length]; a.roosting = true; a.tx = r.x; a.ty = r.y; a.tz = r.z; a.st = 'takeoff'; a.tm = 1.2;
    } else if (a.d3 < fear) {
      const dx = a.x - E.px, dz = a.z - E.pz; let best = null, bs = -1e9;
      for (let i = 0; i < 8 && P.spots.length; i++) { const p = P.spots[(R() * P.spots.length) | 0], s = (p.x - a.x) * dx + (p.z - a.z) * dz - Math.abs(hyp(p.x - a.x, p.z - a.z) - 50) * 3; if (s > bs) { bs = s; best = p; } }
      if (best) { a.tx = best.x; a.tz = best.z; a.ty = E.g(best.x, best.z); a.st = 'takeoff'; a.tm = 1.0; a.yaw = Math.atan2(dx, dz); a.v = 2; if (P.call) E.call(P.call, a.x, a.y, a.z); }
    }
  }
}
function pickNear(a, list, r) {
  if (!list || !list.length) return null;
  for (let i = 0; i < 10; i++) { const p = list[(R() * list.length) | 0]; if (hyp(p.x - a.x, p.z - a.z) < r) return p; }
  return null;
}

// Shorebirds running at the waterline in a flock F = { x, z, spots, t }.
function shorebird(a, dt, E) {
  const P = a.P, F = a.F2;
  if (a.st === 'takeoff' || a.st === 'fly') {
    const d = fly(a, a.tx, E.g(a.tx, a.tz) + 0.4 + Math.min(3, hyp(a.tx - a.x, a.tz - a.z) * 0.2), a.tz, clamp(hyp(a.tx - a.x, a.tz - a.z), 2, a.F.speed), dt, E, a.st === 'takeoff' ? 1 : 0);
    a.tm -= dt; if (a.tm <= 0) a.st = 'fly';
    if (d < 0.8) { a.st = 'probe'; a.tm = 0.5; }
    return;
  }
  a.fold += (1 - a.fold) * lerpK(10, dt); a.amp *= 0.8; a.roll *= 0.8; a.rx *= 0.8; a.sweep = 0;
  if (a.st === 'run') {
    if (stepTo(a, a.tx, a.tz, P.speed, dt, E, 0)) { a.st = 'probe'; a.tm = 0.4 + R() * 1.6; }
    a.hp += (0.1 - a.hp) * lerpK(10, dt);
  } else {                                                                  // probe: quick pecks
    a.tm -= dt; a.hp = 0.2 + 0.9 * Math.max(0, Math.sin(E.t * 13 + a.oa)) ** 2; a.lamp *= 0.7;
    if (a.tm <= 0) { for (let k = 0; k < 5; k++) { a.tx = F.x + (R() - 0.5) * 7; a.tz = F.z + (R() - 0.5) * 7; const h = E.g(a.tx, a.tz); if (h > -0.06 && h < 0.7) break; a.tx = F.x; a.tz = F.z; } a.st = 'run'; }
  }
  if (a.dp < P.shy * E.fearK && !F.alarm) {                               // the whole flock moves off
    F.alarm = 2; const dx = F.x - E.px, dz = F.z - E.pz; let best = null, bs = -1e9;
    for (let i = 0; i < 10; i++) { const p = F.spots[(R() * F.spots.length) | 0], dd = hyp(p.x - F.x, p.z - F.z); const s = (p.x - F.x) * dx + (p.z - F.z) * dz - Math.abs(dd - 35) * 4; if (s > bs) { bs = s; best = p; } }
    if (best) { F.x = best.x; F.z = best.z; F.gen++; if (P.call) E.call(P.call, a.x, a.y, a.z); }
  }
  if (a.flk !== F.gen) {
    a.flk = F.gen; a.tx = F.x + (R() - 0.5) * 5; a.tz = F.z + (R() - 0.5) * 5;
    if (hyp(a.tx - a.x, a.tz - a.z) > 7) { a.st = 'takeoff'; a.tm = 0.6; a.v = 2; a.pitch = 0.4; a.yaw = Math.atan2(a.tx - a.x, a.tz - a.z); } else a.st = 'run';
  }
  a.y += (E.g(a.x, a.z) - a.y) * lerpK(10, dt);
}
function flockTick(F, dt) {
  if (F.alarm) { F.alarm = Math.max(0, F.alarm - dt); }
  F.t -= dt;
  if (F.t <= 0 && F.spots.length) { for (let i = 0; i < 6; i++) { const p = F.spots[(R() * F.spots.length) | 0]; if (hyp(p.x - F.x, p.z - F.z) < 14) { F.x = p.x; F.z = p.z; F.gen++; break; } } F.t = 15 + R() * 25; }
}

// ---------------------------------------------------------------------------------------------
// 5. Survey and recipes
// ---------------------------------------------------------------------------------------------
// The survey samples the island's height field (world.groundAt) and sorts points into bands: wet (the waterline),
// beach, shallow (wading water), water (a little deeper), rock (steep near the sea), grass (gentle land above the beach),
// cliff (steep faces high up) and edge (cliff tops). It also reads the island's own props (palms, shrubs, rocks,
// mangroves) from the builder's instanced meshes when B's island is loaded, and its anchors.
function* survey(I, world, res, rng, pace) {
  const g = world.groundAt, R0 = I.r * 1.2, N = clamp(Math.round(Math.PI * R0 * R0 / 40), 7000, 18000);
  const S = { wet: [], beach: [], shallow: [], water: [], rock: [], grass: [], cliff: [], edge: [], veg: [], palms: [], rocks: [], rocksAll: [], mangroves: [] };
  for (let i = 0; i < N; i++) {
    const a = rng() * TAU, r = Math.sqrt(rng()) * R0, x = I.x + Math.sin(a) * r, z = I.z + Math.cos(a) * r;
    const h = g(x, z); if (h < -2.6) continue;
    const e = 1.2, gx = g(x + e, z) - g(x - e, z), gz = g(x, z + e) - g(x, z - e), gl = Math.hypot(gx, gz), sl = gl / (2 * e);
    const p = { x, z, h, sl, dx: gl > 1e-5 ? -gx / gl : 0, dz: gl > 1e-5 ? -gz / gl : 1 };
    if (h < -1.0) S.water.push(p);
    else if (h < -0.12) S.shallow.push(p);
    else if (h < 0.35) (sl < 0.35 ? S.wet : S.rock).push(p);
    else if (h < 2.4) { if (sl < 0.3) S.beach.push(p); else if (h < 6) S.rock.push(p); }
    else { if (sl < 0.55) S.grass.push(p); else if (h < 6) S.rock.push(p); if (sl > 0.9 && h > 6) S.cliff.push(p); }
    if (h > 10 && sl < 0.7 && g(x + p.dx * 7, z + p.dz * 7) < h - 6) S.edge.push(p);
    if ((i & 3) === 0 && pace.due()) { yield 'survey'; pace.resume(); }
  }
  if (res && res.group) {
    const grab = (key, out, cap, test) => {
      res.group.traverse((o) => {
        if (!o.isInstancedMesh || !o.name.startsWith('isle-' + key)) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const bb = o.geometry.boundingBox, A = o.instanceMatrix.array, n = o.userData.all ?? o.count, step = Math.max(1, Math.ceil(n / cap));
        for (let k = 0; k < n; k += step) {
          const q = k * 16, sx = Math.hypot(A[q], A[q + 1], A[q + 2]), sy = Math.hypot(A[q + 4], A[q + 5], A[q + 6]);
          const it = { x: A[q + 12], y: A[q + 13], z: A[q + 14], top: A[q + 13] + bb.max.y * sy, r: Math.max(bb.max.x, bb.max.z) * sx, key: o.name };
          if (!test || test(it)) out.push(it);
        }
      });
    };
    grab('palm', S.palms, 400); yield;
    for (const k of ['flowers', 'shrub', 'fern']) grab(k, S.veg, 300);
    yield 'L1028';
    grab('rock', S.rocksAll, 3000);
    for (const it of S.rocksAll) if (it.top > 0.4 && it.top < 5 && it.r > 0.35 && it.r < 3.5) S.rocks.push(it);
    grab('mangrove', S.mangroves, 300);
    yield 'L1031';
  }
  return S;
}
/** Walk downhill from (x, z) until the seabed is below `depth`. */
function seaward(g, x, z, dx, dz, depth = -0.7, maxD = 80) {
  if (!dx && !dz) { dx = 0; dz = 1; }
  for (let d = 1.5; d < maxD; d += 1.5) { const px = x + dx * d, pz = z + dz * d; if (g(px, pz) < depth) return { x: px, z: pz, d }; }
  return null;
}
/** The nearest dry sand to (x, z) in any direction, 0.35 to 1.4 m above the sea, and a little way onto it (a gentle beach, not a cliff or a rock top).
 *  Null when there is none within maxD. Searches 24 directions outward, so a turtle on a sandbank finds the real shore. */
function landward(g, x, z, maxD = 60) {
  for (let d = 2; d < maxD; d += 1.5) for (let k = 0; k < 24; k++) {
    const a = (k + (d * 7 % 1)) / 24 * TAU, dx = Math.sin(a), dz = Math.cos(a), h = g(x + dx * d, z + dz * d);
    if (h < 0.35 || h > 1.4) continue;
    const e = d + 0.9, he = g(x + dx * e, z + dz * e), f = he >= 0.3 && he < 1.5 ? e : d;
    const sl = Math.abs(g(x + dx * f + 1, z + dz * f) - g(x + dx * f - 1, z + dz * f)) + Math.abs(g(x + dx * f, z + dz * f + 1) - g(x + dx * f, z + dz * f - 1));
    if (sl < 0.9) return { x: x + dx * f, z: z + dz * f };
  }
  return null;
}
/** Random points from list, at least `gap` apart, that pass `ok`. */
function pickSpread(rng, list, n, gap, ok) { const g = pickSpreadSteps(rng, list, n, gap, ok); return g.next().value; }
/** The same, looking at the pace now and then. */
function* pickSpreadSteps(rng, list, n, gap, ok, pace = null) {
  const out = [], L = list.length; if (!L || n <= 0) return out; const at = new Float64Array(Math.min(n, n * 30) * 2 + 2);
  for (let tries = 0; tries < n * 30 && out.length < n; tries++) {
    if (pace && (tries & 63) === 63 && pace.due()) { yield 'perch-pick'; pace.resume(); }
    const p = list[(rng() * L) | 0]; if (ok && !ok(p)) continue;
    if (!spaced(at, out.length * 2, p.x, p.z, gap * gap)) continue; at[out.length * 2] = p.x; at[out.length * 2 + 1] = p.z; out.push(p);
  }
  return out;
}
function spaced(at, m, x, z, g2) { for (let i = 0; i < m; i += 2) { const dx = at[i] - x, dz = at[i + 1] - z; if (dx * dx + dz * dz < g2) return false; } return true; }
function nearList(list, x, z, r, max = 24) { const out = []; for (const p of list) { if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) { out.push(p); if (out.length >= max) break; } } return out; }

// Flight styles per bird species.
const FLIGHT = {
  gull: { speed: 9, hz: 2.6, flapAmp: 0.75, glide: 0.5, bend: 0.6, turn: 1.3 },
  tern: { speed: 8, hz: 3.2, flapAmp: 0.85, glide: 0.25, bend: 0.4, turn: 1.8 },
  frigate: { speed: 9, hz: 1.4, flapAmp: 0.5, glide: 0.99, bend: 0.9, turn: 0.5 },
  booby: { speed: 11, hz: 3.0, flapAmp: 0.7, glide: 0.45, bend: 0.3, turn: 1.1 },
  gannet: { speed: 12, hz: 2.8, flapAmp: 0.7, glide: 0.55, bend: 0.25, turn: 1.0 },
  pelican: { speed: 8, hz: 1.6, flapAmp: 0.6, glide: 0.7, bend: 0.3, turn: 0.8 },
  cormorant: { speed: 11, hz: 4.0, flapAmp: 0.7, glide: 0.1, bend: 0.1, turn: 1.2 },
  albatross: { speed: 13, hz: 1.2, flapAmp: 0.35, glide: 1, bend: 0.25, turn: 0.45 },
  skua: { speed: 10, hz: 2.8, flapAmp: 0.7, glide: 0.4, bend: 0.4, turn: 1.4 },
  hawk: { speed: 8, hz: 2.4, flapAmp: 0.7, glide: 0.9, bend: 0.15, turn: 0.8 },
  heron: { speed: 6, hz: 1.6, flapAmp: 0.85, glide: 0.2, bend: 0.1, turn: 1.0 },
  egret: { speed: 6.5, hz: 1.9, flapAmp: 0.85, glide: 0.2, bend: 0.1, turn: 1.1 },
  sandpiper: { speed: 9, hz: 6, flapAmp: 0.9, glide: 0.1, bend: 0.1, turn: 3 },
  plover: { speed: 9, hz: 6, flapAmp: 0.9, glide: 0.1, bend: 0.1, turn: 3 },
};
// Standing posture (nose-up tilt) when perched.
const STAND_RX = { gull: -0.12, tern: -0.1, gannet: -0.35, pelican: -0.3, cormorant: -0.75, skua: -0.15, booby: -0.3 };
// Bird shapes: span, beak, neck, scale.
const BIRD_SHAPE = {
  gull: [1, 1, 1, 1], tern: [1.05, 1.05, 0.9, 0.72], frigate: [1.55, 1.5, 0.8, 1.35], booby: [1.0, 1.2, 1, 1.25], gannet: [1.05, 1.15, 1.05, 1.4],
  pelican: [1.15, 3.2, 1.25, 1.75], cormorant: [0.85, 1.25, 1.45, 1.25], albatross: [1.65, 1.35, 1, 1.85], skua: [0.95, 0.9, 0.9, 1.1], hawk: [0.95, 0.6, 0.8, 1.05],
};

/** Everything that lives on one island. */
const FARM_KITS = new Set(['crab', 'hermit', 'mudskipper', 'lizard', 'goat', 'butterfly']);   // these mind the worked land's walls, buildings and crops (Colony.farm)
class Colony {
  constructor(I, world, kitFor, rng) {
    this.I = I; this.world = world; this.kitFor = kitFor; this.rng = rng; this.agents = []; this.flocks = []; this.herds = []; this.flies = []; this.rep = [];
    this.farm = null; this.perchLists = []; this.hidden = []; this.ready = false; this.call = null;
  }
  clear(x, z, r) {
    const w = this.world, F = this.farm;
    if (F) { if (F.hit(x, z, r) || this.inRock(x, z, r) || (w.obstaclesNear && w.obstaclesNear(x, z, r).length)) return false; const bs = w.boxesNear ? w.boxesNear(x, z, r) : []; for (let i = 0; i < bs.length; i++) if (!bs[i].land) return false; return true; }   // a field wall is long and thin: by its true shape, not the circle round it
    return !(w.obstaclesNear && w.obstaclesNear(x, z, r).length) && !(w.boxesNear && w.boxesNear(x, z, r).length) && !this.inRock(x, z, r);
  }
  /** Inside one of the island's boulders (B's rock props)? */
  inRock(x, z, pad = 0) {
    const G = this.rockGrid; if (!G) return false;
    const i0 = Math.floor((x - 4) / 8), i1 = Math.floor((x + 4) / 8), j0 = Math.floor((z - 4) / 8), j1 = Math.floor((z + 4) / 8);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const L = G.get(i * 65536 + j); if (!L) continue;
      for (const r of L) { const rr = r.r * 0.85 + pad; if ((r.x - x) ** 2 + (r.z - z) ** 2 < rr * rr && r.top > this.world.groundAt(x, z) + 0.15) return true; }
    }
    return false;
  }
  setRocks(list) {
    const G = new Map(); for (const r of list) { if (r.r > 6) continue; const k = Math.floor(r.x / 8) * 65536 + Math.floor(r.z / 8); let c = G.get(k); if (!c) G.set(k, c = []); c.push(r); }
    this.rockGrid = G;
  }
  /** Keep only points clear of rocks and obstacles (spots for walkers). */
  free(list, pad = 0.2) { return list.filter((p) => p.top != null || !this.inRock(p.x, p.z, pad)); }
  add(kitName, spId, brain, x, y, z, o) { const a = makeAgent(this.kitFor(kitName), spId, brain, x, y, z, o); a.home = { x, z }; a.farm = this.farm && FARM_KITS.has(kitName) ? this.farm : null; this.agents.push(a); return a; }
  rand(a, b) { return a + (b - a) * this.rng(); }

  crawlers(kitName, spIds, pts, o) {
    const g = this.world.groundAt, rng = this.rng, list = [];
    for (const p of pts) {
      const sp = spIds[(rng() * spIds.length) | 0], s = this.rand(o.scale[0], o.scale[1]);
      const spots = nearList(o.spots || pts, p.x, p.z, o.range ?? 6, 12).concat(o.extraSpots || []);
      const P = { spots: o.walk === false ? [] : spots, speed: o.speed * (s / o.scale[1]) ** 0.3, shy: o.shy, hide: o.hide, loco: o.loco ?? 'side', noct: o.noct && rng() < o.noct, wave: o.wave && sp === 'fiddler', idle: o.idle,
        water: o.hide === 'water' ? seaward(g, p.x, p.z, p.dx, p.dz, -0.25, 30) : null, hole: p.hole || null };
      if (o.hide === 'water' && !P.water) P.hide = 'hole';
      const y = p.top ?? g(p.x, p.z);
      const a = this.add(kitName, sp, crawler, p.x, y, p.z, { s, P, yaw: rng() * TAU, stride: o.stride ?? 0.5, legAmp: o.legAmp ?? 0.55, nt: this.rand(0.25, 0.55), oa: rng() * TAU, tm: rng() * 4, beak: sp === 'fiddler' ? 2.6 : 1, neck: o.bothClaws ? 2 : 1, perchY: p.top ?? null });
      list.push(a);
    }
    return list;
  }
  butterflies(pts, n) {
    const rng = this.rng, sps = ['blue', 'orange', 'yellow', 'white'], F = this.farm; let at;
    if (F) {   // half of them by the gardens, orchards and hedges, the rest where they always were (clear of the buildings either way)
      const ok = (p) => !F.built(p.x, p.z, 2.7) && this.world.groundAt(p.x, p.z) > 1, own = pickSpread(rng, F.spots.flutter, Math.ceil(n / 2), 3, ok);
      at = own.map((p) => ({ x: p.x, z: p.z, h: this.world.groundAt(p.x, p.z) })).concat(pickSpread(rng, pts, n - own.length, 3, (p) => !F.hit(p.x, p.z, 0.2) && !F.built(p.x, p.z, 2.7)));
    } else at = pickSpread(rng, pts, n, 3);
    for (const p of at) this.add('butterfly', sps[(rng() * 4) | 0], butterfly, p.x, (p.top ?? p.h ?? 0) + 0.8, p.z, { s: this.rand(0.07, 0.1), oa: rng() * 100, nt: this.rand(0.25, 0.45), always: false });
  }
  fireflies(pts, n, sync = false) {
    const rng = this.rng, g = this.world.groundAt;
    for (const p of pickSpread(rng, pts, Math.ceil(n / 4), 2.5)) for (let k = 0; k < 4; k++) {
      const x = p.x + (rng() - 0.5) * 5, z = p.z + (rng() - 0.5) * 5, base = p.top != null && hyp(x - p.x, z - p.z) < (p.r ?? 1) ? p.top + 0.2 + 0.7 * rng() : Math.max(g(x, z), 0.2) + 0.5 + 1.1 * rng();   // over the bushes, not inside them
      this.flies.push({ x, y: Math.max(base, g(x, z) + 0.3), z, ph: sync ? 0 : rng() * TAU, sp: sync ? 2.2 : 1.4 + rng() * 1.6, k: rng() * 50 });
    }
  }
  /** Where the farm's goats graze: the largest pasture, fallow or hay plot with a trough in it, and the nearest other plot of another kind. */
  goatPlots() {
    const F = this.farm, g = this.world.groundAt, mid = (p) => { let x = 0, z = 0; const n = p.P.length / 2; for (let i = 0; i < p.P.length; i += 2) { x += p.P[i] / n; z += p.P[i + 1] / n; } return { x, z }; };
    const L = F.plots.filter((p) => p.graze && p.area > 220).map((p) => ({ p, ...mid(p) })).filter((q) => g(q.x, q.z) > 3); if (!L.length) return [];
    const A = L.reduce((m, q) => ((!!q.p.trough - !!m.p.trough || q.p.area - m.p.area) > 0 ? q : m)), kind = (q) => (q.p.f.crop === 'hay' ? 'hay' : q.p.f.ground || 'pasture');
    const near = L.filter((q) => q !== A && kind(q) !== kind(A)).sort((a, b) => hyp(a.x - A.x, a.z - A.z) - hyp(b.x - A.x, b.z - A.z))[0];
    return near ? [A.p, near.p] : [A.p];
  }
  /** A herd of n goats in one plot, by its trough if it has one. kid: the last of them is a young one. */
  goats(plot, n, kid) {
    const F = this.farm, rng = this.rng, g = this.world.groundAt, spots = [], t = plot.trough, put = []; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < plot.P.length; i += 2) { x0 = Math.min(x0, plot.P[i]); x1 = Math.max(x1, plot.P[i]); z0 = Math.min(z0, plot.P[i + 1]); z1 = Math.max(z1, plot.P[i + 1]); }
    const st = Math.max(3, Math.sqrt(plot.area) / 9); for (let x = x0; x < x1; x += st) for (let z = z0; z < z1; z += st) if (F.stay(plot, x, z, 1)) spots.push({ x, z });
    const wet = t ? spots.filter((p) => hyp(p.x - t.x, p.z - t.z) < 9) : []; if (!spots.length) return;
    const c = (wet.length ? wet : spots)[(rng() * (wet.length || spots.length)) | 0], H = { x: c.x, z: c.z, x0: c.x, z0: c.z, spots: spots.concat(wet, wet, wet), t: 30, plot }; this.herds.push(H);
    for (let i = 0; i < n; i++) {
      let x = c.x, z = c.z; for (let k = 0; k < 60; k++) { const px = c.x + (rng() - 0.5) * 12, pz = c.z + (rng() - 0.5) * 12; if (F.stay(plot, px, pz, GOAT_R + 0.1) && !put.some((q) => hyp(q.x - px, q.z - pz) < 1.3 - k * 0.01)) { x = px; z = pz; break; } }
      put.push({ x, z }); this.add('goat', ['white', 'brown', 'pied'][(rng() * 3) | 0], goat, x, g(x, z), z, { s: this.rand(0.85, 1.1) * (kid && i === n - 1 ? 0.6 : 1), yaw: rng() * TAU, H, P: { shy: 9 }, tm: rng() * 5, stride: 0.55, legAmp: 0.5, sideS: rng() < 0.5 ? -1 : 1 });
    }
  }
  perchers(spId, perches, n, o) {
    const rng = this.rng, [span, beak, neck, s] = BIRD_SHAPE[spId], list = [];
    const plist = perches.map((p) => ({ x: p.x, y: p.y, z: p.z, yaw: p.yaw ?? rng() * TAU, occ: null }));
    for (const pr of pickSpread(rng, plist, n, o.gap ?? 0.8)) {
      const a = this.add('bird', spId, percher, pr.x, pr.y, pr.z, { perch: pr, standRx: STAND_RX[spId] ?? -0.1, drying: o.style === 'dry' && rng() < 0.6, P: { perches: plist, orbit: o.orbit, shy: o.shy, restless: o.restless, style: o.style, call: o.call, callEvery: o.callEvery },
        F: FLIGHT[spId], span, beak, neck, s: s * this.rand(0.92, 1.08), fold: 1, yaw: pr.yaw, orR: o.orbit.r * this.rand(0.6, 1.2), orY: o.orbit.y + this.rand(-3, 6), ow: (rng() < 0.5 ? -1 : 1) * this.rand(0.12, 0.22) * 22 / Math.max(10, o.orbit.r), oa: rng() * TAU, hy: rng() * 9 });
      pr.occ = a; list.push(a);
    }
    return list;
  }
  flyers(spId, brain, n, o) {
    const rng = this.rng, [span, beak, neck, s] = BIRD_SHAPE[spId], O = o.orbit;
    for (let i = 0; i < n; i++) {
      const oa = rng() * TAU, r = O.r * this.rand(0.55, 1.15), y = O.y + this.rand(-(O.spread ?? 4), O.spread ?? 4);
      const dir = rng() < 0.5 ? -1 : 1, F = FLIGHT[spId];
      this.add('bird', spId, brain, O.x + Math.sin(oa) * r, y, O.z + Math.cos(oa) * r, { P: o, F, span, beak, neck, s: s * this.rand(0.92, 1.08), st: 'fly', always: true,
        orR: r, orY: y, oa, ow: dir * F.speed / r * this.rand(0.8, 1.1), yaw: oa + dir * Math.PI / 2, v: F.speed, hy: rng() * 9, tm: rng() * (o.every ?? 10), flyNeck: o.flyNeck, flyHp: o.flyHp });
    }
  }
}

/** Heights of the island's merged props (lighthouse, bones) straight below each point. Instead of raycasting the whole
 *  merged mesh per point (a 10+ ms hitch each), the triangles under the points' bounding box are gathered a slice at a
 *  time, then each point is tested against that short list. pts: [{ x, z, y0 (start height), min (lowest hit), yaw }]. */
function* harvestPropsTop(res, pts, pace) {
  const mesh = res && res.group && res.group.getObjectByName('isle-props'); if (!mesh || !pts.length) return [];
  mesh.updateWorldMatrix(true, false);
  const e = mesh.matrixWorld.elements, P = mesh.geometry.attributes.position.array, ix = mesh.geometry.index ? mesh.geometry.index.array : null;
  const nt = ix ? ix.length / 3 : P.length / 9;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const W = (v, o) => { const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]; o[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; o[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; o[2] = e[2] * x + e[6] * y + e[10] * z + e[14]; };
  const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], tris = [];
  for (let t = 0; t < nt; t++) {
    if ((t & 1023) === 0 && pace && pace.due()) { yield 'prop-tris'; pace.resume(); }
    W(ix ? ix[t * 3] : t * 3, A); W(ix ? ix[t * 3 + 1] : t * 3 + 1, B); W(ix ? ix[t * 3 + 2] : t * 3 + 2, C);
    if (Math.max(A[0], B[0], C[0]) < x0 || Math.min(A[0], B[0], C[0]) > x1 || Math.max(A[2], B[2], C[2]) < z0 || Math.min(A[2], B[2], C[2]) > z1) continue;
    tris.push(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2]);
  }
  const out = [];
  for (const p of pts) {
    if (pace && pace.due()) { yield 'prop-hits'; pace.resume(); }
    let best = -Infinity; const lo = p.min ?? -5;
    for (let k = 0; k < tris.length; k += 9) {   // vertical ray: barycentric test in the xz plane
      const ax = tris[k], az = tris[k + 2], bx = tris[k + 3], bz = tris[k + 5], cx = tris[k + 6], cz = tris[k + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
      const u = ((bz - cz) * (p.x - cx) + (cx - bx) * (p.z - cz)) / d, v = ((cz - az) * (p.x - cx) + (ax - cx) * (p.z - cz)) / d, w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      const y = u * tris[k + 1] + v * tris[k + 4] + w * tris[k + 7];
      if (y > best && y <= p.y0 && y > lo) best = y;
    }
    if (best > lo) out.push({ x: p.x, y: best, z: p.z, yaw: p.yaw, top: best });
  }
  return out;
}

// ---- the worked land's perches: wall tops, gate posts, roof ridges and scarecrows, taken from what is really built there
/** Birds that would sit on them (the island's own birds only: nothing is added). */
export const FARM_PERCHERS = new Set(['zenaida', 'caracara', 'ani', 'laughing', 'noddy', 'kiskadee', 'wcpigeon', 'gull', 'skua']);
const PERCH_MAX = 140;   // most wall and rail tops kept for an island
/** Generator: [{ x, y, z, yaw, occ, on }] in a fixed order, y the top of the thing itself. */
export function* farmPerches(farm, res, g, pace) {
  const out = [], tops = [], group = res && res.group; if (!farm || !group) return out;
  group.traverse((o) => {
    const m = o.isInstancedMesh && /^isle-(field-wall|field-wallc|scarecrow)(-far)?$/.exec(o.name); if (!m) return;   // (near and far sets together hold every section, wherever the player is; the rails do not, they are not drawn far off)
    const h = m[1] === 'scarecrow' ? 1.42 : 1.07, A = o.instanceMatrix.array;
    for (let k = 0, n = o.userData.all ?? o.count; k < n; k++) { const q = k * 16, y = A[q + 13] + h * hyp(A[q + 4], A[q + 5], A[q + 6]); if (m[1] === 'scarecrow') for (const s of [-0.45, 0.45]) out.push({ x: A[q + 12] + A[q] * s, y: y + s * 0.03, z: A[q + 14] + A[q + 2] * s, yaw: Math.atan2(A[q + 8], A[q + 10]), occ: null, on: 'scarecrow' }); else tops.push({ x: A[q + 12], y, z: A[q + 14], yaw: Math.atan2(A[q], A[q + 2]), occ: null, on: 'wall' }); }
  });
  tops.sort((a, b) => a.x - b.x || a.z - b.z); for (let i = 0, st = Math.max(1, tops.length / PERCH_MAX); i < tops.length; i += st) out.push(tops[Math.floor(i)]);
  yield 'farm-walls';
  // gate posts: the hinge post of every gate that was built (the first plot to list a shared side builds it)
  const built = new Set();
  for (const f of farm.plan.fields || []) for (let e = 0; e < f.pts.length; e++) {
    const a = f.pts[e], b = f.pts[(e + 1) % f.pts.length]; if (!(Array.isArray(f.edge) ? f.edge[e] : f.edge)) continue;
    const id = [a, b].map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).sort().join('|'); if (built.has(id)) continue; built.add(id);
    const L = hyp(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    for (const t of f.gates || []) if (t.e === e && t.kind !== 'gap' && t.kind !== 'stile') { const s = t.t * L - (t.w || 3) / 2 + 0.14, x = a[0] + ux * s, z = a[1] + uz * s; out.push({ x, y: g(x, z) + 1.42, z, yaw: Math.atan2(uz, -ux), occ: null, on: 'post' }); }
  }
  // roofs, a fifth of a building's length at a time: along the ridge (the island's merged mesh near the middle line), or for a roof of one pitch its high edge
  const mesh = group.getObjectByName('isle-land') || group.getObjectByName('isle-props'), hi = new Map(); if (!mesh) return out;
  mesh.updateWorldMatrix(true, false); const M = mesh.matrixWorld.elements, P = mesh.geometry.attributes.position, V = P.array, B = farm.B, st = P.itemSize;
  for (let i = 0; i < P.count; i++) {
    if ((i & 2047) === 0 && pace && pace.due()) { yield 'farm-roofs'; pace.resume(); }
    const x = V[i * st] + M[12], z = V[i * st + 2] + M[14], c = farm.at(x, z); if (!c || !c.b.length) continue;
    for (let j = 0; j < c.b.length; j++) {
      const k = c.b[j], b = farm.blds[k / 6]; if (!ROOFED.has(b.kind)) continue; const dx = x - B[k], dz = z - B[k + 1], lx = dx * B[k + 2] - dz * B[k + 3], lz = dx * B[k + 3] + dz * B[k + 2]; if (Math.abs(lx) > B[k + 4] || Math.abs(lz) > B[k + 5] + 0.3) continue;
      const id = k * 8 + Math.min(4, Math.floor((lx / B[k + 4] + 1) * 2.5)), y = V[i * st + 1] + M[13]; let h = hi.get(id); if (!h) hi.set(id, h = { mid: -1e9, top: -1e9, lz: 0 });
      if (Math.abs(lz) < 0.28 && y > h.mid) h.mid = y; if (Math.abs(lz) > B[k + 5] && y > h.top) { h.top = y; h.lz = lz; }   // (0.28: inside the crossed sticks that hold a thatch down)
    }
  }
  for (const id of [...hi.keys()].sort((a, b) => a - b)) {
    const h = hi.get(id), k = Math.floor(id / 8), one = h.top > h.mid, lx = ((id % 8) - 2) * 0.38 * B[k + 4], lz = one ? (B[k + 5] + 0.08) * Math.sign(h.lz) : 0, y = one ? h.top : h.mid;
    out.push({ x: B[k] + lx * B[k + 2] + lz * B[k + 3], y, z: B[k + 1] - lx * B[k + 3] + lz * B[k + 2], yaw: Math.atan2(B[k + 3], B[k + 2]), occ: null, on: 'ridge' });
  }
  return out;
}
const ROOFED = new Set(['byre', 'shed', 'shelter', 'thatch']);
/** Give an island's own perching birds the farm's perches near where they live, and start every second one of them on one. Counts do not change. */
export function perchOnFarm(perches, groups, seed) { const g = perchOnFarmSteps(perches, groups, seed); for (;;) { const r = g.next(); if (r.done) return r.value; } }
/** The same a slice at a time (pace: buildColony's). */
function* perchOnFarmSteps(perches, groups, seed, pace = null) {
  const rng = mulberry(seed), done = new Map(), n = { lists: 0, moved: 0 }; if (!perches.length) return n;
  for (const col of groups) for (const a of (col && col.agents) || []) {
    const id = a.B ? a.B.id : a.spId, P = a.P, F = a.G, list = P && P.perches ? P.perches : F && F.perches, O = P && P.orbit ? P.orbit : F && F.orbit; if (!FARM_PERCHERS.has(id) || !Array.isArray(list) || !list.length || (P && P.style === 'nest')) continue;
    let own = done.get(list);
    if (!own) {
      const w = P && P.water, r = O ? Math.max(90, O.r + 60) : 0, L2 = O ? list : w || [], at = new Float64Array(L2.length * 2); own = []; L2.forEach((q, i) => { at[i * 2] = q.x; at[i * 2 + 1] = q.z; });   // near where they circle or sit now; a fisher's within reach of water
      for (let i = 0; i < perches.length; i++) { const p = perches[i]; if ((O && hyp(p.x - O.x, p.z - O.z) < r) || !spaced(at, at.length, p.x, p.z, O ? 2500 : 196)) own.push(p); if (pace && (i & 31) === 31 && pace.due()) { yield 'perch-near'; pace.resume(); } }
      if (pace && pace.due()) { yield 'perch-near'; pace.resume(); } own = yield* pickSpreadSteps(rng, own, Math.max(12, list.length), 1.2, null, pace); done.set(list, own); own.k = 0; if (own.length) { n.lists++; for (const p of own) list.push(p); }
    }
    if (!own.length || !a.perch || a.st !== 'idle' || !(own.k++ & 1)) continue;
    const free = own.filter((p) => !p.occ); if (!free.length) continue; const p = free[(rng() * free.length) | 0];
    if (a.perch.occ === a) a.perch.occ = null; a.perch = p; p.occ = a; a.x = a.hx = a.tx = p.x; a.y = a.ty = p.y; a.z = a.hz = a.tz = p.z; a.yaw = p.yaw; n.moved++;
    if (pace && pace.due()) { yield 'perch'; pace.resume(); }
  }
  return n;
}

// Per island: who lives where. Each recipe is a generator (it may yield between species).
const RECIPES = {
  *home(C, S, ctx) {
    const { world, rng } = C, g = world.groundAt;
    // gulls on the dock posts
    const D = world.dock, perches = [];
    if (D) {
      const x0 = D.x, y = D.y ?? 1.15;
      for (let z = D.zroot - 1; z > D.zend + 0.2; z -= 3.4) for (const sx of [-1.1, 1.1]) perches.push({ x: x0 + sx + (z < D.zend + 3.6 ? Math.max(0, sx) * 1.6 : 0), y: y + 0.44, z, yaw: sx > 0 ? Math.PI / 2 : -Math.PI / 2 });
      perches.push({ x: x0 + 2.35, y: y + 0.9, z: D.zend - 0.1, yaw: Math.PI }, { x: x0 - 1.1, y: y + 0.9, z: D.zend - 0.1, yaw: Math.PI });
      if (!C.noBirds) C.perchers('gull', perches, 5, { orbit: { x: x0, z: D.zend - 10, r: 22, y: 12, dy: 3 }, shy: 5, restless: 1 / 150, call: 'gull', callEvery: 45, gap: 3 });
    }
    yield 'L1151';
    // geckos on the hut walls
    const hb = (world.boxes || []).find((b) => b.hut && b.hw > 1.9);
    if (hb && !landHas('gecko', 'home')) {   // (landlife.js has the Key's geckos, by the lamp posts)
      const ry = hb.rot, cx = Math.cos(ry), sx = Math.sin(ry), L = (lx, lz) => [hb.x + lx * cx + lz * sx, hb.z - lx * sx + lz * cx];
      const fl = Math.max(g(hb.x, hb.z), g(hb.x + 2, hb.z), g(hb.x - 2, hb.z), g(hb.x, hb.z + 2), g(hb.x, hb.z - 2)) + 1.5;
      const walls = [];
      for (const sg of [-1, 1]) { const [ox, oz] = L(sg * 1.84, -1.45); walls.push({ ox, oy: fl + 0.15, oz, ux: sx, uz: cx, nx: sg * cx, nz: -sg * sx, w: 2.9, h: 2.0 }); }
      { const [ox, oz] = L(-1.7, -1.64); walls.push({ ox, oy: fl + 0.15, oz, ux: cx, uz: -sx, nx: -sx, nz: -cx, w: 3.4, h: 2.0 }); }
      walls.forEach((W, i) => C.add('lizard', i === 1 ? 'geckoTan' : 'gecko', gecko, W.ox, W.oy, W.oz, { W, u: W.w * (0.3 + 0.4 * rng()), v: 0.5 + rng() * 1.2, th: rng() * TAU, basis: new Float32Array(6), s: 0.13, P: { shy: 2.6 }, oa: rng() * 9, tm: rng() * 3, stride: 0.03 }));
    }
    // ghost crabs on the beach (most come out at dusk), hermit crabs by the tide pools
    C.crawlers('crab', ['ghost'], pickSpread(rng, S.beach.concat(S.wet), 16, 3, (p) => C.clear(p.x, p.z, 0.5)), { scale: [0.085, 0.12], speed: 1.3, shy: 4, hide: 'hole', noct: 0.6, range: 9, stride: 0.9 });
    yield 'L-ghost';
    const pools = (ctx.anchors?.tidePools || []).map((p) => ({ x: p.x, z: p.z }));
    const hpts = pickSpread(rng, S.wet.concat(S.beach), 9, 2.5).concat(pools.flatMap((p) => nearList(S.wet.concat(S.rock), p.x, p.z, 4, 1)));
    C.crawlers('hermit', ['whelk', 'turban', 'pink'], hpts, { scale: [0.05, 0.075], speed: 0.07, shy: 1.8, hide: 'shell', loco: 'fwd', range: 3, stride: 0.5, legAmp: 0.6, idle: 8 });
    yield 'L1167';
    const veg = S.veg.length ? S.veg : S.grass.map((p) => ({ x: p.x, z: p.z, y: p.h, top: p.h + 0.3 }));
    C.butterflies(veg, 9);
    C.fireflies(veg.concat(S.grass.map((p) => ({ x: p.x, z: p.z }))), 64);
  },
  *atoll(C, S, ctx) {
    const { I, rng, world } = C, g = world.groundAt, A = ctx.anchors || {};
    const lag = A.lagoon || { x: I.x, z: I.z, r: I.r * 0.5 };
    const palmPts = S.palms.map((p) => { const a = rng() * TAU; return { x: p.x + Math.sin(a) * 1.1, z: p.z + Math.cos(a) * 1.1, dx: 0, dz: 1 }; }).filter((p) => g(p.x, p.z) > 0.5 && !(C.farm && C.farm.hit(p.x, p.z, 0.35)));
    C.crawlers('crab', ['coconut'], pickSpread(rng, palmPts.length ? palmPts : S.beach, 7, 12, (p) => C.clear(p.x, p.z, 0.6)), { scale: [0.28, 0.4], speed: 0.22, shy: 2.6, hide: 'threat', noct: 0.5, loco: 'fwd', range: 6, bothClaws: true, stride: 0.7, legAmp: 0.4, idle: 10 });
    if (!landHas('hermitcrab', I.id)) C.crawlers('hermit', ['whelk', 'turban', 'pink'], pickSpread(rng, S.wet.concat(S.beach), 14, 4), { scale: [0.05, 0.08], speed: 0.07, shy: 1.8, hide: 'shell', loco: 'fwd', range: 3, legAmp: 0.6, idle: 8 });
    yield 'L1178';
    if (!C.noBirds) C.flyers('frigate', wheeler, 5, { orbit: { x: I.x, z: I.z, r: 120, y: 70, spread: 15, dy: 4 } });
    if (!C.noBirds) C.flyers('tern', diver, 8, { orbit: { x: lag.x, z: lag.z, r: (lag.r || 200) * 0.6, y: 11, spread: 3, dy: 2 }, hover: true, every: 9, call: 'tern', shy: 6 });
    // sea turtles basking in the lagoon shallows
    const sh = pickSpread(rng, S.shallow.concat(S.wet).filter((p) => p.h > -0.34 && p.h < 0.0 && hyp(p.x - lag.x, p.z - lag.z) < (lag.r || 200) * 1.05), 5, 12);
    for (const p of sh) {
      const deep = seaward(g, p.x, p.z, -p.dx, -p.dz, -2.4, 90) || seaward(g, p.x, p.z, p.dx, p.dz, -2.4, 90) || seaward(g, p.x, p.z, (lag.x - p.x), (lag.z - p.z), -2.4, 120); if (!deep) continue;
      const beach = landward(g, p.x, p.z);   // the nearest patch of dry sand, where it can haul out for a rest
      C.add('turtle', rng() < 0.7 ? 'green' : 'hawksbill', turtle, p.x, g(p.x, p.z), p.z, { s: C.rand(0.85, 1.15), yaw: rng() * TAU, P: { shy: 6, deep, beach }, oa: rng() * 9, tm: 8 + rng() * 40 });
    }
    yield 'L1187';
    C.butterflies(S.veg.length ? S.veg : S.beach, 5);
    C.fireflies(S.veg.concat(S.palms), 28);
  },
  *volcano(C, S, ctx) {
    const { I, rng, world } = C, g = world.groundAt, A = ctx.anchors || {};
    // marine iguanas in heaps on the black rock by the sea (unless landlife.js has its iguanas here: the shore spots still set the
    // birds' cove below)
    const rockTops = S.rocks.filter((r) => g(r.x, r.z) < 3 && hyp(r.x - I.x, r.z - I.z) > 40).map((r) => ({ x: r.x, z: r.z, top: r.top, h: g(r.x, r.z), dx: 0, dz: 0 }));
    const shoreRock = S.rock.filter((p) => p.h > 0.25 && p.h < 3.5).concat(S.wet);
    const centres = pickSpread(rng, shoreRock, 6, 25);
    let n = 0;
    for (const c of landHas('iguana', I.id) ? [] : centres) {
      const sea = seaward(g, c.x, c.z, c.dx, c.dz, -0.8, 40);
      const local = nearList(rockTops, c.x, c.z, 6, 4).concat(nearList(shoreRock, c.x, c.z, 4, 8));
      for (const p of pickSpread(rng, local, 4, 0.9)) {
        const onTop = p.top != null, swimmer = !onTop && !!sea && rng() < 0.35;   // the ones up on a boulder stay up there
        const swim = sea ? { x: sea.x + c.dx * 6, z: sea.z + c.dz * 6, r: 5 + rng() * 4 } : null;
        const y = p.top ?? g(p.x, p.z), yaw = Math.atan2(-c.dx, -c.dz) + (rng() - 0.5) * 2.2;
        C.add('lizard', rng() < 0.3 ? 'iguanaRed' : 'iguana', iguana, p.x, y, p.z, { s: C.rand(0.85, 1.25), yaw, hyaw: yaw, perchY: p.top ?? null, P: { shy: 3.2, spots: onTop ? [] : local.filter((q) => q.top == null), water: sea, swim, swimmer, stay: onTop }, oa: rng() * 9, tm: rng() * 12, stride: 0.25, legAmp: 0.6, hx0: p.x, hz0: p.z, sideS: rng() < 0.5 ? -1 : 1 });
        n++;
      }
    }
    yield 'L1209';
    // Sally Lightfoot crabs on the wet black rock
    C.crawlers('crab', ['sally'], pickSpread(rng, S.wet.concat(S.rock.filter((p) => p.h < 1.6)), 20, 4), { scale: [0.07, 0.1], speed: 0.9, shy: 2.6, hide: 'water', range: 5, stride: 0.8 });
    yield 'L1212';
    // birds over the cone keep out of the steam
    const crater = (ctx.landmarks || []).find((l) => /crater/i.test(l.name)), vent = A.vent;
    const peak = crater ? crater.y : 150;
    C.rep.push({ x: I.x + 8, z: I.z - 6, r: 34, top: peak + 70 });
    if (vent) C.rep.push({ x: vent.x, z: vent.z, r: 7, top: vent.y + 22 });
    if (!C.noBirds) C.flyers('frigate', wheeler, 3, { orbit: { x: I.x, z: I.z, r: 110, y: peak + 25, spread: 12, dy: 5 } });
    const cove = centres[0] || { x: I.x + I.r * 0.7, z: I.z };
    const bo = seaward(g, cove.x, cove.z, cove.dx || 1, cove.dz || 0, -6, 120) || cove;
    if (!C.noBirds) C.flyers('booby', diver, 6, { orbit: { x: bo.x, z: bo.z, r: 45, y: 16, spread: 4, dy: 3 }, every: 7, shy: 8 });
    C.butterflies(S.veg.length ? S.veg : S.grass, 6);
    C.fireflies(S.veg.length ? S.veg : S.grass, 24);
    void n;
  },
  *mangrove(C, S, ctx) {
    const { rng, world } = C, g = world.groundAt;
    const shallows = S.shallow.concat(S.wet).filter((p) => p.h > -0.28 && p.h < 0.05);   // ankle to knee deep: the body stays well clear of the water
    const roosts = S.mangroves.map((m) => ({ x: m.x + (rng() - 0.5) * m.r * 0.6, y: m.top - 0.35, z: m.z + (rng() - 0.5) * m.r * 0.6 }));
    if (!C.noBirds) for (const p of pickSpread(rng, shallows, 4, 30)) C.add('wader', 'heron', wader, p.x, g(p.x, p.z), p.z, { s: C.rand(0.95, 1.1), yaw: rng() * TAU, fold: 1, P: { spots: shallows, shy: 16, speed: 0.22, call: 'heron' }, F: FLIGHT.heron, st: 'freeze', tm: rng() * 4, flyNeck: 0.5, flyHp: -0.3, span: 1, stride: 0.45, legAmp: 0.5 });
    if (!C.noBirds) for (const p of pickSpread(rng, shallows, 9, 12)) C.add('wader', 'egret', wader, p.x, g(p.x, p.z), p.z, { s: C.rand(0.72, 0.85), yaw: rng() * TAU, fold: 1, P: { spots: shallows, shy: 11, speed: 0.3, roosts }, F: FLIGHT.egret, st: 'freeze', tm: rng() * 4, flyNeck: 0.55, flyHp: -0.3, roostH: C.rand(18.2, 19.2), wakeH: C.rand(5.9, 6.6), roostI: (rng() * 999) | 0, stride: 0.45, legAmp: 0.5 });
    yield 'L1232';
    // fiddler crabs waving on the mud, mudskippers hopping at the edge
    const mud = S.wet.concat(S.beach.filter((p) => p.h < 0.9));
    const fc = pickSpread(rng, mud, 6, 18);
    for (const c of fc) C.crawlers('crab', ['fiddler'], pickSpread(rng, nearList(mud, c.x, c.z, 5, 40), 6, 0.6), { scale: [0.045, 0.065], speed: 0.45, shy: 3, hide: 'hole', range: 1.5, stride: 0.6, idle: 6 });
    C.crawlers('mudskipper', ['mudskipper'], pickSpread(rng, S.wet, 16, 3), { scale: [0.12, 0.16], speed: 0.5, shy: 2.4, hide: 'water', loco: 'hop', range: 2.5, stride: 0.5, legAmp: 0, idle: 4 });
    yield 'L1238';
    // fireflies blinking together in the mangroves at night
    C.fireflies(S.mangroves.length ? S.mangroves : S.beach, 90, true);
  },
  *cliffs(C, S, ctx) {
    const { I, rng, world } = C, g = world.groundAt, A = ctx.anchors || {};
    // the gannet colony: dense on the cliff tops near the drop, more on ledges, wheeling and diving
    const tops = C.noBirds ? [] : pickSpread(rng, S.edge, 3, 60);
    for (const c of tops) {
      const spots = nearList(S.edge.concat(S.grass), c.x, c.z, 9, 80).filter((p) => p.h > 8).map((p) => ({ x: p.x, y: g(p.x, p.z), z: p.z, yaw: Math.atan2(c.dx, c.dz) + (rng() - 0.5) * 1.2 }));
      const sea = { x: c.x + c.dx * 45, z: c.z + c.dz * 45 };
      C.perchers('gannet', spots, 13, { orbit: { x: sea.x, z: sea.z, r: 35, y: c.h + 8, dy: 6 }, shy: 7, restless: 1 / 70, style: 'sky', call: 'gannet', callEvery: 9, gap: 1.0 });
      C.flyers('gannet', wheeler, 4, { orbit: { x: sea.x, z: sea.z, r: 40, y: c.h + 4, spread: 10, dy: 5 }, call: 'gannet', callEvery: 25 });
    }
    const ledges = S.cliff.filter((p) => p.h > 10).map((p) => ({ x: p.x + p.dx * 0.25, y: p.h, z: p.z + p.dz * 0.25, yaw: Math.atan2(p.dx, p.dz) }));
    if (ledges.length && !C.noBirds) { const c = ledges[0]; C.perchers('gannet', ledges, 10, { orbit: { x: c.x + Math.sin(c.yaw) * 40, z: c.z + Math.cos(c.yaw) * 40, r: 30, y: c.y, dy: 6 }, shy: 7, restless: 1 / 60, style: 'sky', call: 'gannet', callEvery: 12, gap: 2 }); }
    yield 'L1254';
    const hb = A.harbour || { x: I.x, z: I.z + I.r * 0.6, r: 90 };
    if (!C.noBirds) C.flyers('gannet', diver, 5, { orbit: { x: hb.x, z: hb.z, r: (hb.r || 90) * 0.8, y: 18, spread: 5, dy: 3 }, every: 8, shy: 8 });
    // goats on the grassy uplands and a hawk over them
    const up = S.grass.filter((p) => p.h > 14 && p.sl < 0.45);
    const fold = C.farm ? C.goatPlots() : [];
    if (fold.length) {   // the farm's goats: most of the herd on the walk with the trough, two on the next field
      fold.forEach((q, j) => { C.goats(q, j ? 2 : fold.length > 1 ? 4 : 6, !j); });
      const c = C.herds[0]; if (!C.noBirds) C.flyers('hawk', wheeler, 1, { orbit: { x: c.x, z: c.z, r: 55, y: g(c.x, c.z) + 45, spread: 5, dy: 4 }, mode: 'hover', call: 'hawk', callEvery: 40 });
    } else for (const c of pickSpread(rng, up, 1, 50)) {
      const H = { x: c.x, z: c.z, x0: c.x, z0: c.z, spots: nearList(up, c.x, c.z, 60, 60), t: 30 };
      C.herds.push(H);
      for (let i = 0; i < 6; i++) {
        const x = c.x + (rng() - 0.5) * 10, z = c.z + (rng() - 0.5) * 10; if (g(x, z) < 3) continue;
        C.add('goat', ['white', 'brown', 'pied'][(rng() * 3) | 0], goat, x, g(x, z), z, { s: C.rand(0.85, 1.1) * (i === 5 ? 0.6 : 1), yaw: rng() * TAU, H, P: { shy: 9 }, tm: rng() * 5, stride: 0.55, legAmp: 0.5, sideS: rng() < 0.5 ? -1 : 1 });
      }
      if (!C.noBirds) C.flyers('hawk', wheeler, 1, { orbit: { x: c.x, z: c.z, r: 55, y: c.h + 45, spread: 5, dy: 4 }, mode: 'hover', call: 'hawk', callEvery: 40 });
    }
    yield 'L1268';
    C.butterflies(S.veg.length ? S.veg : up, 6);
  },
  *cays(C, S, ctx) {
    const { I, rng, world } = C, g = world.groundAt, A = ctx.anchors || {};
    const L = A.lighthouse;
    if (L && !C.noBirds) {
      const cand = [];
      for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + 0.2; cand.push({ x: L.x + Math.sin(a) * 1.85, z: L.z + Math.cos(a) * 1.85, y0: L.y + 30, min: L.y + 8, yaw: a }); }
      const cx = L.x + 8.5, cz = L.z + 2;
      for (let k = 0; k < 5; k++) cand.push({ x: cx - 2.5 + k * 1.2, z: cz - 2.5, y0: L.y + 8, min: L.y + 0.4, yaw: Math.PI });
      for (let k = 0; k < 3; k++) cand.push({ x: cx - 3, z: cz - 1.6 + k * 1.4, y0: L.y + 8, min: L.y + 0.4, yaw: -Math.PI / 2 });
      const perches = yield* harvestPropsTop(ctx.res, cand, ctx.pace); yield 'L-perches';
      if (perches.length) C.perchers('pelican', perches, 6, { orbit: { x: L.x, z: L.z, r: 40, y: L.y + 20, dy: 3 }, shy: 8, restless: 1 / 120, gap: 1.2 });
    }
    const bar = A.bar;
    const edge = bar ? { x: bar.x + Math.sin(bar.rot ?? 0) * (bar.halfWidth + 25), z: bar.z + Math.cos(bar.rot ?? 0) * (bar.halfWidth + 25) } : { x: I.x, z: I.z + I.r * 0.6 };
    if (!C.noBirds) C.flyers('pelican', diver, 3, { orbit: { x: edge.x, z: edge.z, r: 70, y: 9, spread: 2, dy: 2 }, every: 12, float: true, shy: 7 });
    yield 'L1286';
    if (!landHas('hermitcrab', I.id)) C.crawlers('hermit', ['whelk', 'turban', 'pink'], pickSpread(rng, S.wet.concat(S.beach), 16, 5), { scale: [0.05, 0.08], speed: 0.07, shy: 1.8, hide: 'shell', loco: 'fwd', range: 3, legAmp: 0.6, idle: 8 });
    C.crawlers('crab', ['ghost'], pickSpread(rng, S.beach, 8, 8), { scale: [0.085, 0.12], speed: 1.3, shy: 4, hide: 'hole', noct: 0.5, range: 9, stride: 0.9 });
    yield 'L1289';
    // shorebirds running at the waterline
    if (!C.noBirds) for (const c of pickSpread(rng, S.wet, 3, 60)) {
      const F2 = { x: c.x, z: c.z, spots: S.wet, t: 20, gen: 0, alarm: 0 };
      C.flocks.push(F2);
      for (let i = 0; i < 9; i++) {
        const sp = i < 6 ? 'sandpiper' : 'plover', x = c.x + (rng() - 0.5) * 5, z = c.z + (rng() - 0.5) * 5;
        C.add('wader', sp, shorebird, x, g(x, z), z, { s: sp === 'plover' ? 0.24 : 0.22, neck: 0.35, beak: sp === 'plover' ? 0.45 : 0.9, fold: 1, F2, F: FLIGHT[sp], P: { shy: 7, speed: 1.9, call: i === 0 ? 'peep' : null }, st: 'probe', tm: rng(), yaw: rng() * TAU, stride: 0.12, legAmp: 0.8, flk: 0, oa: rng() * 9 });
      }
    }
  },
  *kelprock(C, S, ctx) {
    const { I, rng, world } = C, g = world.groundAt, A = ctx.anchors || {};
    let spots = (A.seals || []).map((p) => ({ x: p.x, y: p.y, z: p.z }));
    if (!spots.length) spots = pickSpread(rng, S.rock.concat(S.wet).filter((p) => p.h > 0.3 && p.h < 2.6 && p.sl < 0.45), 10, 4).map((p) => ({ x: p.x, y: p.h, z: p.z }));
    for (const sp of spots) {
      const gx = g(sp.x + 1.2, sp.z) - g(sp.x - 1.2, sp.z), gz = g(sp.x, sp.z + 1.2) - g(sp.x, sp.z - 1.2), gl = Math.hypot(gx, gz) || 1;
      let dx = -gx / gl, dz = -gz / gl; if (gl < 1e-4) { dx = sp.x - I.x; dz = sp.z - I.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
      const water = seaward(g, sp.x, sp.z, dx, dz, -0.9, 40) || seaward(g, sp.x, sp.z, (sp.x - I.x), (sp.z - I.z), -0.9, 60); if (!water) continue;
      const swim = { x: water.x + dx * 9, z: water.z + dz * 9, r: 5 + rng() * 5 }, yaw = Math.atan2(-dx, -dz) + (rng() - 0.5) * 2;
      C.add('seal', ['grey', 'grey', 'dark', 'pale'][(rng() * 4) | 0], seal, sp.x, g(sp.x, sp.z), sp.z, { s: C.rand(0.85, 1.15), yaw, hyaw: yaw, hy: g(sp.x, sp.z), P: { shy: 12, water, swim }, oa: rng() * 9, tm: rng() * 20, bark: 0, ato: 4 + rng() * 25, sideS: rng() < 0.5 ? -1 : 1, stride: 0.5, legAmp: 0 });
    }
    // (no extra seals in the water: encounters.js has the sea lions that swim and play with divers here)
    yield 'L1317';
    // cormorants drying their wings on the high rocks
    const high = S.rocks.filter((r) => r.top > 1.2).map((r) => ({ x: r.x, y: r.top, z: r.z })).concat(S.rock.concat(S.grass).filter((p) => p.h > 2 && p.h < 9 && p.sl < 0.6).map((p) => ({ x: p.x, y: p.h, z: p.z, yaw: Math.atan2(p.dx, p.dz) })));
    if (!C.noBirds) C.perchers('cormorant', high, 8, { orbit: { x: I.x, z: I.z, r: I.r * 0.9, y: 5, dy: 1.5 }, shy: 9, restless: 1 / 100, style: 'dry', gap: 2.5 });
    // B's static seals (islands/kelprock.js) are replaced one for one, at the same spots, by these live ones while the
    // colony is here, so there is only ever one set of seals on the rock
    for (const nm of ['isle-seals', 'isle-seal-heads']) { const o = ctx.res?.group?.getObjectByName(nm); if (o) { C.hidden.push(o); o.visible = false; } }
  },
  *whalebone(C, S, ctx) {
    const { I, rng, world } = C, g = world.groundAt, A = ctx.anchors || {};
    const wd = CLIMATE.prevailingDir, wx = Math.sin(wd), wz = Math.cos(wd);
    // albatross soaring the windward side
    if (!C.noBirds) C.flyers('albatross', wheeler, 4, { orbit: { x: I.x + wx * I.r * 1.2, z: I.z + wz * I.r * 1.2, r: 160, y: 9, spread: 3, dy: 7 }, mode: 'soar' });
    // skuas on the moor near the skeleton
    const sk = A.skeleton || { x: I.x, z: I.z, heading: 0 };
    const moor = S.grass.filter((p) => { const d = hyp(p.x - sk.x, p.z - sk.z); return d < 90 && d > 18 && p.sl < 0.4 && C.clear(p.x, p.z, 0.6); }).map((p) => ({ x: p.x, y: p.h, z: p.z }));   // near the skeleton, not under its bones
    if (!C.noBirds) C.perchers('skua', moor, 3, { orbit: { x: sk.x, z: sk.z, r: 40, y: 12, dy: 4 }, shy: 10, restless: 1 / 50, call: 'skua', callEvery: 30, gap: 8 });
    yield 'L1333';
    // crabs on the bones (raycast onto the skeleton), dropping to the sand and running when you come near
    const fu = [Math.sin(sk.heading || 0), Math.cos(sk.heading || 0)], fw = [fu[1], -fu[0]], cand = [];
    for (let i = 0; i < 26; i++) { const u = -12 + rng() * 22, w = (rng() - 0.5) * 6; cand.push({ x: sk.x + fu[0] * u + fw[0] * w, z: sk.z + fu[1] * u + fw[1] * w, y0: (sk.y ?? 2) + 12, min: g(sk.x + fu[0] * u + fw[0] * w, sk.z + fu[1] * u + fw[1] * w) + 0.35 }); }
    const bones = yield* harvestPropsTop(ctx.res, cand, ctx.pace); yield 'L-bones';
    const sand = S.beach.concat(S.wet);
    const bonePts = pickSpread(rng, bones, 10, 1.2).map((p) => { const h = nearList(sand, p.x, p.z, 8, 4)[0]; return { ...p, hole: h ? { x: h.x, z: h.z } : null, dx: 0, dz: 0 }; });
    C.crawlers('crab', ['shore', 'red'], bonePts, { scale: [0.08, 0.12], speed: 0.8, shy: 3, hide: 'hole', walk: false, extraSpots: [], range: 0, stride: 0.8, idle: 30 });
    for (const a of C.agents) if (a.brain === crawler && a.perchY != null) a.P.spots = [{ x: a.hx, z: a.hz }];
    C.crawlers('crab', ['shore', 'red'], pickSpread(rng, S.wet, 12, 5), { scale: [0.07, 0.11], speed: 0.8, shy: 2.8, hide: 'water', range: 5, stride: 0.8 });
    yield 'L1343';
    C.fireflies(S.veg, 0);
  },
};

// ---------------------------------------------------------------------------------------------
// 6. Sound: short procedural calls (WebAudio), quiet, from where the animal is; nothing until a user gesture.
// ---------------------------------------------------------------------------------------------
function createSound() {
  let ctx = null, master = null, mLp = null, noise = null, failed = false;
  const S = { volume: 0.35, ready: false, last: {}, active: 0, muffle: 1 };
  function start() {
    if (ctx || failed) return;
    try {
      ctx = audio.ctx; if (!ctx) { failed = true; return; }   // the shared context (audio.js), made on the first click or key
      master = ctx.createGain(); master.gain.value = S.volume;
      mLp = ctx.createBiquadFilter(); mLp.type = 'lowpass'; mLp.frequency.value = 16000; mLp.Q.value = 0.5;   // opens and closes with the surface: calls heard from under water are dull
      master.connect(mLp); mLp.connect(audio.out);
      const len = ctx.sampleRate, d = new Float32Array(len); let s = 12345;
      for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
      noise = ctx.createBuffer(1, len, ctx.sampleRate); noise.copyToChannel(d, 0);
      S.ready = true;
    } catch (e) { failed = true; ctx = null; }
  }
  audio.onReady(start);
  // voice(t0, { type, f: [[time, freq], ...], dur, filt: [type, freq, q], gain, noise, am: [rate, depth], vib: [rate, cents] })
  function voice(out, t0, o) {
    t0 += Math.random() * 0.03; const J = S.jit || 1;   // sound only: each cry starts a hair late and each call is pitched a little differently (S.jit, set per call), so a colony never repeats one call
    const g = ctx.createGain(), dur = o.dur; const att = Math.max(0.012, Math.min(0.05, dur * 0.28));   // a soft start: no click, and a call begins with a breath rather than a snap
    g.gain.value = 0; g.gain.setValueAtTime(0, t0); g.gain.setTargetAtTime(o.gain, t0, att * 0.45); g.gain.setTargetAtTime(0, t0 + dur * 0.55, dur * 0.25);
    let src;
    if (o.noise) { src = ctx.createBufferSource(); src.buffer = noise; src.playbackRate.value = o.noise; }
    else { src = ctx.createOscillator(); src.type = o.type || 'sine'; for (const [t, f] of o.f) { if (t === 0) src.frequency.setValueAtTime(f * J, t0); else src.frequency.exponentialRampToValueAtTime(f * J, t0 + t); } }
    let node = src;
    if (o.vib && src.detune) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = o.vib[0]; lg.gain.value = o.vib[1]; l.connect(lg); lg.connect(src.detune); l.start(t0); l.stop(t0 + dur + 0.3); }
    if (o.filt) { const f = ctx.createBiquadFilter(); f.type = o.filt[0]; f.frequency.value = o.filt[1]; f.Q.value = o.filt[2]; node.connect(f); node = f; }
    if (o.am) { const ag = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); ag.gain.value = 1 - o.am[1]; l.frequency.value = o.am[0]; lg.gain.value = o.am[1]; l.connect(lg); lg.connect(ag.gain); node.connect(ag); node = ag; l.start(t0); l.stop(t0 + dur + 0.3); }
    if (!o.noise && (o.type === 'sawtooth' || o.type === 'square')) {   // a raw saw or square is buzzy: take the top off (about three times the highest pitch it sings)
      let top = 0; for (const [, f] of o.f) top = Math.max(top, f);
      const sm = ctx.createBiquadFilter(); sm.type = 'lowpass'; sm.frequency.value = Math.min(5200, Math.max(900, top * 3)); sm.Q.value = 0.5; node.connect(sm); node = sm;
    }
    node.connect(g); g.connect(out); src.start(t0); src.stop(t0 + dur + 0.4);
  }
  const CALLS = {
    gull: (o, t) => { const n = 2 + ((Math.random() * 3) | 0); for (let i = 0; i < n; i++) voice(o, t + i * 0.32, { type: 'sawtooth', f: [[0, 1300], [0.06, 2100], [0.28, 900]], dur: 0.3, filt: ['bandpass', 1700, 2.5], gain: 0.22 }); },
    tern: (o, t) => voice(o, t, { type: 'square', f: [[0, 2600], [0.25, 1700]], dur: 0.28, filt: ['bandpass', 2400, 3], gain: 0.12 }),
    gannet: (o, t) => { voice(o, t, { type: 'sawtooth', f: [[0, 330], [0.3, 260]], dur: 0.34, filt: ['bandpass', 900, 1.6], am: [38, 0.6], gain: 0.3 }); voice(o, t, { noise: 1, dur: 0.3, filt: ['bandpass', 1300, 2], am: [38, 0.7], gain: 0.2 }); },
    seal: (o, t) => { const n = 1 + ((Math.random() * 3) | 0); for (let i = 0; i < n; i++) { voice(o, t + i * 0.34, { type: 'sawtooth', f: [[0, 250], [0.16, 170]], dur: 0.2, filt: ['bandpass', 560, 1.4], gain: 0.4 }); voice(o, t + i * 0.34, { noise: 0.5, dur: 0.16, filt: ['lowpass', 900, 0.7], gain: 0.2 }); } },
    goat: (o, t) => voice(o, t, { type: 'sawtooth', f: [[0, 430], [0.5, 390]], dur: 0.6, filt: ['bandpass', 1100, 3], vib: [7, 60], gain: 0.25 }),
    hawk: (o, t) => voice(o, t, { type: 'sine', f: [[0, 2900], [0.15, 3100], [0.9, 2100]], dur: 0.95, vib: [9, 40], gain: 0.16 }),
    skua: (o, t) => { for (let i = 0; i < 3; i++) voice(o, t + i * 0.13, { type: 'square', f: [[0, 1150], [0.08, 950]], dur: 0.09, filt: ['bandpass', 1200, 2], gain: 0.13 }); },
    heron: (o, t) => { voice(o, t, { type: 'sawtooth', f: [[0, 190], [0.35, 130]], dur: 0.42, filt: ['bandpass', 700, 1.2], am: [55, 0.5], gain: 0.35 }); voice(o, t, { noise: 0.7, dur: 0.38, filt: ['bandpass', 800, 1.5], gain: 0.18 }); },
    peep: (o, t) => { for (let i = 0; i < 2; i++) voice(o, t + i * 0.11, { type: 'sine', f: [[0, 3900], [0.06, 4300]], dur: 0.07, gain: 0.08 }); },
    cricket: (o, t) => voice(o, t, { type: 'sine', f: [[0, 4500 + Math.random() * 600]], dur: 0.5, am: [28 + Math.random() * 8, 1], gain: 0.05 }),
    frog: (o, t) => { for (let i = 0; i < 2; i++) voice(o, t + i * 0.18, { type: 'square', f: [[0, 340], [0.12, 260]], dur: 0.13, filt: ['bandpass', 600, 4], am: [60, 0.8], gain: 0.12 }); },
  };
  const _v = new THREE.Vector3(), _r = new THREE.Vector3();
  S.call = (kind, x, y, z, camera, maxD = 90) => {
    if (!S.ready || !ctx || ctx.state !== 'running' || !CALLS[kind]) return;
    const now = ctx.currentTime; if ((S.last[kind] ?? -9) > now - 0.35) return; if (S.active > 8) return;
    const d = camera.position.distanceTo(_v.set(x, y, z)); if (d > maxD) return;
    const vol = (1 - d / maxD) ** 2 * S.muffle; if (vol < 0.02) return;
    S.last[kind] = now; S.active++; setTimeout(() => { S.active--; }, 1500);
    _r.set(1, 0, 0).applyQuaternion(camera.quaternion); _v.sub(camera.position).normalize();
    const out = ctx.createGain(); out.gain.value = vol;
    let node = out;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(_v.dot(_r), -1, 1) * 0.8; out.connect(p); node = p; }
    node.connect(master); S.jit = 1 + (Math.random() - 0.5) * 0.07; CALLS[kind](out, now + 0.02);
    setTimeout(() => { try { node.disconnect(); out.disconnect(); } catch (e) { /* already gone */ } }, 3000);
  };
  /** birds.js adds its species' calls: define(kind, (out, t) => { S.voice(out, t, {...}) }). */
  S.define = (kind, fn) => { CALLS[kind] = fn; }; S.voice = (out, t0, o) => voice(out, t0, o);
  S.update = (underwater) => { if (!S.ready) return; S.muffle = underwater ? 0.15 : 1; master.gain.setTargetAtTime(S.volume, ctx.currentTime, 0.3); mLp.frequency.setTargetAtTime(underwater ? 600 : 16000, ctx.currentTime, 0.15); };
  S.dispose = () => { try { master && master.disconnect(); } catch (e) { /* gone already */ } };   // (the context is shared: it stays open)
  return S;
}

// ---------------------------------------------------------------------------------------------
// 7. createIslandLife
// ---------------------------------------------------------------------------------------------
const LOAD_AT = 650, DROP_AT = 900, SIM_R = 260;
export function createIslandLife({ scene, world, camera, state = null, ocean = null, weather = null }) {
  const root = new THREE.Group(); root.name = 'island-life'; scene.add(root);
  const kits = {};
  const kitFor = (name) => {
    if (!kits[name]) { const P = PLANS[name](); const k = new Kit(name, P.body, P.species, { ...P.opts, cap: KIT_CAPS[name], drawR: KIT_DRAW[name] }); kits[name] = k; root.add(k.mesh); }
    return kits[name];
  };
  for (const name in PLANS) kitFor(name);   // all body plans up front (a few ms each), so streaming an island in stays smooth
  const flies = createFireflies(220); root.add(flies.obj);
  const splashes = createSplashes(); root.add(splashes.mesh);
  const sound = createSound();
  let canvas = null;
  const colonies = new Map();
  let job = null;
  let birdHook = null;   // birds.js (setBirds): it places every island's birds; the legacy bird lines in RECIPES are skipped
  const frustum = new THREE.Frustum(), _m = new THREE.Matrix4(), _s = new THREE.Sphere();
  const lastP = { x: 0, z: 0, ok: false }, waitSince = {};
  const stats = { colonies: [], agents: 0, drawn: 0, tris: 0, drawCalls: 0, lastBuildMs: 0, maxStepMs: 0, perKit: {}, slow: [] };
  const recOf = (id) => (world.islands || []).find((r) => r.id === id);
  const entryOf = (id) => world._islands?.list?.find((e) => e.I.id === id);
  const resOf = (I) => (I.kind === 'home' ? world._islands?.homeRes : entryOf(I.id)?.res) || null;

  const E = {
    px: 0, py: 0, pz: 0, mode: 'walk', boat: false, fearK: 1, night: 0, hour: 12, rain: 0, t: 0, rep: null,
    g: (x, z) => world.groundAt(x, z),
    sea: (x, z) => (ocean && ocean.heightAt ? ocean.heightAt(x, z, E.t) : 0),
    splash: (x, y, z, s) => { if (hyp(x - E.px, z - E.pz) >= 160) return; if (SEA) SEA.plunge(x, z, 0.04 + 0.16 * Math.min(s, 1.2), 1.2 + 5 * Math.min(s, 1.2)); else splashes.add(x, y, z, s); },   // (animalwater.js: drops and torn foam in the light of the hour)
    call: (kind, x, y, z) => sound.call(kind, x, y, z, camera),
  };

  // a chunk ends after 2.5 ms, or sooner when this frame's slice of the build ledger is used up (lod.js)
  const newPace = () => ({ t: performance.now(), due() { return performance.now() - this.t > 2.5 || frameBudget.over(); }, resume() { this.t = performance.now(); } });
  function* buildColony(I, res, pace) {
    const t0 = performance.now(), rng = mulberry(I.seed * 1013 + 7);
    const S = yield* survey(I, world, res, rng, pace); yield 'survey-done';
    const C = new Colony(I, world, kitFor, rng); C.hadRes = !!res; C.setRocks(S.rocksAll); C.farm = yield* farmSteps(world, I, pace);
    for (const k of ['wet', 'beach', 'shallow', 'rock', 'grass']) {   // drop points inside boulders, a slice at a time
      const src = S[k], out = [];
      const F = k === 'shallow' ? null : C.farm;   // on worked land nobody starts, stands or feeds inside a wall, a building or a tilled plot (birds.js reads these lists too)
      for (let i = 0; i < src.length; i++) { const p = src[i]; if ((p.top != null || !C.inRock(p.x, p.z, 0.2)) && !(F && F.hit(p.x, p.z, 0.35))) out.push(p); if ((i & 15) === 0 && pace.due()) { yield 'free-' + k; pace.resume(); } }
      S[k] = out;
    }
    if (C.farm) { yield 'free-edge'; pace.resume(); S.edge = S.edge.filter((p) => !C.farm.hit(p.x, p.z, 0.35)); }
    const rec = recOf(I.id);
    const recipe = RECIPES[I.kind], rctx = { pace, res, anchors: res?.anchors || {}, landmarks: rec?.landmarks || res?.landmarks || [] };
    C.noBirds = !!birdHook;
    if (recipe) yield* recipe(C, S, rctx);
    if (birdHook) { try { C.birds = yield* birdHook.island(I, S, { ...rctx, C, world }); } catch (e) { console.warn(`Birds for ${I.id} failed (${e.message})`); C.birds = null; } }
    if (C.farm && res) { const L = yield* farmPerches(C.farm, res, world.groundAt, pace); C.farmBirds = yield* perchOnFarmSteps(L, [C, C.birds], I.seed * 331 + 5, pace); }
    C.ready = true; C.buildMs = performance.now() - t0; C.survey = Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v.length]));
    return C;
  }
  function stepJob() {
    if (!job) return;
    const ms = frameBudget.take('island-life', 3, { d: Math.max(0, hyp(E.px - job.I.x, E.pz - job.I.z) - job.I.r) });   // lod.js: the frame's one build ledger (none: wait a frame)
    if (!ms) { frameBudget.spend('island-life', 0); return; }
    const t0 = performance.now();
    try {
      for (;;) {
        job.pace.resume();
        const c0 = performance.now(), r = job.gen.next(), cm = performance.now() - c0;
        if (cm > 6) stats.slow.push(job.I.id + ':' + (r.value && typeof r.value === 'string' ? r.value : job.lab || '?') + ':' + cm.toFixed(1));
        if (!r.done && typeof r.value === 'string') job.lab = r.value;
        if (r.done) { colonies.set(job.I.id, r.value); stats.lastBuildMs = r.value.buildMs; job = null; break; }
        if (performance.now() - t0 > ms) break;
      }
    } catch (e) { console.warn(`Island life for ${job.I.id} failed (${e.message})`); colonies.set(job.I.id, Object.assign(new Colony(job.I, world, kitFor, Math.random), { ready: true, failed: true })); job = null; }
    stats.maxStepMs = Math.max(stats.maxStepMs, performance.now() - t0);
    frameBudget.spend('island-life');
  }
  function drop(id) {
    const C = colonies.get(id); if (!C) return;
    for (const o of C.hidden) o.visible = true;
    for (const a of C.agents) if (a.perch) a.perch.occ = null;
    if (C.birds && birdHook) birdHook.drop(C.birds);
    colonies.delete(id);
  }
  // When B's detail for an island arrives after the colony was placed without it, place it again with the props.
  const offLoad = world.onIslandLoad ? world.onIslandLoad((rec) => { const C = colonies.get(rec.id); if (C && !C.hadRes && rec.kind !== 'home') drop(rec.id); }) : null;

  function stream(fx, fz) {
    for (const I of ISLANDS) {
      const de = hyp(fx - I.x, fz - I.z) - I.r;
      if (colonies.has(I.id)) { if (de > DROP_AT) drop(I.id); continue; }
      if (job && job.I.id === I.id) { if (de > DROP_AT) job = null; continue; }
      if (job || de > LOAD_AT) continue;
      // wait (up to 25 s) for B's island detail when a builder for it exists and is on its way
      const en = entryOf(I.id), building = I.kind !== 'home' && en && en.mod && (en.state === 'loading' || en.state === 'far');
      if (building) { waitSince[I.id] ??= E.t; if (E.t - waitSince[I.id] < 25) continue; }
      delete waitSince[I.id];
      const pace = newPace(); job = { I, pace, gen: buildColony(I, resOf(I), pace) };
    }
  }

  function update(dt, t, focus, mode = 'walk') {
    dt = Math.min(Math.max(dt, 0), 0.1); E.t = t;
    const fx = focus ? focus.x : 0, fz = focus ? focus.z : 0, fy = focus ? focus.y ?? 0 : 0;
    const spd = lastP.ok && dt > 0 ? hyp(fx - lastP.x, fz - lastP.z) / dt : 0; lastP.x = fx; lastP.z = fz; lastP.ok = true;
    E.px = fx; E.py = fy; E.pz = fz; E.mode = mode; E.boat = mode === 'helm' || mode === 'crew';
    E.fearK = mode === 'dive' ? (fy < -0.8 ? 0.15 : 0.7) : mode === 'swim' ? 0.75 : 1;
    if (!E.boat && mode === 'walk' && spd > 4.2 && spd < 30) E.fearK *= 1.4;
    E.night = SHARED.night.value; E.hour = state && state.hour ? state.hour() : 12; E.rain = weather?.state?.rain ?? 0;
    stream(fx, fz); stepJob();
    camera.updateMatrixWorld(); _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(_m);
    const cp = camera.position;
    for (const k in kits) kits[k].begin();
    flies.begin();
    let agents = 0;
    for (const C of colonies.values()) {
      if (!C.ready) continue;
      E.rep = C.rep;
      for (const H of C.herds) herdTick(H, dt, E);
      for (const F of C.flocks) flockTick(F, dt);
      const A = C.agents; agents += A.length;
      for (let i = 0; i < A.length; i++) {
        const a = A[i], dx = a.x - fx, dz = a.z - fz;
        a.dp = Math.sqrt(dx * dx + dz * dz); a.d3 = Math.sqrt(a.dp * a.dp + (a.y - fy) * (a.y - fy));
        if (a.d3 < SIM_R || a.always) a.brain(a, dt, E);
        if (!a.vis) continue;
        const cx = a.x - cp.x, cy = a.y - cp.y, cz = a.z - cp.z;
        if (cx * cx + cy * cy + cz * cz > a.kit.drawR * a.kit.drawR) continue;
        _s.center.set(a.x, a.y + 0.3 * a.s, a.z); _s.radius = a.kit.radius * a.s * (1 + a.span * 0.5) + 0.3;
        if (!frustum.intersectsSphere(_s)) continue;
        a.kit.push(a);
      }
      if (E.night > 0.3 && C.flies.length) {
        for (const f of C.flies) {
          if (Math.abs(f.x - fx) > 70 || Math.abs(f.z - fz) > 70) continue;
          flies.push(f.x + Math.sin(t * 0.23 + f.k) * 0.9 + Math.sin(t * 0.71 + f.k * 2) * 0.3, f.y + Math.sin(t * 0.4 + f.k * 3) * 0.35, f.z + Math.cos(t * 0.19 + f.k) * 0.9, f.ph, f.sp);
        }
      }
      if (E.night > 0.6 && R() < dt * 1.2 && C.ready) {                       // the night chorus: crickets, frogs in the mangroves
        const kind = C.I.kind === 'mangrove' ? (R() < 0.5 ? 'frog' : 'cricket') : C.I.kind === 'kelprock' || C.I.kind === 'cays' ? null : 'cricket';
        if (kind && hyp(fx - C.I.x, fz - C.I.z) < C.I.r + 60 && fy > -0.5) { const a = R() * TAU, r = 6 + R() * 20; E.call(kind, fx + Math.sin(a) * r, fy, fz + Math.cos(a) * r); }
      }
    }
    let tris = 0, draws = 0;
    for (const k in kits) { const K = kits[k]; K.end(); stats.perKit[k] = K.n; tris += K.n * K.tris; if (K.n) draws++; }
    if (canvas) flies.mat.uniforms.uScale.value = 600 * Math.max(0.5, canvas.height / 720);
    flies.end(); if (flies.n) draws++;
    splashes.update(dt); if (splashes.mesh.count) { draws++; tris += splashes.mesh.count * 20; }
    sound.update(camera.position.y < TIDE.y - 0.2);
    stats.agents = agents; stats.tris = Math.round(tris); stats.drawCalls = draws; stats.colonies = [...colonies.keys()];
    stats.drawn = Object.values(stats.perKit).reduce((s, v) => s + v, 0); stats.fireflies = flies.n; stats.loading = job ? job.I.id : null;
  }

  return {
    update, stats, group: root, sound,
    /** Compile every body plan's shader now (call once while a menu or the title is up) so the first island seen doesn't hitch. */
    prewarm(renderer) {
      canvas = renderer.domElement;   // firefly points are sized in pixels: scale them with the drawing buffer
      const was = []; for (const k in kits) { const m = kits[k].mesh; was.push([m, m.visible, m.count]); m.visible = true; m.count = 1; }
      try { renderer.compile(root, camera); } catch (e) { console.warn(`Island life prewarm failed (${e.message})`); }
      for (const [m, v, c] of was) { m.visible = v; m.count = c; }
    },
    /** Re-run the survey for every island near the player (after a teleport in tests, for example). */
    reset() { for (const id of [...colonies.keys()]) drop(id); job = null; },
    /** birds.js takes over every bird: hook = { island(I, S, ctx) generator -> colony, drop(colony) }. Islands are placed again. */
    setBirds(hook) { for (const id of [...colonies.keys()]) drop(id); job = null; birdHook = hook || null; },
    dispose() {
      for (const id of [...colonies.keys()]) drop(id);
      for (const k in kits) kits[k].dispose();
      flies.dispose(); splashes.dispose(); sound.dispose(); offLoad?.(); root.removeFromParent();
    },
    _colonies: colonies, _kits: kits, _E: E,
  };
}

// Shared with birds.js (it builds its own bird kits from these and places birds through setBirds).
export { Body, M, segM, quad, sph, cyl, cone, mulberry, harvestPropsTop, seaward, pickSpread, nearList, writeTRS, writeBasis, PAL_SLOTS };
