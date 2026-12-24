// Tidewright critters (Phase 4, agent N): small sea creatures with personality and secrets, placed by habitat near
// the player (none of these is catchable), plus every bottom species in the data (species/*.js) whose behaviour
// sealife.js does not spawn (crawl, sessile, drift, hover, den, burrow), placed from its own data; those flagged
// catch.hand can be picked up with E while diving.
//
//   createCritters({ scene, world, camera, state?, player?, memory?, catchLog? }) -> critters
//     catchLog: catch.js log (add(entry) -> 'bag' | 'hold' | null); without it hand catches go to state.addCatch
//     critters.update(dt, t, playerPos, playerMode)   once per frame after the camera is placed
//     critters.spawner.add(kind, sites, tag)          extra fixed sites for other modules (kelp forest: O). kind is one
//                                                     of KINDS below; sites [{ x, z, y? }]; tag names the batch
//     critters.spawner.remove(tag)                    drop a batch again
//     critters.borrow(friendId)                       a named follower's body for guides.js to steer, or null
//     critters.systems, critters.stats, critters.sites(), critters.dispose()
//   CRITTER_SPECIES   encyclopedia entries (data only, in the species data format of the Phase 4 contract)
//
// What lives here (each one does something worth watching within a minute):
//   hermit crabs   a group on the sand; a bigger empty shell rolls in and the crabs line up by size and swap shells
//                  down the line (a vacancy chain). Close or fast divers make them pull into their shells.
//   octopus        camouflaged on rock or sand (colour, mottle and skin bumps match the bottom). Startled, it flashes,
//                  inks and jets away; it settles and fades back in. It collects shiny things for its den.
//   seahorses      tails wrapped round seagrass blades, swaying with them; they turn away and slide down when watched.
//                  Pairs dance at dawn.
//   morays         heads out of holes in rocks, mouths pumping water; come too close in front and they lunge.
//   buried rays    only eyes showing in a sand mound; they burst out in a sand cloud, glide off and bury again.
//   cleaner        a coral head where cleaner shrimp and wrasse service big fish that wait their turn in a queue.
//   stations       Hover still beside it and you join the queue and get your fingers cleaned.
//   followers      a curious grouper or batfish that tags along with the diver and gives up when left behind.
//                  Named ones (memory from guides.js) have a home and grow more trusting each day you visit.
//
// Placement: the sea is cut into 36 m cells around the focus; each cell is classified once (seeded, so a place is the
// same every visit) from the seabed depth, slope and the atlas zone, giving a few candidate sites. Each kind has a
// fixed pool and the nearest candidates get its slots. Rendering: one InstancedMesh per body plan (about 16 draw calls
// when everything is in view), instances compacted every frame (only visible, in-frustum animals are drawn), vertex
// animation in the shaders, nothing allocated per frame once a site is active.
// Conventions: y up, sea level 0, metres. Model space faces +z. Headings: forward = (sin a, 0, cos a).
import { SEA as TIDE } from './sealevel.js';   // the tide: TIDE.y, the level of the sea now
import * as THREE from 'three';
import { SHARED, makeToonMaterial } from './shared.js';
import { rockLook } from './coral-look.js';
import { SPECIES, ALL_SPECIES, buildSpeciesMesh, weightOf, livesHere, regionSpeciesKey, speciesById } from './sealife.js';   // (livesHere: the region's species, Phase 13 leak fix)
import { zoneAt } from './region.js';   // Phase 11 (2.5): the current region's layout (region.js; the atlas itself at home)
import { frameBudget } from './lod.js';
import { resolveSpecies } from './fishrig.js';
import { turnRef } from './swimbend.js';   // bodies curve into turns
import CRITTER_DATA from './critters-species.js';
import { onShift, shiftArray } from './origin.js';   // Phase 11: the moving origin (places here are local metres)
import { morayGeometry, MORAY_KINDS, MORAY_GLSL, MORAY_JAW_Z, addMorayColours, setMorayColours } from './moray-look.js';   // the moray's body and species colours

// ---------------------------------------------------------------------------------------------
// 1. Helpers
// ---------------------------------------------------------------------------------------------
const TAU = Math.PI * 2;
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapA = (a) => a - TAU * Math.round(a / TAU);
const lerpK = (rate, dt) => 1 - Math.exp(-rate * dt);
const turnTo = (a, target, maxStep) => a + clamp(wrapA(target - a), -maxStep, maxStep);
const cellSeed = (i, j, salt) => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(salt, 83492791)) >>> 0;

/** TRS straight into a matrix array. Euler order YXZ: rx tilts the nose (negative = nose up), roll about the nose. */
function writeTRS(a, o, x, y, z, yaw, rx, roll, sx, sy = sx, sz = sx) {
  const A = Math.cos(rx), B = Math.sin(rx), C0 = Math.cos(yaw), D = Math.sin(yaw), E = Math.cos(roll), F = Math.sin(roll);
  const ce = C0 * E, cf = C0 * F, de = D * E, df = D * F;
  a[o] = (ce + df * B) * sx; a[o + 1] = A * F * sx; a[o + 2] = (cf * B - de) * sx; a[o + 3] = 0;
  a[o + 4] = (de * B - cf) * sy; a[o + 5] = A * E * sy; a[o + 6] = (df + ce * B) * sy; a[o + 7] = 0;
  a[o + 8] = A * D * sz; a[o + 9] = -B * sz; a[o + 10] = A * C0 * sz; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}

const ZERO4 = [0, 0, 0, 0], _gv = new THREE.Vector3(), _gc = new THREE.Color();
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _sv = new THREE.Vector3(), _pv = new THREE.Vector3();
function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_pv.set(x, y, z), _q, _sv.set(sx, sy, sz));
}
const C = (h) => new THREE.Color(h);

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
  build(radius = 1) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aP', new THREE.Float32BufferAttribute(this.ap, 4));
    g.setIndex(this.idx); g.computeVertexNormals();
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius);
    return g;
  }
}

/** Toon material with the shared underwater tint plus custom vertex/fragment snippets (uTime in both). */
function critMat(key, o = {}) {
  const m = makeToonMaterial({
    vertexColors: true, side: o.side ?? THREE.FrontSide, key: 'critter-' + key,
    onShader: (sh) => {
      if (o.uniforms) Object.assign(sh.uniforms, o.uniforms);
      sh.uniforms.uTime = SHARED.time;
      let vs = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime;\nattribute vec4 aP;\nattribute vec4 aA;\n${o.vdecl ?? ''}`);
      if (o.normal) vs = vs.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.normal}`);
      if (o.vert) vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vert}`);
      if (o.color) vs = vs.replace('#include <color_vertex>', `#include <color_vertex>\n${o.color}`);
      sh.vertexShader = vs;
      if (o.frag) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${o.fdecl ?? ''}`)   // the toon fragment shader already has uTime
        .replace('#include <color_fragment>', `#include <color_fragment>\n${o.frag}`);
      o.look?.(sh);
    },
  });
  if (o.transparent) { m.transparent = true; m.depthWrite = false; }
  return m;
}

/**
 * An instanced body plan with a compacting writer: begin(), then put(...) for each visible animal, then end().
 * Only what was put this frame is drawn (mesh.count), so a pool's hidden slots cost nothing.
 * aA: one free per-instance vec4 for the vertex shader (gait, gape, hide ...).
 */
class Body {
  constructor(parent, geo, mat, cap, name, { colors = false, anim = true, fixed = false } = {}) {
    this.cap = cap;
    if (anim) { this.anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.anim.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aA', this.anim); }
    else if (!geo.getAttribute('aA')) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); geo.setAttribute('aA', a); }
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (colors) { for (let i = 0; i < cap; i++) this.mesh.setColorAt(i, _gc.setRGB(1, 1, 1)); this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); }
    this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true;
    this.mesh.name = 'critter-' + name; this.mesh.count = 0;
    // fixed: rocks, dens, grass, sand covers, puffs and animals held to one spot (a moray in its hole, a seahorse on its blade):
    // avoid.js must not steer these (it lifted den rocks metres off the floor and pulled morays out of their holes)
    if (fixed) this.mesh.userData.noAvoid = true;
    this.n = 0; parent.add(this.mesh);
  }
  begin() { this.n = 0; }
  /** Returns the slot written (or -1 when full). */
  put(x, y, z, yaw, rx, roll, sx, sy = sx, sz = sx) {
    if (this.n >= this.cap) return -1;
    const i = this.n++; writeTRS(this.mesh.instanceMatrix.array, i * 16, x, y, z, yaw, rx, roll, sx, sy, sz);
    return i;
  }
  a(i, x, y, z, w) { if (i < 0 || !this.anim) return; const A = this.anim.array, o = i * 4; A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = w; }
  col(i, c) { if (i >= 0 && this.mesh.instanceColor) { const A = this.mesh.instanceColor.array; A[i * 3] = c.r; A[i * 3 + 1] = c.g; A[i * 3 + 2] = c.b; } }
  end() {
    const m = this.mesh; m.count = this.n; m.visible = this.n > 0;
    if (this.n) { m.instanceMatrix.needsUpdate = true; if (this.anim) this.anim.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
}

/** A sealife.js species mesh used as a compacting body (aSwim = phase, amplitude per instance). */
class FishBody {
  constructor(parent, sp, cap, name) {
    this.cap = cap; this.n = 0;
    let mesh = null;
    try { mesh = buildSpeciesMesh(sp, cap); } catch (e) { console.warn(`critters: no mesh for ${sp && sp.id} (${e.message})`); }
    if (!mesh) {   // a plain stand-in so nothing breaks if the species builder changes
      const g = new THREE.SphereGeometry(0.5, 8, 6); g.scale(0.35, 0.6, 1); const n = g.attributes.position.count;
      g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(0.6), 3));
      mesh = new THREE.InstancedMesh(g, makeToonMaterial({ vertexColors: true, key: 'critter-standin' }), cap);
      mesh.scale.setScalar(sp?.length ?? 1);
    }
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = false; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0; mesh.name = 'critter-' + name;
    this.swim = mesh.geometry.getAttribute('aSwim') || null;
    this.bend = mesh.geometry.getAttribute('aBend') || null;   // turn bend per slot (swimbend.js)
    this.ref = turnRef(sp?.length ?? 1);
    this.mesh = mesh; this.len = sp?.length ?? 1; parent.add(mesh);
  }
  begin() { this.n = 0; }
  /** who: the animal's own object (any object that lives as long as the animal): its smoothed turn rate is kept on it
   *  (pyaw, bend, pt), so the bend survives slots being compacted and animals being culled for a while. */
  put(x, y, z, yaw, rx, roll, s, phase = 0, amp = 1, who = null) {
    if (this.n >= this.cap) return -1;
    const i = this.n++; writeTRS(this.mesh.instanceMatrix.array, i * 16, x, y, z, yaw, rx, roll, s);
    if (this.swim) { this.swim.array[i * 2] = phase; this.swim.array[i * 2 + 1] = amp; }
    if (this.bend) {
      let k = 0;
      if (who) {
        const dt = FishBody.dt, now = FishBody.now;
        if (who.pt === undefined || now - who.pt > 0.3) { who.pyaw = yaw; who.bend = 0; who.pt = now; }
        else if (now > who.pt && dt > 1e-4) {
          let d = yaw - who.pyaw; d -= 6.2831853 * Math.round(d / 6.2831853); who.pyaw = yaw; who.pt = now;
          who.bend += ((d / dt / this.ref < -1 ? -1 : d / dt / this.ref > 1 ? 1 : d / dt / this.ref) - who.bend) * Math.min(1, dt * 5);
        }
        k = who.bend;
      }
      this.bend.array[i] = k;
    }
    return i;
  }
  end() { const m = this.mesh; m.count = this.n; m.visible = this.n > 0; if (this.n) { m.instanceMatrix.needsUpdate = true; if (this.swim) this.swim.needsUpdate = true; if (this.bend) this.bend.needsUpdate = true; } }
}
FishBody.dt = 0; FishBody.now = 0;   // the frame step and a running clock, set by critters.update and guides.js

