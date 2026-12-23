// Tidewright open-water life (Phase 4, agent J): the sea between the islands, alive.
//   Life gathers at the sea landmarks (landmarks.js lifeSpots()): reef sharks, jacks and mantas on the Crown, a whale
//   shark under the bell buoy, mahi under the Drifter, a grouper at the whale fall, turtles and jellies at the gardens,
//   bait balls with seabirds diving on them, and birds resting on the water over places you cannot see from the boat.
//   Between them, lighter background life in 200 m cells: jellyfish drifts (they glow at night), turtles that come up to
//   breathe, a passing manta, sargassum mats with small fish under them, and now and then a bait ball worked by birds.
//   Around the boat: flying fish skipping away from the bow and gulls following the boat. (The green fire in the wake at
//   night already exists in ocean.js and sky.js, so there is none here.)
// Nothing here is catchable or solid; it never touches the save. Every creature is one instance in a shared mesh (one draw
// call per species, no shadows), positions are written straight into the instance matrices, and nothing allocates per frame.
//
// API: const pelagic = createPelagic({ scene, world, ocean, camera, player, boat, state, landmarks })
//   pelagic.update(dt, t, focus, mode)   once per frame (also while paused, so the sea stays alive behind menus)
//   pelagic.stats                        { agents, groups, visible, tris, byKind }
//   pelagic.groups()                     active groups [{ kind, x, z, n }] (tests)
//   pelagic.flyingFish(out)              flying fish in the air right now [{ x, y, z, yaw, v }] (birds.js: boobies dive on them)
//   pelagic.ripples                      the water rings (ripples.js): anything may add one with pelagic.ripples.add(x, z, size, mode)
// Phase 9 (wave 2 G, surfacelife-rules.js holds the numbers): flying fish fan out from the bow and some taxi for a second
// glide; turtles breathe with the head out of the water; the shallows near the islands have their own layer of 90 m cells
// with grazing turtles, southern stingrays on the sand, cruising (and now and then leaping) spotted eagle rays and patches
// of inshore fry for the pelicans; little tunny leap out of the bait balls; rings spread where anything breaks the surface.
import * as THREE from 'three';
import { SHARED, makeToonMaterial } from './shared.js';
import { warmWater, onWorldChange } from './region.js';   // Phase 14: warm-water life (mantas, weed mats, bait balls) only in warm water
import { speciesById, buildSpeciesMesh, buildSpeciesGeometry } from './sealife.js';
import { libGeo, mats as shoreMats } from './shore.js';
import { turnRef, bendAttr } from './swimbend.js';   // bodies curve into turns
import { beatHz, tailDriven } from './swimpose.js';
import { SEA, shapeOf } from './animalwater.js';   // what the big ones do to the sea
import { SURFACE, span, glideY, glidePitch, leapY, leapPitch, shallowKind, eagleDepth, breathY } from './surfacelife-rules.js';
import { createRipples } from './ripples.js';
import { touch } from './watertouch.js';   // a weed mat gives way to a hull
import { ORIGIN, onShift, shiftArray } from './origin.js';   // Phase 11: the moving origin (places local; the cells hashed by global place)
// Upload only the used part of an instance buffer (three r160 update ranges); nothing when none is used.
const upTo = (a, n) => { if (n > 0) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } };

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (ix, iz, k) => { let h = Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ Math.imul(k, 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

function writeTRS(a, o, x, y, z, yaw, rx, roll, sx, sy = sx, sz = sx) {
  const A = Math.cos(rx), B = Math.sin(rx), C = Math.cos(yaw), D = Math.sin(yaw), E = Math.cos(roll), F = Math.sin(roll);
  const ce = C * E, cf = C * F, de = D * E, df = D * F;
  a[o] = (ce + df * B) * sx; a[o + 1] = A * F * sx; a[o + 2] = (cf * B - de) * sx; a[o + 3] = 0;
  a[o + 4] = (de * B - cf) * sy; a[o + 5] = A * E * sy; a[o + 6] = (df + ce * B) * sy; a[o + 7] = 0;
  a[o + 8] = A * D * sz; a[o + 9] = -B * sz; a[o + 10] = A * C * sz; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}
function writeHidden(a, o) { for (let k = 0; k < 16; k++) a[o + k] = 0; a[o + 13] = -9999; a[o + 15] = 1; }
const trisOf = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

// ---- an instanced mesh with a free list ------------------------------------------------------------------------------
class Pool {
  constructor(root, mesh, scale, vis) {
    this.mesh = mesh; this.cap = mesh.count; this.arr = mesh.instanceMatrix.array; this.scale = scale; this.vis2 = vis * vis;
    this.swim = mesh.geometry.getAttribute('aSwim') || null; this.sw = this.swim ? this.swim.array : null;
    this.bendA = mesh.geometry.getAttribute('aBend') || null; this.bend = this.bendA ? this.bendA.array : null; this.ref = 1;   // turn bend per animal (swimbend.js)
    this.u = new Uint8Array(this.cap); for (let i = 0; i < this.cap; i++) writeHidden(this.arr, i * 16);
    this.used = 0; this.shown = 0; this.tri = trisOf(mesh.geometry); this.hw = this.cap; this.hiPrev = this.cap;   // hw: the highest slot written since the last upload (the first one is whole)
    mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false; mesh.visible = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceMatrix.needsUpdate = true;
    root.add(mesh);
  }
  alloc() { for (let i = 0; i < this.cap; i++) if (!this.u[i]) { this.u[i] = 1; this.used++; return i; } return -1; }   // lowest free slot, so mesh.count stays short
  release(i) { writeHidden(this.arr, i * 16); this.u[i] = 0; this.used--; }
  finish() {
    // draw only up to the highest slot in use: hidden slots below it cost a few vertices, the empty tail costs nothing
    let hi = this.cap; while (hi > 0 && !this.u[hi - 1]) hi--;
    this.mesh.count = hi; this.mesh.visible = this.shown > 0;
    // hw: the highest slot written since the last upload. A slot released since the last frame (above the new `hi`) was written
    // hidden, and that goes up too, or its old animal stays on the GPU.
    this.hw = Math.max(this.hw, hi, this.hiPrev); this.hiPrev = hi;
    if (this.mesh.visible) { const n = this.hw; this.hw = 0; upTo(this.mesh.instanceMatrix, n); if (this.swim) upTo(this.swim, n); if (this.bendA) upTo(this.bendA, n); }
  }
}

// ---- jellyfish: a domed, translucent bell with a frilled rim, oral arms and long thin trailing tentacles ----------------
// One shared geometry for every jelly (about 380 triangles), one draw call. aJ per vertex: x part (0 bell, 1 frilled rim,
// 2 oral arm, 3 tentacle), y how far along the arm or tentacle (0 at the bell, 1 at the tip), z side of a tentacle (-1, 1:
// the shader turns each tentacle's two edges to face the camera, so it reads as a thin strand from any side), w a phase.
// Under water it fades into the water with distance exactly like the toon materials (shared.js), colour and all.
export function jellyGeometry() {
  const pos = [], aj = [], idx = [];
  const v = (x, y, z, part, u = 0, side = 0, ph = 0) => { pos.push(x, y, z); aj.push(part, u, side, ph); return pos.length / 3 - 1; };
  const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
  // tentacles first and the bell last, so within one jelly the bell is drawn over what hangs behind it
  const NT = 10, TS = 6;
  for (let k = 0; k < NT; k++) {
    const a = (k + 0.5) / NT * TAU, r = 0.44, cx = Math.cos(a) * r, cz = Math.sin(a) * r, len = 2.3 + 0.7 * ((k * 7) % 5) / 4, ph = k * 2.39;
    let p0 = -1, p1 = -1;
    for (let s = 0; s <= TS; s++) {
      const u = s / TS, y = -0.02 - u * len, q = 1 - 0.25 * u;   // they hang a little inward as they go down
      const l = v(cx * q, y, cz * q, 3, u, -1, ph), rr = v(cx * q, y, cz * q, 3, u, 1, ph);
      if (s > 0) quad(p0, p1, rr, l);
      p0 = l; p1 = rr;
    }
  }
  // four oral arms: frilled curtains under the middle of the bell, each two crossed strips
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * TAU + 0.4, cx = Math.cos(a) * 0.07, cz = Math.sin(a) * 0.07, ph = 1.3 + k * 1.7;
    for (const turn of [0, Math.PI / 2]) {
      const sx = Math.cos(a + turn), sz = Math.sin(a + turn), AS = 5, len = 1.0;
      let p0 = -1, p1 = -1;
      for (let s = 0; s <= AS; s++) {
        const u = s / AS, y = 0.02 - u * len, w = 0.055 * (1 - 0.6 * u) * (0.7 + 0.5 * Math.abs(Math.sin(u * 11 + k * 1.9)));   // ruffled edges
        const l = v(cx - sx * w, y, cz - sz * w, 2, u, 0, ph), rr = v(cx + sx * w, y, cz + sz * w, 2, u, 0, ph);
        if (s > 0) quad(p0, p1, rr, l);
        p0 = l; p1 = rr;
      }
    }
  }
  // the bell: a smooth dome (a cap from the apex to a rim that flares a little), then a scalloped frill below the rim
  const NS = 18, NR = 4, ring = [];
  const apex = v(0, 0.34, 0, 0, 0);
  for (let j = 1; j <= NR; j++) {
    const t = j / NR, e = t * Math.PI * 0.5, row = [];
    for (let i = 0; i < NS; i++) {
      const a = i / NS * TAU, r = 0.5 * Math.sin(e) * (1 + 0.05 * t * t), y = 0.34 * Math.cos(e) - 0.03 * t * t;
      row.push(v(Math.cos(a) * r, y, Math.sin(a) * r, 0, t));
    }
    ring.push(row);
  }
  for (let i = 0; i < NS; i++) idx.push(apex, ring[0][(i + 1) % NS], ring[0][i]);
  for (let j = 1; j < NR; j++) for (let i = 0; i < NS; i++) quad(ring[j - 1][i], ring[j - 1][(i + 1) % NS], ring[j][(i + 1) % NS], ring[j][i]);
  const frill = [];
  for (let i = 0; i < NS * 2; i++) {   // twice as many points as the rim: every other one dips, so the edge is scalloped
    const a = i / (NS * 2) * TAU, r = 0.515, y = -0.06 - (i % 2 ? 0.045 : 0);
    frill.push(v(Math.cos(a) * r, y, Math.sin(a) * r, 1, 1));
  }
  const rim = ring[NR - 1];
  for (let i = 0; i < NS; i++) {
    const a = rim[i], b = rim[(i + 1) % NS], f0 = frill[i * 2], f1 = frill[i * 2 + 1], f2 = frill[(i * 2 + 2) % (NS * 2)];
    idx.push(a, b, f1, a, f1, f0, b, f2, f1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aJ', new THREE.Float32BufferAttribute(aj, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const JELLY_VERT = /* glsl */`
  attribute vec4 aJ;
  uniform float uTime;
  varying vec3 vW, vN, vCol; varying vec2 vJ;
  #ifdef JELLY_FADE
    attribute float aFade; varying float vFade;   // per jelly 0..1 (bluewater.js fades its drifting field in and out)
  #endif
  void main() {
    #ifdef JELLY_FADE
      vFade = aFade;
    #endif
    vec3 p = position; float part = aJ.x, u = aJ.y;
    vec3 ip = instanceMatrix[3].xyz;
    float ph = uTime * 1.5 + ip.x * 0.71 + ip.z * 0.37, c = 0.5 + 0.5 * sin(ph);   // c: 1 = bell fully contracted
    if (part < 1.5) {
      float rimK = smoothstep(0.08, 0.5, length(p.xz));
      p.xz *= 1.0 - 0.15 * c * rimK;
      p.y = p.y * (1.0 + 0.1 * c) - 0.05 * c * rimK;
      if (part > 0.5) { float a = atan(p.z, p.x); p.y += 0.018 * sin(a * 7.0 + ph * 1.3); p.xz *= 1.0 - 0.08 * c; }   // the frill ripples and tucks in on each beat
    } else {
      // arms and tentacles: each beat sends a slow wave down them, and they trail and drift more toward the tips
      float lag = ph - u * 3.4, amp = (part > 2.5 ? 0.3 : 0.12) * u * (0.4 + 0.6 * u);
      p.x += sin(lag * 0.7 + aJ.w) * amp + sin(uTime * 0.37 + aJ.w * 2.1) * amp * 0.8;
      p.z += cos(lag * 0.6 + aJ.w * 1.7) * amp + cos(uTime * 0.29 + aJ.w * 1.3) * amp * 0.8;
      p.xz *= 1.0 - 0.12 * (0.5 + 0.5 * sin(ph - u * 2.0)) * (1.0 - u);
      if (part < 2.5) { float tw = u * 2.4 + 0.5 * sin(ph * 0.5 + aJ.w); float cs = cos(tw), sn = sin(tw); p.xz = mat2(cs, sn, -sn, cs) * p.xz; }   // the oral arms spiral as they hang
      p.y += 0.05 * c * (1.0 - u);
    }
    mat4 m = modelMatrix * instanceMatrix;
    vec4 w = m * vec4(p, 1.0);
    if (part > 2.5) {   // a thin strand: its two edges are pushed apart across the view
      vec3 dn = normalize(mat3(m) * vec3(0.0, -1.0, 0.0));
      vec3 side = cross(dn, cameraPosition - w.xyz); float sl = length(side);
      side = sl > 1e-5 ? side / sl : vec3(1.0, 0.0, 0.0);
      w.xyz += side * aJ.z * 0.011 * length(m[0].xyz) * (1.0 - 0.55 * u);
    }
    vW = w.xyz; vN = mat3(m) * normal; vJ = aJ.xy;   // (zero on the tentacles: only the bell uses it)
    #ifdef USE_INSTANCING_COLOR
      vCol = instanceColor;
    #else
      vCol = vec3(1.0);
    #endif
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const JELLY_FRAG = /* glsl */`
  uniform float uNight; uniform vec4 uUw; uniform vec3 uFog[3]; uniform vec3 uAbs;
  uniform vec4 uSpotPos, uSpotDir; uniform vec3 uSpotCol;
  varying vec3 vW, vN, vCol; varying vec2 vJ;
  #ifdef JELLY_FADE
    varying float vFade;
  #endif
  void main() {
    #ifdef JELLY_FADE
      if (vFade < 0.004) discard;
    #endif
    float part = vJ.x, u = vJ.y;
    vec3 to = vW - cameraPosition; float dist = length(to); vec3 V = to / max(dist, 1e-4);
    vec3 base = pow(vCol, vec3(1.0 / 2.2));        // instance colours are linear; this shader writes display values like the rest
    vec3 col; float a;
    if (part < 0.5) {
      float rim = max(1.0 - abs(dot(normalize(vN), V)), 0.0);          // the bell: clear in the middle, milky toward its silhouette, a faint warm cross of gonads on top
      col = base * (0.55 + 0.6 * rim * rim); a = 0.14 + 0.5 * pow(rim, 1.6);
      col += vec3(1.0, 0.85, 0.9) * 0.12 * (1.0 - smoothstep(0.15, 0.45, u));
    } else if (part < 1.5) {   // the frilled rim
      col = base * 1.05 + 0.08; a = 0.5;
    } else if (part < 2.5) {   // oral arms
      col = base * vec3(1.0, 0.9, 0.95) * 0.95; a = 0.42 * (1.0 - 0.5 * u);
    } else {                   // tentacles
      col = base * 0.95 + 0.05; a = 0.5 * (1.0 - 0.7 * u);
    }
    col *= 0.75 + uNight * 0.5;
    a = min(1.0, a * (1.0 + uNight * 0.4));
    // the dive light shines through them
    if (uSpotPos.w > 0.0) {
      vec3 d = vW - uSpotPos.xyz; float dl = length(d);
      float cone = smoothstep(uSpotDir.w, uSpotDir.w + (1.0 - uSpotDir.w) * 0.5, dot(d / max(dl, 1e-3), uSpotDir.xyz));
      float f = 1.0 - clamp(dl / uSpotPos.w, 0.0, 1.0);
      col += base * uSpotCol * cone * f * f * 0.9; a = min(1.0, a + cone * f * f * 0.25);
    }
    if (uUw.x > 0.5) {
      // under water: sunlight fades with depth, then the jelly fades into the water with distance (the same colour and rate
      // as the toon materials, so it goes the way the seabed behind it goes)
      vec3 att = max(exp(-max(-vW.y, 0.0) * uAbs), vec3(0.012, 0.03, 0.05));
      #ifdef JELLY_FADE
        att = mix(att, vec3(0.75, 0.85, 1.0), 0.7);   // the deep's moon jellies: pale bells that catch the light from above, seen far down
      #endif
      col *= mix(att, vec3(1.0), uNight * 0.6);
      float up = V.y;
      vec3 fogC = up > 0.0 ? mix(uFog[1], uFog[0], smoothstep(0.0, 1.0, up)) : mix(uFog[1], uFog[2], smoothstep(0.0, 1.0, -up));
      vec3 k = 1.0 - exp(-dist * uUw.y * vec3(1.5, 1.0, 0.84));
      col = mix(col, fogC, k);
      a *= 1.0 - 0.6 * k.g;
    }
    #ifdef JELLY_FADE
      a *= vFade;
    #endif
    gl_FragColor = vec4(col, a);
  }`;
// The jellyfish mesh and material are shared with bluewater.js (its moon jellies in the deep). fade: the geometry carries a
// per-instance aFade (0..1) that scales the jelly's opacity.
export function jellyMaterial({ fade = false } = {}) {
  return new THREE.ShaderMaterial({ defines: fade ? { JELLY_FADE: '' } : {},
    uniforms: { uTime: SHARED.time, uNight: SHARED.night, uUw: SHARED.uw, uFog: SHARED.uwFog, uAbs: SHARED.uwAbs,
      uSpotPos: SHARED.spotPos, uSpotDir: SHARED.spotDir, uSpotCol: SHARED.spotCol },
    vertexShader: JELLY_VERT, fragmentShader: JELLY_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
}

const _aside = { x: 0, z: 0 };
// ---- sargassum: a raft of floating golden weed ------------------------------------------------------------------------
function weedGeometry() {
  const pos = [], col = [], c = new THREE.Color();
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let k = 0; k < 46; k++) {
    const a = rnd() * TAU, r = Math.sqrt(rnd()), x = Math.sin(a) * r * 1.6, z = Math.cos(a) * r, ry = rnd() * TAU, L = 0.25 + rnd() * 0.3, W = 0.1 + rnd() * 0.08;
    const cs = Math.cos(ry), sn = Math.sin(ry), y = 0.02 + rnd() * 0.05;
    const P = [[-W, 0], [W, 0], [0, L], [0, -L]];
    const q = P.map(([u, v]) => [x + u * cs + v * sn, z - u * sn + v * cs]);
    pos.push(q[0][0], y, q[0][1], q[2][0], y + 0.03, q[2][1], q[1][0], y, q[1][1], q[0][0], y, q[0][1], q[1][0], y, q[1][1], q[3][0], y + 0.03, q[3][1]);
    c.setHSL(0.11 + rnd() * 0.04, 0.55, 0.32 + rnd() * 0.14);
    for (let i = 0; i < 6; i++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// ---- behaviours ------------------------------------------------------------------------------------------------------
const ORBIT = 1, BAIT = 2, BIRD = 3, REST = 4, TURTLE = 5, JELLY = 6, FLY = 7, MAT = 8, FOLLOW = 9, STING = 10, EAGLE = 11, TUNNY = 12;
const MAX_AGENTS = 900, MAX_GROUPS = 140, GROUP_CAP = 72;
const CELL = 200, CELL_R = 2;   // background life in 200 m cells, 5 x 5 around the focus
const LM_NEAR = 340, LM_FAR = 760;   // landmark life: underwater kinds wake within 340 m, surface kinds within 760 m

export function createPelagic({ scene, world, ocean = null, camera, player = null, boat = null, state = null, landmarks = null, birds = true } = {}) {
  // SEABIRDS: gulls circling and diving on bait balls, resting on the water over the whale fall, and following the boat.
  // They all spawn through agent('gull', ...) and are switched by this one flag, so birds.js can take them over:
  // createPelagic({ ..., birds: false }) or pelagic.setBirds(false). pelagic.baitBalls() tells it where the bait is.
  let birdsOn = birds !== false;
  const root = new THREE.Group(); root.name = 'pelagic'; scene.add(root);
  const G = (x, z) => world.groundAt(x, z);
  const H = (x, z, t) => (ocean ? ocean.heightAt(x, z, t) : 0);

  // pools: one instanced mesh per kind of animal
  const pools = {};
  function speciesPool(key, id, cap, vis, scale = 1, lo = false) {
    const sp = speciesById(id); if (!sp) { console.info(`Pelagic: species ${id} is missing; skipped.`); return; }
    let mesh = buildSpeciesMesh(sp, cap);
    if (lo) {   // the low-detail body (as schools.js draws far fish): small animals seen from the deck need no more
      const geo = buildSpeciesGeometry(sp, true), sw = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
      sw.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aSwim', sw); geo.setAttribute('aBend', bendAttr(cap)); geo.setAttribute('aArch', bendAttr(cap));
      const full = mesh; mesh = new THREE.InstancedMesh(geo, full.material, cap); full.geometry.dispose();
    }
    mesh.name = 'pelagic-' + key;
    pools[key] = new Pool(root, mesh, (sp.show ?? 1) * scale, vis); pools[key].ref = turnRef(sp.length); pools[key].L = sp.length; pools[key].tail = tailDriven(sp); pools[key].arch = mesh.geometry.getAttribute('aArch');
    if (sp.length > 0.6 && !lo && key !== 'grouper' && key !== 'jack') pools[key].shape = shapeOf(sp);   // what of it reaches the surface moves the water (animalwater.js)
  }
  speciesPool('bait', 'sardine', 300, 320);
  speciesPool('turtle', 'turtle', 20, 420);   // 16 in open water and at the gardens, up to 4 more grazing the shallows
  speciesPool('manta', 'manta', 8, 380);
  speciesPool('shark', 'blacktip', 10, 300);
  speciesPool('whaleshark', 'whaleshark', 2, 420);
  speciesPool('mahi', 'mahi', 12, 300);
  speciesPool('jack', 'amberjack', 24, 300);
  speciesPool('grouper', 'goliath', 2, 200);
  speciesPool('fly', 'flyingfish', 20, 500);
  // Phase 9 G: the shallows and the bait balls (three draw calls; the rings are the fourth)
  speciesPool('stingray', 'stingray', 8, 140, 1, true);
  speciesPool('eagleray', 'eagleray', 5, 170);
  speciesPool('tunny', 'littletunny', 8, SURFACE.tunny.near, 1, true);
  const ripples = createRipples({ scene: root, ocean, camera });
  { const e = libGeo('gull'); pools.gull = new Pool(root, new THREE.InstancedMesh(e.geo, shoreMats().flap, 64), 1, 900); pools.gull.mesh.name = 'pelagic-gulls'; }
  { const mesh = new THREE.InstancedMesh(jellyGeometry(), jellyMaterial(), 140); mesh.name = 'pelagic-jelly'; mesh.renderOrder = 0;   // seen from the boat: before the sea (order 1), which then tints them
    const c = new THREE.Color(), J = ['#cfe8ff', '#f4c6e6', '#d8c8ff', '#bff2e8', '#ffe0b8'];
    for (let i = 0; i < 140; i++) mesh.setColorAt(i, c.set(J[i % J.length]));
    pools.jelly = new Pool(root, mesh, 1, 160); }
  { const mesh = new THREE.InstancedMesh(weedGeometry(), makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'pel-weed' }), 12); mesh.name = 'pelagic-weed';
    pools.weed = new Pool(root, mesh, 1, 700); }

  // agents and groups, preallocated
  const A = []; for (let i = 0; i < MAX_AGENTS; i++) A.push({ on: false, pool: null, i: -1, beh: 0, g: null, r: 0, w: 0, a: 0, ph: 0, s: 1, ox: 0, oy: 0, oz: 0, bob: 0, f: 1,
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, st: 0, t: 0, k: 0, sx: 0, sy: 0, sz: 0, vx: 0, vz: 0, vis: false, pt: 0, lt: 0, w2: 0, taxi: false, wet: {} });
  const freeA = []; for (let i = MAX_AGENTS - 1; i >= 0; i--) freeA.push(A[i]);
  const live = [];   // active agents (array reused, order not kept)
  const GR = []; for (let i = 0; i < MAX_GROUPS; i++) GR.push({ on: false, kind: '', key: 0, spot: null, x: 0, z: 0, ox: 0, oz: 0, gy: 0, bx: 0, by: -2.5, bz: 0, ph: 0, n: 0, ag: new Array(GROUP_CAP).fill(null), stamp: 0, far: LM_NEAR, cx: 0, cz: 0, hd: 0, strikeT: 0, inshore: false, ringT: 0 });
  const freeG = []; for (let i = MAX_GROUPS - 1; i >= 0; i--) freeG.push(GR[i]);
  const groups = [];
  const cells = new Map();     // cell key -> group (background life)
  const lmSrc = [];            // landmark life sources
  let rnd = Math.random;

  function newGroup(kind, x, z, spot) {
    const g = freeG.pop(); if (!g) return null;
    g.on = true; g.kind = kind; g.spot = spot; g.ox = spot ? x - spot.x : 0; g.oz = spot ? z - spot.z : 0; g.x = x; g.z = z; g.n = 0;
    g.gy = G(x, z); g.ph = rnd() * TAU; g.bx = x; g.bz = z; g.by = -2.5; g.cx = x; g.cz = z; g.hd = rnd() * TAU; g.strikeT = span(SURFACE.tunny.strikeEvery, rnd()); g.inshore = false; g.ringT = 0;
    groups.push(g); return g;
  }
  function freeGroup(g) {
    for (let k = 0; k < g.n; k++) { const a = g.ag[k]; if (a && a.on) freeAgent(a); g.ag[k] = null; }
    g.n = 0; g.on = false; g.spot = null; const i = groups.indexOf(g); if (i >= 0) { groups[i] = groups[groups.length - 1]; groups.pop(); } freeG.push(g);
  }
  function agent(poolKey, beh, g) {
    if (poolKey === 'gull' && !birdsOn) return null;
    const pool = pools[poolKey]; if (!pool || (g && g.n >= GROUP_CAP)) return null;
    const a = freeA.pop(); if (!a) return null;
    const i = pool.alloc(); if (i < 0) { freeA.push(a); return null; }
    a.on = true; a.wet.on = false; a.pool = pool; a.i = i; a.beh = beh; a.g = g; a.st = 0; a.t = 0; a.k = 0; a.vis = false; a.s = pool.scale; a.f = 1; a.bob = 0; a.pitch = 0; a.vx = 0; a.vz = 0;
    a.ph = rnd() * TAU; a.a = rnd() * TAU; a.ox = 0; a.oz = 0; a.py = NaN; a.bk = 0; a.pt = 0; a.lt = 0; a.w2 = 0; a.taxi = false;
    if (pool.sw) { pool.sw[i * 2] = rnd() * TAU; pool.sw[i * 2 + 1] = 1; }
    if (g) g.ag[g.n++] = a;
    live.push(a); return a;
  }
  function freeAgent(a) {
    a.pool.release(a.i); a.on = false; a.pool = null; a.g = null;
    const i = live.indexOf(a); if (i >= 0) { live[i] = live[live.length - 1]; live.pop(); }
    freeA.push(a);
  }

  // ---- what a group holds
  function fillBait(g, n, y) {
    g.by = y;
    for (let k = 0; k < n; k++) { const a = agent('bait', BAIT, g); if (!a) break; a.r = 0.8 + rnd() * 2.6; a.w = (1.1 + rnd() * 0.7) * (k % 7 ? 1 : -1); a.oy = (rnd() - 0.5) * 1.4; a.s *= 0.9 + rnd() * 0.25; a.f = 3; }
  }
  function fillBirds(g, n, diving) {
    for (let k = 0; k < n; k++) { const a = agent('gull', BIRD, g); if (!a) break; a.r = 8 + rnd() * 18; a.w = (0.35 + rnd() * 0.25) * (rnd() < 0.5 ? -1 : 1); a.oy = 9 + rnd() * 14; a.s = 0.9 + rnd() * 0.35; a.t = diving ? 2 + rnd() * 10 : 1e9; }
  }
  function fillRest(g, n) {
    for (let k = 0; k < n; k++) { const a = agent('gull', REST, g); if (!a) break; const th = rnd() * TAU, r = 2 + rnd() * 14; a.ox = Math.sin(th) * r; a.oz = Math.cos(th) * r; a.yaw = rnd() * TAU; a.s = 0.85 + rnd() * 0.3; }
  }
  function fillOrbit(key, g, n, o) {
    for (let k = 0; k < n; k++) {
      const a = agent(key, ORBIT, g); if (!a) break;
      a.r = o.r[0] + rnd() * (o.r[1] - o.r[0]); a.w = (o.w[0] + rnd() * (o.w[1] - o.w[0])) * (o.dir ?? (rnd() < 0.5 ? -1 : 1));
      a.oy = o.y[0] + rnd() * (o.y[1] - o.y[0]); a.bob = o.bob ?? 0.6; a.f = o.f ?? 1; a.s *= 0.85 + rnd() * 0.3;
      if (o.ox != null) { a.ox = o.ox; a.oz = o.oz; }
      if (o.tight) a.a = (k / n) * 0.9 + g.ph;   // a school keeps together
    }
  }
  function fillTurtles(g, n, deep) {
    for (let k = 0; k < n; k++) { const a = agent('turtle', TURTLE, g); if (!a) break; const th = rnd() * TAU, r = rnd() * 30;
      a.x = g.x + Math.sin(th) * r; a.z = g.z + Math.cos(th) * r; a.oy = deep; a.y = deep; a.yaw = rnd() * TAU; a.r = 60; a.t = 8 + rnd() * 40; a.st = 0; a.f = 0.35; a.sp = 0.7; a.vy = 0; }
  }
  function fillJelly(g, n, y0, y1, spread) {
    for (let k = 0; k < n; k++) { const a = agent('jelly', JELLY, g); if (!a) break; const th = rnd() * TAU, r = Math.sqrt(rnd()) * spread;
      a.ox = Math.sin(th) * r; a.oz = Math.cos(th) * r; a.oy = y0 + rnd() * (y1 - y0); a.s = 0.45 + rnd() * 0.7; a.yaw = rnd() * TAU; }
  }

  // ---- landmark life
  function buildLandmarkSources() {
    if (!landmarks || !landmarks.lifeSpots) return;
    for (const s of landmarks.lifeSpots()) {
      const L = s.life || {};
      for (const key of Object.keys(L)) {
        if (key === 'colony' || key === 'perched' || key === 'station') continue;   // drawn by landmarks.js, or a marker only
        const under = key === 'sharks' || key === 'mantas' || key === 'jacks' || key === 'grouper';
        lmSrc.push({ spot: s, key, n: L[key], g: null, range: under ? LM_NEAR : LM_FAR });
      }
    }
  }
  function spawnLandmark(src) {
    const s = src.spot, gy = s.gy || -40, n = src.n;
    let g;
    if ((src.key === 'bait' || src.key === 'mahi' || src.key === 'mantas' || src.key === 'turtles') && !warmWater()) return null;   // Phase 14: warm-water life only (sea turtles too)
    switch (src.key) {
      case 'bait': {   // n bait balls near the surface, a little off the place
        g = newGroup('bait', s.x, s.z, s);
        g.ox = Math.sin(g.ph) * Math.min(40, s.r * 0.6); g.oz = Math.cos(g.ph) * Math.min(40, s.r * 0.6);
        fillBait(g, Math.min(60, 40 * n), s.id === 'raft' ? -1.8 : -2.6);
        break;
      }
      case 'birds': {   // circle the place's bait ball and dive on it
        g = newGroup('birds', s.x, s.z, s);
        const bait = lmSrc.find((q) => q.spot === s && q.key === 'bait');
        if (bait && bait.g) { g.ox = bait.g.ox; g.oz = bait.g.oz; }
        fillBirds(g, n, !!bait); break;
      }
      case 'resting': g = newGroup('resting', s.x, s.z, s); fillRest(g, n); break;
      case 'turtles': g = newGroup('turtles', s.x, s.z, s); fillTurtles(g, n, Math.max(gy + 2, -12)); break;
      case 'jelly': g = newGroup('jelly', s.x, s.z, s); fillJelly(g, n * 3, Math.max(gy + 3, -14), -1.5, Math.max(20, s.r * 0.8)); break;
      case 'whaleshark': g = newGroup('whaleshark', s.x, s.z, s); fillOrbit('whaleshark', g, n, { r: [26, 34], w: [0.045, 0.06], y: [-2.6, -2], bob: 0.4, f: 0.25, dir: 1 }); break;
      case 'mahi': g = newGroup('mahi', s.x, s.z, s); fillOrbit('mahi', g, n, { r: [3, 7], w: [0.35, 0.6], y: [-2.6, -1.4], bob: 0.4, f: 1.6 }); break;
      case 'sharks': g = newGroup('sharks', s.x, s.z, s); fillOrbit('shark', g, n, { r: [18, 46], w: [0.06, 0.1], y: [gy + 3, gy + 10], bob: 1.5, f: 0.8 }); break;
      case 'jacks': g = newGroup('jacks', s.x, s.z, s); fillOrbit('jack', g, n, { r: [9, 12], w: [0.22, 0.26], y: [gy + 5, gy + 8], bob: 0.8, f: 1.4, dir: -1, tight: true }); break;
      case 'mantas': {   // queue over the cleaning station
        const st = s.station || s, sg = G(st.x, st.z);
        g = newGroup('mantas', s.x, s.z, s);
        fillOrbit('manta', g, n, { r: [5, 9], w: [0.08, 0.12], y: [sg + 3, sg + 5.5], bob: 0.5, f: 0.3, dir: 1, ox: st.x - s.x, oz: st.z - s.z }); break;
      }
      case 'grouper': g = newGroup('grouper', s.x, s.z, s); fillOrbit('grouper', g, n, { r: [3, 5], w: [0.04, 0.06], y: [gy + 1.4, gy + 2], bob: 0.2, f: 0.4 }); break;
      default: return null;
    }
    return g;
  }

  // ---- background life in cells
  // Cells are numbered by global place (origin.js: local + ORIGIN; at home + 0), so a shift of the origin moves no cell's life.
  function cellKey(ix, iz) { return (ix + 32768) * 65536 + (iz + 32768); }
  const keyIx = (key) => Math.floor(key / 65536) - 32768, keyIz = (key) => (key % 65536) - 32768;
  function spawnCell(ix, iz, night) {
    const cx = (ix + 0.2 + 0.6 * hash(ix, iz, 1)) * CELL - ORIGIN.x, cz = (iz + 0.2 + 0.6 * hash(ix, iz, 2)) * CELL - ORIGIN.z;
    const gy = G(cx, cz); if (gy > -9) return null;   // shallows and islands have their own life
    if (landmarks) for (const s of landmarks.lifeSpots()) if (Math.abs(cx - s.x) < s.r + 160 && Math.abs(cz - s.z) < s.r + 160) return null;
    const h = hash(ix, iz, 3), warm = warmWater();
    let g = null;
    if (h < 0.10 || (night && h > 0.40 && h < 0.48)) { g = newGroup('drift', cx, cz, null); if (g) fillJelly(g, 6 + ((hash(ix, iz, 4) * 9) | 0), Math.max(gy + 3, -16), -1.2, 22); }
    else if (h < 0.19) { if (!warm) return null; g = newGroup('turtle', cx, cz, null);   // a sea turtle is warm-water life: none in the cold north
      if (g) fillTurtles(g, 1, Math.max(gy + 3, -9)); }
    else if (h < 0.225) { if (!warm) return null; g = newGroup('manta', cx, cz, null); if (g) fillOrbit('manta', g, 1, { r: [30, 50], w: [0.05, 0.07], y: [-5, -3], bob: 1, f: 0.3 }); }
    else if (h < 0.33) {
      if (!warm) return null;   // a mat of weed, its small fish and its bait are warm-water life
      g = newGroup('weed', cx, cz, null);
      if (g) { const m = agent('weed', MAT, g); if (m) { m.yaw = hash(ix, iz, 5) * TAU; m.s = 1.6 + hash(ix, iz, 6) * 2.2; }
        fillBait(g, 7, -0.9); for (let k = 1; k < g.n; k++) { const a = g.ag[k]; a.r = 0.6 + rnd() * 1.4; a.w *= 0.4; a.s *= 0.8; } g.by = -0.9; g.bait = false; }
    } else if (h < 0.37) { if (!warm) return null; g = newGroup('working', cx, cz, null); if (g) { fillBait(g, 40, -2.4); fillBirds(g, 4 + ((hash(ix, iz, 7) * 4) | 0), true); } }
    if (g) g.key = cellKey(ix, iz);
    return g;
  }

  // ---- the shallows near the islands (Phase 9 G): 90 m cells over 0.9 to 9 m of water, each fixed by its place
  const shallow = new Map();
  let shallowTurtles = 0;
  function spawnShallow(ix, iz) {
    const S = SURFACE.shallow;
    const cx = (ix + 0.2 + 0.6 * hash(ix, iz, 11)) * S.cell - ORIGIN.x, cz = (iz + 0.2 + 0.6 * hash(ix, iz, 12)) * S.cell - ORIGIN.z;
    const gy = G(cx, cz), kind = shallowKind(gy, hash(ix, iz, 13));
    if (!kind) return null;
    if (landmarks) for (const s of landmarks.lifeSpots()) if (Math.abs(cx - s.x) < s.r + 40 && Math.abs(cz - s.z) < s.r + 40) return null;
    let g = null;
    if (kind === 'turtle') {
      if (!warmWater() || shallowTurtles >= S.maxTurtles) return null;   // Phase 14: no sea turtles in cold water
      g = newGroup('shallow-turtle', cx, cz, null); if (!g) return null;
      fillTurtles(g, 1, Math.max(gy + 0.8, -6));
      const a = g.ag[0]; if (!a) { freeGroup(g); return null; }
      a.r = SURFACE.turtle.leash; a.x = cx; a.z = cz; a.t = span(SURFACE.turtle.everyShallow, rnd()); a.taxi = true; shallowTurtles++;
    } else if (kind === 'stingray') {
      g = newGroup('stingray', cx, cz, null); if (!g) return null;
      const n = 1 + (hash(ix, iz, 14) < 0.35 ? 1 : 0);
      for (let k = 0; k < n; k++) { const a = agent('stingray', STING, g); if (!a) break; const th = rnd() * TAU, r = 2 + rnd() * 8;
        a.x = cx + Math.sin(th) * r; a.z = cz + Math.cos(th) * r; a.yaw = rnd() * TAU; a.y = G(a.x, a.z) + SURFACE.stingray.lie; a.st = 0; a.t = span(SURFACE.stingray.rest, rnd()); a.k = 0; a.f = 0.5; a.s *= 0.85 + rnd() * 0.3; }
    } else if (kind === 'eagleray') {
      g = newGroup('eagleray', cx, cz, null); if (!g) return null;
      const E = SURFACE.eagleray, n = Math.round(span(E.group, hash(ix, iz, 15)));
      for (let k = 0; k < n; k++) { const a = agent('eagleray', EAGLE, g); if (!a) break;
        a.ox = k ? (k % 2 ? 1.8 : -1.8) * ((k + 1) >> 1) : 0; a.oz = -2.4 * ((k + 1) >> 1); a.x = cx + a.ox; a.z = cz + a.oz; a.y = eagleDepth(gy); a.yaw = g.hd;
        a.st = 0; a.t = span(E.leapEvery, rnd()); a.f = 0.35; a.s *= 0.9 + rnd() * 0.2; }
    } else if (kind === 'fry') {
      g = newGroup('fry', cx, cz, null); if (!g) return null;
      fillBait(g, SURFACE.fry.n, SURFACE.fry.depth);
      for (let k = 0; k < g.n; k++) { const a = g.ag[k]; a.r = span(SURFACE.fry.r, rnd()); a.oy *= 0.3; a.s *= 0.55; a.w *= 1.3; }
      g.inshore = true; g.ringT = 1 + rnd() * 3;
    }
    if (g && g.n === 0) { freeGroup(g); return null; }   // the pool was full
    return g;
  }
  function freeShallow(g) { if (g.kind === 'shallow-turtle') shallowTurtles--; freeGroup(g); }

  // ---- the boat's gulls and the flying fish
  let boatG = null, flyT = 4;
  // A burst comes up off the bow wave, a little ahead and to one side, and fans out away from the boat's line: each fish
  // turns further from the bow the later it leaves. Some touch down, beat the tail on the water and glide again.
  function spawnFlying(t) {
    const F = SURFACE.flying, hd = boat.heading, fx = Math.sin(hd), fz = Math.cos(hd), k = Math.round(span(F.burst, rnd()));
    const hs = boat.hullShape, side = rnd() < 0.5 ? -1 : 1, d = span(F.ahead, rnd()) + Math.max(0, (hs ? hs.c + hs.a : 3.5) - 3.5), lat = side * (span(F.side, rnd()) + Math.max(0, (hs ? hs.b : 1.2) - 1.2));   // (off a longer, wider hull: beyond her stem, not inside her)
    const bx = boat.position.x + fx * d + fz * lat, bz = boat.position.z + fz * d - fx * lat;
    for (let j = 0; j < k; j++) {
      const a = agent('fly', FLY, null); if (!a) break;
      a.sx = bx + (rnd() - 0.5) * 4; a.sz = bz + (rnd() - 0.5) * 4;
      a.yaw = hd + side * span(F.fan, Math.min(1, j / Math.max(1, k - 1) * 0.8 + rnd() * 0.3)) + (rnd() - 0.5) * 0.15;
      a.vx = span(F.speed, rnd()); a.k = -j * 0.16 - rnd() * 0.2; a.t = span(F.glide, rnd()); a.oy = span(F.height, rnd()); a.f = 4;
      a.st = 0; a.lt = 0; a.taxi = rnd() < F.taxi; a.w2 = 0;
    }
  }

  /** A flying fish near the player's hull: its line is bent out round her side (she may be sailing at it), so it never passes through her. */
  function clearHull(a, v, dt) {
    const s0 = a.k * v; let x = a.sx + Math.sin(a.yaw) * s0, z = a.sz + Math.cos(a.yaw) * s0;
    const hs = boat && boat.hullShape, A = (hs ? hs.a : 3.6) + 0.8, B = (hs ? hs.b : 1.3) + 0.8, c = hs ? hs.c : 0.1, fx = Math.sin(boat.heading), fz = Math.cos(boat.heading), sp = boat.speed || 0;
    const X = x - boat.position.x, Z = z - boat.position.z; if (X * X + Z * Z > (A + 14) * (A + 14)) return;
    const lz = X * fx + Z * fz - c, lx = X * fz - Z * fx, sd = lx < 0 ? -1 : 1, vz = Math.sin(a.yaw) * a.vx * fx + Math.cos(a.yaw) * a.vx * fz - sp, vx = Math.sin(a.yaw) * a.vx * fz - Math.cos(a.yaw) * a.vx * fx;
    let bad = false; for (let q = 0; q < 4 && !bad; q++) { const e = (lz + vz * q * 0.2) / A, w = (lx + vx * q * 0.2) / B; bad = e * e + w * w < 1; }
    if (bad) { let d = boat.heading + sd * 1.45 - a.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); a.yaw += clamp(d, -5 * dt, 5 * dt); }   // turn outward
    const e = lz / A, k = 1 - e * e; if (k > 0) { const w = B * Math.sqrt(k) - Math.abs(lx); if (w > 0) { x += fz * sd * w; z -= fx * sd * w; } }   // and if she is upon it, slid past her side
    a.sx = x - Math.sin(a.yaw) * s0; a.sz = z - Math.cos(a.yaw) * s0;   // (its flight is a line from sx, sz: the same place on the new line)
  }

  function spawnStrike(g) {
    const a = agent('tunny', TUNNY, null); if (!a) return;
    const T = SURFACE.tunny, th = rnd() * TAU, r = 1.5 + rnd() * 4;
    a.sx = g.bx + Math.sin(th) * r; a.sz = g.bz + Math.cos(th) * r; a.yaw = th + (rnd() < 0.5 ? 1 : -1) * Math.PI / 2 + (rnd() - 0.5) * 0.8;
    a.t = span(T.leapT, rnd()); a.oy = span(T.leapH, rnd()); a.vx = span(T.leapV, rnd()); a.k = 0; a.f = 5;
    ripples.add(a.sx, a.sz, 0.7, 'splash'); if (SEA) SEA.plunge(a.sx, a.sz, 0.06, 5, Math.sin(a.yaw) * 3, Math.cos(a.yaw) * 3);
  }

  // ---- per frame
  let cellT = 0, lmT = 0, built = false, lastFx = 1e9, lastFz = 1e9;
  const stats = { agents: 0, groups: 0, visible: 0, tris: 0, byKind: {}, flyTaxi: 0, eagleLeaps: 0 };
  const camPos = camera.position;
  function place(a, x, y, z, yaw, pitch, roll, sx, sy, sz) {
    const dx = x - camPos.x, dy = y - camPos.y, dz = z - camPos.z, d2 = dx * dx + dy * dy + dz * dz;
    a.x = x; a.y = y; a.z = z;
    const bd = a.pool.bend;
    if (bd) {   // the body curves into a turn: smoothed yaw rate of this animal
      if (a.py === a.py && dtNow > 1e-4) { let dw = yaw - a.py; dw -= TAU * Math.round(dw / TAU); a.bk += (clamp(dw / dtNow / a.pool.ref, -1, 1) - a.bk) * Math.min(1, dtNow * 5); }
      a.py = yaw; bd[a.i] = a.bk;
    }
    if (d2 > a.pool.vis2) { if (a.vis) { writeHidden(a.pool.arr, a.i * 16); a.vis = false; } return; }
    a.vis = true; a.pool.shown++;
    if (SEA && a.pool.shape && d2 < 57600) SEA.touch(a.wet, a.pool.shape, x, y, z, yaw, -pitch, roll, sx, dtNow);
    writeTRS(a.pool.arr, a.i * 16, x, y, z, yaw, pitch, roll, sx, sy ?? sx, sz ?? sx);
  }
  function swim(a, dt, k, amp = 1) { const sw = a.pool.sw; if (sw) { sw[a.i * 2] += dt * TAU * a.f * k; sw[a.i * 2 + 1] = amp; } }

  let dtNow = 0;
  function update(dt, t, focus, mode = 'helm') {
    dt = Math.min(dt, 0.1); dtNow = dt;
    const night = SHARED.night.value, fx = focus.x, fz = focus.z;
    if (!built) { buildLandmarkSources(); built = true; }
    // landmark life: wake and sleep by distance
    lmT -= dt;
    if (lmT <= 0) {
      lmT = 0.5;
      for (const src of lmSrc) {
        const d = Math.hypot(src.spot.x - fx, src.spot.z - fz);
        if (!src.g && d < src.range) src.g = spawnLandmark(src);
        else if (src.g && d > src.range + 120) { freeGroup(src.g); src.g = null; }
      }
    }
    // background cells
    cellT -= dt;
    if (cellT <= 0 || Math.abs(fx - lastFx) > CELL * 0.5 || Math.abs(fz - lastFz) > CELL * 0.5) {
      cellT = 1; lastFx = fx; lastFz = fz;
      const cx = Math.floor((fx + ORIGIN.x) / CELL), cz = Math.floor((fz + ORIGIN.z) / CELL), stamp = (t * 1000) | 0;   // (global cells)
      for (let ix = cx - CELL_R; ix <= cx + CELL_R; ix++) for (let iz = cz - CELL_R; iz <= cz + CELL_R; iz++) {
        const key = cellKey(ix, iz); let g = cells.get(key);
        if (g === undefined) { g = spawnCell(ix, iz, night > 0.5); cells.set(key, g); }
        if (g) g.stamp = stamp; else cells.set(key, 0);
      }
      for (const [key, g] of cells) {
        const ix = keyIx(key), iz = keyIz(key);
        if (Math.abs(ix - cx) > CELL_R + 1 || Math.abs(iz - cz) > CELL_R + 1) { if (g) freeGroup(g); cells.delete(key); }
      }
      // the shallows near the islands, in their own smaller cells
      const S = SURFACE.shallow, qx = Math.floor((fx + ORIGIN.x) / S.cell), qz = Math.floor((fz + ORIGIN.z) / S.cell);
      for (let ix = qx - S.r; ix <= qx + S.r; ix++) for (let iz = qz - S.r; iz <= qz + S.r; iz++) {
        const key = cellKey(ix, iz); if (!shallow.has(key)) shallow.set(key, spawnShallow(ix, iz) || 0);
      }
      for (const [key, g] of shallow) {
        const ix = keyIx(key), iz = keyIz(key);
        if (Math.abs(ix - qx) > S.r + 1 || Math.abs(iz - qz) > S.r + 1) { if (g) freeShallow(g); shallow.delete(key); }
      }
    }
    // gulls that follow the boat while you sail
    const sailing = boat && (mode === 'helm' || mode === 'crew');
    if (boat) {
      if (!boatG && birdsOn && sailing && G(boat.position.x, boat.position.z) < -4) {
        boatG = newGroup('boat', boat.position.x, boat.position.z, null);
        if (boatG) for (let k = 0; k < 3; k++) { const a = agent('gull', FOLLOW, boatG); if (!a) break; a.x = boat.position.x - 40 + k * 6; a.z = boat.position.z - 30; a.y = 14; a.ox = (k - 1) * 4; a.oz = 8 + k * 5; a.oy = 6 + k * 1.5; a.s = 0.95 + k * 0.1; }
      } else if (boatG && Math.hypot(boat.position.x - fx, boat.position.z - fz) > 300) { freeGroup(boatG); boatG = null; }
      if (boatG) { boatG.x = boat.position.x; boatG.z = boat.position.z; }
      // flying fish burst from the water ahead of a fast boat
      const FL = SURFACE.flying;
      if (sailing && Math.abs(boat.speed) > FL.minSpeed && G(boat.position.x, boat.position.z) < FL.minDepth) { flyT -= dt * (Math.abs(boat.speed) / 5); if (flyT <= 0) { flyT = span(FL.every, rnd()); spawnFlying(t); } }
    }

    const T = SURFACE.tunny;
    for (const g of groups) {
      if (g.spot) { g.x = g.spot.x + g.ox; g.z = g.spot.z + g.oz; }
      if (g.kind === 'eagleray') {   // the rays cruise together, turning back before they wander off or reach the beach
        const E = SURFACE.eagleray; let turn = Math.sin(t * 0.07 + g.ph) * 0.12;
        const dx = g.x - g.cx, dz = g.z - g.cz;
        if (dx * dx + dz * dz > E.leash * E.leash) { let df = Math.atan2(-dx, -dz) - g.hd; df = Math.atan2(Math.sin(df), Math.cos(df)); turn += clamp(df, -0.4, 0.4); }
        if (G(g.x + Math.sin(g.hd) * 10, g.z + Math.cos(g.hd) * 10) > -1.2) turn += g.ph > Math.PI ? 0.6 : -0.6;
        g.hd += turn * dt; g.x += Math.sin(g.hd) * E.speed * dt; g.z += Math.cos(g.hd) * E.speed * dt;
      } else if ((g.kind === 'bait' || g.kind === 'working') && g.n > 0) {   // little tunny leaping out of the ball
        g.strikeT -= dt;
        if (g.strikeT <= 0) { g.strikeT = span(T.strikeEvery, rnd()); const dx = g.bx - camPos.x, dz = g.bz - camPos.z; if (dx * dx + dz * dz < T.near * T.near) spawnStrike(g, t); }
      } else if (g.kind === 'fry') {   // small fish flicking at the top: dimples on the water
        g.ringT -= dt; if (g.ringT <= 0) { g.ringT = 0.6 + rnd() * 2.5; const th = rnd() * TAU, r = rnd() * 2; ripples.add(g.bx + Math.sin(th) * r, g.bz + Math.cos(th) * r, 0.5, 'wade'); }
      }
      g.bx = g.x + Math.sin(t * 0.05 + g.ph) * 6; g.bz = g.z + Math.cos(t * 0.04 + g.ph) * 6;
    }
    for (const k in pools) pools[k].shown = 0;

    // agents
    for (let n = live.length - 1; n >= 0; n--) {
      const a = live[n], g = a.g;
      switch (a.beh) {
        case ORBIT: {
          a.a += a.w * dt;
          const rr = a.r * (1 + 0.18 * Math.sin(t * 0.11 + a.ph)), cx = g.x + a.ox, cz = g.z + a.oz;
          const x = cx + Math.sin(a.a) * rr, z = cz + Math.cos(a.a) * rr, y = a.oy + Math.sin(t * 0.3 + a.ph) * a.bob;
          const vy = Math.cos(t * 0.3 + a.ph) * a.bob * 0.3;
          place(a, x, y, z, a.a + (a.w > 0 ? Math.PI / 2 : -Math.PI / 2), -Math.atan(vy / Math.max(0.3, Math.abs(a.w * rr))), (a.w > 0 ? -0.12 : 0.12), a.s);
          // the big ones' tails beat with their speed (swimpose.js), a manta's wings with a pause between a few strokes
          if (a.pool.tail) a.f = beatHz(a.pool.L * a.s, Math.abs(a.w * rr));
          const gl = a.pool.tail ? 1 : 0.55 + 0.45 * sstep(-0.5, 0.3, Math.sin(t * 0.31 + a.ph * 3)); swim(a, dt, gl, a.pool.tail ? 1 : gl); break;
        }
        case BAIT: {
          a.a += a.w * dt;
          const x = g.bx + Math.sin(a.a) * a.r, z = g.bz + Math.cos(a.a) * a.r, y = Math.min(-0.5, g.by + a.oy + Math.sin(a.a + a.ph) * a.r * 0.35);
          place(a, x, y, z, a.a + (a.w > 0 ? Math.PI / 2 : -Math.PI / 2), 0, 0, a.s); swim(a, dt, 1); break;
        }
        case BIRD: {
          a.a += a.w * dt;
          const cx = g.bx + Math.sin(a.a) * a.r, cz = g.bz + Math.cos(a.a) * a.r, cy = a.oy + Math.sin(t * 0.6 + a.ph) * 1.5;
          let x = cx, y = cy, z = cz, pitch = 0, roll = a.w > 0 ? -0.35 : 0.35;
          let yaw = a.a + (a.w > 0 ? Math.PI / 2 : -Math.PI / 2);
          a.t -= dt;
          if (a.st === 0 && a.t <= 0) { a.st = 1; a.k = 0; a.sx = cx; a.sy = cy; a.sz = cz; }
          if (a.st === 1) {   // fold and plunge
            a.k += dt / 1.1; const e = a.k * a.k;
            const tx = g.bx + Math.sin(a.ph) * 2, tz = g.bz + Math.cos(a.ph) * 2;
            x = a.sx + (tx - a.sx) * e; y = a.sy + (-0.8 - a.sy) * e; z = a.sz + (tz - a.sz) * e;
            yaw = Math.atan2(tx - a.sx, tz - a.sz); pitch = 1.2; roll = 0;
            if (a.k >= 1) { a.st = 2; a.k = 0; a.sx = tx; a.sz = tz; }
          } else if (a.st === 2) {   // a moment on the water with its catch, then up
            a.k += dt; x = a.sx; z = a.sz; y = H(x, z, t) + 0.05; pitch = 0; roll = 0;
            if (a.k > 1.4) { a.st = 3; a.k = 0; }
          } else if (a.st === 3) {
            a.k += dt / 2.6; const e = 1 - (1 - a.k) * (1 - a.k);
            x = a.sx + (cx - a.sx) * e; y = 0.1 + (cy - 0.1) * e; z = a.sz + (cz - a.sz) * e; pitch = -0.5 * (1 - e);
            yaw = Math.atan2(cx - a.sx, cz - a.sz);
            if (a.k >= 1) { a.st = 0; a.t = 5 + rnd() * 14; }
          }
          place(a, x, y, z, yaw, pitch, roll, a.st === 1 ? a.s * 0.85 : a.s, a.s, a.st === 1 ? a.s * 1.1 : a.s); break;
        }
        case REST: {
          const x = g.x + a.ox + Math.sin(t * 0.03 + a.ph) * 2, z = g.z + a.oz + Math.cos(t * 0.025 + a.ph) * 2;
          a.yaw += Math.sin(t * 0.13 + a.ph) * dt * 0.15;
          place(a, x, H(x, z, t) + 0.06, z, a.yaw, 0, 0, a.s * 0.5, a.s, a.s); break;
        }
        case TURTLE: {
          // wander inside a leash; come up to breathe every minute or so
          const dx = a.x - g.x, dz = a.z - g.z, d = Math.hypot(dx, dz);
          let turn = Math.sin(t * 0.17 + a.ph) * 0.15;
          if (d > a.r) { const want = Math.atan2(-dx, -dz); let df = want - a.yaw; df = Math.atan2(Math.sin(df), Math.cos(df)); turn += clamp(df, -0.5, 0.5); }
          if (a.taxi && G(a.x + Math.sin(a.yaw) * 4, a.z + Math.cos(a.yaw) * 4) > -1.0) { let df = Math.atan2(-dx, -dz) - a.yaw; df = Math.atan2(Math.sin(df), Math.cos(df)); turn += clamp(df * 2, -0.8, 0.8); }   // a shallow turtle keeps off the beach
          // a swimmer close by: it turns away and rows harder, then settles
          const sx = a.x - camPos.x, sz = a.z - camPos.z, sd = mode === 'dive' || mode === 'swim' ? Math.hypot(sx, sz, a.y - camPos.y) : 99, shy = sd < 5 ? 1 - sstep(2, 5, sd) : 0; a.shy = Math.max(shy, (a.shy ?? 0) - dt * 0.25);
          if (shy > 0) { let df = Math.atan2(sx, sz) - a.yaw; df = Math.atan2(Math.sin(df), Math.cos(df)); turn += clamp(df, -0.7, 0.7) * shy; }
          a.yaw += turn * dt;
          // speed, climb and pitch all ease (a.sp, a.vy, a.pitch), so the turtle noses up to breathe and tips back down
          // smoothly instead of flicking its pitch when it reaches the surface or leaves it
          // a few long rows of the front flippers, then a glide with them held out, slowing a little
          const row = a.st === 2 ? 0.3 : 0.25 + 0.75 * sstep(-0.35, 0.25, Math.sin(t * 0.42 + a.ph * 2.3) + 0.3 * Math.sin(t * 0.17 + a.ph) + 1.2 * a.shy); a.row = (a.row ?? row) + (row - (a.row ?? row)) * (1 - Math.exp(-dt * 2.5));
          const spT = a.st === 2 ? 0.25 : 0.5 + 0.28 * a.row + 0.7 * a.shy; a.sp = (a.sp ?? spT) + (spT - (a.sp ?? spT)) * (1 - Math.exp(-dt * 0.8)); const sp = a.sp;
          a.x += Math.sin(a.yaw) * sp * dt; a.z += Math.cos(a.yaw) * sp * dt;
          a.t -= dt;
          // breathing (Phase 9 G): the shell just awash and the head out of the water, nose up, a ring as it breaks the
          // surface, a small one at each breath and one as it goes down again
          const TU = SURFACE.turtle, sea = H(a.x, a.z, t), surf = breathY(sea);
          const hx = a.x + Math.sin(a.yaw) * 0.5 * a.s, hz = a.z + Math.cos(a.yaw) * 0.5 * a.s;
          if (a.st === 2 && a.lt2 === 2) a.y += surf - a.ps;   // resting there it lifts and drops with the swell, never left under a crest
          a.ps = surf; a.lt2 = a.st;
          let ty = a.taxi ? clamp(G(a.x, a.z) * 0.5, -6, -1.2) : a.oy;   // a.taxi marks a turtle of the shallows: it grazes in mid water
          if (a.st === 0 && a.t <= 0) { a.st = 1; }
          if (a.st === 1) { ty = surf; if (a.y > surf - 0.3) { a.st = 2; a.t = span(TU.breathe, rnd()); a.lt = 1.2; ripples.add(hx, hz, 0.9, 'ring'); } }
          else if (a.st === 2) {
            ty = surf; a.lt -= dt; if (a.lt <= 0) { a.lt = 1.4 + rnd() * 1.2; ripples.add(hx, hz, 0.45, 'ring'); }
            if (a.t <= 0) { a.st = 0; a.t = span(a.taxi ? TU.everyShallow : TU.every, rnd()); ripples.add(a.x, a.z, 1.1, 'ring'); }
          }
          const vyT = clamp((ty - a.y) * (a.st === 2 ? 3 : 1), -0.5, 0.5);
          a.vy = (a.vy ?? vyT) + (vyT - (a.vy ?? vyT)) * (1 - Math.exp(-dt * 2)); a.y += a.vy * dt;
          if (a.st === 2 && a.y > surf + 0.05) a.y = surf + 0.05;   // breathing: the shell stays in the water, only the head is out
          if (a.taxi) { const fl = G(a.x, a.z) + 0.45; if (a.y < fl) { a.y = fl; if (a.vy < 0) a.vy = 0; } }
          // nose up while it breathes; the pitch goes through two lags so it never jerks as the turtle arrives or leaves
          const pT = a.st === 2 ? -TU.pitch : clamp(-Math.atan(a.vy / 0.7) * 0.8, -0.5, 0.5);
          a.pt += (pT - a.pt) * (1 - Math.exp(-dt * 1.5)); a.pitch += (a.pt - a.pitch) * (1 - Math.exp(-dt * 2));
          place(a, a.x, a.y, a.z, a.yaw, a.pitch, Math.sin(t * 0.4 + a.ph) * 0.08, a.s); swim(a, dt, 0.25 + 0.95 * a.row, 0.3 + 0.8 * a.row); break;
        }
        case JELLY: {
          const x = g.x + a.ox + Math.sin(t * 0.021 + a.ph) * 5, z = g.z + a.oz + Math.cos(t * 0.017 + a.ph) * 5;
          place(a, x, a.oy + Math.sin(t * 0.45 + a.ph) * 0.7, z, a.yaw, Math.sin(t * 0.3 + a.ph) * 0.15, 0, a.s); break;
        }
        case FLY: {
          const F = SURFACE.flying;
          a.k += dt;
          if (a.k < 0) { if (a.vis) { writeHidden(a.pool.arr, a.i * 16); a.vis = false; } break; }
          if (boat && a.k > 0) clearHull(a, a.st === 1 ? a.vx * 0.5 : a.vx, dt);
          if (a.st === 1) {   // touched down: the tail beats on the water, leaving a line of rings, then a second glide
            const s = a.k * a.vx * 0.5, x = a.sx + Math.sin(a.yaw) * s, z = a.sz + Math.cos(a.yaw) * s;
            a.w2 -= dt; if (a.w2 <= 0) { a.w2 = F.ringEvery; ripples.add(x, z, 0.3, 'splash'); if (SEA) { const e = (a.beat = -(a.beat || 1)) * 0.09, fx = x + Math.cos(a.yaw) * e, fz = z - Math.sin(a.yaw) * e; SEA.foamAt(fx, fz, 0.03, 0.22, 1.8, 0.8, 0.05); SEA.crown(5, fx, H(fx, fz, t), fz, 0.04, 1.3, 0.5, 0.014, Math.sin(a.yaw) * 1.5, Math.cos(a.yaw) * 1.5); } }
            if (a.k >= a.sy) { a.st = 2; a.sx = x; a.sz = z; a.k = 0; a.t *= span(F.second, rnd()); a.oy *= 0.75; a.lt = 1; }
            place(a, x, H(x, z, t) - 0.03, z, a.yaw, -0.06, Math.sin(a.k * 21 + a.ph) * 0.2, a.s * 1.2); swim(a, dt, 3); break;
          }
          if (!a.lt) { a.lt = 1; ripples.add(a.sx, a.sz, 0.45, 'splash'); if (SEA) for (let q = 0; q < 8; q++) { const e = (q & 1 ? 1 : -1) * 0.1, fx = a.sx + Math.sin(a.yaw) * (q - 4) * 0.42 + Math.cos(a.yaw) * e, fz = a.sz + Math.cos(a.yaw) * (q - 4) * 0.42 - Math.sin(a.yaw) * e; SEA.foamAt(fx, fz, 0.03, 0.24, 2, 0.8, 0.05); if (q > 2) SEA.crown(4, fx, H(fx, fz, t), fz, 0.05, 1.5, 0.5, 0.015, Math.sin(a.yaw) * 2, Math.cos(a.yaw) * 2); } }   // the tail's trace where it leaves
          const s = a.k * a.vx, x = a.sx + Math.sin(a.yaw) * s, z = a.sz + Math.cos(a.yaw) * s, u = a.k / a.t;
          if (a.k > a.t || G(x, z) > -0.6) {   // back in the water (or the glide reached the shallows)
            ripples.add(x, z, 0.4, 'splash'); if (SEA) SEA.plunge(x, z, 0.05, 5, Math.sin(a.yaw) * 6, Math.cos(a.yaw) * 6);
            if (a.st === 0 && a.taxi && G(x, z) < -1.5) { stats.flyTaxi++; a.st = 1; a.sx = x; a.sz = z; a.k = 0; a.sy = span(F.taxiT, rnd()); a.w2 = 0; }
            else freeAgent(a);
            break;
          }
          const y = H(x, z, t) + glideY(u, a.oy) + Math.sin(a.k * 9 + a.ph) * 0.03;
          place(a, x, y, z, a.yaw, glidePitch(u, a.oy, a.vx * a.t), Math.sin(a.k * 3 + a.ph) * 0.12, a.s * 1.2); swim(a, dt, u < 0.12 ? 2 : 0.3); break;
        }
        case STING: {   // a southern stingray: lies on the sand, now and then lifts and glides a few metres to lie down again
          const S = SURFACE.stingray; a.t -= dt;
          if (a.st === 0) { a.k = Math.max(0, a.k - dt / 1.5); if (a.t <= 0) { a.st = 1; a.t = span(S.move, rnd()); } }
          else {
            a.k = Math.min(1, a.k + dt / 1.2);
            const dx = a.x - g.x, dz = a.z - g.z; let turn = Math.sin(t * 0.3 + a.ph) * 0.4;
            if (dx * dx + dz * dz > 144 || G(a.x + Math.sin(a.yaw) * 3, a.z + Math.cos(a.yaw) * 3) > -0.5) { let df = Math.atan2(-dx, -dz) - a.yaw; df = Math.atan2(Math.sin(df), Math.cos(df)); turn += clamp(df * 1.5, -1, 1); }
            a.yaw += turn * dt; a.x += Math.sin(a.yaw) * S.glide * a.k * dt; a.z += Math.cos(a.yaw) * S.glide * a.k * dt;
            if (a.t <= 0) { a.st = 0; a.t = span(S.rest, rnd()); }
          }
          const e = a.k * a.k * (3 - 2 * a.k);
          place(a, a.x, G(a.x, a.z) + S.lie + (S.lift - S.lie) * e, a.z, a.yaw, 0, Math.sin(t * 0.5 + a.ph) * 0.04 * e, a.s); swim(a, dt, 0.03 + 0.8 * e); break;
        }
        case EAGLE: {   // a spotted eagle ray: cruises with the others in mid water; near the boat by day it may leap clear
          const E = SURFACE.eagleray, ch = Math.cos(g.hd), sh = Math.sin(g.hd);
          const tx = g.x + ch * a.ox + sh * a.oz, tz = g.z - sh * a.ox + ch * a.oz, gt = G(tx, tz), cruise = Math.min(Math.max(eagleDepth(gt), gt + 0.5), -0.6);   // never above the surface, even over a sand spit
          let pitch = 0, roll = 0;
          a.t -= dt;
          if (a.st === 0) {
            const k = 1 - Math.exp(-dt * 1.5); a.x += (tx - a.x) * k; a.z += (tz - a.z) * k; a.y += (cruise - a.y) * (1 - Math.exp(-dt * 0.8));
            let df = g.hd - a.yaw; df = Math.atan2(Math.sin(df), Math.cos(df)); a.yaw += df * Math.min(1, dt * 2); roll = -clamp(df, -0.3, 0.3);
            if (a.t <= 0) {
              const dx = a.x - camPos.x, dz = a.z - camPos.z;
              const reach = E.leapV * (E.rise * 0.4 + E.leapT[1] + 1.25);   // how far it travels from here to back under: land there too in deep enough water
              if (night < 0.5 && dx * dx + dz * dz < E.leapNear * E.leapNear && G(a.x, a.z) < -1.5 && G(a.x + Math.sin(a.yaw) * reach, a.z + Math.cos(a.yaw) * reach) < -1.5) { a.st = 1; a.k = 0; a.sy = a.y; stats.eagleLeaps++; }
              else a.t = span(E.leapEvery, rnd()) * 0.5;
            }
          } else if (a.st === 1) {   // rise toward the surface, speeding up
            a.k += dt / E.rise; const e = sstep(0, 1, a.k);
            a.y = a.sy + (-0.35 - a.sy) * e; a.x += Math.sin(a.yaw) * E.leapV * 0.6 * e * dt; a.z += Math.cos(a.yaw) * E.leapV * 0.6 * e * dt; pitch = -0.35 * Math.sin(Math.PI * Math.min(1, a.k));
            if (a.k >= 1) { a.st = 2; a.k = 0; a.w2 = span(E.leapT, rnd()); a.oy = span(E.leapH, rnd()); ripples.add(a.x, a.z, 1.0, 'splash'); }
          } else if (a.st === 2) {   // clear of the water
            a.k += dt; const u = Math.min(1, a.k / a.w2);
            a.x += Math.sin(a.yaw) * E.leapV * dt; a.z += Math.cos(a.yaw) * E.leapV * dt; a.y = H(a.x, a.z, t) + leapY(u, a.oy) - 0.1;
            pitch = leapPitch(u, a.oy, E.leapV, a.w2); roll = Math.sin(a.k * 4 + a.ph) * 0.15;
            if (u >= 1) { ripples.add(a.x, a.z, 1.4, 'splash'); ripples.add(a.x, a.z, 1.2, 'ring'); a.st = 3; a.k = 0; a.sy = a.y; }
          } else {   // back down, then into its place with the others
            a.k += dt / 2.5; const e = sstep(0, 1, a.k), k = (1 - Math.exp(-dt * 1.5)) * e;
            a.y = a.sy + (cruise - a.sy) * e; a.x += Math.sin(a.yaw) * E.leapV * 0.5 * (1 - e) * dt + (tx - a.x) * k; a.z += Math.cos(a.yaw) * E.leapV * 0.5 * (1 - e) * dt + (tz - a.z) * k;
            pitch = 0.3 * (1 - e);
            if (a.k >= 1) { a.st = 0; a.t = span(E.leapEvery, rnd()); }
          }
          place(a, a.x, a.y, a.z, a.yaw, pitch, roll, a.s); swim(a, dt, a.st === 2 ? 0.2 : 1); break;
        }
        case TUNNY: {   // a little tunny out of the bait ball and back in
          a.k += dt; const u = a.k / a.t;
          const x = a.sx + Math.sin(a.yaw) * a.vx * a.k, z = a.sz + Math.cos(a.yaw) * a.vx * a.k;
          if (u >= 1) { ripples.add(x, z, 0.8, 'splash'); if (SEA) SEA.plunge(x, z, 0.09, 6, Math.sin(a.yaw) * a.vx * 0.7, Math.cos(a.yaw) * a.vx * 0.7, 0.6); freeAgent(a); break; }
          place(a, x, H(x, z, t) + leapY(u, a.oy) - 0.25, z, a.yaw, leapPitch(u, a.oy, a.vx, a.t), 0, a.s); swim(a, dt, 2.5); break;
        }
        case MAT: {
          const x = g.x + Math.sin(t * 0.01 + g.ph) * 3, z = g.z + Math.cos(t * 0.012 + g.ph) * 3;
          g.bx = x; g.bz = z; touch.aside(x, z, 1.3 * a.s, _aside);
          place(a, x + _aside.x, H(x, z, t) - 0.02, z + _aside.z, a.yaw + Math.sin(t * 0.05) * 0.1, 0, 0, a.s, 1, a.s); break;
        }
        case FOLLOW: {
          const hd = boat.heading, bfx = Math.sin(hd), bfz = Math.cos(hd), spd = Math.abs(boat.speed);
          let tx, tz, ty;
          if (spd > 1.5) { tx = g.x - bfx * a.oz + bfz * a.ox + Math.sin(t * 0.5 + a.ph) * 3; tz = g.z - bfz * a.oz - bfx * a.ox + Math.cos(t * 0.4 + a.ph) * 3; ty = a.oy + Math.sin(t * 0.7 + a.ph) * 1.5; }
          else { const an = t * 0.4 + a.ph * 3; tx = g.x + Math.sin(an) * (10 + a.ox); tz = g.z + Math.cos(an) * (10 + a.ox); ty = 11 + a.oy * 0.3; }
          const kk = 1 - Math.exp(-dt * 1.2), mx = (tx - a.x) * kk, mz = (tz - a.z) * kk;
          a.y += (ty - a.y) * kk;
          const vx = mx / Math.max(dt, 1e-4), vz = mz / Math.max(dt, 1e-4);
          a.x += mx; a.z += mz;
          if (vx * vx + vz * vz > 0.5) { let dyaw = Math.atan2(vx, vz) - a.yaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)); a.yaw += dyaw * Math.min(1, dt * 3); a.pitch = clamp(dyaw * 2, -0.5, 0.5); }
          place(a, a.x, a.y, a.z, a.yaw, 0, -a.pitch, a.s); break;
        }
      }
    }
    for (const k in pools) pools[k].finish();
    ripples.update(dt, t);

    stats.agents = live.length; stats.groups = groups.length; stats.visible = 0; stats.tris = 0;
    for (const k in pools) { const p = pools[k]; stats.byKind[k] = p.shown; stats.visible += p.shown; stats.tris += p.shown * p.tri; }
    stats.ripples = ripples.stats.live; stats.tris += ripples.stats.live * 2;
  }

  const _ff = [];
  const resetLife = () => { for (let i = groups.length - 1; i >= 0; i--) freeGroup(groups[i]); for (const s of lmSrc) s.g = null; cells.clear(); shallow.clear(); shallowTurtles = 0; boatG = null; };
  if (state && state.on) state.on('load', resetLife);
  onWorldChange(resetLife);   // Phase 14: the cells are fixed by place, so a region of another climate must draw its own
  // The origin moved (origin.js, Phase 11): every group (centre, ball, circle) and agent (place and start of a leap), the
  // drawn matrices of every pool (hidden slots stay hidden), the last focus the cells were checked at. Landmark groups follow
  // their spot, which is the region's (the loader rebuilds those). The ripples move themselves.
  const offShift = onShift((dx, dz) => {
    for (const g of groups) { g.x -= dx; g.z -= dz; g.bx -= dx; g.bz -= dz; g.cx -= dx; g.cz -= dz; }
    for (const a of live) { a.x -= dx; a.z -= dz; a.sx -= dx; a.sz -= dz; }
    for (const k in pools) { const P = pools[k], A = P.arr; for (let i = 0; i < P.cap; i++) if (A[i * 16 + 13] > -5000) { A[i * 16 + 12] -= dx; A[i * 16 + 14] -= dz; } P.hw = P.cap; P.mesh.instanceMatrix.clearUpdateRanges(); P.mesh.instanceMatrix.needsUpdate = true; }
    lastFx -= dx; lastFz -= dz;
  }, 'pelagic');
  return {
    update, stats, pools, root, ripples, offShift,
    get birds() { return birdsOn; },
    /** Seabirds on or off (birds.js takes them over by turning them off). */
    setBirds(on) {
      birdsOn = !!on; if (birdsOn) return;
      for (let i = live.length - 1; i >= 0; i--) if (live[i].pool === pools.gull) freeAgent(live[i]);
      for (const g of groups) { let w = 0; for (let k = 0; k < g.n; k++) if (g.ag[k] && g.ag[k].on) g.ag[w++] = g.ag[k]; for (let k = w; k < g.n; k++) g.ag[k] = null; g.n = w; }
      if (boatG) { freeGroup(boatG); boatG = null; }
    },
    /** Where bait balls are right now (for birds that dive on them): fills and returns out [{ x, y, z, landmark }]. */
    baitBalls(out = []) {
      out.length = 0;
      for (const g of groups) if (g.kind === 'bait' || g.kind === 'working' || g.kind === 'fry') out.push({ x: g.bx, y: g.by, z: g.bz, landmark: g.spot ? g.spot.id : null, kind: g.kind, inshore: g.inshore });
      return out;
    },
    /** Flying fish in the air right now (birds.js: boobies at the bow dive on them): fills and returns out [{ x, y, z, yaw, v }]. */
    flyingFish(out = []) {
      out.length = 0; let n = 0;
      for (const a of live) if (a.beh === FLY && a.k >= 0 && a.st !== 1 && a.vis) { const r = _ff[n] || (_ff[n] = { x: 0, y: 0, z: 0, yaw: 0, v: 0 }); r.x = a.x; r.y = a.y; r.z = a.z; r.yaw = a.yaw; r.v = a.vx; out.push(r); n++; }
      return out;
    },
    groups: () => groups.map((g) => ({ kind: g.kind, x: Math.round(g.x), z: Math.round(g.z), n: g.n, landmark: g.spot ? g.spot.id : null })),
    /** Tests: use a seeded random source so spawns repeat. */
    seed(s) { let a = s >>> 0; rnd = () => { a = (a + 0x6D2B79F5) | 0; let q = Math.imul(a ^ (a >>> 15), 1 | a); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; }; },
  };
}