// ---------------------------------------------------------------------------------------------
// 2. Geometry (each in metres for a size-1 animal, facing +z)
// ---------------------------------------------------------------------------------------------
/** Hermit crab. aP = (leg flag, gait offset, side, claw flag). Origin at the shell aperture, on the sand. */
function hermitGeo() {
  const b = new GeoBuilder(), shell = C('#e2643c'), leg = C('#f08a5a'), band = C('#f4e3c8'), soft = C('#f2b5a0');
  b.add(new THREE.SphereGeometry(0.03, 7, 5), M(0, 0.03, 0.02, 0, 0, 0, 1.2, 0.8, 1.1), shell, ZERO4);                  // head shield
  b.add(new THREE.SphereGeometry(0.03, 7, 5), M(0, 0.03, -0.035, 0.6, 0, 0, 1.0, 0.8, 1.5), soft, ZERO4);             // soft abdomen (in the shell)
  for (const side of [1, -1]) {
    for (let k = 0; k < 2; k++) {   // two walking legs a side (hermit crabs hide the rest)
      const z0 = 0.035 - k * 0.022, gait = (k % 2) * Math.PI + (side > 0 ? 0 : Math.PI);
      b.add(new THREE.CylinderGeometry(0.006, 0.008, 0.06, 4), M(side * 0.04, 0.035, z0, 0, 0, side * -1.0), (v, c) => c.copy(v.y > 0.03 ? leg : band), [1, gait, side, 0]);
      b.add(new THREE.CylinderGeometry(0.003, 0.006, 0.065, 4), M(side * 0.08, 0.016, z0 + 0.004, 0, 0, side * 0.45), leg, [1, gait, side, 0]);
    }
    // claws: the left one big (it plugs the shell door), the right one small
    const big = side < 0 ? 1.55 : 1;
    b.add(new THREE.CylinderGeometry(0.008, 0.009, 0.045, 4), M(side * 0.025, 0.03, 0.06, 1.1, 0, side * -0.5), leg, [0, 0, side, 1]);
    b.add(new THREE.SphereGeometry(0.018, 6, 4), M(side * 0.03, 0.03, 0.085, 0, 0, 0, 0.8 * big, 0.7 * big, 1.25 * big), (v, c) => c.copy(v.z > 0.09 ? band : shell), [0, 0, side, 1]);
    // eye stalks and antennae
    b.add(new THREE.CylinderGeometry(0.003, 0.003, 0.03, 3), M(side * 0.009, 0.055, 0.045, 0.3, 0, side * -0.25), band, [0, 0, side, 2]);
    b.add(new THREE.SphereGeometry(0.0065, 4, 3), M(side * 0.013, 0.07, 0.05), C('#121212'), [0, 0, side, 2]);
    b.add(new THREE.CylinderGeometry(0.0012, 0.0012, 0.07, 3).translate(0, 0.035, 0), M(side * 0.005, 0.045, 0.055, 1.0, side * 0.4, 0), C('#ffd6a8'), [0, 0, side, 3]);
  }
  return b.build(0.25);
}
/** Spiral (turban) snail shell: aperture at the origin facing +z, spire up and back. Size 1 is about 0.16 m long. */
function shellGeo() {
  const b = new GeoBuilder(), w = C('#ffffff');
  for (let k = 0; k < 5; k++) {
    const r = 0.06 * Math.pow(0.7, k), z = -0.03 - 0.045 * (1 - Math.pow(0.7, k)) / 0.3 * 0.75, y = 0.04 + 0.03 * k * Math.pow(0.86, k);
    b.add(new THREE.SphereGeometry(r, 9, 6), M(Math.sin(k * 1.9) * r * 0.25, y, z, 0, k * 1.3, 0, 1, 0.92, 1.05),
      (v, c) => c.copy(w).multiplyScalar(0.78 + 0.22 * Math.abs(Math.sin(Math.atan2(v.x, v.z - z) * 3 + k))), ZERO4);
  }
  b.add(new THREE.TorusGeometry(0.034, 0.008, 4, 10), M(0, 0.036, 0.006, 0.25, 0, 0), C('#f6ebe0'), ZERO4);
  b.add(new THREE.CircleGeometry(0.03, 10), M(0, 0.036, 0.004, 0.25, 0, 0), C('#3a2418'), ZERO4);   // dark opening
  return b.build(0.3);
}
/** Octopus: body parts at real positions; arms built in the vertex shader from aArm = (arm, s, angle, radius). */
function octopusGeo() {
  const pos = [], col = [], arm = [], idx = [];
  const pushGeo = (geo, m, c, tag) => {
    const P = geo.attributes.position, base = pos.length / 3;
    for (let i = 0; i < P.count; i++) { _gv.fromBufferAttribute(P, i).applyMatrix4(m); pos.push(_gv.x, _gv.y, _gv.z); col.push(c.r, c.g, c.b); arm.push(-1, tag, c.r > 0.99 && c.g > 0.99 ? 1 : 0, 0); }
    for (let i = 0; i < geo.index.count; i++) idx.push(base + geo.index.getX(i));
  };
  const w = C('#ffffff');
  pushGeo(new THREE.SphereGeometry(1, 10, 8), M(0, 0.1, 0.02, 0, 0, 0, 0.09, 0.08, 0.09), w, 0);
  pushGeo(new THREE.SphereGeometry(1, 12, 9), M(0, 0.17, -0.12, -0.5, 0, 0, 0.1, 0.095, 0.16), w, 1);
  for (const s of [1, -1]) {
    pushGeo(new THREE.SphereGeometry(0.026, 6, 4), M(s * 0.066, 0.15, 0.07), C('#f6e7a0'), 0);
    pushGeo(new THREE.SphereGeometry(0.014, 4, 3), M(s * 0.087, 0.155, 0.078, 0, 0, 0, 0.6, 0.35, 1), C('#111111'), 0);
  }
  const SEG = 11, SIDES = 5;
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
  g.setAttribute('aP', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 4), 4));
  g.setIndex(idx); g.computeVertexNormals();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.1, 0), 1.2);
  return g;
}
/** Seahorse: tail tip at the origin (where it holds the blade), snout toward +z, about 0.16 m tall. aP.x = fin flag. */
function seahorseGeo() {
  const b = new GeoBuilder(), w = C('#ffffff'), pale = C('#f4ecd8');
  // spine: tail curl at the bottom, belly forward, neck bending to the head
  const pts = [[0.012, 0.0, -0.008], [-0.01, 0.012, -0.01], [-0.008, 0.03, 0.006], [0.0, 0.05, 0.012], [0.004, 0.075, 0.018], [0.004, 0.1, 0.014], [0.0, 0.122, 0.0], [0.0, 0.14, -0.008]];
  const rad = [0.004, 0.005, 0.007, 0.011, 0.016, 0.016, 0.012, 0.011];
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x * 0.2, y, z)));
  const tube = new THREE.TubeGeometry(curve, 14, 1, 6, false), P = tube.attributes.position;
  // TubeGeometry has a fixed radius: rescale every ring toward its centre by the profile
  for (let i = 0; i < P.count; i++) {
    const ring = Math.floor(i / 7), u = ring / 14, ctr = curve.getPointAt(Math.min(1, u));
    const k = u * (rad.length - 1), i0 = Math.floor(k), f = k - i0, r = rad[i0] * (1 - f) + rad[Math.min(rad.length - 1, i0 + 1)] * f;
    _gv.set(P.getX(i), P.getY(i), P.getZ(i)).sub(ctr).multiplyScalar(r).add(ctr);
    P.setXYZ(i, _gv.x, _gv.y, _gv.z);
  }
  b.add(tube, null, (v, c) => c.copy(w).multiplyScalar(0.8 + 0.2 * Math.sin(v.y * 260)), ZERO4);   // ridged rings
  b.add(new THREE.SphereGeometry(0.014, 7, 5), M(0, 0.145, 0.002, 0, 0, 0, 0.8, 1, 1.15), w, ZERO4);                 // head
  b.add(new THREE.CylinderGeometry(0.0045, 0.006, 0.034, 5), M(0, 0.142, 0.026, Math.PI / 2 + 0.25, 0, 0), w, ZERO4); // snout
  b.add(new THREE.ConeGeometry(0.006, 0.014, 5), M(0, 0.162, -0.004, -0.3, 0, 0), pale, ZERO4);                       // coronet
  for (const s of [1, -1]) b.add(new THREE.SphereGeometry(0.0042, 4, 3), M(s * 0.0105, 0.148, 0.008), C('#151515'), ZERO4);
  // dorsal fin on the back: a fan that flutters
  const fin = new THREE.PlaneGeometry(0.022, 0.02, 2, 1); fin.rotateY(Math.PI / 2);
  b.add(fin, M(0, 0.075, -0.012, 0.2, 0, 0), pale, (v) => [1, clamp((-v.z - 0.006) / 0.02, 0, 1), 0, 0]);
  return b.build(0.2);
}
/** A clump of seagrass blades (the seahorse's holdfast is blade 0, upright at the origin). aP.x = height (sway). */
function grassGeo() {
  const b = new GeoBuilder(), rng = mulberry(77);
  for (let k = 0; k < 7; k++) {
    const h = k === 0 ? 0.62 : 0.35 + rng() * 0.4, a = rng() * TAU, r = k === 0 ? 0 : 0.03 + rng() * 0.09;
    const g = new THREE.PlaneGeometry(0.022, h, 1, 3); g.translate(0, h / 2, 0);
    const lean = k === 0 ? 0 : (rng() - 0.5) * 0.4;
    b.add(g, M(Math.sin(a) * r, 0, Math.cos(a) * r, lean, rng() * TAU, (rng() - 0.5) * 0.3), (v, c) => c.set('#5f8f3a').lerp(_gc.set('#a8c060'), clamp(v.y / 0.6, 0, 1)), (v) => [v.y, 0, 0, 0]);
  }
  return b.build(0.8);
}
// ---- moray dens: a crevice between reef rocks, or a hole low in a broken piece of hull -------------------------------
// Den space: the origin is the crevice mouth ON the sea floor, +z points out of it. The parts reach down to DEN_SINK
// below the floor so the den sits in the sand (partly buried) wherever it stands. DEN_LUMPS lists each rock as
// [x, y, z, sx, sy, sz, onFloor] (an ellipsoid; the test measures every rock standing on the floor against it; the cap
// stone, onFloor 0, rests on the two rocks either side of the crevice).
export const DEN_MOUTH_Y = 0.13, DEN_SINK = 0.3;
export const DEN_LUMPS = [[-0.76, 0.17, -0.5, 0.56, 0.5, 0.68, 1], [0.78, 0.13, -0.45, 0.58, 0.46, 0.66, 1], [0.02, 0.6, -0.52, 0.72, 0.27, 0.6, 0], [0.0, 0.14, -1.12, 0.95, 0.46, 0.5, 1]];
const _rc = new THREE.Color(), RC = { base: C('#7d7668'), dark: C('#5f594f'), algae: C('#6c7650'), pink: C('#a9808a'), sponge: C('#c27a3a') };
/** Reef rock colour at a point: grey-brown, mottled, algae on the tops, coralline pink and a few sponge spots. */
function reefRockCol(v, c, up) {
  const n1 = Math.sin(v.x * 7.3 + v.z * 3.1) * Math.sin(v.y * 6.1 + v.x * 2.7), n2 = Math.sin(v.x * 17.1 - v.y * 11.3) * Math.sin(v.z * 15.7 + v.y * 9.1);
  c.copy(RC.base).lerp(RC.dark, clamp(0.35 - n1 * 0.5, 0, 0.7));
  c.lerp(RC.algae, clamp(up * 1.4 - 0.3 + n2 * 0.25, 0, 0.75));
  if (n1 > 0.45) c.lerp(RC.pink, clamp((n1 - 0.45) * 2.5, 0, 0.6));
  if (n2 > 0.94) c.lerp(RC.sponge, 0.55);   // a few small sponge spots
  return c;
}
function lumpInto(b, rng, [x, y, z, sx, sy, sz], detail, yaw) {
  const g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position;
  const bumps = Array.from({ length: 7 }, () => [rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1, 0.05 + rng() * 0.08]);
  for (let i = 0; i < P.count; i++) {
    _gv.set(P.getX(i), P.getY(i), P.getZ(i)); let k = 1;
    for (const [bx, by, bz, a] of bumps) k += a * Math.max(0, _gv.x * bx + _gv.y * by + _gv.z * bz) ** 3;
    if (_gv.y > 0.6) k *= 0.96;   // flatter tops, as worn rock
    P.setXYZ(i, _gv.x * k, _gv.y * k, _gv.z * k);
  }
  const m = M(x, y, z, 0, yaw, 0, sx, sy, sz);
  b.add(g, m, (v, c) => reefRockCol(v, c, (v.y - y) / sy), ZERO4);
}
/** One normal where corners meet, so that a stone is a round, worn form and not a cut one (the crack between two stones keeps its edge: they do not share corners). */
function roundNormals(g) {
  const P = g.attributes.position, N = g.attributes.normal, at = new Map(), ix = g.index.array, sum = [];
  const id = new Int32Array(P.count); for (let i = 0; i < P.count; i++) { const k = Math.round(P.getX(i) * 2048) + ',' + Math.round(P.getY(i) * 2048) + ',' + Math.round(P.getZ(i) * 2048); let q = at.get(k); if (q === undefined) { at.set(k, q = sum.length / 3); sum.push(0, 0, 0); } id[i] = q; }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < ix.length; i += 3) { a.fromBufferAttribute(P, ix[i]); b.fromBufferAttribute(P, ix[i + 1]).sub(a); c.fromBufferAttribute(P, ix[i + 2]).sub(a); b.cross(c); for (let k = 0; k < 3; k++) { const q = id[ix[i + k]] * 3; sum[q] += b.x; sum[q + 1] += b.y; sum[q + 2] += b.z; } }
  for (let i = 0; i < P.count; i++) { a.fromArray(sum, id[i] * 3); if (a.lengthSq() > 1e-12) { a.normalize(); N.setXYZ(i, a.x, a.y, a.z); } }
  return g;
}
/** A crevice between two reef rocks under a cap stone, with a back rock closing it: the moray's den. */
const DEN_POCKET = { at: [0, 0.1, -0.08], r: [0.29, 0.31, 0.42] }, DEN_LIP = new THREE.Color('#2a241c');
export function denRockGeo() {
  const b = new GeoBuilder(), rng = mulberry(913);
  DEN_LUMPS.forEach((L, i) => lumpInto(b, rng, L, i === 3 ? 1 : 2, (rng() - 0.5) * 0.6));
  // the dark inside of the crevice: a pocket, its walls run back into the stones on every side (flat sheets left gaps: seen aslant they were a black window with the sea behind it)
  const g = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
  b.add(g, new THREE.Matrix4().makeRotationX(-Math.PI / 2).premultiply(new THREE.Matrix4().makeScale(...DEN_POCKET.r)).setPosition(...DEN_POCKET.at), (v, c) => c.set('#0b0907').lerp(DEN_LIP, clamp((v.z + 0.22) * 2.6, 0, 0.8)), ZERO4);
  return roundNormals(b.build(1.8));
}
/** A broken piece of hull side lying in the sand, leaning back, with a hole low in it where two planks are stove in. */
const DEN_TIMBERS = { lean: 0.62, plank: 0.17, n: 6, half: 1.05 };
function denWreckGeo() {
  const b = new GeoBuilder(), rng = mulberry(457), T = DEN_TIMBERS;
  const wood = (v, c) => c.set('#5a4a38').multiplyScalar(0.8 + 0.25 * Math.sin(v.x * 23 + v.y * 3) * Math.sin(v.x * 5.3)).lerp(RC.algae, clamp((v.y - 0.3) * 0.8, 0, 0.45));
  const ca = Math.cos(T.lean), sa = Math.sin(T.lean);
  for (let k = 0; k < T.n; k++) {
    const s = -0.32 + k * T.plank, y = s * ca, z = -0.12 - s * sa;   // along the leaning wall
    const ragged = (rng() - 0.5) * 0.5 * (k / T.n);
    const pieces = k === 2 || k === 3 ? [[-T.half, -0.19 - rng() * 0.05], [0.19 + rng() * 0.05, T.half + ragged]] : [[-T.half + (k > 3 ? rng() * 0.3 : 0), T.half + ragged]];
    for (const [x0, x1] of pieces) b.add(new THREE.BoxGeometry(x1 - x0, T.plank * 0.92, 0.055), M((x0 + x1) / 2, y, z, -T.lean, 0, 0), wood, ZERO4);
  }
  for (const x of [-0.62, 0.66]) {   // frames (ribs) behind the planks, one broken off short
    const len = x < 0 ? 1.15 : 0.8;
    b.add(new THREE.BoxGeometry(0.12, len, 0.13), M(x, -0.3 + len / 2 * ca, -0.2 - len / 2 * sa, -T.lean, 0, 0), (v, c) => c.set('#4a3c2c').lerp(RC.algae, clamp(v.y * 0.5, 0, 0.4)), ZERO4);
  }
  // dark inside behind the hole, and the sand piled against the foot of the wall
  b.add(new THREE.PlaneGeometry(0.5, 0.5), M(0, 0.12, -0.5), C('#0a0806'), ZERO4);
  b.add(new THREE.PlaneGeometry(0.42, 0.42), M(0, 0.01, -0.25, -Math.PI / 2, 0, 0), C('#2a241c'), ZERO4);
  const sand = new THREE.SphereGeometry(1, 10, 4, 0, TAU, 0, Math.PI / 2);
  b.add(sand, M(0, -0.22, 0.05, 0, 0, 0, 1.25, 0.32, 0.4), (v, c) => c.set('#cdb68a').multiplyScalar(0.85 + 0.1 * Math.sin(v.x * 9)), ZERO4);
  for (let k = 0; k < 9; k++) b.add(new THREE.SphereGeometry(0.02, 4, 3), M((rng() - 0.5) * 1.6, 0.1 + rng() * 0.6, -0.12 - (0.1 + rng() * 0.6) * sa + 0.035, 0, 0, 0, 1, 0.7, 0.5), C('#d8d2c0'), ZERO4);   // barnacles
  return b.build(1.6);
}
/** The lowest floor under a circle (centre and six points round it): a rock seated there is buried all round. */
function seatY(world, x, z, r) {
  let g = world.groundAt(x, z);
  for (let k = 0; k < 6; k++) { const a = k * TAU / 6; g = Math.min(g, world.groundAt(x + Math.sin(a) * r, z + Math.cos(a) * r)); }
  return g;
}
/** The den stones wear the reef rock's surface (coral-look.js); the hole itself stays dark. */
function denLook(sh) {
  rockLook(sh, true);
  sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nvec3 crKeep = diffuseColor.rgb;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ndiffuseColor.rgb = mix(crKeep, diffuseColor.rgb, smoothstep(0.01, 0.04, crKeep.g));');
}
/** Rock with a dark hole on its +z face (morays and octopus dens). The hole's mouth is at ROCK_HOLE. */
const ROCK_HOLE = { y: 0.34, z: 0.74 };
function rockGeo() {
  const b = new GeoBuilder();
  const g = new THREE.IcosahedronGeometry(1, 4), P = g.attributes.position, rng = mulberry(31);
  const bumps = Array.from({ length: 9 }, () => [rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1, 0.1 + rng() * 0.12]);
  for (let i = 0; i < P.count; i++) {
    _gv.set(P.getX(i), P.getY(i), P.getZ(i)); let k = 1;
    for (const [x, y, z, a] of bumps) k += a * Math.max(0, _gv.x * x + _gv.y * y + _gv.z * z) ** 3;
    const front = sstep(0.55, 0.95, _gv.z) * sstep(-0.1, 0.5, _gv.y);   // keep the face round the hole smooth
    k += 0.035 * Math.sin(_gv.x * 7.1 + _gv.z * 3.3) * Math.sin(_gv.y * 6.3 - _gv.x * 2.9) + 0.02 * Math.sin(_gv.z * 13.1 + _gv.y * 9.7);   // worn hollows
    k = k * (1 - front) + 1.02 * front;
    P.setXYZ(i, _gv.x * k * 0.95, Math.max(-0.25, _gv.y * k * 0.62 + 0.12), _gv.z * k * 0.85);
  }
  b.add(g, null, (v, c) => c.set('#8d8476').multiplyScalar(0.78 + 0.3 * clamp(v.y + 0.3, 0, 1)), ZERO4);
  b.add(new THREE.CircleGeometry(0.17, 9), M(0, ROCK_HOLE.y, ROCK_HOLE.z + 0.025, -0.2, 0, 0, 1, 0.8, 1), C('#100c0a'), [0, 0, 0, 1]);
  b.add(new THREE.TorusGeometry(0.17, 0.035, 4, 9), M(0, ROCK_HOLE.y, ROCK_HOLE.z + 0.02, -0.2, 0, 0, 1, 0.8, 1), C('#6c6458'), [0, 0, 0, 1]);
  return roundNormals(b.build(1.4));
}
/** A low sand mound with two eyes and spiracles peeking out: a ray buried in the sand. Unit: a 1 m ray. */
function sandCoverGeo() {
  const b = new GeoBuilder(), sand = C('#d9c79c');
  const g = new THREE.SphereGeometry(0.5, 12, 4, 0, TAU, 0, Math.PI / 2); g.scale(0.82, 0.08, 1);
  b.add(g, null, (v, c) => c.copy(sand).multiplyScalar(0.92 + 0.12 * Math.sin(v.x * 37 + v.z * 23)), ZERO4);
  for (const s of [1, -1]) {
    b.add(new THREE.SphereGeometry(0.022, 6, 4), M(s * 0.07, 0.035, 0.2, 0, 0, 0, 1, 0.8, 1.2), C('#4a3c28'), [1, 0, 0, 0]);
    b.add(new THREE.SphereGeometry(0.012, 4, 3), M(s * 0.075, 0.048, 0.208), C('#d8c070'), [1, 0, 0, 0]);
    b.add(new THREE.SphereGeometry(0.018, 5, 3), M(s * 0.08, 0.03, 0.13, 0, 0, 0, 1, 0.5, 1.4), C('#2a2218'), [1, 0, 0, 0]);   // spiracle
  }
  return b.build(0.7);
}
function tinyFishGeo() {   // unit length, nose +z; aP.x = tail weight
  const b = new GeoBuilder();
  const tail = (v) => [clamp((0.05 - v.z) / 0.55, 0, 1), 0, 0, 0];
  b.add(new THREE.SphereGeometry(1, 6, 4), M(0, 0, 0.08, 0, 0, 0, 0.1, 0.17, 0.4), (v, c) => c.setScalar(0.7 + clamp(-v.y * 2 + 0.2, 0, 0.3)).lerp(_gc.set('#101820'), Math.abs(v.y) < 0.03 ? 0.9 : 0), tail);
  b.add(new THREE.ConeGeometry(0.15, 0.28, 4), M(0, 0, -0.38, -Math.PI / 2, 0, 0, 0.12, 1, 1), C('#202838'), tail);
  for (const s of [1, -1]) b.add(new THREE.SphereGeometry(0.03, 3, 2), M(s * 0.06, 0.04, 0.32), C('#101014'), ZERO4);
  return b.build(0.6);
}
function shrimpGeo() {   // along z; aP.x = antenna weight
  const b = new GeoBuilder(), red = C('#ff3d2a'), white = C('#fff8ee');
  for (let k = 0; k < 6; k++) {
    const t = k / 5, z = 0.05 - t * 0.12, y = 0.03 + Math.sin(t * 2.6) * 0.022, r = 0.024 * (1 - t * 0.55);
    b.add(new THREE.SphereGeometry(r, 6, 4), M(0, y, z, 0, 0, 0, 1, 1, 1.3), (v, c) => c.copy(Math.abs(v.x) < r * 0.28 && v.y > y + r * 0.3 ? white : red), ZERO4);
  }
  b.add(new THREE.ConeGeometry(0.02, 0.04, 4), M(0, 0.04, -0.09, Math.PI / 2, 0, 0, 1.5, 1, 0.5), white, ZERO4);
  for (const s of [1, -1]) {
    b.add(new THREE.CylinderGeometry(0.0025, 0.0025, 0.2, 3).translate(0, 0.1, 0), M(s * 0.008, 0.035, 0.065, 1.15, s * 0.35, 0), white, (v) => [clamp((v.z - 0.06) / 0.18, 0, 1), s, 0, 0]);
    b.add(new THREE.SphereGeometry(0.006, 4, 3), M(s * 0.016, 0.05, 0.06), C('#0a0a0a'), ZERO4);
  }
  return b.build(0.3);
}
function trinketGeo() {   // a gold ring lying flat, and a glint
  const b = new GeoBuilder();
  b.add(new THREE.TorusGeometry(0.035, 0.009, 5, 12), M(0, 0.01, 0, Math.PI / 2, 0, 0), C('#ffd25a'), ZERO4);
  b.add(new THREE.OctahedronGeometry(0.012, 0), M(0.03, 0.02, 0), C('#fff4c0'), [1, 0, 0, 0]);
  return b.build(0.1);
}
function puffGeo() { const g = new THREE.IcosahedronGeometry(0.5, 1); const n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(new Float32Array(n * 4), 4)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); return g; }

// Species for the bodies drawn with the fish rig: the critter entries (critters-species.js) resolved by fishrig.js,
// else an existing species as a stand-in, so a change in the rig never stops the critters loading.
export const CRITTER_SPECIES = CRITTER_DATA;
const _resolved = new Map();
function critterSpecies(id, fallbackId) {
  if (_resolved.has(id)) return _resolved.get(id);
  let sp = null;
  const d = CRITTER_DATA.find((e) => e.id === id);
  try { if (d) sp = resolveSpecies(d); } catch (e) { console.warn(`critters: species ${id} did not resolve (${e.message})`); }
  if (!sp) sp = specById(fallbackId);
  _resolved.set(id, sp); return sp;
}
const specById = (id) => SPECIES.find((s) => s.id === id) ?? null;

// ---------------------------------------------------------------------------------------------
// 3. Frame context and shared bits
// ---------------------------------------------------------------------------------------------
function makeFrame() {
  return {
    dt: 0, t: 0, night: 0, hour: 12, day: 1, din: false, mode: 'helm',
    dx: 0, dy: -999, dz: 0, dvx: 0, dvy: 0, dvz: 0, dsp: 0, dyaw: 0,
    fx: 0, fz: 0, cx: 0, cy: 0, cz: 0, lx: 0, ly: 0, lz: 1, planes: null, drawR: 46,
    spot: false, spx: 0, spy: 0, spz: 0, sdx: 0, sdy: 0, sdz: 1, scos: 0.9,
  };
}
const diverDist = (F, x, y, z) => (F.din ? Math.hypot(x - F.dx, y - F.dy, z - F.dz) : 1e3);
/** Speed at which the diver is closing in on a point (m/s, positive = coming closer). */
function closing(F, x, y, z, d) { if (!F.din || d < 1e-3) return 0; return (F.dvx * (x - F.dx) + F.dvy * (y - F.dy) + F.dvz * (z - F.dz)) / d; }
function inView(F, x, y, z, r) {
  const dx = x - F.cx, dy = y - F.cy, dz = z - F.cz; if (dx * dx + dy * dy + dz * dz > (F.drawR + r) ** 2) return false;
  const P = F.planes; for (let i = 0; i < 6; i++) { const p = P[i]; if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < -r) return false; }
  return true;
}
/** In the dive light's beam (on, within reach, inside the cone). */
function inBeam(F, x, y, z, reach = 12) {
  if (!F.spot) return false;
  const dx = x - F.spx, dy = y - F.spy, dz = z - F.spz, d = Math.hypot(dx, dy, dz);
  return d < reach && d > 0.05 && (dx * F.sdx + dy * F.sdy + dz * F.sdz) / d > F.scos;
}
/** The camera looks at a point (within the angle whose cosine is cosT) from closer than maxD. */
function lookedAt(F, x, y, z, cosT, maxD) {
  const dx = x - F.cx, dy = y - F.cy, dz = z - F.cz, d = Math.hypot(dx, dy, dz);
  return d < maxD && d > 0.05 && (dx * F.lx + dy * F.ly + dz * F.lz) / d > cosT;
}
const HAB_COL = { sand: C('#cdb68a'), rock: C('#8c8274'), reef: C('#a5806a'), kelp: C('#5d6248') };

/**
 * Let a module answer the E key and set the prompt (player.onInteract / onNear), chained in front of whatever is there
 * already (discoveries.js and crew.js wrap these the same way). interact(t) -> true when it used the key.
 */
export function hookInteract(player, { interact, near }) {
  if (!player) return;
  for (const [key, mine] of [['onInteract', interact], ['onNear', near]]) {
    if (!mine) continue;
    const prev = Object.getOwnPropertyDescriptor(player, key);
    let other = prev && !prev.get ? prev.value : null;
    const inner = () => (prev && prev.get ? prev.get() : other);
    const fn = key === 'onInteract'
      ? (t) => mine(t) || (inner() ? inner()(t) : false)
      : () => { const f = inner(); if (f) f(); mine(); };
    Object.defineProperty(player, key, { configurable: true, get: () => fn, set: (f) => { if (prev && prev.set) prev.set(f); else other = f; } });
  }
}

// ---- puffs: sand clouds, ink and bubbles -----------------------------------------------------
function createPuffs(root, cap = 220) {
  // soft clouds, not balls: thin at the rim, thick in the middle, torn by a slow noise that is each puff's own (aA.y: its seed, aA.z: a bubble keeps its rim)
  const mat = critMat('puff', { transparent: true, vdecl: 'varying vec4 vPA; varying vec3 vPN, vPV, vPO;', color: 'vPA = aA; vPO = position; vPN = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * position); vPV = -(modelViewMatrix * instanceMatrix * vec4(position, 1.0)).xyz;',
    fdecl: 'varying vec4 vPA; varying vec3 vPN, vPV, vPO;\nfloat pn(vec3 p) { vec3 q = p * 5.0 + vPA.y; return sin(q.x + 1.7 * sin(q.y * 1.3)) * sin(q.y + 1.4 * sin(q.z * 1.1)) + 0.5 * sin(q.z * 2.3 + q.x * 1.9 + 2.0 * sin(q.y)); }',
    frag: 'float pf = abs(dot(normalize(vPN), normalize(vPV))); diffuseColor.a *= vPA.x * mix(smoothstep(0.1, 1.0, pf + 0.4 * pn(vPO)), 1.0, vPA.z);' });
  const body = new Body(root, puffGeo(), mat, cap, 'puffs', { colors: true, fixed: true });
  body.mesh.renderOrder = 2;
  const P = new Float32Array(cap * 3), V = new Float32Array(cap * 3), life = new Float32Array(cap), max = new Float32Array(cap), s0 = new Float32Array(cap), s1 = new Float32Array(cap), kind = new Uint8Array(cap);
  const cols = [C('#bfa678'), C('#1a1414'), C('#e8f6ff')];
  let next = 0, live = 0;
  function emit(x, y, z, vx, vy, vz, k, lt, a, b) {
    const i = next; next = (next + 1) % cap;
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; V[i * 3] = vx; V[i * 3 + 1] = vy; V[i * 3 + 2] = vz;
    life[i] = lt; max[i] = lt; s0[i] = a; s1[i] = b; kind[i] = k;
  }
  const api = {
    count: 0,
    /** a cloud of sand: n puffs spreading at about `speed` m/s */
    sand(x, y, z, n = 8, speed = 1, size = 0.5) {
      for (let k = 0; k < n; k++) { const a = Math.random() * TAU, s = speed * (0.4 + Math.random() * 0.8); emit(x + Math.cos(a * 3.1) * size * 0.35 * Math.random(), y + 0.05, z + Math.sin(a * 3.1) * size * 0.35 * Math.random(), Math.cos(a) * s, 0.25 + Math.random() * 0.5 * speed, Math.sin(a) * s, 0, 2.2 + Math.random() * 1.6, size * 0.25, size * (0.9 + Math.random() * 0.7)); }
      api.count += n;
    },
    ink(x, y, z, vx = 0, vz = 0, n = 10, size = 1) { for (let k = 0; k < n; k++) { const a = Math.random() * TAU, s = (0.3 + Math.random() * 0.5) * size; emit(x, y, z, vx * 0.3 + Math.cos(a) * s, 0.15 + Math.random() * 0.3, vz * 0.3 + Math.sin(a) * s, 1, 3.5 + Math.random() * 2.5, 0.15, (0.9 + Math.random() * 0.6) * size); } api.count += n; },
    bubbles(x, y, z, n = 3) { for (let k = 0; k < n; k++) emit(x + (Math.random() - 0.5) * 0.05, y, z + (Math.random() - 0.5) * 0.05, 0, 0.5 + Math.random() * 0.3, 0, 2, 2.5, 0.03, 0.05); },
    update(F) {
      const dt = F.dt; body.begin(); live = 0;
      for (let i = 0; i < cap; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt; if (life[i] <= 0) continue;
        live++;
        const k = i * 3, drag = Math.exp(-(kind[i] === 2 ? 0.5 : 1.6) * dt);
        V[k] *= drag; V[k + 2] *= drag; V[k + 1] = kind[i] === 2 ? V[k + 1] : V[k + 1] * drag - (kind[i] === 0 ? 0.12 * dt : -0.02 * dt);
        P[k] += V[k] * dt; P[k + 1] += V[k + 1] * dt; P[k + 2] += V[k + 2] * dt;
        if (kind[i] === 2 && P[k + 1] > -0.2) { life[i] = 0; continue; }
        const u = 1 - life[i] / max[i], s = s0[i] + (s1[i] - s0[i]) * Math.sqrt(u);
        if (!inView(F, P[k], P[k + 1], P[k + 2], s)) continue;
        const j = body.put(P[k], P[k + 1], P[k + 2], i, i * 0.7, 0, s, s * (kind[i] === 0 ? 0.55 : 0.8), s);
        body.a(j, (kind[i] === 1 ? 0.85 : kind[i] === 2 ? 0.7 : 0.75) * (1 - u) * Math.min(1, kind[i] === 0 ? u * 5 + 0.05 : u * 8 + 0.2), i * 1.37, kind[i] === 2 ? 1 : 0, 0); body.col(j, cols[kind[i]]);
      }
      body.end();
    },
    get live() { return live; },
    shift(dx, dz) { shiftArray(P, dx, dz); },   // the origin moved (origin.js): the puffs in the water
  };
  return api;
}

// ---------------------------------------------------------------------------------------------
// 4. Systems. Each has slots; activate(slot, site) sets a slot up for a site, update(F, rnd) runs and draws.
// ---------------------------------------------------------------------------------------------

// ---- hermit crabs and the shell swap ----------------------------------------------------------
const CRABS = 6, SHELLS = 8;
const SHELL_COLS = ['#e8d8c0', '#c89a6a', '#b46a4a', '#e0b890', '#9a7a62', '#f0e4d0', '#d68a5a', '#a89482'].map(C);
function createHermits(root, world, fx, stats, cap = 3) {
  const crabMat = critMat('hermit', {
    vert: `float hPh = aA.x + aP.y;
      if (aP.x > 0.5) { transformed.y += max(0.0, sin(hPh)) * 0.012 * aA.y; transformed.z += cos(hPh) * 0.012 * aA.y; }
      if (aP.w > 0.5 && aP.w < 1.5) { transformed.y += (sin(uTime * 2.3 + aP.z) * 0.006 + 0.004) * aA.z; transformed.z += sin(uTime * 4.1) * 0.004 * aA.z; }
      if (aP.w > 2.5) transformed.x += sin(uTime * 9.0 + aP.z * 2.0) * 0.012 * max(0.0, transformed.y - 0.045);`,
  });
  const crabs = new Body(root, hermitGeo(), crabMat, cap * CRABS, 'hermit', { colors: true, fixed: true });
  const shells = new Body(root, shellGeo(), critMat('shell'), cap * SHELLS, 'shell', { colors: true, anim: false, fixed: true });
  const slots = [];
  for (let g = 0; g < cap; g++) {
    slots.push({ on: false, site: null, x: 0, z: 0, y: 0, phase: 'idle', timer: 0, sub: 0, step: 0, axis: 0, nc: 0, newShell: -1, target: -1, active: -1, spare: -1, spareT: 0, watched: 0,
      crabs: Array.from({ length: CRABS }, () => ({ x: 0, z: 0, y: 0, yaw: 0, size: 1, shell: -1, mode: 'idle', tx: 0, tz: 0, timer: 0, walk: 0, gait: 0, hide: 0, hideT: 0, naked: 0, claw: 0 })),
      shells: Array.from({ length: SHELLS }, () => ({ on: false, x: 0, z: 0, y: 0, yaw: 0, size: 1, owner: -1, roll: 0, sx: 0, sz: 0, ex: 0, ez: 0, t: 0, fade: 1, col: new THREE.Color() })),
      log: [] });
  }
  const ground = (x, z) => world.groundAt(x, z);
  function freeShell(G) { for (let i = 0; i < SHELLS; i++) if (!G.shells[i].on) return i; return -1; }
  /** A crab takes a shell that is bigger than the one it has, at least its size, and not much too big. */
  const fits = (c, s, cur) => s.size >= c.size * 0.98 && s.size > (cur ? cur.size * 1.02 : 0) && s.size <= c.size * 1.5;
  function walkTo(c, x, z, dt, speed) {
    const dx = x - c.x, dz = z - c.z, l = Math.hypot(dx, dz);
    if (l < 0.02) { c.walk += (0 - c.walk) * lerpK(6, dt); return true; }
    c.yaw = turnTo(c.yaw, Math.atan2(dx, dz), dt * 4);
    const s = Math.min(l, speed * dt * clamp(1 - Math.abs(wrapA(Math.atan2(dx, dz) - c.yaw)) * 0.8, 0.2, 1));
    c.x += Math.sin(c.yaw) * s; c.z += Math.cos(c.yaw) * s; c.gait += dt * 12; c.walk += (1 - c.walk) * lerpK(8, dt);
    return l < 0.04;
  }
  const api = {
    slots, cap,
    activate(G, site) {
      const rng = mulberry(site.seed);
      G.on = true; G.site = site; G.x = site.x; G.z = site.z; G.y = ground(site.x, site.z);
      G.nc = 5 + (rng() < 0.5 ? 1 : 0); G.axis = rng() * TAU; G.phase = 'idle'; G.timer = 7 + rng() * 6; G.step = 0; G.newShell = G.target = G.active = G.spare = -1; G.log.length = 0;
      const s0 = 0.95 + rng() * 0.45;
      for (const s of G.shells) { s.on = false; s.owner = -1; s.fade = 1; }
      for (let k = 0; k < CRABS; k++) {
        const c = G.crabs[k]; if (k >= G.nc) { c.shell = -1; continue; }
        c.size = s0 * Math.pow(0.85, k);
        const a = rng() * TAU, r = 0.3 + rng() * 1.0;
        c.x = G.x + Math.cos(a) * r; c.z = G.z + Math.sin(a) * r; c.y = ground(c.x, c.z); c.yaw = rng() * TAU;
        c.mode = 'idle'; c.timer = rng() * 4; c.walk = 0; c.hide = 0; c.hideT = 0; c.naked = 0;
        const sh = G.shells[k]; sh.on = true; sh.owner = k; sh.size = c.size * (0.9 + rng() * 0.05); sh.col.copy(SHELL_COLS[(rng() * SHELL_COLS.length) | 0]); sh.roll = 0;
        c.shell = k;
      }
    },
    deactivate(G) { G.on = false; },
    /** Start a shell swap now (tests and the impatient). */
    trigger(G) { if (G.on && G.phase === 'idle') G.timer = 0; },
    update(F, rnd) {
      crabs.begin(); shells.begin();
      const dt = F.dt;
      for (const G of slots) {
        if (!G.on) continue;
        const dd = diverDist(F, G.x, G.y + 0.3, G.z);
        G.watched = dd < 12 ? G.watched + dt : 0;
        // ---- diver: crabs pull into their shells when you come close or fast
        for (let k = 0; k < G.nc; k++) {
          const c = G.crabs[k], d = diverDist(F, c.x, c.y + 0.05, c.z);
          if (F.din && (d < 0.8 || (d < 2.4 && F.dsp > 1.2))) c.hideT = 2.5 + rnd() * 3;
          c.hideT = Math.max(0, c.hideT - dt);
          c.hide += ((c.hideT > 0 && c.naked < 0.5 ? 1 : 0) - c.hide) * lerpK(c.hideT > 0 ? 14 : 1.5, dt);
        }
        const busy = (k) => G.crabs[k].hide > 0.5;
        // ---- the swap story
        const ax = Math.sin(G.axis), az = Math.cos(G.axis);
        if (G.phase === 'idle') {
          for (let k = 0; k < G.nc; k++) {
            const c = G.crabs[k]; if (busy(k)) continue;
            if (c.mode === 'walk') { if (walkTo(c, c.tx, c.tz, dt, 0.07 * c.size + 0.03)) { c.mode = 'idle'; c.timer = 2 + rnd() * 5; } }
            else { c.walk += (0 - c.walk) * lerpK(6, dt); c.timer -= dt; if (c.timer <= 0) { const a = rnd() * TAU, r = 0.2 + rnd() * 1.2; c.tx = G.x + Math.cos(a) * r; c.tz = G.z + Math.sin(a) * r; c.mode = 'walk'; } }
          }
          G.timer -= dt * (G.watched > 0 ? 1.6 : 1);
          if (G.timer <= 0) {
            const i = freeShell(G);
            if (i < 0) { G.timer = 10; }
            else {
              const s = G.shells[i], big = G.crabs[0].size;
              s.on = true; s.owner = -1; s.size = big * (1.12 + rnd() * 0.12); s.col.copy(SHELL_COLS[(rnd() * SHELL_COLS.length) | 0]); s.fade = 1;
              s.sx = G.x + ax * 4.5 + az * 1.5; s.sz = G.z + az * 4.5 - ax * 1.5; s.ex = G.x + ax * 1.1; s.ez = G.z + az * 1.1; s.t = 0; s.x = s.sx; s.z = s.sz; s.roll = 0;
              G.newShell = i; G.phase = 'arrive'; stats.newShells++;
            }
          }
        } else if (G.phase === 'arrive') {   // the empty shell tumbles in on the surge
          const s = G.shells[G.newShell]; s.t += dt / 3.2;
          const u = sstep(0, 1, Math.min(1, s.t)); s.x = s.sx + (s.ex - s.sx) * u; s.z = s.sz + (s.ez - s.sz) * u;
          s.roll += dt * 7 * (1 - u); s.yaw = Math.atan2(G.x - s.x, G.z - s.z);
          if (s.t >= 1) {
            s.roll = 0; fx.sand(s.x, ground(s.x, s.z), s.z, 5, 0.5, 0.4);
            G.phase = 'gather'; G.timer = 16;
            // line up by size, biggest nearest the new shell
            for (let k = 0; k < G.nc; k++) { const c = G.crabs[k], r = 0.32 + k * 0.26, side = (k % 2 ? 1 : -1) * 0.06; c.tx = s.x + ax * r + az * side; c.tz = s.z + az * r - ax * side; c.mode = 'queue'; }
          }
        } else if (G.phase === 'gather') {
          let all = true; G.timer -= dt;
          const s = G.shells[G.newShell];
          for (let k = 0; k < G.nc; k++) {
            const c = G.crabs[k]; if (busy(k)) { all = false; continue; }
            if (c.mode === 'queue') { if (walkTo(c, c.tx, c.tz, dt, 0.09 * c.size + 0.04)) c.mode = 'wait'; else all = false; }
            else { c.yaw = turnTo(c.yaw, Math.atan2(s.x - c.x, s.z - c.z), dt * 2); c.walk += (0 - c.walk) * lerpK(6, dt); c.claw = 1; }
          }
          if (all || G.timer <= 0) { G.phase = 'inspect'; G.timer = 2.6; G.step = 0; G.target = G.newShell; G.active = 0; }
        } else if (G.phase === 'inspect' || G.phase === 'swap') {
          if (G.phase === 'inspect') {   // the biggest crab feels the new shell all round
            const c = G.crabs[0], s = G.shells[G.target];
            if (!busy(0)) { G.timer -= dt; const a = G.axis + (2.6 - G.timer) * 2.3; walkTo(c, s.x + Math.sin(a) * 0.2 * s.size, s.z + Math.cos(a) * 0.2 * s.size, dt, 0.2); c.claw = 1; }
            if (G.timer <= 0) { G.phase = 'swap'; G.sub = 0; G.timer = 0; }
          } else {
            const k = G.active, c = G.crabs[k], s = G.shells[G.target], cur = c.shell >= 0 ? G.shells[c.shell] : null;
            if (!busy(k)) {
              if (G.sub === 0) {   // walk to the shell's door
                const fxs = s.x + Math.sin(s.yaw) * 0.09 * s.size, fzs = s.z + Math.cos(s.yaw) * 0.09 * s.size;
                if (walkTo(c, fxs, fzs, dt, 0.12 * c.size + 0.05)) { G.sub = 1; G.timer = 0.9; }
              } else if (G.sub === 1) {   // out of the old shell (it is left on the sand), naked for a moment
                if (cur && cur.owner === k) {
                  cur.owner = -1; cur.x = c.x - Math.sin(c.yaw) * 0.04 * c.size; cur.z = c.z - Math.cos(c.yaw) * 0.04 * c.size; cur.yaw = c.yaw + 0.8; cur.roll = 0;
                }
                c.naked = 1; G.timer -= dt; c.yaw = turnTo(c.yaw, s.yaw + Math.PI, dt * 3);
                if (G.timer <= 0) { G.sub = 2; G.timer = 0.8; }
              } else {   // into the new one
                G.timer -= dt;
                if (G.timer <= 0) {
                  const old = c.shell, before = cur ? cur.size : 0;
                  s.owner = k; c.shell = G.target; c.naked = 0; c.yaw = s.yaw + Math.PI;
                  stats.swaps++; G.log.push([k, +before.toFixed(3), +s.size.toFixed(3)]);
                  fx.sand(c.x, c.y, c.z, 2, 0.2, 0.2);
                  // next in line tries the shell just left behind
                  const nk = k + 1;
                  if (old >= 0 && nk < G.nc && fits(G.crabs[nk], G.shells[old], G.crabs[nk].shell >= 0 ? G.shells[G.crabs[nk].shell] : null)) { G.active = nk; G.target = old; G.sub = 0; }
                  else { G.phase = 'disperse'; G.spare = old; G.spareT = 30; G.timer = 50 + rnd() * 30; stats.chains++; stats.lastChain = G.log.length;
                    for (let q = 0; q < G.nc; q++) { const cq = G.crabs[q]; cq.mode = 'idle'; cq.timer = 0.5 + rnd() * 2; cq.claw = 0; } }
                }
              }
            }
            // the rest wait in line, shuffling up as the line moves
            for (let q = 0; q < G.nc; q++) { if (q === G.active) continue; const cq = G.crabs[q]; if (!busy(q) && cq.mode === 'wait') { cq.walk += (0 - cq.walk) * lerpK(6, dt); cq.yaw = turnTo(cq.yaw, Math.atan2(s.x - cq.x, s.z - cq.z), dt * 2); } }
          }
        } else {   // disperse: back to wandering; the last empty shell lies there a while, then washes away
          for (let k = 0; k < G.nc; k++) {
            const c = G.crabs[k]; if (busy(k)) continue;
            if (c.mode === 'walk') { if (walkTo(c, c.tx, c.tz, dt, 0.07 * c.size + 0.03)) { c.mode = 'idle'; c.timer = 2 + rnd() * 5; } }
            else { c.walk += (0 - c.walk) * lerpK(6, dt); c.timer -= dt; if (c.timer <= 0) { const a = rnd() * TAU, r = 0.2 + rnd() * 1.2; c.tx = G.x + Math.cos(a) * r; c.tz = G.z + Math.sin(a) * r; c.mode = 'walk'; } }
          }
          if (G.spare >= 0) { G.spareT -= dt; const s = G.shells[G.spare]; if (G.spareT < 3) { s.fade = Math.max(0, G.spareT / 3); s.x += ax * dt * 0.6; s.z += az * dt * 0.6; s.roll += dt * 4; } if (G.spareT <= 0) { s.on = false; G.spare = -1; } }
          G.phase = G.spare >= 0 ? 'disperse' : 'idle';
        }
        // ---- draw
        if (!inView(F, G.x, G.y + 0.2, G.z, 2.5)) continue;
        for (let k = 0; k < G.nc; k++) {
          const c = G.crabs[k];
          c.y += (ground(c.x, c.z) - c.y) * lerpK(10, dt);
          const s = c.size * 1.6, h = c.hide, sh = c.shell >= 0 && !c.naked ? G.shells[c.shell] : null;
          const bx = c.x - Math.sin(c.yaw) * 0.03 * h * s, bz = c.z - Math.cos(c.yaw) * 0.03 * h * s;
          if (h < 0.95) { const i = crabs.put(bx, c.y + 0.004, bz, c.yaw, 0, 0, s * (1 - 0.85 * h)); crabs.a(i, c.gait, c.walk * (1 - h), c.claw, h); crabs.col(i, _gc.setRGB(1, 1, 1)); }
          if (sh) {   // worn on the back, aperture at the crab's tail end
            const ox = -Math.sin(c.yaw) * 0.05 * s, oz = -Math.cos(c.yaw) * 0.05 * s, ss = sh.size * 1.55;
            sh.x = c.x + ox; sh.z = c.z + oz;
            const j = shells.put(sh.x, c.y + 0.01 + 0.02 * s * (1 - h), sh.z, c.yaw, -0.12 + 0.25 * h + Math.sin(c.gait) * 0.04 * c.walk, Math.sin(c.gait * 0.5) * 0.05 * c.walk, ss);
            shells.col(j, sh.col);
          }
        }
        for (let i = 0; i < SHELLS; i++) {
          const sh = G.shells[i]; if (!sh.on || sh.owner >= 0 || sh.fade <= 0.01) continue;
          const ss = sh.size * 1.55 * (0.4 + 0.6 * sh.fade);
          const j = shells.put(sh.x, ground(sh.x, sh.z) + 0.005, sh.z, sh.yaw, 0.1, sh.roll, ss);
          shells.col(j, sh.col);
        }
      }
      crabs.end(); shells.end();
    },
  };
  return api;
}

// ---- octopus: camouflage, flash, ink and jet; collects shiny things ---------------------------
function createOctopus(root, world, fx, stats, rocks, memory, cap = 3) {
  const mat = makeToonMaterial({
    vertexColors: true, side: THREE.DoubleSide, key: 'critter-octopus',
    onShader: (sh) => {
      sh.uniforms.uTime = SHARED.time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime; attribute vec4 aArm; attribute vec4 aO1; attribute vec4 aO2; attribute vec4 aO3;
          varying vec3 vOP; varying float vSkin; varying vec4 vO2; varying vec4 vO3;`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          float uWalk = aO1.x, uJet = aO1.y, uCurl = aO1.z, uGait = aO1.w;
          vec3 octP = position; vSkin = 1.0; vO2 = aO2; vO3 = aO3;
          if (aArm.x < 0.0) {
            vSkin = aArm.z;
            if (aArm.y > 0.5) {
              vec3 c = vec3(0.0, 0.17, -0.12); octP = c + (position - c) * (1.0 + 0.07 * sin(uTime * 2.4 + aO2.w * 9.0)); octP.z -= uJet * 0.05;
              float pap = sin(position.x * 120.0) * sin(position.y * 110.0 + position.z * 90.0);
              octP += normal * max(0.0, pap) * 0.018 * aO3.y;   // skin bumps (papillae) when camouflaged
            }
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
            if (i < 0.5 && aO3.w > 0.01) {   // the first arm reaches out toward the diver
              vec3 reach = vec3(sin(uTime * 1.3) * 0.03 * s, 0.06 + s * 0.22, 0.08 + s * 0.62);
              c = mix(c, reach, aO3.w); tang = normalize(mix(tang, vec3(0.0, 0.33, 1.0), aO3.w));
            }
            vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), tang)); vec3 up = cross(tang, side);
            vec3 nn = cos(aArm.z) * side + sin(aArm.z) * up;
            octP = c + nn * aArm.w; objectNormal = nn;
          }
          vOP = octP;`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = octP;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying float vSkin; varying vec4 vO2; varying vec4 vO3;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float rlN = sin(vOP.x * 31.0 + sin(vOP.z * 23.0)) * sin(vOP.z * 27.0 + sin(vOP.y * 37.0 + vOP.x * 9.0));
          float rlN2 = sin(vOP.x * 71.0 + vOP.y * 13.0) * sin(vOP.z * 67.0 - vOP.y * 29.0);
          vec3 rlSkin = vO2.rgb * (1.0 + vO3.z * (0.45 * rlN + 0.25 * rlN2));
          float fl = vO3.x; rlSkin = mix(rlSkin, fl > 0.0 ? vec3(0.95, 0.92, 0.86) : vec3(0.22, 0.07, 0.05), abs(fl));
          diffuseColor.rgb = mix(diffuseColor.rgb, rlSkin, vSkin);`);
    },
  });
  const geo = octopusGeo();
  const A1 = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), A2 = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), A3 = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  for (const a of [A1, A2, A3]) a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aO1', A1); geo.setAttribute('aO2', A2); geo.setAttribute('aO3', A3);
  const body = new Body(root, geo, mat, cap, 'octopus', { anim: true });
  const trinkets = new Body(root, trinketGeo(), critMat('trinket', { vert: 'if (aP.x > 0.5) transformed *= 0.6 + 0.6 * max(0.0, sin(uTime * 3.0 + aA.x * 7.0));' }), cap, 'trinket', { fixed: true });
  const cBase = C('#9a4f38'), cPale = C('#efe2d0');
  const slots = [];
  for (let k = 0; k < cap; k++) slots.push({ on: false, site: null, friend: null, rx: 0, rz: 0, ry: 0, ryaw: 0, rs: 1, dx: 0, dz: 0, x: 0, y: 0, z: 0, yaw: 0, mode: 'den', timer: 0,
    vx: 0, vy: 0, vz: 0, walk: 0, jet: 0, curl: 1, gait: 0, camo: 1, flash: 0, flashT: 0, hide: 0, reach: 0, beamT: 0, inkT: 0, inkN: 0, col: new THREE.Color(), hab: HAB_COL.rock, size: 1,
    shiny: { state: 'sand', x: 0, z: 0, day: -1 }, hoardX: 0, hoardZ: 0, curious: 0 });
  const ground = (x, z) => world.groundAt(x, z);
  const _c = new THREE.Color();
  // ax, az (optional): the point it jets away from (a spear that just missed it), instead of the diver
  function startle(o, F, ink, ax, az) {
    o.flashT = 0.7; stats.startles++;
    if (ink) {
      o.mode = 'jet'; o.timer = 1.6;
      let ux, uz;
      if (ax !== undefined) { const l = Math.max(Math.hypot(o.x - ax, o.z - az), 0.1); ux = (o.x - ax) / l; uz = (o.z - az) / l; }
      else { const l = Math.max(diverDist(F, o.x, o.y, o.z), 0.1); ux = F.din ? (o.x - F.dx) / l : Math.sin(o.yaw); uz = F.din ? (o.z - F.dz) / l : Math.cos(o.yaw); }
      o.vx = ux * 5.5; o.vz = uz * 5.5; o.vy = 1.1; o.inkT = 1.0; o.inkN = 0;
      fx.ink(o.x, o.y + 0.25, o.z, o.vx, o.vz, ax !== undefined ? 18 : 10, ax !== undefined ? 1.25 : 1); fx.sand(o.x, o.y, o.z, 4, 0.8, 0.5);
      stats.inks++; o.camo = 0;
    } else { o.mode = 'hide'; o.timer = 5 + Math.random() * 4; }
    if (o.shiny.state === 'carried') { o.shiny.state = 'sand'; o.shiny.x = o.x; o.shiny.z = o.z; }   // drops it
  }
  const api = {
    slots, cap,
    activate(o, site) {
      const rng = mulberry(site.seed);
      o.on = true; o.site = site; o.friend = site.friend ?? null;
      o.ryaw = site.yaw ?? rng() * TAU; o.rs = 0.8 + rng() * 0.3; o.rx = site.x; o.rz = site.z; o.ry = seatY(world, site.x, site.z, 0.8 * o.rs);   // the lowest floor under the rock: buried all round, never standing proud on a slope
      o.dx = o.rx + Math.sin(o.ryaw) * (ROCK_HOLE.z + 0.18) * o.rs; o.dz = o.rz + Math.cos(o.ryaw) * (ROCK_HOLE.z + 0.18) * o.rs;
      o.x = o.dx; o.z = o.dz; o.y = ground(o.x, o.z); o.yaw = o.ryaw; o.mode = 'den'; o.timer = 10 + rng() * 10; o.camo = 1; o.hide = 0; o.size = 1.1 + rng() * 0.35;
      o.hab = HAB_COL[site.hab] ?? HAB_COL.rock; o.col.copy(o.hab);
      const a = o.ryaw + (rng() - 0.5) * 1.6, r = 3 + rng() * 2.5;
      o.shiny.state = 'sand'; o.shiny.x = o.dx + Math.sin(a) * r; o.shiny.z = o.dz + Math.cos(a) * r;
      o.hoardX = o.dx + Math.sin(o.ryaw + 0.9) * 0.45; o.hoardZ = o.dz + Math.cos(o.ryaw + 0.9) * 0.45;
    },
    deactivate(o) { o.on = false; },
    /**
     * A spear's tip went from (ax, ay, az) to (bx, by, bz) and hit nothing here: every octopus within `margin` of that line
     * that is not already jetting flashes, squirts ink and jets away from it. Returns how many.
     */
    nearMiss(ax, ay, az, bx, by, bz, margin, F) {
      let n = 0;
      const abx = bx - ax, aby = by - ay, abz = bz - az, l2 = abx * abx + aby * aby + abz * abz;
      for (const o of slots) {
        if (!o.on || o.mode === 'jet') continue;
        const px = o.x, py = o.y + 0.2, pz = o.z;
        const u = l2 > 1e-9 ? Math.min(1, Math.max(0, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / l2)) : 0;
        const qx = ax + abx * u, qy = ay + aby * u, qz = az + abz * u;
        if (Math.hypot(px - qx, py - qy, pz - qz) > margin) continue;
        startle(o, F, true, qx, qz); n++;
      }
      return n;
    },
    /** The diver takes the trinket from a hoard (one a day per den). Returns the slot it came from or null. */
    hoardNear(p) {
      for (const o of slots) if (o.on && o.shiny.state === 'hoard' && Math.hypot(p.x - o.hoardX, p.z - o.hoardZ) < 1.6 && Math.abs(p.y - ground(o.hoardX, o.hoardZ)) < 2.2) return o;
      return null;
    },
    update(F, rnd) {
      body.begin(); trinkets.begin();
      const dt = F.dt, night = sstep(0.4, 0.8, F.night);
      for (const o of slots) {
        if (!o.on) continue;
        rocks.put(o.rx, o.ry - 0.15, o.rz, o.ryaw, 0, 0, o.rs, o.rs, o.rs);
        const trust = o.friend && memory ? memory.trust(o.friend) : 0;
        const dd = diverDist(F, o.x, o.y + 0.2, o.z), cl = closing(F, o.x, o.y, o.z, dd);
        if (o.friend && memory && F.din && dd < 7) memory.seen(o.friend, dd, dt);
        // ---- startle: too close, closing fast, or caught in the dive light at night
        const startD = 1.5 - 1.05 * trust, fastK = 1.4 + 1.6 * trust;
        const lit = inBeam(F, o.x, o.y + 0.15, o.z, 9) && F.night > 0.4;
        o.beamT = lit ? o.beamT + dt : 0;
        if (o.mode !== 'jet' && o.flashT <= 0) {
          if (F.din && (dd < startD || (dd < 4.5 && cl > fastK))) startle(o, F, o.mode !== 'hide' || dd < startD);
          else if (o.beamT > 0.6 && o.mode !== 'hide') startle(o, F, false);
        }
        // a trusting friend comes to look at you and reaches out an arm
        const curious = trust > 0.55 && F.din && dd < 3.2 && dd > startD && F.dsp < 1 && (o.mode === 'den' || o.mode === 'curious');
        if (curious && o.mode === 'den') { o.mode = 'curious'; stats.reaches++; }
        if (o.mode === 'curious' && !curious) { o.mode = 'den'; o.timer = 6 + rnd() * 6; }
        o.flashT = Math.max(0, o.flashT - dt);
        o.timer -= dt;
        let walkT = 0, jetT = 0, curlT = 0, reachT = 0, hideT = 0, still = false;
        if (o.mode === 'jet') {
          jetT = 1;
          const drag = Math.exp(-1.4 * dt); o.vx *= drag; o.vz *= drag; o.vy = o.vy * drag - 0.6 * dt;
          o.x += o.vx * dt; o.z += o.vz * dt; o.y += o.vy * dt;
          const gy = ground(o.x, o.z); if (o.y < gy + 0.1) { o.y = gy + 0.1; o.vy = 0; }
          o.y = Math.min(o.y, TIDE.y - 0.5);
          if (o.inkT > 0) { o.inkT -= dt; o.inkN += dt; if (o.inkN >= 0.11) { o.inkN = 0; fx.ink(o.x, o.y + 0.2, o.z, o.vx * 0.4, o.vz * 0.4, 2, 0.8); } }   // a trail of ink behind the jet
          o.yaw = turnTo(o.yaw, Math.atan2(-o.vx, -o.vz), dt * 8);   // mantle first
          if (o.timer <= 0) { o.mode = 'settle'; o.timer = 7 + rnd() * 6; fx.sand(o.x, gy, o.z, 4, 0.5, 0.4); }
        } else if (o.mode === 'settle') {   // flat on the bottom where it landed, fading into it
          curlT = 0.8; still = true; o.y += (ground(o.x, o.z) - o.y) * lerpK(3, dt);
          if (o.timer <= 0) o.mode = 'home';
        } else if (o.mode === 'hide') {   // squeezed back into the den
          curlT = 1; hideT = 1; still = true;
          o.x += (o.dx - o.x) * lerpK(3, dt); o.z += (o.dz - o.z) * lerpK(3, dt); o.y = ground(o.x, o.z);
          if (o.timer <= 0 && !(lit && F.night > 0.4)) { o.mode = 'den'; o.timer = 12 + rnd() * 10; }
        } else if (o.mode === 'den' || o.mode === 'curious') {
          curlT = o.mode === 'curious' ? 0.5 : 1; still = true;
          o.x += (o.dx - o.x) * lerpK(1, dt); o.z += (o.dz - o.z) * lerpK(1, dt); o.y = ground(o.x, o.z);
          if (F.din && dd < 8) o.yaw = turnTo(o.yaw, Math.atan2(F.dx - o.x, F.dz - o.z), dt * 0.8);   // eyes on the diver
          if (o.mode === 'curious') reachT = 1;
          if (o.mode === 'den' && o.timer <= 0) {   // out to fetch something shiny (or to hunt at night)
            o.mode = o.shiny.state === 'sand' ? 'fetch' : 'prowl'; o.timer = 25;
            if (o.mode === 'prowl') { const a = rnd() * TAU, r = 2 + rnd() * 3; o.tx = o.dx + Math.sin(a) * r; o.tz = o.dz + Math.cos(a) * r; }
          }
        } else {   // fetch, carry, prowl, home: crawling
          walkT = 1;
          let tx, tz;
          if (o.mode === 'fetch') { tx = o.shiny.x; tz = o.shiny.z; }
          else if (o.mode === 'prowl') { tx = o.tx; tz = o.tz; }
          else { tx = o.dx; tz = o.dz; }
          const dx = tx - o.x, dz = tz - o.z, l = Math.hypot(dx, dz);
          if (l < 0.25 || o.timer <= -40) {
            if (o.mode === 'fetch') { o.shiny.state = 'carried'; o.mode = 'carry'; stats.fetched++; }
            else if (o.mode === 'prowl') o.mode = 'home';
            else {
              if (o.mode === 'carry') { o.shiny.state = 'hoard'; stats.hoarded++; }
              o.mode = 'den'; o.timer = night > 0.5 ? 6 + rnd() * 6 : 30 + rnd() * 30;
            }
          } else {
            o.yaw = turnTo(o.yaw, Math.atan2(dx, dz), dt * 1.4);
            const sp = 0.32 + 0.18 * night;
            o.x += Math.sin(o.yaw) * sp * dt; o.z += Math.cos(o.yaw) * sp * dt;
            o.y += (ground(o.x, o.z) - o.y) * lerpK(6, dt);
            o.gait += dt * 5;
          }
        }
        // camouflage: still animals fade into the bottom under them; moving ones only partly
        const camoT = o.mode === 'jet' ? 0 : still ? 1 : 0.45;
        o.camo += (camoT - o.camo) * lerpK(still ? 0.6 : 2, dt);
        _c.copy(cBase).lerp(o.hab, o.camo);
        if (o.mode === 'curious') _c.lerp(cPale, 0.3);
        if (night > 0.5 && !still) _c.lerp(cBase, 0.4);   // hunting colours at night
        o.col.lerp(_c, lerpK(o.flashT > 0 ? 12 : 3, dt));
        const flash = o.flashT > 0 ? (Math.sin(F.t * 38) > 0 ? 1 : -1) * Math.min(1, o.flashT * 3) : 0;
        o.walk += (walkT - o.walk) * lerpK(3, dt); o.jet += (jetT - o.jet) * lerpK(jetT ? 10 : 2, dt); o.curl += (curlT - o.curl) * lerpK(1.5, dt);
        o.reach += (reachT - o.reach) * lerpK(1.5, dt); o.hide += (hideT - o.hide) * lerpK(hideT ? 3 : 0.8, dt);
        o.camoErr = Math.hypot(o.col.r - o.hab.r, o.col.g - o.hab.g, o.col.b - o.hab.b);
        // the trinket: on the sand (glinting), carried, or in the hoard by the den
        const sh = o.shiny; let sx = sh.x, sz = sh.z;
        if (sh.state === 'carried') { sx = o.x + Math.sin(o.yaw) * 0.12; sz = o.z + Math.cos(o.yaw) * 0.12; }
        else if (sh.state === 'hoard') { sx = o.hoardX; sz = o.hoardZ; }
        if (sh.state !== 'gone' && inView(F, sx, o.y, sz, 0.5)) { const j = trinkets.put(sx, ground(sx, sz) + (sh.state === 'carried' ? 0.08 : 0.004), sz, F.t * 0.2, 0, 0, 1.2); trinkets.a(j, o.rx, 0, 0, 0); }
        if (!inView(F, o.x, o.y + 0.2, o.z, 1.5)) continue;
        const hk = o.hide, hx = o.rx + Math.sin(o.ryaw) * ROCK_HOLE.z * o.rs, hz = o.rz + Math.cos(o.ryaw) * ROCK_HOLE.z * o.rs;
        const px = o.x + (hx - o.x) * 0.7 * hk, pz = o.z + (hz - o.z) * 0.7 * hk, py = o.y + (o.ry - 0.15 + ROCK_HOLE.y * o.rs - 0.12 - o.y) * hk;
        const i = body.put(px, py, pz, o.yaw + (hk > 0.5 ? Math.PI : 0) * 0, o.mode === 'jet' ? -0.3 * o.jet : 0, 0, o.size * (1 - 0.6 * hk));
        if (i >= 0) {
          A1.array[i * 4] = o.walk; A1.array[i * 4 + 1] = o.jet; A1.array[i * 4 + 2] = o.curl * (1 - o.jet); A1.array[i * 4 + 3] = o.gait;
          A2.array[i * 4] = o.col.r; A2.array[i * 4 + 1] = o.col.g; A2.array[i * 4 + 2] = o.col.b; A2.array[i * 4 + 3] = o.rx * 0.13;
          A3.array[i * 4] = flash; A3.array[i * 4 + 1] = o.camo * (o.mode === 'jet' ? 0 : 1); A3.array[i * 4 + 2] = 0.15 + 0.85 * o.camo; A3.array[i * 4 + 3] = o.reach;
        }
      }
      body.end(); trinkets.end();
      if (body.n) { A1.needsUpdate = A2.needsUpdate = A3.needsUpdate = true; }
    },
  };
  return api;
}

// ---- seahorses on seagrass -------------------------------------------------------------------
const SH_COLS = ['#b89a3c', '#9a8a42', '#c8a24a', '#7e8a3a', '#d88a3a', '#a06a3a'].map(C);
const GRASS_SWAY = (t, x, z, y) => Math.sin(t * 1.6 + x * 0.7 + z * 1.3) * 0.09 * y * y;   // must match the grass shader
function createSeahorses(root, world, stats, onSpot, cap = 12) {
  const grassMat = critMat('grass', { side: THREE.DoubleSide,
    vert: 'float gSw = sin(uTime * 1.6 + instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 1.3) * 0.09 * aP.x * aP.x; transformed.x += gSw; transformed.z += gSw * 0.5;' });
  const grass = new Body(root, grassGeo(), grassMat, cap, 'seagrass', { anim: false, fixed: true });
  const hmat = critMat('seahorse', { side: THREE.DoubleSide, vert: 'if (aP.x > 0.5) transformed.x += sin(uTime * 22.0 + aA.x * 5.0 + aP.y * 3.0) * 0.004 * aP.y;' });
  const horses = new Body(root, seahorseGeo(), hmat, cap, 'seahorse', { colors: true, fixed: true });
  const slots = [];
  for (let k = 0; k < cap; k++) slots.push({ on: false, site: null, x: 0, z: 0, y: 0, bh: 0.3, h: 0.3, ang: 0, yaw: 0, look: 0, col: new THREE.Color(), size: 1, mate: -1, shy: 0, watchT: 0, spotted: false, ph: 0 });
  const ground = (x, z) => world.groundAt(x, z);
  const api = {
    slots, cap,
    activate(o, site) {
      const rng = mulberry(site.seed);
      o.on = true; o.site = site; o.x = site.x; o.z = site.z; o.y = ground(o.x, o.z);
      o.bh = 0.2 + rng() * 0.14; o.h = o.bh; o.ang = rng() * TAU; o.yaw = o.ang + Math.PI / 2; o.look = 0; o.shy = 0; o.watchT = 0; o.spotted = false;
      o.col.copy(SH_COLS[(rng() * SH_COLS.length) | 0]); o.size = 0.9 + rng() * 0.45; o.ph = rng() * 10;
      o.mate = site.mate ?? -1;
    },
    deactivate(o) { o.on = false; },
    update(F, rnd) {
      grass.begin(); horses.begin();
      const dt = F.dt, dawn = F.hour > 5.3 && F.hour < 8 ? 1 : 0;
      for (let k = 0; k < cap; k++) {
        const o = slots[k]; if (!o.on) continue;
        const vis = inView(F, o.x, o.y + 0.3, o.z, 1);
        if (vis) grass.put(o.x, o.y - 0.02, o.z, o.ph, 0, 0, 1, 1 + (o.ph % 1) * 0.3, 1);
        const dd = diverDist(F, o.x, o.y + o.h, o.z);
        // shy: when the diver is close it turns its back, slips round the blade and slides down it
        const shyT = F.din && dd < 2.2 ? 1 : 0;
        o.shy += (shyT - o.shy) * lerpK(shyT ? 1.5 : 0.3, dt);
        let angT;
        if (shyT) angT = Math.atan2(o.x - F.dx, o.z - F.dz);   // the far side of the blade
        else angT = o.ang + Math.sin(F.t * 0.13 + o.ph) * 0.02;
        o.ang = turnTo(o.ang, angT, dt * 0.6);
        o.h += (o.bh * (1 - 0.45 * o.shy) - o.h) * lerpK(0.5, dt);
        // a slow look around; a dawn dance with its mate
        let yawT = o.ang + Math.PI / 2 + Math.sin(F.t * 0.35 + o.ph) * 0.6;
        let lift = 0;
        const m = o.mate >= 0 ? slots[o.mate] : null;
        if (dawn && m && m.on && !shyT) { yawT = Math.atan2(m.x - o.x, m.z - o.z); lift = 0.05 + 0.04 * Math.sin(F.t * 1.3); o.dancing = true; } else o.dancing = false;
        if (shyT) yawT = Math.atan2(o.x - F.dx, o.z - F.dz);
        o.yaw = turnTo(o.yaw, yawT, dt * 0.8);
        // being noticed: looked at from close for a moment
        if (!o.spotted && F.din && dd < 4 && lookedAt(F, o.x, o.y + o.h, o.z, 0.985, 6)) { o.watchT += dt; if (o.watchT > 1.0) { o.spotted = true; stats.seahorsesSpotted++; onSpot('seahorse', o); } }
        if (!vis) continue;
        const sw = GRASS_SWAY(F.t, o.x, o.z, o.h);
        const px = o.x + sw + Math.sin(o.ang) * 0.016, pz = o.z + sw * 0.5 + Math.cos(o.ang) * 0.016, py = o.y - 0.02 + o.h - 0.01 + lift;
        const lean = Math.sin(F.t * 1.6 + o.x * 0.7 + o.z * 1.3) * 0.18 * o.h;
        const i = horses.put(px, py, pz, o.yaw, 0.12 + lean * Math.cos(o.yaw), lean * Math.sin(o.yaw), o.size * 1.25);
        horses.a(i, o.ph, 0, 0, 0); horses.col(i, o.col);
      }
      grass.end(); horses.end();
    },
  };
  return api;
}

// ---- morays in reef crevices and wreck holes ----------------------------------------------------
// By day the head and the front third lie out of the den, raised, the mouth opening and closing slowly as it pumps water
// over its gills (breathing, not threatening). A diver who comes close makes it slide back in; one who stays right in
// front of the den, crowding it, may get a lunge (rare: once, then it hides). At night most leave the den and hunt
// slowly along the bottom nearby, nosing into the rock, and go home before dawn. Looks: moray-look.js.
export const MORAY = {
  cap: 6,
  out: [0.26, 0.36],        // how much of the body lies out of the den by day (fraction of its length)
  peekRate: 0.05,           // fraction of the body per second while easing back out after hiding
  raise: 0.3,               // the head's lift (radians) when resting out of the den
  breath: 3.4,              // seconds per breath (one slow open and close of the mouth)
  gape: [0.08, 0.42],       // mouth open (radians) closed .. open while breathing; a lunge opens it to 0.75
  shyD: 1.7, shyClose: 0.35, nearD: 1.2,   // slides back in: closer than nearD, or closer than shyD and coming on faster than shyClose m/s
  hide: [6, 10],            // seconds inside before it peeks out again
  crowdD: 1.05, crowdT: 1.8, lungeCool: 45,  // a lunge: the diver stays within crowdD of the mouth, in front, for crowdT s
  huntChance: 0.75,         // of the morays here, how many go out at night
  huntR: [2.2, 6.5], huntV: 0.32, fleeV: 0.9, fleeD: 2.2,
  wreckSpotted: 0.7, reefSpotted: 0.35,   // chance a den holds a spotted moray (else a green one)
};
function createMorays(root, world, stats, cap = MORAY.cap) {
  const geo = addMorayColours(morayGeometry(1), cap);
  const mat = critMat('moray', {
    side: THREE.DoubleSide,
    vdecl: MORAY_GLSL.vdecl,
    // aA = (gape radians, wave phase, swim, out): the jaw turns about its hinge; the body waves side to side (swim 0..1);
    // behind `out` (fraction of the length out of the den) the body bends down into the den floor and is hidden
    vert: `{ vec3 p = transformed; float t = aP.y;
      if (aP.x > 0.0) { float a = aA.x * aP.x; vec2 d = p.yz - vec2(0.0, -${MORAY_JAW_Z.toFixed(3)}); p.yz = vec2(0.0, -${MORAY_JAW_Z.toFixed(3)}) + vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)); }
      p.x += sin(t * 10.0 - uTime * 3.2 + aA.y) * 0.055 * aA.z * smoothstep(0.04, 0.45, t);
      p.x += sin(uTime * 0.9 + aA.y) * 0.012 * (1.0 - aA.z) * smoothstep(0.0, 0.3, t) * step(t, aA.w);
      float inn = max(0.0, t - aA.w); p.z += inn * 0.6; p.y -= inn * 0.85;
      transformed = p; }`,
    color: MORAY_GLSL.vert,
    fdecl: MORAY_GLSL.fdecl, frag: MORAY_GLSL.frag,
  });
  const body = new Body(root, geo, mat, cap, 'moray', { fixed: true });
  const dens = { rock: new Body(root, denRockGeo(), critMat('denrock', { look: denLook }), cap, 'den-rock', { anim: false, fixed: true }),
    wreck: new Body(root, denWreckGeo(), critMat('denwreck'), cap, 'den-wreck', { anim: false, fixed: true }) };
  const slots = [];
  for (let k = 0; k < cap; k++) slots.push({ on: false, site: null, kind: MORAY_KINDS[0], den: 'rock', rx: 0, ry: 0, rz: 0, ryaw: 0, rs: 1, mx: 0, my: 0, mz: 0, L: 1.4, shade: 1,
    ext: 0, extT: 0.3, mode: 'rest', timer: 0, gape: 0, look: 0, crowd: 0, cool: 0, ph: 0, hunter: false,
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, v: 0, sw: 0, tx: 0, tz: 0, pause: 0, hx: 0, hy: 0, hz: 0 });
  const ground = (x, z) => world.groundAt(x, z);
  /** Den facing: down the slope (the rock face is uphill, the mouth opens over the lower ground), else the site's own. */
  function denYaw(x, z, fallback) {
    const gx = ground(x + 1.2, z) - ground(x - 1.2, z), gz = ground(x, z + 1.2) - ground(x, z - 1.2);
    return Math.hypot(gx, gz) > 0.25 ? Math.atan2(-gx, -gz) : fallback;
  }
  const api = {
    slots, cap, body, dens,
    activate(o, site) {
      const rng = mulberry(site.seed);
      o.on = true; o.site = site; o.den = site.zone === 'wreck' ? 'wreck' : 'rock';
      o.kind = MORAY_KINDS[rng() < (o.den === 'wreck' ? MORAY.wreckSpotted : MORAY.reefSpotted) ? 1 : 0];
      const sp = o.kind.id === 'greenmoray' ? CRITTER_DATA.find((e) => e.id === 'greenmoray') : ALL_SPECIES.find((e) => e.id === o.kind.id);
      const size = (sp && sp.size) || [1.2, 1.8];
      o.L = size[0] + (size[1] - size[0]) * rng(); o.shade = 0.88 + rng() * 0.24;
      o.rs = 0.75 + o.L * 0.22 + rng() * 0.12;
      o.ryaw = denYaw(site.x, site.z, site.yaw ?? rng() * TAU);
      o.rx = site.x; o.rz = site.z; o.ry = ground(o.rx, o.rz);   // the den's mouth sits on the floor; its rocks reach DEN_SINK below
      // where the floor falls away under a rock, settle the whole den a little (at most 0.12 m) so that rock is in the sand too
      let sink = 0;
      for (const [lx, ly, lz, , lsy, , onFloor] of DEN_LUMPS) {
        if (!onFloor) continue;
        const x = o.rx + (Math.cos(o.ryaw) * lx + Math.sin(o.ryaw) * lz) * o.rs, z = o.rz + (-Math.sin(o.ryaw) * lx + Math.cos(o.ryaw) * lz) * o.rs;
        sink = Math.max(sink, o.ry + (ly - lsy) * o.rs + 0.08 - ground(x, z));
      }
      o.ry -= Math.min(0.12, sink);
      o.mx = o.rx; o.mz = o.rz; o.my = o.ry + DEN_MOUTH_Y * o.rs;
      o.ext = MORAY.out[0]; o.extT = MORAY.out[0] + rng() * (MORAY.out[1] - MORAY.out[0]); o.mode = 'rest'; o.timer = 4 + rng() * 6;
      o.ph = rng() * 10; o.cool = 0; o.look = 0; o.crowd = 0; o.gape = 0; o.hunter = rng() < MORAY.huntChance; o.sw = 0; o.v = 0;
    },
    deactivate(o) { o.on = false; },
    update(F, rnd) {
      body.begin(); dens.rock.begin(); dens.wreck.begin();
      const dt = F.dt, night = sstep(0.4, 0.8, F.night);
      for (const o of slots) {
        if (!o.on) continue;
        if (inView(F, o.rx, o.ry, o.rz, 1.8 * o.rs)) dens[o.den].put(o.rx, o.ry, o.rz, o.ryaw, 0, 0, o.rs, o.rs, o.rs);
        const fx = Math.sin(o.ryaw), fz = Math.cos(o.ryaw);
        o.cool = Math.max(0, o.cool - dt); o.timer -= dt;
        const inDen = o.mode === 'rest' || o.mode === 'back' || o.mode === 'peek' || o.mode === 'lunge';
        if (inDen) {
          const dd = diverDist(F, o.mx, o.my, o.mz), cl = closing(F, o.mx, o.my, o.mz, dd);
          const front = F.din && dd > 0.01 ? ((F.dx - o.mx) * fx + (F.dz - o.mz) * fz) / dd : -1;
          // crowding: a diver hanging right in front of the den
          if (F.din && dd < MORAY.crowdD && front > 0.25) o.crowd += dt; else o.crowd = Math.max(0, o.crowd - dt * 2);
          if (o.mode !== 'lunge' && o.crowd > MORAY.crowdT && o.cool <= 0) { o.mode = 'lunge'; o.timer = 0.5; o.extT = Math.min(0.62, MORAY.out[1] + 0.9 / o.L); stats.lunges++; o.crowd = 0; }
          else if ((o.mode === 'rest' || o.mode === 'peek') && F.din && (dd < MORAY.nearD || (dd < MORAY.shyD && cl > MORAY.shyClose))) { o.mode = 'back'; o.timer = MORAY.hide[0] + rnd() * (MORAY.hide[1] - MORAY.hide[0]); o.extT = -0.02; }
          if (o.mode === 'lunge' && o.timer <= 0) { o.mode = 'back'; o.timer = MORAY.hide[1] + rnd() * 4; o.extT = -0.02; o.cool = MORAY.lungeCool; }
          else if (o.mode === 'back' && o.timer <= 0 && !(F.din && dd < MORAY.nearD)) { o.mode = 'peek'; }
          else if (o.mode === 'peek') { o.extT = Math.min(o.extT + dt * MORAY.peekRate, MORAY.out[1]); if (o.ext >= MORAY.out[0]) { o.mode = 'rest'; o.timer = 5 + rnd() * 8; } }
          else if (o.mode === 'rest' && o.timer <= 0) {   // shuffles a little in and out; at night a hunter leaves
            if (night > 0.6 && o.hunter && !(F.din && dd < 4)) { o.mode = 'leave'; o.yaw = o.ryaw; }
            else { o.extT = MORAY.out[0] + rnd() * (MORAY.out[1] - MORAY.out[0]); o.timer = 6 + rnd() * 9; }
          }
          if (o.mode === 'peek' && o.extT < 0.02) o.extT = 0.02;
          o.ext += (o.extT - o.ext) * lerpK(o.mode === 'lunge' ? 16 : o.mode === 'back' ? 4 : 1.1, dt);
          // breathing gape (slow), wide on the lunge; the head turns to watch a diver
          const br = 0.5 + 0.5 * Math.sin(F.t * TAU / MORAY.breath + o.ph);
          const gT = o.mode === 'lunge' ? 0.75 : MORAY.gape[0] + (MORAY.gape[1] - MORAY.gape[0]) * br * br;
          o.gape += (gT - o.gape) * lerpK(o.mode === 'lunge' ? 12 : 4, dt);
          const lookT = F.din && dd < 6 && o.mode !== 'lunge' ? clamp(wrapA(Math.atan2(F.dx - o.mx, F.dz - o.mz) - o.ryaw), -0.6, 0.6) : Math.sin(F.t * 0.25 + o.ph) * 0.3;
          o.look += (lookT - o.look) * lerpK(1.5, dt);
          o.sw += (0 - o.sw) * lerpK(2, dt);
          if (o.ext < 0.005) continue;   // all the way in
          const yaw = o.ryaw + o.look * clamp(o.ext * 3, 0, 1), pitch = o.mode === 'lunge' ? 0.08 : MORAY.raise * clamp(o.ext * 3, 0, 1);
          const e = o.ext * o.L, ce = Math.cos(pitch);
          o.hx = o.mx + Math.sin(yaw) * ce * e; o.hy = o.my + Math.sin(pitch) * e; o.hz = o.mz + Math.cos(yaw) * ce * e;
          if (!inView(F, o.hx, o.hy, o.hz, 0.6 + e)) continue;
          const i = body.put(o.hx, o.hy, o.hz, yaw, -pitch, 0, o.L);
          body.a(i, o.gape, o.ph, o.sw, o.ext); if (i >= 0) setMorayColours(geo, i, o.kind, o.shade);
          continue;
        }
        // ---- out of the den: leave, hunt along the bottom, come home, back in
        const dd = diverDist(F, o.x, o.y, o.z);
        if (o.mode === 'leave') {
          o.ext = Math.min(1.08, o.ext + dt * 0.18);
          const e = o.ext * o.L; o.yaw = o.ryaw; o.pitch = MORAY.raise * 0.3;
          o.x = o.mx + fx * e; o.z = o.mz + fz * e; o.y = Math.max(o.my, ground(o.x, o.z) + 0.07 * o.L);
          o.sw += (0.5 - o.sw) * lerpK(2, dt);
          if (o.ext >= 1.08) { o.mode = 'hunt'; o.timer = 0; o.v = MORAY.huntV * 0.5; o.ext = 2; }
        } else if (o.mode === 'hunt' || o.mode === 'flee') {
          if (F.din && dd < MORAY.fleeD && o.mode !== 'flee') { o.mode = 'flee'; o.timer = 3; const l = Math.max(dd, 0.1); o.tx = o.x + (o.x - F.dx) / l * 5; o.tz = o.z + (o.z - F.dz) / l * 5; }
          if (o.mode === 'flee' && o.timer <= 0) { o.mode = 'hunt'; o.timer = 0; }
          if (o.mode === 'hunt' && o.timer <= 0) {   // the next crevice to look into, round its den
            const a = rnd() * TAU, r = MORAY.huntR[0] + rnd() * (MORAY.huntR[1] - MORAY.huntR[0]);
            o.tx = o.rx + Math.sin(a) * r; o.tz = o.rz + Math.cos(a) * r; o.timer = 9 + rnd() * 8; o.pause = 0;
          }
          if (night < 0.3 && o.mode === 'hunt') { o.mode = 'home'; }
          const ex = o.tx - o.x, ez = o.tz - o.z, l = Math.hypot(ex, ez);
          if (l < 0.4 && o.mode === 'hunt' && o.pause <= 0) o.pause = 2 + rnd() * 3;   // noses about where it got to
          o.pause = Math.max(0, o.pause - dt);
          const vT = o.mode === 'flee' ? MORAY.fleeV : o.pause > 0 ? 0 : MORAY.huntV;
          o.v += (vT - o.v) * lerpK(1.5, dt);
          if (l > 0.05) o.yaw = turnTo(o.yaw, Math.atan2(ex, ez), dt * (o.mode === 'flee' ? 1.6 : 0.7));
        } else if (o.mode === 'home') {   // to a point in front of the den, then turn to face out and back in
          const px = o.mx + fx * (o.L + 0.2), pz = o.mz + fz * (o.L + 0.2), ex = px - o.x, ez = pz - o.z, l = Math.hypot(ex, ez);
          if (l > 0.25) { o.yaw = turnTo(o.yaw, Math.atan2(ex, ez), dt * 0.9); o.v += (Math.min(MORAY.huntV, l * 0.5 + 0.05) - o.v) * lerpK(1.5, dt); }
          else { o.v = 0; o.yaw = turnTo(o.yaw, o.ryaw, dt * 0.6); if (Math.abs(wrapA(o.yaw - o.ryaw)) < 0.05) { o.mode = 'enter'; o.ext = (o.L + 0.2) / o.L; } }
        } else if (o.mode === 'enter') {   // backs in, tail first
          o.ext -= dt * 0.16; o.yaw = o.ryaw;
          const e = o.ext * o.L; o.x = o.mx + fx * e; o.z = o.mz + fz * e; o.y = Math.max(o.my, ground(o.x, o.z) + 0.07 * o.L);
          if (o.ext <= MORAY.out[1]) { o.mode = 'rest'; o.timer = 10 + rnd() * 10; o.extT = MORAY.out[0] + rnd() * 0.08; }
        }
        if (o.mode === 'hunt' || o.mode === 'flee' || o.mode === 'home') {
          o.x += Math.sin(o.yaw) * o.v * dt; o.z += Math.cos(o.yaw) * o.v * dt;
          const g = ground(o.x, o.z), gb = ground(o.x - Math.sin(o.yaw) * o.L * 0.6, o.z - Math.cos(o.yaw) * o.L * 0.6);
          o.y += (Math.max(g, gb) + 0.07 * o.L - o.y) * lerpK(3, dt); o.y = Math.min(o.y, TIDE.y - 0.4);
          o.pitch += (Math.atan2(g - gb, o.L * 0.6) - o.pitch) * lerpK(2, dt);
          o.sw += ((o.v > 0.05 ? 1 : 0.25) - o.sw) * lerpK(2, dt);
        }
        const br = 0.5 + 0.5 * Math.sin(F.t * TAU / MORAY.breath + o.ph);
        o.gape += (MORAY.gape[0] + (MORAY.gape[1] - MORAY.gape[0]) * 0.6 * br * br - o.gape) * lerpK(4, dt);
        o.hx = o.x; o.hy = o.y; o.hz = o.z;
        if (!inView(F, o.x, o.y, o.z, o.L + 0.5)) continue;
        const i = body.put(o.x, o.y, o.z, o.yaw, -o.pitch, 0, o.L);
        body.a(i, o.gape, o.ph, o.sw, o.mode === 'leave' || o.mode === 'enter' ? o.ext : 2); if (i >= 0) setMorayColours(geo, i, o.kind, o.shade);
      }
      body.end(); dens.rock.end(); dens.wreck.end();
    },
  };
  return api;
}

// ---- rays buried in the sand -----------------------------------------------------------------
function createRays(root, world, fx, stats, cap = 5) {
  const sp = specById('stingray') ?? specById('reef-stingray');
  const fish = new FishBody(root, sp, cap, 'ray');
  const cover = new Body(root, sandCoverGeo(), critMat('raycover', { vert: 'if (aP.x > 0.5) transformed.y += 0.01 * sin(uTime * 0.9 + aA.x);' }), cap, 'raycover', { fixed: true });
  const L = fish.len || 1.6;
  const slots = [];
  for (let k = 0; k < cap; k++) slots.push({ on: false, site: null, x: 0, y: 0, z: 0, yaw: 0, mode: 'buried', timer: 0, v: 0, vy: 0, bury: 1, flap: 0, ph: 0, size: 1, tx: 0, tz: 0, puffT: 0 });
  const ground = (x, z) => world.groundAt(x, z);
  const api = {
    slots, cap,
    activate(o, site) {
      const rng = mulberry(site.seed);
      o.on = true; o.site = site; o.x = site.x; o.z = site.z; o.y = ground(o.x, o.z); o.yaw = rng() * TAU; o.mode = 'buried'; o.bury = 1; o.v = 0; o.vy = 0;
      o.size = (0.75 + rng() * 0.45) / L; o.ph = rng() * 10; o.flap = 0;
    },
    deactivate(o) { o.on = false; },
    update(F, rnd) {
      fish.begin(); cover.begin();
      const dt = F.dt;
      for (const o of slots) {
        if (!o.on) continue;
        const R = o.size * L, dd = diverDist(F, o.x, o.y, o.z);
        const above = F.din && Math.hypot(F.dx - o.x, F.dz - o.z) < R * 1.2 && F.dy - o.y < 2.2;
        o.timer -= dt;
        if (o.mode === 'buried' || o.mode === 'bury') {
          if (F.din && (dd < 1.4 + R || above || (dd < 4 && F.dsp > 1.4))) {   // burst out in a cloud of sand, away from the diver
            o.mode = 'burst'; o.timer = 0.8; o.bury = 0; stats.bursts++;
            const l = Math.max(Math.hypot(o.x - F.dx, o.z - F.dz), 0.01);
            o.yaw = Math.atan2((o.x - F.dx) / l, (o.z - F.dz) / l) + (rnd() - 0.5) * 0.6;
            o.v = 2.8; o.vy = 1.1;
            fx.sand(o.x, o.y, o.z, 14, 1.4, 0.8 * R + 0.4);
          }
        }
        if (o.mode === 'burst' || o.mode === 'glide') {
          if (o.mode === 'burst' && o.timer <= 0) { o.mode = 'glide'; o.timer = 5 + rnd() * 4; }
          // glide off, curving back toward its patch when it strays
          const sx = o.site.x - o.x, sz = o.site.z - o.z;
          if (Math.hypot(sx, sz) > 16) o.yaw = turnTo(o.yaw, Math.atan2(sx, sz), dt * 0.6);
          else o.yaw += Math.sin(F.t * 0.3 + o.ph) * dt * 0.2;
          o.v += (1.1 - o.v) * lerpK(0.5, dt);
          const g = ground(o.x, o.z), ty = g + 0.6;
          o.vy += ((ty - o.y) * 1.2 - o.vy) * lerpK(2, dt);
          o.x += Math.sin(o.yaw) * o.v * dt; o.z += Math.cos(o.yaw) * o.v * dt; o.y = Math.min(o.y + o.vy * dt, TIDE.y - 0.3);
          o.flap += (1 - o.flap) * lerpK(4, dt);
          if (o.mode === 'glide' && o.timer <= 0) { o.mode = 'settle'; }
        } else if (o.mode === 'settle') {   // drops to the sand
          o.v += (0 - o.v) * lerpK(1.5, dt); o.x += Math.sin(o.yaw) * o.v * dt; o.z += Math.cos(o.yaw) * o.v * dt;
          const g = ground(o.x, o.z); o.y += (g + 0.02 - o.y) * lerpK(2, dt); o.flap += (0.3 - o.flap) * lerpK(2, dt);
          if (o.y - g < 0.06) { o.mode = 'bury'; o.timer = 2.4; o.puffT = 0; }
        } else if (o.mode === 'bury') {   // wriggles and flicks sand over its back
          o.y = ground(o.x, o.z); o.flap = 0.5 + 0.5 * Math.sin(F.t * 9);
          o.puffT -= dt; if (o.puffT <= 0) { o.puffT = 0.7; fx.sand(o.x + (rnd() - 0.5) * R * 0.6, o.y, o.z + (rnd() - 0.5) * R * 0.6, 3, 0.4, 0.4 * R + 0.2); }
          o.bury = Math.min(1, o.bury + dt / 2.4);
          if (o.timer <= 0) { o.mode = 'buried'; o.bury = 1; stats.reburied++; }
        } else if (o.mode === 'buried') { o.flap += (0 - o.flap) * lerpK(3, dt); o.y = ground(o.x, o.z); }
        if (!inView(F, o.x, o.y, o.z, R)) continue;
        o.ph += dt * (0.6 + 1.6 * o.flap) * TAU * 0.55;
        const sunk = o.bury * 0.06 * R;
        fish.put(o.x, o.y + 0.03 - sunk, o.z, o.yaw, o.mode === 'burst' ? -0.25 : 0, 0, o.size, o.ph, o.flap, o);
        if (o.bury > 0.02) { const j = cover.put(o.x, o.y - 0.01, o.z, o.yaw, 0, 0, R * (0.6 + 0.4 * o.bury), R * o.bury, R * (0.6 + 0.4 * o.bury)); cover.a(j, o.ph, 0, 0, 0); }
      }
      fish.end(); cover.end();
    },
  };
  return api;
}

// ---- cleaner stations: shrimp and wrasse service big fish that wait their turn -----------------
const DIVER_Q = 9;   // the diver's id in a station queue
const CLIENT_IDS = ['snapper', 'bluestripesnapper'];   // the big fish that queue at a station, the first the region lists
function createCleaners(root, world, stats, rocks, onEvent, cap = 2) {
  const shrimpMat = critMat('shrimp', { vert: 'if (aP.x > 0.0) transformed.x += sin(uTime * 7.0 + aP.y * 1.7 + aA.x) * 0.03 * aP.x;' });
  const shrimp = new Body(root, shrimpGeo(), shrimpMat, cap * 5, 'cleanershrimp', { fixed: true });
  const wmat = critMat('wrasse', { vert: 'transformed.x += sin(uTime * 18.0 + aA.x - position.z * 6.0) * 0.06 * aP.x;' });
  const wrasse = new Body(root, tinyFishGeo(), wmat, cap * 4, 'cleanerwrasse', { colors: true });
  // The clients are a snapper of the region (red snapper at home, bluestripe in the far coral chain): one body per species,
  // built when a region first needs it. None listed: no clients come.
  const bodies = new Map(); let clientKey = null, sp = null, clientsFish = null;
  function clientBody() {
    const key = regionSpeciesKey(); if (key === clientKey && clientsFish) return clientsFish;
    clientKey = key;
    const pick = CLIENT_IDS.map((id) => speciesById(id)).find((q) => q && livesHere(q)) ?? null;
    if (clientsFish && (!pick || pick !== sp)) { clientsFish.begin(); clientsFish.end(); }   // (the last region's fish leave with it)
    sp = pick; if (!sp) { clientsFish = null; api.clientSp = null; api.clientMesh = null; return null; }
    if (!bodies.has(sp.id)) bodies.set(sp.id, new FishBody(root, sp, cap * 3, 'clients'));
    clientsFish = bodies.get(sp.id); api.clientSp = sp; api.clientMesh = clientsFish.mesh;
    return clientsFish;
  }
  const cW = C('#3fa8ff');
  const slots = [];
  for (let k = 0; k < cap; k++) slots.push({ on: false, site: null, rx: 0, ry: 0, rz: 0, rs: 1.2, yaw: 0, cx: 0, cy: 0, cz: 0, queue: [], cleaning: -1, cleanT: 0, spawnT: 0, hold: 0, diverQ: false, diverIn: false, diverCool: 0, served: 0,
    clients: Array.from({ length: 3 }, () => ({ mode: 'away', x: 0, y: 0, z: 0, yaw: 0, v: 0, timer: 0, ph: 0, size: 1, fx: 0, fz: 0, pitch: 0 })),
    shrimp: Array.from({ length: 5 }, () => ({ x: 0, y: 0, z: 0, yaw: 0, hx: 0, hy: 0, hz: 0, ph: 0 })),
    wrasse: Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, yaw: 0, ph: 0 })) });
  const ground = (x, z) => world.groundAt(x, z);
  const _t = { x: 0, y: 0, z: 0 };
  function queuePos(S, k) {
    const a = S.yaw + (k % 2 ? 0.5 : -0.5), r = 2.0 + k * 1.2;
    _t.x = S.cx + Math.sin(a) * r; _t.z = S.cz + Math.cos(a) * r; _t.y = Math.max(S.cy + 0.25 * k, ground(_t.x, _t.z) + 0.8); return _t;
  }
  function steer(c, tx, ty, tz, dt, vmax, face = null) {
    const dx = tx - c.x, dy = ty - c.y, dz = tz - c.z, l = Math.hypot(dx, dz);
    const vT = Math.min(vmax, l * 0.6);
    c.v += (vT - c.v) * lerpK(1.5, dt);
    if (l > 0.3) c.yaw = turnTo(c.yaw, Math.atan2(dx, dz), dt * 1.5); else if (face != null) c.yaw = turnTo(c.yaw, face, dt * 1.0);
    c.x += Math.sin(c.yaw) * c.v * dt; c.z += Math.cos(c.yaw) * c.v * dt; c.y += dy * lerpK(1.2, dt);
    return l < 0.4;
  }
  const api = {
    slots, cap,
    activate(S, site) {
      const rng = mulberry(site.seed);
      S.on = true; S.site = site; S.rx = site.x; S.rz = site.z; S.rs = 1.1 + rng() * 0.3; S.ry = seatY(world, site.x, site.z, 0.85 * S.rs);   // seated on the lowest floor under it S.yaw = rng() * TAU;
      S.cx = S.rx + Math.sin(S.yaw) * S.rs * 1.25; S.cz = S.rz + Math.cos(S.yaw) * S.rs * 1.25; S.cy = S.ry + 0.55 * S.rs;
      S.queue.length = 0; S.cleaning = -1; S.spawnT = 1; S.hold = 0; S.diverQ = false; S.diverIn = false; S.diverCool = 0;
      S.clients.forEach((c, i) => { c.mode = i < 2 ? 'wait' : 'away'; c.timer = 3 + rng() * 8; c.size = 1.3 + rng() * 0.5; c.ph = rng() * 10; c.v = 0; });
      for (let i = 0; i < 2; i++) { S.queue.push(i); const q = queuePos(S, i), c = S.clients[i]; c.x = q.x; c.y = q.y; c.z = q.z; c.yaw = Math.atan2(S.cx - q.x, S.cz - q.z); }
      S.shrimp.forEach((s, i) => { const a = S.yaw + (i - 2) * 0.35; s.hx = S.rx + Math.sin(a) * S.rs * 0.88; s.hz = S.rz + Math.cos(a) * S.rs * 0.88; s.hy = S.ry + (0.25 + (i % 3) * 0.15) * S.rs; s.x = s.hx; s.y = s.hy; s.z = s.hz; s.yaw = a; s.ph = rng() * 10; });
      S.wrasse.forEach((w, i) => { w.ph = rng() * 10 + i; w.x = S.cx; w.y = S.cy; w.z = S.cz; });
    },
    deactivate(S) { S.on = false; },
    /** The client fish are real red snapper: a spear takes one (spearNear). It leaves the station, the others in line swim off,
     *  and the station gets its next customer from the blue a few minutes later. */
    clientSp: null, clientMesh: null,
    take(S, i, rnd) {
      const c = S.clients[i]; if (!c || c.mode === 'away') return;
      c.mode = 'away'; c.timer = 150 + rnd() * 90;
      const q = S.queue.indexOf(i); if (q >= 0) S.queue.splice(q, 1);
      if (S.cleaning === i) S.cleaning = -1;
      for (let j = 0; j < S.clients.length; j++) {
        const o = S.clients[j]; if (j === i || o.mode === 'away' || o.mode === 'leave') continue;
        const k = S.queue.indexOf(j); if (k >= 0) S.queue.splice(k, 1); if (S.cleaning === j) S.cleaning = -1;
        o.mode = 'leave'; o.timer = 9; const a = Math.atan2(o.x - S.cx, o.z - S.cz) + (rnd() - 0.5) * 0.8; o.fx = S.cx + Math.sin(a) * 26; o.fz = S.cz + Math.cos(a) * 26;
      }
      stats.clientsTaken = (stats.clientsTaken || 0) + 1;
    },
    update(F, rnd) {
      const clientsFish = clientBody();
      shrimp.begin(); wrasse.begin(); if (clientsFish) clientsFish.begin();
      const dt = F.dt;
      for (const S of slots) {
        if (!S.on) continue;
        rocks.put(S.rx, S.ry - 0.15, S.rz, S.yaw + 2, 0, 0, S.rs, S.rs * 1.25, S.rs);
        // ---- the diver: hover still beside the station to join the queue
        const dd = diverDist(F, S.cx, S.cy, S.cz);
        S.diverCool = Math.max(0, S.diverCool - dt);
        if (F.din && dd < 2.6 && F.dsp < 0.5 && !S.diverQ && !S.diverIn && S.diverCool <= 0) { S.hold += dt; if (S.hold > 2) { S.queue.push(DIVER_Q); S.diverQ = true; onEvent('queue', S); } } else if (!S.diverQ) S.hold = 0;
        if ((S.diverQ || S.diverIn) && (!F.din || dd > 4)) { const i = S.queue.indexOf(DIVER_Q); if (i >= 0) S.queue.splice(i, 1); S.diverQ = false; if (S.diverIn) { S.diverIn = false; S.cleaning = -1; } }
        // ---- next in line
        if (S.cleaning < 0 && S.queue.length) {
          const h = S.queue[0];
          if (h === DIVER_Q) { S.queue.shift(); S.diverQ = false; S.diverIn = true; S.cleaning = DIVER_Q; S.cleanT = 7; onEvent('turn', S); }
          else if (S.clients[h].mode === 'wait') { S.queue.shift(); S.cleaning = h; S.clients[h].mode = 'clean'; S.cleanT = 9 + rnd() * 6; }
        }
        if (S.cleaning >= 0) {
          S.cleanT -= dt;
          if (S.cleanT <= 0) {
            if (S.cleaning === DIVER_Q) { S.diverIn = false; S.diverCool = 30; stats.cleanedDiver++; onEvent('cleaned', S); }
            else { const c = S.clients[S.cleaning]; c.mode = 'leave'; c.timer = 9; const a = S.yaw + (rnd() - 0.5) * 2.4; c.fx = S.cx + Math.sin(a) * 26; c.fz = S.cz + Math.cos(a) * 26; stats.cleanedFish++; }
            S.cleaning = -1;
          }
        }
        // new customers arrive from the blue
        S.spawnT -= dt;
        if (S.spawnT <= 0 && clientsFish) {
          S.spawnT = 4;
          for (let i = 0; i < 3; i++) {
            const c = S.clients[i]; if (c.mode !== 'away' || c.timer > 0) continue;
            const a = S.yaw + (rnd() - 0.5) * 2.4; c.x = S.cx + Math.sin(a) * 24; c.z = S.cz + Math.cos(a) * 24; c.y = Math.max(S.cy + 1, ground(c.x, c.z) + 1.2);
            c.mode = 'arrive'; c.v = 1; c.yaw = a + Math.PI; S.queue.push(i); break;
          }
        }
        // ---- clients
        const vis = inView(F, S.cx, S.cy, S.cz, 8);
        for (let i = 0; i < 3; i++) {
          const c = S.clients[i];
          if (c.mode === 'away') { c.timer -= dt; continue; }
          let pitchT = 0, amp = 0.5;
          if (c.mode === 'arrive' || c.mode === 'wait') {
            const qi = S.queue.indexOf(i); const q = queuePos(S, Math.max(0, qi));
            const there = steer(c, q.x, q.y, q.z, dt, 1.4, Math.atan2(S.cx - q.x, S.cz - q.z));
            if (c.mode === 'arrive' && there) c.mode = 'wait';
            if (c.mode === 'wait') { c.y += Math.sin(F.t * 0.8 + c.ph) * 0.05 * dt; amp = 0.25; }
          } else if (c.mode === 'clean') {   // hangs still, head up, while it is cleaned
            steer(c, S.cx, S.cy + 0.1, S.cz, dt, 0.6, S.yaw + Math.PI * 0.5);
            pitchT = -0.45; amp = 0.12;
          } else if (c.mode === 'leave') {
            steer(c, c.fx, S.cy + 1.5, c.fz, dt, 1.8); c.timer -= dt; amp = 1;
            if (c.timer <= 0) { c.mode = 'away'; c.timer = 5 + rnd() * 12; }
          }
          c.pitch += (pitchT - c.pitch) * lerpK(1.5, dt);
          c.ph += dt * (2 + c.v * 6);
          if (clientsFish && vis && inView(F, c.x, c.y, c.z, 1)) { const sl = clientsFish.put(c.x, c.y, c.z, c.yaw, c.pitch, 0, c.size, c.ph, amp, c); if (sl >= 0) { c.dslot = sl; c.dseen = F.t; } }   // (where it is drawn: spearNear)
        }
        // ---- the cleaners: where the work is
        let wx = S.cx, wy = S.cy, wz = S.cz, wr = 0.5, wl = 0, wyaw = 0;
        if (S.cleaning === DIVER_Q) { wx = F.dx + Math.sin(F.dyaw) * 0.45; wy = F.dy - 0.1; wz = F.dz + Math.cos(F.dyaw) * 0.45; wr = 0.35; }
        else if (S.cleaning >= 0) { const c = S.clients[S.cleaning]; wx = c.x; wy = c.y; wz = c.z; wr = 0.18 * c.size; wl = 0.35 * c.size; wyaw = c.yaw; }
        for (let i = 0; i < 5; i++) {
          const s = S.shrimp[i]; let tx = s.hx, ty = s.hy, tz = s.hz;
          if (S.cleaning >= 0 && i < 3) { const a = F.t * 0.7 + i * 2.1; tx = wx + Math.sin(wyaw) * (wl * 0.6 - i * 0.12) + Math.cos(a) * wr * 0.7; ty = wy + 0.05 + Math.sin(a) * wr * 0.4; tz = wz + Math.cos(wyaw) * (wl * 0.6 - i * 0.12) - Math.sin(a) * wr * 0.7; }
          const k = lerpK(S.cleaning >= 0 ? 2.5 : 1.5, dt);
          const ox = s.x; s.x += (tx - s.x) * k; s.y += (ty - s.y) * k; s.z += (tz - s.z) * k;
          if (Math.abs(s.x - ox) > 0.002) s.yaw = Math.atan2(tx - s.x, tz - s.z);
          if (vis) { const j = shrimp.put(s.x, s.y, s.z, s.yaw, -0.4, 0, 1.4); shrimp.a(j, s.ph, 0, 0, 0); }
        }
        for (let i = 0; i < 4; i++) {
          const w = S.wrasse[i], a = F.t * (S.cleaning >= 0 ? 2.4 : 1.3) + w.ph;
          const r = S.cleaning >= 0 ? wr + 0.12 : 0.45 + 0.2 * Math.sin(a * 0.7);
          const tx = wx + Math.cos(a) * r + Math.sin(wyaw) * Math.sin(a * 1.7) * wl, ty = wy + Math.sin(a * 2.3) * 0.25, tz = wz + Math.sin(a) * r + Math.cos(wyaw) * Math.sin(a * 1.7) * wl;
          const px = w.x, pz = w.z; const k = lerpK(5, dt);
          w.x += (tx - w.x) * k; w.y += (ty - w.y) * k; w.z += (tz - w.z) * k;
          if (Math.hypot(w.x - px, w.z - pz) > 1e-4) w.yaw = Math.atan2(w.x - px, w.z - pz);
          if (vis) { const j = wrasse.put(w.x, w.y, w.z, w.yaw, Math.sin(a * 2.3) * 0.3, 0, 0.11); wrasse.a(j, w.ph * 5, 0, 0, 0); wrasse.col(j, cW); }
        }
      }
      shrimp.end(); wrasse.end(); if (clientsFish) clientsFish.end();
    },
  };
  return api;
}

// A station client's spear radius per metre of drawn length: sealife.fishNear's max(halfW, halfH) * 1.3, so a station snapper is
// as easy to hit where it is drawn as the same snapper in a school (it was 0.3 * its real length: about half the drawn body).
const clientR = (sp) => { const B = sp.body; return Math.max(B && B.depth ? Math.max(...B.depth) : 0.25, B && B.width ? Math.max(...B.width) : 0.1) * 0.5 * 1.3; };

// ---- curious followers: a grouper or a batfish that tags along --------------------------------
const FOLLOW = { grouper: { vmax: 2.4, size: 1.0, depth: 1.2 }, batfish: { vmax: 2.1, size: 1.0, depth: 1.6 } };
function createFollowers(root, world, stats, memory, onEvent, cap = { grouper: 2, batfish: 2 }) {
  const bodies = {
    grouper: new FishBody(root, critterSpecies('nassaugrouper', 'goliath'), cap.grouper, 'grouper'),
    batfish: new FishBody(root, critterSpecies('batfish', 'permit'), cap.batfish, 'batfish'),
  };
  const slots = [];
  for (const kind of ['grouper', 'batfish']) for (let k = 0; k < cap[kind]; k++) slots.push({ on: false, kind, site: null, friend: null, hx: 0, hy: 0, hz: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, v: 0,
    mode: 'home', timer: 0, lostT: 0, fastT: 0, followT: 0, cool: 0, ph: 0, size: 1, side: 1, borrowed: false, amp: 0.5, maxFollow: 60 });
  const ground = (x, z) => world.groundAt(x, z);
  function swimTo(o, tx, ty, tz, dt, vmax, faceYaw = null) {
    const dx = tx - o.x, dy = ty - o.y, dz = tz - o.z, l = Math.hypot(dx, dz);
    const vT = Math.min(vmax, l * 0.8);
    o.v += (vT - o.v) * lerpK(1.6, dt);
    if (l > 0.35 || faceYaw == null) o.yaw = turnTo(o.yaw, Math.atan2(dx, dz), dt * (1.2 + o.v * 0.6));
    else o.yaw = turnTo(o.yaw, faceYaw, dt * 0.9);
    o.x += Math.sin(o.yaw) * o.v * dt; o.z += Math.cos(o.yaw) * o.v * dt;
    const g = ground(o.x, o.z);
    o.y += (clamp(ty, g + 0.6, TIDE.y - 0.6) - o.y) * lerpK(1.4, dt);
    o.pitch += (clamp(-dy * 0.3, -0.4, 0.4) - o.pitch) * lerpK(2, dt);
    return l;
  }
  const api = {
    slots, bodies,
    activate(o, site) {
      const rng = mulberry(site.seed);
      o.on = true; o.site = site; o.friend = site.friend ?? null; o.borrowed = false;
      const g = ground(site.x, site.z);
      o.hx = site.x; o.hz = site.z; o.hy = Math.min(-0.8, g + FOLLOW[o.kind].depth);
      o.x = o.hx; o.y = o.hy; o.z = o.hz; o.yaw = rng() * TAU; o.v = 0; o.mode = 'home'; o.cool = 0; o.ph = rng() * 10; o.side = rng() < 0.5 ? -1 : 1;
      o.size = (o.kind === 'grouper' ? 0.85 + rng() * 0.25 : 0.9 + rng() * 0.2) * (o.friend ? 1.12 : 1);
    },
    deactivate(o) { if (!o.borrowed) o.on = false; },
    byFriend(id) { return slots.find((o) => o.on && o.friend === id) ?? null; },
    update(F, rnd) {
      for (const k in bodies) bodies[k].begin();
      const dt = F.dt;
      for (const o of slots) {
        if (!o.on) continue;
        const B = FOLLOW[o.kind], trust = o.friend && memory ? memory.trust(o.friend) : 0;
        const dd = diverDist(F, o.x, o.y, o.z);
        if (o.friend && memory && F.din && dd < 8 && !o.borrowed) memory.seen(o.friend, dd, dt);
        o.cool = Math.max(0, o.cool - dt);
        const detect = 9 + 16 * trust, inspect = 3.6 - 2.2 * trust;
        let amp = 0.5;
        if (o.borrowed) { amp = 0.4 + o.v * 0.4; }
        else if (o.mode === 'home') {   // a slow lap round its patch
          const a = F.t * 0.12 + o.ph;
          swimTo(o, o.hx + Math.sin(a) * 2.2, o.hy + Math.sin(a * 1.7) * 0.3, o.hz + Math.cos(a) * 2.2, dt, 0.5);
          amp = 0.35;
          if (F.din && dd < detect && o.cool <= 0) { o.mode = 'approach'; o.timer = 20; }
        } else if (o.mode === 'approach' || o.mode === 'follow') {
          if (!F.din) { o.lostT += dt * 2; }
          // keep station a little behind and to one side of the diver, eyes on them
          const hv = Math.hypot(F.dvx, F.dvz), hx = hv > 0.25 ? F.dvx / hv : Math.sin(F.dyaw), hz = hv > 0.25 ? F.dvz / hv : Math.cos(F.dyaw);
          const back = o.mode === 'approach' ? -inspect : hv > 0.25 ? -(1.2 + 1.6 * (1 - trust)) : inspect * 0.2;
          const tx = F.dx + hx * back + hz * o.side * (hv > 0.25 ? 1.3 : inspect * 0.9), tz = F.dz + hz * back - hx * o.side * (hv > 0.25 ? 1.3 : inspect * 0.9);
          const face = Math.atan2(F.dx - o.x, F.dz - o.z);
          swimTo(o, tx, F.dy, tz, dt, B.vmax, face);
          amp = 0.5 + o.v * 0.35;
          if (o.mode === 'approach') { o.timer -= dt; if (dd < inspect + 0.8) { o.mode = 'follow'; o.followT = 0; o.lostT = 0; o.fastT = 0; o.maxFollow = 45 + 200 * trust; stats.follows++; onEvent('follow', o); } else if (o.timer <= 0 || dd > detect + 10) { o.mode = 'return'; o.cool = 15; } }
          else {
            o.followT += dt;
            o.lostT = dd > 11 ? o.lostT + dt : Math.max(0, o.lostT - dt);
            o.fastT = F.dsp > B.vmax * 1.05 && dd > 3.5 ? o.fastT + dt : Math.max(0, o.fastT - dt * 0.5);
            const why = o.lostT > 4 ? 'lost' : o.fastT > 2.5 ? 'fast' : o.followT > o.maxFollow ? 'bored' : null;
            if (why) { o.mode = 'return'; o.cool = 25 + rnd() * 15; stats.giveups++; o.why = why; onEvent('giveup', o); }
          }
        } else if (o.mode === 'return') {
          const l = swimTo(o, o.hx, o.hy, o.hz, dt, 1.2); amp = 0.6;
          if (l < 1.5) o.mode = 'home';
        }
        o.ph += dt * (1.8 + o.v * 3.5);
        if (inView(F, o.x, o.y, o.z, 1.2)) bodies[o.kind].put(o.x, o.y, o.z, o.yaw, o.pitch, 0, o.size * B.size, o.ph, amp, o);
      }
      for (const k in bodies) bodies[k].end();
    },
  };
  return api;
}

// ---------------------------------------------------------------------------------------------
// 5. Habitat: cells of candidate sites around the focus
// ---------------------------------------------------------------------------------------------
export const KINDS = ['hermit', 'octopus', 'seahorse', 'moray', 'ray', 'cleaner', 'grouper', 'batfish'];
// Species by region (Phase 13 fix): the species each kind shows (its journal ids). A kind lives in a region only when every one
// of them is on the region's list (sealife.js livesHere: at home every species but the far coral ones, so home is as before;
// elsewhere the package's life.species and life.critters), and a data species (5b) only when it is listed itself. The sites stay as they are;
// assign() and the generic list skip what the region does not list, so a curious grouper never follows a diver in the north.
export const KIND_SPECIES = { hermit: ['hermitcrab'], octopus: ['dayoctopus'], seahorse: ['seahorse'], moray: MORAY_KINDS.map((k) => k.id), ray: ['stingray'],
  cleaner: ['cleanershrimp', 'cleanerwrasse'], grouper: ['nassaugrouper'], batfish: ['batfish'] };
/** True when a kind of KINDS lives in the current region. */
export const kindHere = (kind) => KIND_SPECIES[kind].every((id) => livesHere(id));
export const CELL = 36;
const CELL_R = 80, R_ACT = 52, R_DROP = 68;
const ROCKY = new Set(['reef', 'kelp', 'wreck']);
/** Candidate sites in one cell: seeded, so a place has the same animals every visit. */
const _probe = new THREE.Vector3();   // a real vector: world.reefCollide is a chain and some colliders (wrecks.js) use Vector3 methods
function buildCell(world, i, j) {
  const rng = mulberry(cellSeed(i, j, 707)), out = [];
  for (let k = 0; k < 7; k++) {
    const x = (i + 0.08 + rng() * 0.84) * CELL, z = (j + 0.08 + rng() * 0.84) * CELL;
    const r = rng(), yaw = rng() * TAU;
    let close = false; for (const o of out) if ((o.x - x) ** 2 + (o.z - z) ** 2 < 49) close = true;
    if (close) continue;
    const g = world.groundAt(x, z), depth = -g;
    if (!(depth > 0.6 && depth < 32)) continue;
    const slope = Math.hypot(world.groundAt(x + 1.5, z) - world.groundAt(x - 1.5, z), world.groundAt(x, z + 1.5) - world.groundAt(x, z - 1.5)) / 6;
    const zone = zoneAt(x, z).kind, rocky = slope > 0.2 || ROCKY.has(zone), flat = slope < 0.15;
    const w = {
      hermit: flat && depth < 12 && zone !== 'deep' ? (zone === 'flats' ? 0.6 : 0.45) : 0,
      ray: flat && depth > 0.8 && depth < 18 && zone !== 'kelp' ? (zone === 'flats' ? 0.8 : 0.35) : 0,
      seahorse: depth > 0.7 && depth < 7 && flat ? (zone === 'flats' ? 1.2 : zone === 'reef' ? 0.25 : 0) : 0,
      octopus: depth > 1.5 && depth < 25 && rocky ? 0.35 : 0,
      moray: depth > 2 && depth < 25 && rocky ? 0.5 : 0,
      cleaner: zone === 'reef' && depth > 2.5 && depth < 20 ? 0.18 : 0,
      grouper: (zone === 'reef' || zone === 'kelp') && depth > 3 && depth < 30 ? 0.08 : 0,
      batfish: (zone === 'reef' || zone === 'wreck') && depth > 3 && depth < 30 ? (zone === 'wreck' ? 0.16 : 0.07) : 0,
    };
    let sum = 1.1; for (const kk in w) sum += w[kk];
    let pick = r * sum, kind = null;
    for (const kk in w) { pick -= w[kk]; if (pick < 0) { kind = kk; break; } }
    if (!kind) continue;
    if (kind !== 'grouper' && kind !== 'batfish' && world.reefCollide) {   // not on top of (or inside) the reef's own boulders and wreck hulls
      _probe.x = x; _probe.y = g + 0.6; _probe.z = z;
      if (world.reefCollide(_probe, 1.0)) continue;
    }
    const hab = slope > 0.25 ? 'rock' : zone === 'kelp' ? 'kelp' : zone === 'reef' && slope > 0.1 ? 'reef' : 'sand';
    const seed = cellSeed(i, j, k + 11);
    out.push({ key: `${i}:${j}:${k}`, kind, x, z, depth, hab, zone, yaw, seed, slot: null });
    if (kind === 'seahorse' && rng() < 0.4) out.push({ key: `${i}:${j}:${k}b`, kind, x: x + 0.35, z: z + 0.2, depth, hab, zone, yaw, seed: seed + 1, slot: null });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// 5b. Every other bottom species in the data (species/*.js): spawned generically by behaviour
// ---------------------------------------------------------------------------------------------
// The species with a behaviour sealife.js does not spawn (crawl, sessile, drift, hover, den, burrow) get placed here from
// their own data: zones, depth range, time of day and rarity pick where and when; the body comes from fishrig (one
// InstancedMesh per species, built the first time one is near). Species the hand-made systems above draw are left out.
// Those flagged catch.hand can be picked up with E while diving (catchLog.add, else state.addCatch: method 'hand').
export const GENERIC_BEHAVIOURS = ['crawl', 'sessile', 'drift', 'hover', 'den', 'burrow'];
const OWN_IDS = new Set(CRITTER_DATA.map((d) => d.id));
export const GEN_SPECIES = ALL_SPECIES.filter((sp) => GENERIC_BEHAVIOURS.includes(sp.behaviour) && !OWN_IDS.has(sp.id) && !sp.lake);   // lake fish (crater lake) live only in their lake
const RARITY_W = { common: 1, uncommon: 0.45, rare: 0.16, legendary: 0.04 };
const GEN_GROUP = { urchin: [3, 6], star: [1, 3], jelly: [3, 6], cucumber: [1, 3], conch: [1, 2], crab: [1, 3], shrimp: [2, 4] };
const GEN_CAP = 24, GEN_R = 44, GEN_DRAW = 30, GEN_DRAW_JELLY = 42, GEN_MAX_DRAWN = 90;
/** How likely a species is out at this hour (its data says when it is active). */
function presence(time, hour) {
  const night = hour >= 19.5 || hour < 5.5, dusk = (hour >= 5 && hour < 7.5) || (hour >= 17.5 && hour < 20);
  if (time === 'night') return night ? 1 : dusk ? 0.6 : 0.25;
  if (time === 'day') return night ? 0.25 : 1;
  if (time === 'dusk') return dusk ? 1 : 0.4;
  return 1;
}
export function buildGenCell(world, i, j) {
  const rng = mulberry(cellSeed(i, j, 919)), out = [];
  for (let k = 0; k < 6; k++) {
    const x = (i + 0.06 + rng() * 0.88) * CELL, z = (j + 0.06 + rng() * 0.88) * CELL, r = rng();
    const g = world.groundAt(x, z), depth = -g; if (!(depth > 0.3)) continue;
    const zone = zoneAt(x, z).kind;
    let sum = 0.9; const cand = [];
    for (const sp of GEN_SPECIES) {
      if (!sp.zones || !sp.zones.includes(zone)) continue;
      const range = sp.depthM; if (!range || depth < range[0] || depth > range[1]) continue;
      const w = RARITY_W[sp.rarity] ?? 0.4; cand.push([sp, w]); sum += w;
    }
    let pick = r * sum, sp = null;
    for (const [s, w] of cand) { pick -= w; if (pick < 0) { sp = s; break; } }
    if (!sp) continue;
    const plan = sp.body && sp.body.plan, grp = GEN_GROUP[plan] ?? [1, 1], n = grp[0] + Math.floor(rng() * (grp[1] - grp[0] + 1));
    for (let q = 0; q < n; q++) {
      const a = rng() * TAU, rr = q ? 0.4 + rng() * (plan === 'jelly' ? 3 : 1.4) : 0, sx = x + Math.sin(a) * rr, sz = z + Math.cos(a) * rr;
      const gq = world.groundAt(sx, sz); if (-gq < 0.3) continue;
      if (sp.behaviour !== 'drift' && world.reefCollide) { _probe.x = sx; _probe.y = gq + 0.3; _probe.z = sz; if (world.reefCollide(_probe, 0.35)) continue; }
      const seed = cellSeed(i, j, 400 + k * 16 + q), rs = mulberry(seed);
      const size = sp.size || [sp.length * 0.8, sp.length * 1.2], L = size[0] + (size[1] - size[0]) * Math.pow(rs(), 1.4);
      out.push({ key: `g${i}:${j}:${k}:${q}`, sp, x: sx, z: sz, hx: sx, hz: sz, y: gq, yaw: rs() * TAU, L, roll: rs(), seed,
        mode: 'rest', timer: rs() * 4, tx: sx, tz: sz, v: 0, ph: rs() * TAU, out: 1, taken: -1, vy: 0, wy: 0 });
    }
  }
  return out;
}

function createGeneric(root, world, fx, stats) {
  const bodies = new Map(), list = [];   // species id -> { body: FishBody, minY, len }; list: the same, for allocation-free loops
  function bodyOf(sp) {
    let b = bodies.get(sp.id);
    if (!b) {
      const body = new FishBody(root, sp, GEN_CAP, 'gen-' + sp.id), geo = body.mesh.geometry;
      geo.computeBoundingBox();
      b = { body, minY: geo.boundingBox.min.y, len: body.len || sp.length || 0.3 };
      bodies.set(sp.id, b); list.push(b); stats.genSpecies = bodies.size;
    }
    return b;
  }
  const near = [];   // sites in range this frame (reused)
  const api = {
    bodies, near,
    /** sites: every generic site near the focus (cells already built). */
    update(F, sites, rnd) {
      for (let i = 0; i < list.length; i++) list[i].body.begin();
      const dt = F.dt, day = F.day;
      near.length = 0;
      let drawn = 0;
      for (let si = 0; si < sites.length; si++) {
        const g = sites[si], sp = g.sp;
        const dxf = g.x - F.fx, dzf = g.z - F.fz; if (dxf * dxf + dzf * dzf > GEN_R * GEN_R) continue;
        if (g.taken === day) continue;
        const pres = presence(sp.time, F.hour); if (((g.seed % 1000) / 1000) >= pres) continue;
        near.push(g);
        const beh = sp.behaviour, ground = world.groundAt(g.x, g.z);
        const dd = diverDist(F, g.x, ground + 0.15, g.z);
        g.timer -= dt; g.ph += dt * (beh === 'drift' ? 1.2 : 2 + g.v * 6);
        let amp = 0, pitch = 0, yOff = 0, sc = 1;
        if (beh === 'crawl') {   // wander about home; freeze when a diver is right on top of it
          if (F.din && dd < 0.9) { g.v = 0; g.timer = Math.max(g.timer, 2); }
          else if (g.mode === 'walk') {
            const ex = g.tx - g.x, ez = g.tz - g.z, l = Math.hypot(ex, ez);
            if (l < 0.05) { g.mode = 'rest'; g.timer = 2 + rnd() * 6; g.v = 0; }
            else { g.yaw = turnTo(g.yaw, Math.atan2(ex, ez), dt * 2); g.v = Math.min(l, 0.04 + 0.25 * g.L) ; g.x += Math.sin(g.yaw) * g.v * dt; g.z += Math.cos(g.yaw) * g.v * dt; }
          } else if (g.timer <= 0) { const a = rnd() * TAU, r = rnd() * (0.6 + g.L * 3); g.tx = g.hx + Math.sin(a) * r; g.tz = g.hz + Math.cos(a) * r; g.mode = 'walk'; }
          amp = g.mode === 'walk' ? 0.6 : 0.05;
        } else if (beh === 'den') {   // pokes out of its hole; ducks back in when you come close
          if (F.din && dd < 1.6) g.timer = 6 + rnd() * 4;
          g.out += ((g.timer > 0 && F.din && dd < 6 ? 0 : 1) - g.out) * lerpK(g.timer > 0 ? 6 : 0.6, dt);
          if (g.out < 0.08) continue;
          yOff = -(1 - g.out) * g.L * 0.4; sc = 0.6 + 0.4 * g.out; amp = 0.15;
        } else if (beh === 'burrow') {   // lies buried; flicks out of the sand and swims off a few metres when you get close
          if (g.mode === 'rest') {
            g.out += (0.35 - g.out) * lerpK(0.4, dt);
            if (F.din && (dd < 1.2 || (dd < 2.5 && closing(F, g.x, ground, g.z, dd) > 1.2))) {
              g.mode = 'flee'; g.timer = 1.6 + rnd(); const l = Math.max(dd, 0.1); g.yaw = F.din ? Math.atan2((g.x - F.dx) / l, (g.z - F.dz) / l) + (rnd() - 0.5) : g.yaw; g.v = 1.2 + rnd() * 0.6;
              fx.sand(g.x, ground, g.z, 6, 0.4 + g.L * 0.5, 0.5); stats.genBursts = (stats.genBursts || 0) + 1;
            }
          } else {
            g.out += (1 - g.out) * lerpK(6, dt);
            g.x += Math.sin(g.yaw) * g.v * dt; g.z += Math.cos(g.yaw) * g.v * dt; g.v *= Math.exp(-0.6 * dt);
            if (g.timer <= 0) { g.mode = 'rest'; g.timer = 0; fx.sand(g.x, ground, g.z, 3, 0.3, 0.3); }
          }
          yOff = g.mode === 'rest' ? -(1 - g.out) * 0.04 : 0.08 * g.out; amp = g.mode === 'rest' ? 0 : 1;
        } else if (beh === 'drift') {   // jellies: hang in the water and drift a slow circle, pulsing
          if (!g.wy) g.wy = Math.min(-0.8, ground + 1.2 + ((g.seed >> 3) % 100) / 100 * Math.max(0.5, -ground - 2.5));
          const a = F.t * 0.05 + (g.seed % 628) / 100, r = 1.5 + (g.seed % 7) * 0.3;
          g.x = g.hx + Math.sin(a) * r; g.z = g.hz + Math.cos(a) * r; g.yaw = a; pitch = -Math.PI / 2;
          yOff = g.wy + Math.sin(F.t * 0.6 + g.ph * 0.1) * 0.25 - ground; amp = 1;
        } else if (beh === 'hover') {   // near cover, turning slowly; turns its back on a close diver
          const away = F.din && dd < 2.2 ? Math.atan2(g.x - F.dx, g.z - F.dz) : g.yaw + Math.sin(F.t * 0.2 + g.ph) * 0.3 * dt;
          g.yaw = turnTo(g.yaw, away, dt * 0.8); yOff = 0.25 + g.L * 0.6 + Math.sin(F.t * 0.7 + g.ph) * 0.04; amp = 0.4;
        } else { amp = 0.05; }   // sessile
        // draw: near enough and in view
        const B = bodyOf(sp), s = g.L / B.len;
        const y = beh === 'drift' ? ground + yOff : world.groundAt(g.x, g.z) - B.minY * s * (beh === 'hover' ? 0 : 1) + yOff;
        g.y = y;
        const dr = beh === 'drift' ? GEN_DRAW_JELLY : GEN_DRAW;
        if (drawn >= GEN_MAX_DRAWN || !inView(F, g.x, y, g.z, g.L + 0.3)) continue;
        const cdx = g.x - F.cx, cdy = y - F.cy, cdz = g.z - F.cz; if (cdx * cdx + cdy * cdy + cdz * cdz > dr * dr) continue;
        const sl = B.body.put(g.x, y, g.z, g.yaw, pitch, 0, s * sc, g.ph, amp, g);
        if (sl >= 0) { drawn++; g.dmesh = B.body.mesh; g.dslot = sl; g.dseen = F.t; }   // where it is drawn (spearNear asks avoid.js how far that is moved)
      }
      for (let i = 0; i < list.length; i++) list[i].body.end();
      stats.genNear = near.length; stats.genDrawn = drawn;
    },
    /** The nearest hand-gatherable animal within reach of p (or null). */
    gatherNear(p, reach = 1.4) {
      let best = null, bd = reach;
      for (const g of near) { const c = g.sp.catch; if (!c || !c.hand) continue; const d = Math.hypot(g.x - p.x, (g.y - p.y) * 0.8, g.z - p.z); if (d < bd) { bd = d; best = g; } }
      return best;
    },
  };
  return api;
}

// ---------------------------------------------------------------------------------------------
// 6. createCritters
// ---------------------------------------------------------------------------------------------
const LOOT_RING = { speciesId: 'loot-ring', name: 'Gold ring', length: 0.02, weight: 0.01, loot: 'ring' };
const SAY = {
  follow: (o) => o.friend ? '' : `A curious ${o.kind} has decided to follow you.`,
  giveup: (o) => o.why === 'fast' ? `Too fast for the ${o.kind}. It gives up and turns back.` : o.why === 'lost' ? `You left the ${o.kind} behind. It drifts back to its patch.` : `The ${o.kind} loses interest and drifts home.`,
  queue: () => 'You wait your turn at the cleaning station. Keep still.',
  turn: () => 'Your turn. A cleaner shrimp climbs onto your hand and picks at your fingers.',
  cleaned: () => 'All clean. The shrimp hop back to their coral head.',
};

/**
 * ctx: { scene, world, camera, state?, player?, memory? }. memory (guides.js): { trust(id) 0..1, seen(id, dist, dt) }.
 * update(dt, t, playerPos, playerMode): playerMode 'dive' | 'swim' scare and attract things; anything else only watches.
 */
export function createCritters({ scene, world, camera, state = null, player = null, memory = null, catchLog = null } = {}) {
  const root = new THREE.Group(); root.name = 'critters'; scene.add(root);
  let drawnOff = null; const _dOff = [0, 0, 0];
  const stats = { swaps: 0, chains: 0, newShells: 0, lastChain: 0, startles: 0, inks: 0, reaches: 0, fetched: 0, hoarded: 0, seahorsesSpotted: 0, lunges: 0,
    bursts: 0, reburied: 0, cleanedDiver: 0, cleanedFish: 0, follows: 0, giveups: 0, rings: 0, cells: 0, active: {}, cpuMs: 0, cpuAvg: 0, genSpecies: 0, genNear: 0, genDrawn: 0, genBursts: 0, gathered: 0 };
  const F = makeFrame();
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), dir = new THREE.Vector3();
  F.planes = frustum.planes;
  const rnd = mulberry(4711);
  const say = (text) => { if (text && player && player.say) player.say(text, F.t); };
  const sightAt = {};
  function sighting(id) { if (!state || !state.emit) return; if (F.t - (sightAt[id] ?? -1e9) < 90) return; sightAt[id] = F.t; state.emit('sighting', id); }
  const lastSaid = { inks: 0, bursts: 0, chains: 0 };   // (the counts start at 0: no ink or burst line on the first frame in the water, when nothing has happened)
  const sayOnce = (key, text, gap = 60) => { if (F.t - (lastSaid[key] ?? -1e9) > gap) { lastSaid[key] = F.t; say(text); } };
  function onEvent(kind, o) {
    const text = SAY[kind] ? SAY[kind](o) : '';
    if (kind === 'follow' || kind === 'giveup') { if (!o.friend) sayOnce(kind + o.kind, text, 45); else if (memory && memory.onFollow) memory.onFollow(o.friend, kind, o); return; }
    if (kind === 'cleaned') sighting('cleanershrimp');
    say(text);
  }

  const puffs = createPuffs(root);
  const rocks = new Body(root, rockGeo(), critMat('rock', { look: denLook }), 8, 'rocks', { anim: false, fixed: true });
  const hermits = createHermits(root, world, puffs, stats);
  const octopus = createOctopus(root, world, puffs, stats, rocks, memory);
  const seahorses = createSeahorses(root, world, stats, (id) => { sighting(id); sayOnce('seahorse', 'A seahorse, its tail wrapped round a blade of seagrass.', 120); });
  const morays = createMorays(root, world, stats);
  const rays = createRays(root, world, puffs, stats);
  const cleaners = createCleaners(root, world, stats, rocks, onEvent);
  const followers = createFollowers(root, world, stats, memory, onEvent);
  const generic = createGeneric(root, world, puffs, stats);
  const genSites = []; let genDirty = true, genKey = regionSpeciesKey();
  const SYS = {
    hermit: [hermits, hermits.slots], octopus: [octopus, octopus.slots], seahorse: [seahorses, seahorses.slots], moray: [morays, morays.slots], ray: [rays, rays.slots],
    cleaner: [cleaners, cleaners.slots], grouper: [followers, followers.slots.filter((o) => o.kind === 'grouper')], batfish: [followers, followers.slots.filter((o) => o.kind === 'batfish')],
  };

  // ---- sites
  const cells = new Map(), fixed = [];
  let cellsMoreT = 0, assignT = 0;
  // Animals taken by hand or spear stay gone for the day, also after their cell streams out and back or the game is saved and
  // loaded: state.g.critters = { day, taken: { key: 1 } } holds today's only (integration fix).
  function takenToday() {
    if (!state || !state.g) return null;
    const c = state.g.critters, day = state.g.day || 1;
    if (!c || c.day !== day || !c.taken || typeof c.taken !== 'object') return null;
    return c.taken;
  }
  function markTaken(g) {
    if (!state || !state.g) return;
    const day = state.g.day || 1; let c = state.g.critters;
    if (!c || c.day !== day || !c.taken || typeof c.taken !== 'object') c = state.g.critters = { day, taken: {} };
    c.taken[g.key] = 1; if (state.save) state.save();
  }
  function streamCells(fx, fz) {
    const lz = frameBudget.lazy('critters', 1.2);   // lod.js: the frame's one build ledger, taken when a cell is waiting
    try { return streamCellsIn(fx, fz, lz); } finally { lz.done(); }
  }
  function streamCellsIn(fx, fz, lz) {
    let t0 = 0;
    const i0 = Math.floor((fx - CELL_R) / CELL), i1 = Math.floor((fx + CELL_R) / CELL), j0 = Math.floor((fz - CELL_R) / CELL), j1 = Math.floor((fz + CELL_R) / CELL);
    for (const [key, c] of cells) if (Math.abs(c.cx - fx) > CELL_R + CELL * 1.5 || Math.abs(c.cz - fz) > CELL_R + CELL * 1.5) { if (!c.sites.some((s) => s.slot)) { cells.delete(key); genDirty = true; } }
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const key = i * 100003 + j; if (cells.has(key)) continue;
      const cx = (i + 0.5) * CELL, cz = (j + 0.5) * CELL; if ((cx - fx) ** 2 + (cz - fz) ** 2 > (CELL_R + CELL) ** 2) continue;
      if (!lz.taken) { lz.ms(); t0 = performance.now(); }   // the clock starts after the take
      if (performance.now() - t0 > lz.ms()) return true;
      const gen = buildGenCell(world, i, j), tk = takenToday(); if (tk) for (const g of gen) if (tk[g.key]) g.taken = state.g.day || 1;   // picked up or speared earlier today (saved)
      cells.set(key, { cx, cz, sites: buildCell(world, i, j), gen }); genDirty = true;
    }
    stats.cells = cells.size;
    return false;
  }
  const cands = [];
  const byD = (a, b) => a.d - b.d;
  function assign(fx, fz) {
    for (const kind of KINDS) {
      const [sys, slots] = SYS[kind], here = kindHere(kind);
      // drop far ones (and every one of a kind the region does not list)
      for (const o of slots) {
        if (!o.on || o.borrowed) continue;
        const s = o.site; if (!here || Math.hypot(s.x - fx, s.z - fz) > R_DROP + (s.friend ? 30 : 0)) { sys.deactivate(o); s.slot = null; }
      }
      cands.length = 0;
      if (!here) { stats.active[kind] = slots.filter((o) => o.on).length; continue; }
      const consider = (s) => { if (s.kind !== kind || s.slot) return; const d = Math.hypot(s.x - fx, s.z - fz) - (s.friend ? 30 : 0); if (d < R_ACT) cands.push({ s, d }); };
      for (const c of cells.values()) for (const s of c.sites) consider(s);
      for (const s of fixed) consider(s);
      cands.sort(byD);
      for (const { s, d } of cands) {
        let slot = slots.find((o) => !o.on);
        if (!slot) {   // swap out the farthest one if this is a lot closer (never a friend)
          let far = null, fd = -1;
          for (const o of slots) { if (o.borrowed || o.site.friend) continue; const od = Math.hypot(o.site.x - fx, o.site.z - fz); if (od > fd) { fd = od; far = o; } }
          if (!far || fd < d + 15) break;
          sys.deactivate(far); far.site.slot = null; slot = far;
        }
        sys.activate(slot, s); s.slot = slot;
        if (kind === 'octopus' && state) { const day = state.g.day || 1, f = state.g.found || {}; if (f['critter-ring:' + s.key] === day) slot.shiny.state = 'gone'; }
      }
      let n = 0; for (const o of slots) if (o.on) n++; stats.active[kind] = n;
    }
  }

  // ---- the octopus hoard: E takes the trinket (one a day per den)
  let nearHoard = null;
  hookInteract(player, {
    near: () => { nearHoard = player && player.mode === 'dive' ? octopus.hoardNear(player.position) : null; if (nearHoard) player.prompt = 'E take the gold ring from the octopus’s hoard'; },
    interact: () => {
      if (!player || player.mode !== 'dive') return false;
      const o = octopus.hoardNear(player.position); if (!o) return false;
      if (state && state.bagFull && state.bagFull()) { say('Your bag is full. Make room before you take the ring.'); return true; }
      if (state && state.addLoot) state.addLoot({ ...LOOT_RING });
      o.shiny.state = 'gone'; stats.rings++;
      if (state) { state.g.found = state.g.found || {}; state.g.found['critter-ring:' + o.site.key] = state.g.day || 1; state.emit && state.emit('change'); }
      say('You take the gold ring from the octopus’s hoard. It watches you, then looks for something else shiny.');
      return true;
    },
  });

  // ---- hand gathering (crabs, conchs, urchins, sea cucumbers ... whatever the data flags catch.hand): E while diving
  const gatherOK = () => player && (player.mode === 'dive' || player.mode === 'swim');
  hookInteract(player, {
    near: () => { const g = gatherOK() ? generic.gatherNear(player.position) : null; if (g) player.prompt = `E pick up the ${g.sp.name.toLowerCase()}`; },
    interact: () => {
      if (!gatherOK()) return false;
      const g = generic.gatherNear(player.position); if (!g) return false;
      const sp = g.sp, L = +g.L.toFixed(3), W = +Math.max(0.01, weightOf(sp, g.L)).toFixed(3);
      const entry = { speciesId: sp.id, name: sp.name, length: L, weight: W, method: 'hand' };
      let where = null;
      const relN = () => (state && state.g && state.g.stats ? state.g.stats.released | 0 : 0), rel0 = relN();
      if (catchLog && catchLog.add) where = catchLog.add(entry);
      else if (state && state.addCatch) where = state.addCatch(entry);
      // an endangered animal (the prickly redfish) is measured, photographed and put back (catch.js): it counts as found today, not bagged
      const putBack = !where && relN() > rel0;
      if (where || putBack) { g.taken = F.day; markTaken(g); stats.gathered++; sighting(sp.id); }
      return true;
    },
  });

  let lastX = 0, lastY = 0, lastZ = 0, started = false, wasActive = false, cpuAvg = 0;
  // The origin moved (origin.js, Phase 11): the diver's last place (or the diver's speed would see a 4 km jump), this frame's
  // places and the puffs in the water. The animals live at the region's sites (its atlas, and the extra sites other modules
  // hand over), so they belong to the region: the region loader drops or hides them before the open sea shifts.
  const offShift = onShift((dx, dz) => {
    lastX -= dx; lastZ -= dz;
    F.dx -= dx; F.dz -= dz; F.fx -= dx; F.fz -= dz; F.cx -= dx; F.cz -= dz; F.spx -= dx; F.spz -= dz;
    puffs.shift(dx, dz);
  }, 'critters');
  const api = {
    offShift,
    root, stats, systems: { hermits, octopus, seahorses, morays, rays, cleaners, followers, puffs, generic }, frame: F, genSites, GEN_SPECIES,
    denLumps: DEN_LUMPS, denMouthY: DEN_MOUTH_Y,   // the moray den's rocks (den space) for tests/critter/dens.mjs
    spawner: {
      /** Extra fixed sites (any of KINDS) from another module, e.g. the kelp forest: sites [{ x, z, yaw?, hab?, friend? }]. */
      add(kind, sites, tag = 'extra') {
        if (!KINDS.includes(kind)) throw new Error(`critters: unknown kind "${kind}". Kinds: ${KINDS.join(', ')}.`);
        for (const p of sites) {
          const g = world.groundAt(p.x, p.z);
          fixed.push({ key: `${tag}:${kind}:${Math.round(p.x * 10)}:${Math.round(p.z * 10)}`, kind, x: p.x, z: p.z, depth: -g, hab: p.hab ?? (kind === 'ray' || kind === 'hermit' ? 'sand' : 'rock'),
            zone: zoneAt(p.x, p.z).kind, yaw: p.yaw ?? (Math.abs(p.x * 7 + p.z * 13) % TAU), seed: (Math.abs(Math.round(p.x * 31 + p.z * 17)) + 1) >>> 0, slot: null, tag, friend: p.friend ?? null });
        }
        assignT = 0;
      },
      remove(tag) { for (let i = fixed.length - 1; i >= 0; i--) if (fixed[i].tag === tag) { const s = fixed[i]; if (s.slot) { SYS[s.kind][0].deactivate(s.slot); s.slot.on = false; } fixed.splice(i, 1); } },
    },
    /** All candidate and fixed sites near the focus (for tests and the map). */
    sites(kind = null) { const out = []; for (const c of cells.values()) for (const s of c.sites) if (!kind || s.kind === kind) out.push(s); for (const s of fixed) if (!kind || s.kind === kind) out.push(s); return out; },
    /** A named follower's body for guides.js to steer: { o, set(x, y, z, yaw, pitch, v), release() } or null when it is not here. */
    borrow(friendId) {
      const o = followers.byFriend(friendId); if (!o) return null;
      o.borrowed = true;
      return { o, set(x, y, z, yaw, pitch = 0, v = 1) { o.x = x; o.y = y; o.z = z; o.yaw = yaw; o.pitch = pitch; o.v = v; },
        release() { o.borrowed = false; o.mode = 'return'; o.cool = 20; } };
    },
    /**
     * Spear targets (agent Y, for player.js): the data-placed bottom animals within r of (x, y, z) that can be speared
     * (catch.spear) or are protected (the spear code shows the protected message). Hits look like sealife.fishNear hits:
     * { species, x, y, z, vx, vy, vz, dist, length, weight, radius, pop, index, take() }. take() removes it for the day.
     */
    spearNear(x, y, z, r, out = []) {
      out.length = 0;
      for (const g of generic.near) {
        const sp = g.sp; if (g.taken === F.day || g.out < 0.3 || !((sp.catch && sp.catch.spear) || sp.protect)) continue;
        let gx = g.x, gy = g.y, gz = g.z;
        if (drawnOff && g.dseen === F.t && drawnOff(g.dmesh, g.dslot, _dOff)) { gx += _dOff[0]; gy += _dOff[1]; gz += _dOff[2]; }   // a spear meets the animal where it is drawn (avoid.js may have moved it off its spot)
        const dx = gx - x, dy = gy - y, dz = gz - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > r * r) continue;
        let h = g._hit;
        if (!h) { h = g._hit = { species: sp, pop: { sp, n: 0, yaw: [0], scale: [1], gone: [0], p: [0, 0, 0], v: [0, 0, 0], fl: [0, 0, 0] }, index: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, dist: 0,
          length: +g.L.toFixed(3), weight: +Math.max(0.01, weightOf(sp, g.L)).toFixed(3), radius: Math.max(0.12, g.L * 0.3), critter: true,
          take() { g.taken = F.day; markTaken(g); h.pop.gone[0] = 1; stats.speared = (stats.speared || 0) + 1; sighting(sp.id); } }; h.pop.scale[0] = (g.L / sp.length) * (sp.show ?? 1); }
        h.drawn = g.dseen === F.t; h.pop.gone[0] = 0; h.pop.yaw[0] = g.yaw; h.pop.p[0] = h.x = gx; h.pop.p[1] = h.y = gy + g.L * 0.15; h.pop.p[2] = h.z = gz; h.dist = Math.sqrt(d2);
        out.push(h);
      }
      // the snapper waiting their turn at a cleaner station: real fish, speared like a school snapper
      const csp = cleaners.clientSp;
      if (csp && csp.catch && csp.catch.spear && cleaners.clientMesh) for (const S of cleaners.slots) {
        if (!S.on) continue;
        for (let i = 0; i < S.clients.length; i++) {
          const c = S.clients[i]; if (c.mode === 'away') continue;
          let gx = c.x, gy = c.y, gz = c.z;
          if (drawnOff && c.dseen === F.t && drawnOff(cleaners.clientMesh, c.dslot, _dOff)) { gx += _dOff[0]; gy += _dOff[1]; gz += _dOff[2]; }
          const dx = gx - x, dy = gy - y, dz = gz - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > r * r) continue;
          const L = Math.min(csp.length * c.size / (csp.show ?? 1), csp.size ? csp.size[1] : 1e9);   // its real length (the drawn fish is shown larger, like sealife's)
          let h = c._hit;
          if (!h) { h = c._hit = { species: csp, pop: { sp: csp, n: 0, yaw: [0], scale: [1], gone: [0], p: [0, 0, 0], v: [0, 0, 0], fl: [0, 0, 0] }, index: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, dist: 0,
            length: 0, weight: 0, radius: 0.2, critter: true, client: true,
            take() { cleaners.take(h.station, h.slot, rnd); h.pop.gone[0] = 1; stats.speared = (stats.speared || 0) + 1; sighting(h.species.id); } }; }
          h.species = h.pop.sp = csp; h.station = S; h.slot = i; h.drawn = c.dseen === F.t; h.pop.gone[0] = 0; h.pop.yaw[0] = c.yaw; h.pop.scale[0] = c.size;
          h.length = +L.toFixed(3); h.weight = +Math.max(0.01, weightOf(csp, L)).toFixed(3);
          h.radius = Math.max(0.15, clientR(csp) * L * (csp.show ?? 1));   // the drawn body's radius, as sealife.fishNear gives a school snapper's
          h.vx = h.pop.v[0] = Math.sin(c.yaw) * c.v; h.vy = h.pop.v[1] = 0; h.vz = h.pop.v[2] = Math.cos(c.yaw) * c.v;
          h.pop.p[0] = h.x = gx; h.pop.p[1] = h.y = gy; h.pop.p[2] = h.z = gz; h.dist = Math.sqrt(d2);
          out.push(h);
        }
      }
      return out;
    },
    /** avoid.js registers how far a drawn animal is moved from its own pose (mesh, slot, out3) -> bool; spearNear hits are where it is drawn. */
    setDrawnOffset(fn) { drawnOff = fn; },
    /** A spear missed along the line a -> b (world points, the tip's path): octopus close to it jet away in ink. Returns how many. */
    spearNearMiss(ax, ay, az, bx, by, bz, margin = 1.7) { return octopus.nearMiss(ax, ay, az, bx, by, bz, margin, F); },
    /** Force a shell swap at the nearest hermit crab group (tests). */
    triggerSwap() { let best = null, bd = 1e9; for (const G of hermits.slots) if (G.on) { const d = Math.hypot(G.x - F.fx, G.z - F.fz); if (d < bd) { bd = d; best = G; } } if (best) hermits.trigger(best); return best; },
    update(dt, t, playerPos, playerMode) {
      const t0 = performance.now();
      dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
      FishBody.dt = dt; FishBody.now += dt;
      F.dt = dt; F.t = Number.isFinite(t) ? t : F.t + dt; F.night = SHARED.night.value; F.mode = playerMode;
      F.hour = state && state.hour ? state.hour() : 12; F.day = (state && state.g.day) || 1;
      const px = playerPos?.x ?? 0, py = playerPos?.y ?? 0, pz = playerPos?.z ?? 0;
      F.din = (playerMode === 'dive' || playerMode === 'swim') && Number.isFinite(px + py + pz);
      if (started && dt > 0) {
        const vx = (px - lastX) / dt, vy = (py - lastY) / dt, vz = (pz - lastZ) / dt;
        if (vx * vx + vy * vy + vz * vz > 400) { F.dvx = F.dvy = F.dvz = 0; }
        else { const k = lerpK(6, dt); F.dvx += (vx - F.dvx) * k; F.dvy += (vy - F.dvy) * k; F.dvz += (vz - F.dvz) * k; }
      }
      started = true; lastX = px; lastY = py; lastZ = pz;
      F.dx = px; F.dy = py; F.dz = pz; F.dsp = F.din ? Math.hypot(F.dvx, F.dvy, F.dvz) : 0;
      F.dyaw = player && Number.isFinite(player.facing) ? player.facing : Math.atan2(F.dvx, F.dvz);
      F.fx = px; F.fz = pz;
      // only when someone can see the bottom: in the water, wading, or the camera under the surface or over shallows
      const camUnder = SHARED.uw.value.x > 0.5;
      const shallow = -world.groundAt(px, pz) < 6;
      const active = F.din || camUnder || (shallow && (playerMode === 'walk' || playerMode === 'helm' || playerMode === 'crew'));
      if (!active) { if (wasActive) { root.visible = false; wasActive = false; } return; }
      if (!wasActive) { root.visible = true; wasActive = true; assignT = 0; }
      camera.updateMatrixWorld();
      pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
      F.cx = camera.position.x; F.cy = camera.position.y; F.cz = camera.position.z;
      camera.getWorldDirection(dir); F.lx = dir.x; F.ly = dir.y; F.lz = dir.z;
      const sp = SHARED.spotPos.value, sd = SHARED.spotDir.value;
      F.spot = sp.w > 0 && SHARED.spotCol.value.x > 0.05;
      if (F.spot) { F.spx = sp.x; F.spy = sp.y; F.spz = sp.z; F.sdx = sd.x; F.sdy = sd.y; F.sdz = sd.z; F.scos = sd.w; }
      // stream and hand out the slots
      cellsMoreT -= dt;
      if (cellsMoreT <= 0) { const more = streamCells(F.fx, F.fz); cellsMoreT = more ? 0 : 0.5; if (more) assignT = Math.min(assignT, 0.1); }
      assignT -= dt;
      if (assignT <= 0) { assignT = 0.35; assign(F.fx, F.fz); }
      // simulate and draw
      rocks.begin();
      hermits.update(F, rnd); octopus.update(F, rnd); seahorses.update(F, rnd); morays.update(F, rnd); rays.update(F, rnd); cleaners.update(F, rnd); followers.update(F, rnd);
      if (genKey !== regionSpeciesKey()) { genKey = regionSpeciesKey(); genDirty = true; assignT = 0; }   // the region's species changed
      if (genDirty) { genDirty = false; genSites.length = 0; for (const c of cells.values()) for (const g of c.gen) if (livesHere(g.sp)) genSites.push(g); }
      generic.update(F, genSites, rnd);
      rocks.end();
      puffs.update(F);
      // the journal: a sighting when you get a good look at one
      if (F.din) {
        for (const o of octopus.slots) if (o.on && diverDist(F, o.x, o.y, o.z) < 5) sighting('dayoctopus');
        for (const o of morays.slots) if (o.on && o.ext > 0.05 && diverDist(F, o.hx, o.hy, o.hz) < 5) sighting(o.kind.id);   // green or spotted moray
        for (const G of hermits.slots) if (G.on && diverDist(F, G.x, G.y, G.z) < 3) sighting('hermitcrab');
        for (const o of rays.slots) if (o.on && o.mode !== 'buried' && diverDist(F, o.x, o.y, o.z) < 8) sighting('stingray');
        for (const o of followers.slots) if (o.on && diverDist(F, o.x, o.y, o.z) < 6) sighting(o.kind === 'grouper' ? 'nassaugrouper' : 'batfish');
        for (const S of cleaners.slots) if (S.on && diverDist(F, S.cx, S.cy, S.cz) < 5) sighting('cleanerwrasse');
        for (const g of generic.near) if (diverDist(F, g.x, g.y, g.z) < 3 + g.L) sighting(g.sp.id);
        if (stats.lunges && F.t - (lastSaid.lungeN ?? -1e9) > 0 && stats.lunges !== lastSaid.lunges) { lastSaid.lunges = stats.lunges; sayOnce('lunge', 'The moray lunges out of its hole at you, then backs in again.', 90); }
        if (stats.inks !== lastSaid.inks) { lastSaid.inks = stats.inks; sayOnce('ink', 'The octopus flashes pale, squirts a cloud of ink and jets away.', 90); }
        if (stats.bursts !== lastSaid.bursts) { lastSaid.bursts = stats.bursts; sayOnce('ray', 'A ray bursts out of the sand in a cloud and glides away.', 90); }
        if (stats.chains !== lastSaid.chains) { lastSaid.chains = stats.chains; if (hermits.slots.some((G) => G.on && G.watched > 0)) sayOnce('swap', `The hermit crabs swapped shells down the line: ${stats.lastChain} moves.`, 30); }
      }
      const ms = performance.now() - t0;
      cpuAvg += (ms - cpuAvg) * 0.05; stats.cpuMs = ms; stats.cpuAvg = cpuAvg;
    },
    dispose() {
      root.parent?.remove(root);
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); if (o.isInstancedMesh) o.dispose(); });
    },
  };
  return api;
}

// Shared building blocks for guides.js (the guide animals use the same bodies and materials).
export { Body, FishBody, GeoBuilder, critMat, M as matrixOf, C as colourOf, mulberry, specById, writeTRS };
