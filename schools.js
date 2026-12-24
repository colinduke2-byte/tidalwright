// Tidewright schools (Phase 4, agent C): the big schooling spectacle.
//
//   createSchools({ scene, world, ocean, camera, state, player, weather? })
//     -> { update(dt, t, focus), baitBalls(x, z, r, out?), baitBallNear(x, z, r), biteBoost(x, z),
//          force(opts), status(), stats, dispose() }
//
// Bait balls: hundreds of sardines in a tight rotating ball in open water, hunted by tuna, dolphins and sailfish that
// circle and strike through it. Predators drive the ball up: the surface boils with spray and a foam patch you can see
// from the boat (agent J's seabirds can dive on them through baitBalls()). They come and go on a schedule that depends
// only on the world cell and the game clock, so co-op players (who share the host's clock) see the same balls.
// Fishing near a ball bites faster (biteBoost) and predators bite more (rarity.js biteWeight reads ctx.baitBall).
// Tornados: a column of jacks spinning beside each wreck, sardine columns over the outer reefs and in the kelp.
// Both part around a diver and re-form, and loosen and sink at night.
//
// Cost: every fish of every school shares one instanced mesh per species (near and far geometry), so the whole system is
// at most about nine draw calls. Fish motion is analytic (ring orbits in a ball or a funnel, pushed out of holes around
// the diver and each predator): no neighbour search, a few hundred multiply-adds per fish. Only schools within about
// 130 m of the camera and inside the view are simulated; farther balls only make spray. No allocation per frame.
import { cutMesh } from './hullcut.js';   // nothing of the sea inside a hull
import { SEA as TIDE } from './sealevel.js';   // the tide: TIDE.y, the level of the sea now
import * as THREE from 'three';
import { FOAM_GLSL, FOAM_U } from './foamtex.js'; import { SEA, waterMaterial } from './animalwater.js';   // the splash and the spray's colour at this hour
import { SPECIES, SITES, buildSpeciesMesh, buildSpeciesGeometry, livesHere } from './sealife.js';   // (livesHere: the region's species, Phase 13 leak fix)
import { bendAttr, turnRef } from './swimbend.js';   // the body curving into a turn: ball and funnel fish bend along their orbit
import { partOf } from './oneworld.js';
import { zones as regionZones, zoneAt, inShape, isHome, onWorldChange } from './region.js';   // Phase 11 (2.5): the current region's zones (the atlas itself at home)
import { ORIGIN, onShift, shiftArray } from './origin.js';   // Phase 11: the moving origin (places here are local metres)

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function hash(a, b, c) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const spById = (ids) => { for (const id of ids) { const s = SPECIES.find((q) => q.id === id); if (s) return s; } return null; };

// Tunables
const CELL = 650;            // m: bait ball grid cell (one ball at most per cell and slot)
const SLOT = 300;            // s of game clock: a ball lives inside one slot
const BALL_P = { open: 0.42, deep: 0.32, reef: 0.1, kelp: 0.06, wreck: 0.08, flats: 0 };
// events.js (agent W): sardine and tuna runs make bait balls likelier near them. p(x, z, gameSec) -> factor (deterministic).
export const BALL_HOOKS = { p: null, season: null };   // season(gameSec) -> factor: seasons.js (Phase 8), bait follows the season
const SIM_R = 130;           // m from the camera: schools nearer than this are simulated and drawn
const NEAR_D = 18;           // m: fish nearer than this use the full geometry
const DRAW_ABOVE = 70;       // m: from above the water, only balls this close are drawn
const SPRAY_R = 900;         // m: balls this close make surface spray
const MAX_HOLES = 12;

/** Writes a scale * Ry(yaw) * Rx(-pitch) matrix (sealife's convention: nose +z) into a matrix array at element o. */
// Ripple band: 0 outside, a smooth bump to 1 where cos(a) is near 1 (narrow, so a few fish at a time are in it).
const RIP_W = 1.9;   // rad/s: how fast the band runs round a bait ball, relative to its spin
function ripple(a) { const c = Math.cos(a); return c > 0.6 ? ((c - 0.6) / 0.4) ** 2 : 0; }
function writeFish(A, o, x, y, z, yaw, pitch, s) {
  const a = Math.cos(pitch), b = -Math.sin(pitch), c = Math.cos(yaw), d = Math.sin(yaw);
  A[o] = c * s; A[o + 1] = 0; A[o + 2] = -d * s; A[o + 3] = 0;
  A[o + 4] = d * b * s; A[o + 5] = a * s; A[o + 6] = c * b * s; A[o + 7] = 0;
  A[o + 8] = a * d * s; A[o + 9] = -b * s; A[o + 10] = a * c * s; A[o + 11] = 0;
  A[o + 12] = x; A[o + 13] = y; A[o + 14] = z; A[o + 15] = 1;
}

// One species' fish for every school: a near mesh and (optionally) a far mesh with the cheap geometry.
export class FishPool {   // (also regions/coral/shoals.js)
  constructor(scene, sp, cap, withFar) {
    this.sp = sp; this.cap = cap; this.show = sp.show ?? 1;
    const near = buildSpeciesMesh(sp, cap);
    near.castShadow = false; near.name = 'schools-' + sp.id; near.count = 0; near.visible = false;
    scene.add(near); this.near = near; this.nSwim = near.geometry.getAttribute('aSwim'); this.nBend = near.geometry.getAttribute('aBend');
    this.far = null;
    if (withFar) {
      const geo = buildSpeciesGeometry(sp, true), swim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
      swim.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aSwim', swim);
      const fbend = bendAttr(cap); geo.setAttribute('aBend', fbend); this.fBend = fbend; geo.setAttribute('aArch', bendAttr(cap));
      const far = new THREE.InstancedMesh(geo, near.material, cap);
      far.instanceMatrix.setUsage(THREE.DynamicDrawUsage); far.frustumCulled = false; far.castShadow = false;
      far.name = 'schools-' + sp.id + '-far'; far.count = 0; far.visible = false;
      scene.add(far); this.far = far; this.fSwim = swim;
    }
    this.a = 0; this.b = 0;
    this.trisNear = (near.geometry.index ? near.geometry.index.count : near.geometry.attributes.position.count) / 3;
    this.trisFar = this.far ? (this.far.geometry.index ? this.far.geometry.index.count : this.far.geometry.attributes.position.count) / 3 : 0;
  }
  begin() { this.a = 0; this.b = 0; }
  full() { return this.a + this.b >= this.cap; }
  add(x, y, z, yaw, pitch, scale, phase, amp, near, bend = 0) {
    if (this.a + this.b >= this.cap) return;
    if (near || !this.far) {
      writeFish(this.near.instanceMatrix.array, this.a * 16, x, y, z, yaw, pitch, scale * this.show);
      const s = this.nSwim.array; s[this.a * 2] = phase; s[this.a * 2 + 1] = amp; this.nBend.array[this.a] = bend; this.a++;
    } else {
      writeFish(this.far.instanceMatrix.array, this.b * 16, x, y, z, yaw, pitch, scale * this.show);
      const s = this.fSwim.array; s[this.b * 2] = phase; s[this.b * 2 + 1] = amp; this.fBend.array[this.b] = bend; this.b++;
    }
  }
  end() {
    const n = this.near; n.count = this.a; n.visible = this.a > 0;
    if (this.a) { n.instanceMatrix.needsUpdate = true; this.nSwim.needsUpdate = true; this.nBend.needsUpdate = true; }
    if (this.far) {
      const f = this.far; f.count = this.b; f.visible = this.b > 0;
      if (this.b) { f.instanceMatrix.needsUpdate = true; this.fSwim.needsUpdate = true; this.fBend.needsUpdate = true; }
    }
  }
  get tris() { return this.a * this.trisNear + this.b * this.trisFar; }
  dispose() { for (const m of [this.near, this.far]) if (m) { m.removeFromParent(); m.geometry.dispose(); } this.near.material.dispose(); }
}

// Spray thrown up by boils, seen from a way off (one instanced mesh): low round splashes that swell, sink and spread, in the light of the hour. (They
// were white balls up to 1.5 m through, unlit, and then thin upright spurts: a comb of pale strokes standing on the sea.) Close by, the splash is animalwater.js's own.
function createSpray(scene, cap = 160) {
  const geo = new THREE.SphereGeometry(1, 6, 3, 0, TAU, 0, Math.PI / 2);   // (a dome, 30 triangles)
  const mat = new THREE.MeshBasicMaterial({ color: '#f4fbff', transparent: true, opacity: 0.5, depthWrite: false }); mat.color = waterMaterial().uniforms.uCol.value;
  const mesh = new THREE.InstancedMesh(geo, mat, cap);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false;
  mesh.name = 'schools-spray'; mesh.renderOrder = 3; scene.add(mesh);
  const P = new Float32Array(cap * 8);   // x y z, how high it leaps (m), its whole life, 0, life left, size
  let n = 0;
  const rnd = mulberry(77);
  return {
    mesh,
    burst(x, y, z, count, power, size = 0.35) {
      for (let k = 0; k < count && n < cap; k++, n++) {
        const o = n * 8, a = rnd() * TAU, r = 0.3 + 2.1 * rnd();
        P[o] = x + Math.sin(a) * r; P[o + 1] = y - 0.06; P[o + 2] = z + Math.cos(a) * r;
        P[o + 3] = 0.05 * power * (0.5 + 0.9 * rnd()); P[o + 5] = 0; P[o + 7] = size * (0.55 + 0.9 * rnd());
        P[o + 4] = P[o + 6] = 0.5 + rnd() * 0.6;
      }
    },
    update(dt) {
      const A = mesh.instanceMatrix.array; mat.color = waterMaterial().uniforms.uCol.value;
      for (let i = 0; i < n;) {
        const o = i * 8;
        P[o + 6] -= dt;
        if (P[o + 6] <= 0) { n--; if (i !== n) P.copyWithin(o, n * 8, n * 8 + 8); continue; }
        const u = 1 - P[o + 6] / P[o + 4], q = i * 16;   // 0 .. 1: up in a moment, then it falls back and runs out
        writeFish(A, q, P[o], P[o + 1], P[o + 2], P[o + 7] * 40, 0, P[o + 7] * (0.45 + 0.75 * Math.sqrt(u)));
        const h = Math.max(P[o + 3] * 6.75 * u * (1 - u) * (1 - u), 0.02) / Math.max(P[o + 7] * (0.45 + 0.75 * Math.sqrt(u)), 1e-3); A[q + 4] *= h; A[q + 5] *= h; A[q + 6] *= h;
        i++;
      }
      mesh.count = n; mesh.visible = n > 0;
      if (n) mesh.instanceMatrix.needsUpdate = true;
    },
    get count() { return n; },
    shift(dx, dz) { shiftArray(P, dx, dz, 8, n); const A = mesh.instanceMatrix.array; shiftArray(A, dx, dz, 16, n, 12, 14); if (n) mesh.instanceMatrix.needsUpdate = true; },
    dispose() { mesh.removeFromParent(); geo.dispose(); mat.dispose(); },
  };
}

// Foam patch over a boiling ball: a small grid that follows the waves, alpha from a procedural blotchy texture.
function createFoam(scene, ocean) {
  const N = 10, geo = new THREE.PlaneGeometry(1, 1, N, N); geo.rotateX(-Math.PI / 2);
  // the sea's own foam (foamtex.js): a torn sheet where the ball breaks the surface, ragged patches round it, loose flecks at the edge
  const uC = { value: new THREE.Vector4(0, 0, 1, 0) }, uT = { value: 0 };   // where, half its breadth (m), how much of it is white; seconds
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, color: '#ffffff' }); mat.color = waterMaterial().uniforms.uCol.value;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uC, uT, uFoamTex: FOAM_U.uFoamTex });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFp = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vFp; uniform vec4 uC; uniform float uT;\n${FOAM_GLSL}`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `vec2 fq = vFp - uC.xy; float fr = length(fq) / uC.z, fp = max(length(dFdx(vFp)), length(dFdy(vFp)));
        vec4 fa = twFoamTex(vFp * 1.7 + vec2(uT * 0.05, -uT * 0.035)), fb = twFoamTex(vFp.yx * 4.3 + 11.0 - uT * 0.03); float fk = uC.w * (1.0 - smoothstep(0.1, 0.95, fr + (fa.z - 0.5) * 0.6)) * (1.0 - smoothstep(0.85, 1.0, fr));
        float ff = twFoam(clamp(fa.x * 0.68 + fb.x * 0.32 + (fb.y - 0.5) * 0.12, 0.0, 1.0), fk * 0.72, 0.07, fp); if (ff < 0.01) discard;
        vec4 diffuseColor = vec4(diffuse * (0.86 + 0.14 * fb.y), ff * 0.9);`);
  };
  mat.customProgramCacheKey = () => 'schools-foam'; cutMesh(mat);
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'schools-foam'; mesh.renderOrder = 2;
  scene.add(mesh);
  const pos = geo.attributes.position, base = Float32Array.from(pos.array);
  return {
    mesh,
    set(x, z, size, opacity, t) {
      mesh.visible = opacity > 0.02; if (!mesh.visible) return;
      uC.value.set(x, z, size / 2, Math.min(1, opacity)); uT.value = t % 4096; mat.color = waterMaterial().uniforms.uCol.value; const A = pos.array;
      for (let i = 0; i < pos.count; i++) {
        const lx = base[i * 3] * size, lz = base[i * 3 + 2] * size;
        A[i * 3] = x + lx; A[i * 3 + 2] = z + lz; A[i * 3 + 1] = ocean.heightAt(x + lx, z + lz, t) + 0.06;
      }
      pos.needsUpdate = true;
    },
    shift(dx, dz) { shiftArray(pos.array, dx, dz); uC.value.x -= dx; uC.value.y -= dz; pos.needsUpdate = true; },
    dispose() { mesh.removeFromParent(); geo.dispose(); mat.dispose(); },
  };
}

// Per-fish parameters of a school (allocated once when a school first comes near).
function fishParams(n, seed) {
  const r = mulberry(seed), P = new Float32Array(n * 6);   // angle at the start, height, radial fraction, speed factor, size, angle now
  for (let i = 0; i < n; i++) {
    const o = i * 6;
    P[o] = P[o + 5] = r() * TAU; P[o + 1] = r() * 2 - 1; P[o + 2] = 0.35 + 0.65 * Math.cbrt(r());
    P[o + 3] = 0.8 + 0.4 * r(); P[o + 4] = 0.85 + 0.3 * r();
  }
  return P;
}

const PRED = {   // predator kinds: cruise / dash speed (m/s), steering agility, hole they punch in the ball (m), depth slot
  tuna:     { ids: ['tuna'], cruise: 2.4, dash: 8, agility: 2.6, hole: 1.5, slot: [-2.5, 1.5], cap: 10 },
  sailfish: { ids: ['sailfish'], cruise: 2.0, dash: 7, agility: 1.6, hole: 1.9, slot: [-0.5, 1.5], cap: 4 },
  dolphin:  { ids: ['dolphin'], cruise: 2.8, dash: 7.5, agility: 2.2, hole: 2.1, slot: [0.5, 3], cap: 6 },
};

export function createSchools({ scene, world, ocean, camera, state = null, player = null, weather = null, day = null }) {
  const ground = (x, z) => { const g = world.groundAt ? world.groundAt(x, z) : -40; return Number.isFinite(g) ? g : -40; };
  const baitSp = spById(['sardine', 'anchovy', 'scad']);
  const jackSp = spById(['bigeye-trevally', 'trevally', 'jack', 'amberjack']) ?? baitSp;
  const pools = {
    bait: baitSp ? new FishPool(scene, baitSp, 1100, true) : null,
    jack: jackSp && jackSp !== baitSp ? new FishPool(scene, jackSp, 110, true) : null,
  };
  const pred = {};
  for (const k in PRED) { const sp = spById(PRED[k].ids); if (sp) pred[k] = new FishPool(scene, sp, PRED[k].cap, false); }
  const spray = createSpray(scene, 240), foam = createFoam(scene, ocean);
  const stats = { balls: 0, simBalls: 0, tornados: 0, fish: 0, predators: 0, tris: 0, ms: 0, draws: 0 };
  const frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();
  const holes = new Float32Array(MAX_HOLES * 4);   // x y z r: diver and predators, per school
  let forced = null;   // test hook: { x, z, age?, preds? } puts a ball there now
  const sighted = new Set();
  const diver = { x: 0, y: 0, z: 0, r: 2.4 };   // the diver's hole in a school (reused)
  const byD = (p, q) => p._d - q._d;

  // ---------------------------------------------------------------- bait ball schedule (deterministic)
  const balls = new Map();   // key -> ball record (kept while near; per-fish state allocated on first sim)
  const live = [];           // live balls near the focus, nearest first
  const gameSec = (t) => (state ? ((day ? day() : state.g.day) - 1) * 1200 + state.g.time : t);   // day(): in co-op the host's day (index.html)
  const hourAt = (G) => ((G % 1200) + 1200) % 1200 / 1200 * 24;
  function timeK(h) {   // feeding frenzies at dawn and dusk, few balls at night
    const day = h < 12 ? sstep(4.5, 7, h) : 1 - sstep(18, 20.5, h), dusk = Math.max(0, 1 - Math.abs(h - 6.3) / 1.6, 1 - Math.abs(h - 18.8) / 1.6);
    return 0.12 + 0.88 * day + 0.5 * dusk;
  }
  function candidate(cx, cz, s, G) {
    const key = cx * 73856093 ^ cz * 19349663 ^ s * 83492791;
    let b = balls.get(key);
    if (b) return b.dead ? null : b;
    // (the cells are hashed by global place, origin.js: a shift of the origin moves no ball; at home every - ORIGIN is - 0)
    const x = (cx + 0.15 + 0.7 * hash(cx, cz, s * 3 + 1)) * CELL - ORIGIN.x, z = (cz + 0.15 + 0.7 * hash(cx, cz, s * 3 + 2)) * CELL - ORIGIN.z;
    const kind = zoneAt(x, z).kind, h0 = hourAt(s * SLOT);
    const storm = weather?.state?.storm ?? 0;
    const p = (BALL_P[kind] ?? 0) * timeK(h0) * (storm > 0.55 ? 0.25 : storm > 0.27 ? 0.6 : 1) * (BALL_HOOKS.p ? BALL_HOOKS.p(x, z, s * SLOT) : 1) * (BALL_HOOKS.season ? BALL_HOOKS.season(s * SLOT) : 1);
    const gy = ground(x, z);
    const ok = hash(cx, cz, s * 3 + 3) < p && gy < -18;
    const r = mulberry(key ^ 0x5bd1e995);
    b = { key, dead: !ok, id: 'bb' + (key >>> 0).toString(36), x0: x, z0: z, x, z, y: -7, r: 4, kind,
      start: s * SLOT + r() * 40, life: 170 + r() * 80, dir: r() * TAU, drift: 0.15 + r() * 0.2, seed: key >>> 0,
      n: 380 + Math.floor(r() * 220), spin: r() < 0.5 ? 1 : -1, tilt: (r() - 0.5) * 0.5, phase0: r() * TAU,
      mix: { tuna: 3 + Math.floor(r() * 3), dolphin: r() < 0.5 ? 3 + Math.floor(r() * 2) : 0, sailfish: kind === 'open' && r() < 0.45 ? 2 : 0 },
      P: null, actors: null, age: 0, form: 0, eaten: 0, boil: 0, pressure: 0, dist: 1e9, sprayT: 0, site: null, formed: false };
    balls.set(key, b);
    return ok ? b : null;
  }
  function schedule(fx, fz, G) {
    live.length = 0;
    if (pools.bait && !livesHere(pools.bait.sp)) { balls.clear(); return; }   // Phase 13 fix: no bait balls where the region does not list the bait fish
    const s = Math.floor(G / SLOT), cx0 = Math.floor((fx + ORIGIN.x) / CELL), cz0 = Math.floor((fz + ORIGIN.z) / CELL);   // (global cells)
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let k = -1; k <= 0; k++) {
      const b = candidate(cx0 + dx, cz0 + dz, s + k, G);
      if (!b || G < b.start || G > b.start + b.life) continue;
      live.push(b);
    }
    if (forced) {
      let b = balls.get(-1);
      if (!b || b.x0 !== forced.x || b.z0 !== forced.z) {
        b = { key: -1, dead: false, id: 'bb-test', x0: forced.x, z0: forced.z, x: forced.x, z: forced.z, y: -7, r: 4, kind: zoneAt(forced.x, forced.z).kind,
          start: G - (forced.age ?? 40), life: 1e6, dir: 0.7, drift: forced.drift ?? 0, seed: 4242, n: forced.n ?? 520, spin: 1, tilt: 0.2, phase0: 1,
          mix: forced.preds ?? { tuna: 5, dolphin: 4, sailfish: 2 }, P: null, actors: null, age: 0, form: 0, eaten: 0, boil: 0, pressure: 0,
          dist: 1e9, sprayT: 0, site: null, formed: false };
        balls.set(-1, b);
      }
      live.push(b);
    } else balls.delete(-1);
    // forget far records (they are cheap to rebuild from the hash)
    if (balls.size > 64) for (const [k, b] of balls) if (Math.abs(b.x0 - fx) > CELL * 3 || Math.abs(b.z0 - fz) > CELL * 3 || G > b.start + b.life + SLOT) balls.delete(k);
  }

  function makeActors(b) {
    const r = mulberry(b.seed ^ 0x9e3779b9), out = [];
    for (const k in b.mix) {
      const pool = pred[k]; if (!pool || !livesHere(pool.sp)) continue;   // (a predator the region does not list stays away)
      for (let i = 0; i < b.mix[k]; i++) {
        const K = PRED[k], a = r() * TAU, R = b.r + 5 + r() * 4;
        out.push({ k, K, pool, x: b.x + Math.sin(a) * R, y: b.y + K.slot[0] + r() * (K.slot[1] - K.slot[0]), z: b.z + Math.cos(a) * R,
          vx: Math.cos(a) * K.cruise, vy: 0, vz: -Math.sin(a) * K.cruise, mode: 0, t: 2 + r() * 8, ex: 0, ey: 0, ez: 0,
          R, dy: K.slot[0] + r() * (K.slot[1] - K.slot[0]), dir: r() < 0.5 ? 1 : -1, phase: r() * 50, scale: 0.85 + r() * 0.3, rnd: r() * 100, breach: 0, py: NaN, bend: 0, hk: 0 });
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- tornado sites (wrecks, outer reefs, kelp)
  const tornados = [];
  function buildSites() {
    tornados.length = 0;
    for (const w of SITES.wreck) {
      const h = hash(Math.round(w.x), Math.round(w.z), 7);
      if (h > 0.8 || !pools.jack) continue;
      const a = h * 40, d = (w.r ?? 15) + 7;
      tornados.push({ id: 'jacks-' + (w.id ?? tornados.length), pool: 'jack', x: w.x + Math.sin(a) * d, z: w.z + Math.cos(a) * d, n: 70 + Math.floor(h * 40), R: 3.2, H: 9, ok: null, P: null, seed: 900 + tornados.length, spin: h < 0.4 ? 1 : -1 });
    }
    const per = { 'reef-atoll': 9, 'reef-cays': 7, 'kelp': 6, 'reef-home': 2 }, perKind = { reef: 6, kelp: 6 };   // by home zone id; elsewhere by kind (2.5)
    const home = isHome();
    for (const Z of regionZones()) {
      const n = per[Z.id] ?? ((partOf(Z.id) || (home ? 'home' : '')) === 'home' ? 0 : perKind[Z.kind] ?? 0);
      for (let i = 0; i < n; i++) {
        const a = (i + hash(i, 3, Z.x | 0) * 0.6) / n * TAU, rx = Z.r ?? Z.rx, rz = Z.r ?? Z.rz;
        const f = Z.kind === 'kelp' ? 0.25 + 0.5 * hash(i, 5, 1) : 0.55 + 0.35 * hash(i, 5, 2);
        let x = Math.sin(a) * rx * f, z = Math.cos(a) * rz * f;
        const c = Math.cos(Z.rot || 0), s = Math.sin(Z.rot || 0); const xr = x * c - z * s, zr = x * s + z * c;
        x = Z.x + xr; z = Z.z + zr;
        if (!inShape(Z, x, z)) continue;
        tornados.push({ id: Z.id + '-' + i, pool: 'bait', x, z, n: Z.id === 'reef-home' ? 160 : 240 + Math.floor(hash(i, 9, 4) * 120), R: 2.6, H: 7, ok: null, P: null, seed: 3000 + tornados.length, spin: i % 2 ? 1 : -1 });
      }
    }
  }
  let sitesN = -1;
  function siteReady(T) {   // check the water once, the first time the site comes near; slide toward deeper water if needed
    if (T.ok !== null) return T.ok;
    for (let k = 0; k < 40; k++) {
      const a = k * 2.4, d = k * 5, x = T.x + Math.sin(a) * d, z = T.z + Math.cos(a) * d, gy = ground(x, z);
      if (gy < -6.5 && gy > -24) { T.x = x; T.z = z; T.gy = gy; T.ok = true; break; }
    }
    if (T.ok !== true) T.ok = false;
    if (T.ok) { T.yBot = T.gy + 1.8; T.yTop = Math.min(-2, T.yBot + T.H); T.P = fishParams(T.n, T.seed); }
    return T.ok;
  }

  // ---------------------------------------------------------------- per-frame fish writing
  const cam = new THREE.Vector3();
  let nightK = -1, nightTo = 0, timeT = 0;
  function nHoles(b, dv) {   // holes: the diver, and every predator inside the ball's reach
    let n = 0;
    if (dv) { holes[0] = dv.x; holes[1] = dv.y; holes[2] = dv.z; holes[3] = dv.r; n = 1; }
    if (b && b.actors) for (const A of b.actors) {
      if (n >= MAX_HOLES) break;
      const dx = A.x - b.x, dy = A.y - b.y, dz = A.z - b.z;
      if (dx * dx + dy * dy + dz * dz > (b.r + 3) * (b.r + 3)) continue;
      const o = n * 4; holes[o] = A.x; holes[o + 1] = A.y; holes[o + 2] = A.z; holes[o + 3] = A.K.hole * (1 + 0.25 * A.hk); n++;
    }
    return n;
  }
  // Pushes a point out of the holes. Returns the push size; the push direction goes to _push.
  const _push = { x: 0, y: 0, z: 0 };
  function pushOut(x, y, z, nh) {
    let px = 0, py = 0, pz = 0;
    for (let h = 0; h < nh; h++) {
      const o = h * 4, dx = x - holes[o], dy = y - holes[o + 1], dz = z - holes[o + 2], R = holes[o + 3];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= R * R * 2.25) continue;
      const d = Math.sqrt(d2) + 1e-4, k = (R * 1.5 - d) / d * (d < R ? 1 : 0.5 * (1.5 - d / R) / 0.5);
      px += dx * k; py += dy * k * 0.7; pz += dz * k;
    }
    _push.x = px; _push.y = py; _push.z = pz;
    return Math.sqrt(px * px + py * py + pz * pz);
  }
  // The way a fish on course (x, y, z) swims round a hole: along its edge, a little outward; never sideways out of it.
  const _way = { x: 0, y: 0, z: 0 };
  function round(fx, fy, fz, m) {
    const nx = _push.x / m, ny = _push.y / m, nz = _push.z / m, w = Math.min(1, m * 1.2), a = Math.min(0, fx * nx + fy * ny + fz * nz);
    _way.x = fx - nx * a * w + nx * 0.25 * w; _way.y = fy - ny * a * w + ny * 0.25 * w; _way.z = fz - nz * a * w + nz * 0.25 * w;
  }
  function inView(x, y, z, r) { _sph.center.set(x, y, z); _sph.radius = r; return frustum.intersectsSphere(_sph); }

  // How far out a fish of a ball is (0 in it, 1 gone): the ball gathers out of the blue over its first seconds and at the end
  // its fish stream off again, and one that is eaten or lost goes the same way. None appears or vanishes in plain sight.
  const AWAY_W = 70, AWAY_R = 34;   // fish leaving at one time; metres out where the water hides them
  function drawBall(b, t, dt, dv, surf) {
    const pool = pools.bait; if (!pool) return;
    if (!b.P) b.P = fishParams(b.n, b.seed);
    const P = b.P, nh = nHoles(b, dv), R = b.r, spread = 1 + 3 * (1 - b.form) + 2.5 * sstep(0.93, 1, b.age / b.life);
    const stay = b.n * (1 - 0.55 * b.eaten) - (b.n * (1 - 0.55 * b.eaten) + AWAY_W) * sstep(0.9, 1, b.age / b.life), come = 1 - sstep(0, 1, b.age / 14);
    const v = 1.3, ct = Math.cos(b.tilt), st = Math.sin(b.tilt), ceil = surf - 0.35;
    let shown = 0;
    for (let i = 0; i < b.n && !pool.full(); i++) {
      const o = i * 6, away = Math.max((i - stay) / AWAY_W, come * (0.5 + 0.5 * P[o + 2]));
      if (away >= 1) continue;
      shown++;
      const out = away > 0 ? away * away * AWAY_R : 0;
      const hgt = P[o + 1], f = P[o + 2] * spread, rr = R * f * Math.sqrt(1 - hgt * hgt) + 0.15 + out;
      const th = P[o + 5] += b.spin * dt * v * P[o + 3] / rr;   // (kept per fish: its angle never leaps when the ball breathes)
      const cth = Math.cos(th), sth = Math.sin(th);
      let lx = rr * cth, ly = R * f * hgt * 0.8 + Math.sin(t * 0.9 + P[o] * 3) * 0.12 - out * 0.12, lz = rr * sth;
      let fx = -sth * b.spin, fy = 0, fz = cth * b.spin;
      // tilt the ring plane a little (the ball wobbles)
      const ty = ly * ct - lz * st, tz = ly * st + lz * ct; ly = ty; lz = tz;
      const tfy = fy * ct - fz * st, tfz = fy * st + fz * ct; fy = tfy; fz = tfz;
      let x = b.x + lx, y = b.y + ly, z = b.z + lz;
      if (nh) {
        const m = pushOut(x, y, z, nh);
        if (m > 0.01) { x += _push.x; y += _push.y; z += _push.z; round(fx, fy, fz, m); fx = _way.x; fy = _way.y; fz = _way.z; }
      }
      if (y > ceil) y = ceil - (y - ceil) * 0.2;
      const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
      // ripple (render only): a band of startled fish runs round the ball, faster than they swim and more often under
      // pressure; in it each fish kicks harder, flicks its flank out and curves its body, then settles back
      const wv = ripple(th + 1.2 * hgt + b.spin * t * RIP_W + b.phase0) * (0.45 + 0.55 * b.pressure);
      const yaw = Math.atan2(fx, fz) + 0.5 * wv * b.spin, pitch = clamp(fy, -0.6, 0.6);
      pool.add(x, y, z, yaw, pitch, P[o + 4], t * 11 * P[o + 3] + P[o] * 5 + 0.8 * wv, 1 + 1.2 * wv, dx * dx + dy * dy + dz * dz < NEAR_D * NEAR_D, 0.9 * wv * b.spin);
    }
    stats.fish += shown;
  }

  function drawTornado(T, t, dt, dv) {
    const pool = pools[T.pool]; if (!pool) return;
    const P = T.P, n = T.n, nh = nHoles(null, dv), night = nightK;
    const R = T.R * (1 + 2.2 * night), yTop = T.yTop - (T.yTop - T.yBot) * 0.5 * night, yBot = T.yBot, v = (T.pool === 'jack' ? 1.1 : 0.9) * (1 - 0.5 * night);
    for (let i = 0; i < n && !pool.full(); i++) {
      const o = i * 6, h = (P[o + 1] + 1) * 0.5, f = P[o + 2], rr = R * f * (0.55 + 0.75 * h) + 0.2;
      const th = P[o + 5] += T.spin * dt * v * P[o + 3] / rr, cth = Math.cos(th), sth = Math.sin(th);
      let x = T.x + rr * cth, y = yBot + (yTop - yBot) * h + Math.sin(t * 0.7 + P[o] * 2) * 0.25, z = T.z + rr * sth;
      let fx = -sth * T.spin, fy = Math.sin(t * 0.5 + P[o]) * 0.08, fz = cth * T.spin;
      if (nh) {
        const m = pushOut(x, y, z, nh);
        if (m > 0.01) { x += _push.x; y += _push.y; z += _push.z; round(fx, fy, fz, m); fx = _way.x; fy = _way.y; fz = _way.z; }
      }
      if (y > TIDE.y - 0.4) y = TIDE.y - 0.4;
      const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
      const wv = ripple(TAU * (h - t * 0.16) + 0.6 * th) * 0.7 * (1 - night);   // ripple (render only): a band of kicks climbing the column
      pool.add(x, y, z, Math.atan2(fx, fz) + 0.4 * wv * T.spin, clamp(fy, -0.5, 0.5), P[o + 4], t * (T.pool === 'jack' ? 7 : 11) * P[o + 3] + P[o] * 5 + 0.8 * wv,
        (1 - 0.4 * night) * (1 + 1.1 * wv), dx * dx + dy * dy + dz * dz < NEAR_D * NEAR_D, 0.8 * wv * T.spin);
    }
    stats.fish += n;
  }

  // ---------------------------------------------------------------- predators
  function stepActors(b, dt, t, surf, draw) {
    if (!b.actors) b.actors = makeActors(b);
    const strikeRate = 0.35 + 0.65 * b.pressure;
    for (const A of b.actors) {
      const K = A.K;
      let tx, ty, tz, sp;
      if (A.mode === 0) {   // circle the ball
        const ax = A.x - b.x, az = A.z - b.z, d = Math.hypot(ax, az) || 1;
        const ox = b.x + ax / d * A.R + (az / d) * A.dir * 4, oz = b.z + az / d * A.R - (ax / d) * A.dir * 4;   // a point ahead on the circle
        tx = ox; ty = b.y + A.dy; tz = oz; sp = K.cruise;
        if (A.k === 'dolphin') {   // dolphins come up to breathe between strikes
          A.breach -= dt; if (A.breach < 0) { A.breach = 5 + ((A.rnd * 13.7 + t) % 6); }
          if (A.breach < 1.4) ty = surf + 0.6;
        }
        A.t -= dt * strikeRate;
        if (A.t <= 0 && b.form > 0.8) { A.mode = 1; A.t = 0; }
      } else if (A.mode === 1) {   // strike through the middle
        tx = b.x + Math.sin(A.rnd + t) * 0.6; ty = b.y; tz = b.z + Math.cos(A.rnd + t) * 0.6; sp = K.dash;
        const dx = tx - A.x, dy = ty - A.y, dz = tz - A.z;
        if (dx * dx + dy * dy + dz * dz < 1.2) {
          const v = Math.hypot(A.vx, A.vy, A.vz) || 1;
          A.ex = b.x + A.vx / v * (b.r + 7); A.ey = b.y + A.vy / v * 2; A.ez = b.z + A.vz / v * (b.r + 7); A.mode = 2;
          b.eaten = Math.min(1, b.eaten + 0.004);
        }
        A.t += dt; if (A.t > 6) A.mode = 2;
      } else {   // out the far side, then back to circling
        tx = A.ex; ty = A.ey; tz = A.ez; sp = K.dash * 0.8;
        const dx = tx - A.x, dz = tz - A.z;
        if (dx * dx + dz * dz < 4 || Math.hypot(A.x - b.x, A.z - b.z) > b.r + 6) { A.mode = 0; A.t = 3 + ((A.rnd * 7.3 + t * 1.7) % 7); A.R = b.r + 5 + ((A.rnd * 3.1) % 4); }
      }
      A.hk += ((A.mode ? 1 : 0) - A.hk) * Math.min(1, dt * 3);
      let dx = tx - A.x, dy = ty - A.y, dz = tz - A.z; const d = Math.hypot(dx, dy, dz) || 1;
      dx = dx / d * sp; dy = dy / d * sp * 0.6; dz = dz / d * sp;
      const k = Math.min(1, K.agility * dt);
      A.vx += (dx - A.vx) * k; A.vy += (dy - A.vy) * k; A.vz += (dz - A.vz) * k;
      const py = A.y;
      A.x += A.vx * dt; A.y += A.vy * dt; A.z += A.vz * dt;
      const gy = ground(A.x, A.z) + 1.5; if (A.y < gy) { A.y = gy; A.vy = Math.max(0, A.vy); }
      const top = A.k === 'dolphin' ? surf + 0.9 : surf - 0.6;
      if (A.y > top) { A.y = top; A.vy = Math.min(0, A.vy); }
      if (A.k === 'dolphin' && py < surf - 0.2 && A.y >= surf - 0.2) { if (SEA) SEA.plunge(A.x, A.z, 0.16, 5, 0, 0); else spray.burst(A.x, surf, A.z, 10, 3.2, 0.3); }
      if (A.k === 'dolphin' && py > surf && A.y <= surf) { if (SEA) SEA.plunge(A.x, A.z, 0.24, 6, 0, 0); else spray.burst(A.x, surf, A.z, 14, 2.6, 0.35); }
      const hs = Math.hypot(A.vx, A.vz), spd = Math.hypot(hs, A.vy);
      A.phase += dt * (1.2 + spd * 0.5) * TAU;
      const yawA = Math.atan2(A.vx, A.vz);   // the hunter curves into its turns (swimbend.js)
      if (A.py === A.py && dt > 1e-4) { let dw = yawA - A.py; dw -= TAU * Math.round(dw / TAU); A.bend += (clamp(dw / dt / turnRef(A.pool.sp.length), -1, 1) - A.bend) * Math.min(1, dt * 5); }
      A.py = yawA;
      if (draw) A.pool.add(A.x, A.y, A.z, yawA, clamp(Math.atan2(A.vy, Math.max(hs, 0.1)), -0.9, 0.9), A.scale, A.phase, 0.8 + 0.25 * clamp(spd / K.cruise, 0, 2), true, A.bend);
    }
    stats.predators += b.actors.length;
  }

  // ---------------------------------------------------------------- sightings for the journal
  function sight(id, x, y, z, P) {
    if (!state || sighted.has(id)) return;
    const d = Math.hypot(x - P.x, y - P.y, z - P.z);
    if (d < 22) { sighted.add(id); state.emit('sighting', id); }
  }

  let schedT = 0;
  const _out = [];
  // The origin moved (origin.js, Phase 11): every ball record (its start and where it is now; the records stay keyed by their
  // global cell), the forced test ball, each ball's hunters and their targets, the spray in the air and its drawn matrices,
  // the foam patch. The reef sites' funnels (tornados) come from the region's atlas: the region loader rebuilds them.
  const offShift = onShift((dx, dz) => {
    for (const b of balls.values()) {
      b.x0 -= dx; b.z0 -= dz; b.x -= dx; b.z -= dz;
      if (b.actors) for (const A of b.actors) { A.x -= dx; A.z -= dz; A.ex -= dx; A.ez -= dz; }
    }
    if (forced) { forced.x -= dx; forced.z -= dz; }
    spray.shift(dx, dz); foam.shift(dx, dz);
  }, 'schools');
  // Another region (2.5): its funnels are built afresh at the next update (wrecks and zones of the new region), and a cell that
  // was found empty under the old region's zones is asked again.
  const offRegion = onWorldChange(() => { sitesN = -1; for (const [k, b] of balls) if (b.dead) balls.delete(k); });
  const api = {
    offRegion,
    offShift,
    stats, pools, tornados, live,
    /**
     * Live bait balls within r of (x, z), nearest first. Each: { id, x, y, z, r (m), boil (0..1 surface activity: birds
     * should dive when > 0.3), formed (bool), age (s), life (s) }. The records are reused: copy what you keep.
     */
    baitBalls(x, z, r = 1000, out = _out) {
      out.length = 0;
      for (const b of live) { b._d = Math.hypot(b.x - x, b.z - z); if (b._d <= r) out.push(b); }
      if (out.length > 1) out.sort(byD);
      return out;
    },
    /** The nearest formed bait ball within r of (x, z), or null (rarity.js context, legends). */
    baitBallNear(x, z, r = 260) {
      let best = null, bd = r;
      for (const b of live) { if (!b.formed) continue; const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; best = b; } }
      return best;
    },
    /**
     * Read-only list of the schools near (x, y, z) for other modules (critters, guides, birds): bait balls and the
     * tornados being drawn. Each: { kind: 'baitball' | 'tornado', id, x, y, z, r, n, species (id), boil? }. Reuses `out`.
     */
    schoolsNear(x, y, z, r = 150, out = []) {
      out.length = 0;
      for (const b of live) if (Math.hypot(b.x - x, b.y - y, b.z - z) <= r + b.r)
        out.push({ kind: 'baitball', id: b.id, x: b.x, y: b.y, z: b.z, r: b.r, n: b.n, species: pools.bait?.sp.id, boil: b.boil });
      for (const T of tornados) if (T.active && Math.hypot(T.x - x, (T.yBot + T.yTop) / 2 - y, T.z - z) <= r + T.R)
        out.push({ kind: 'tornado', id: T.id, x: T.x, y: (T.yBot + T.yTop) / 2, z: T.z, r: T.R, n: T.n, species: pools[T.pool]?.sp.id });
      return out;
    },
    /** Multiplier on the mean wait for a bite at (x, z): about 0.4 right at a bait ball, 1 away from them. */
    biteBoost(x, z) {
      let k = 1;
      for (const b of live) { if (!b.formed) continue; const d = Math.hypot(b.x - x, b.z - z); if (d < 70) k = Math.min(k, 0.4 + 0.6 * sstep(25, 70, d)); }
      return k;
    },
    /** Tests: force({ x, z, age?, n?, preds?: { tuna, dolphin, sailfish }, drift? }) puts a ball there now; force(null) ends it. */
    force(opts) { forced = opts && Number.isFinite(opts.x) && Number.isFinite(opts.z) ? { ...opts } : null; schedT = 0; balls.delete(-1); },
    status() {
      return { live: live.map((b) => ({ id: b.id, x: Math.round(b.x), z: Math.round(b.z), y: +b.y.toFixed(1), r: b.r, n: b.n, age: Math.round(b.age), life: Math.round(b.life),
        boil: +b.boil.toFixed(2), formed: b.formed, dist: Math.round(b.dist), mix: b.mix, kind: b.kind })),
        tornados: tornados.filter((T) => T.active).map((T) => ({ id: T.id, x: Math.round(T.x), z: Math.round(T.z), n: T.n })), stats: { ...stats } };
    },
    update(dt, t, focus) {
      const t0 = performance.now();
      if (!(dt >= 0)) dt = 0;
      const G = gameSec(t);
      const fx = focus ? focus.x : camera.position.x, fz = focus ? focus.z : camera.position.z;
      if (sitesN !== SITES.wreck.length) { sitesN = SITES.wreck.length; buildSites(); }
      if ((schedT -= dt) <= 0) { schedT = 1; schedule(fx, fz, G); }
      if ((timeT -= dt) <= 0) {
        timeT = 2; const h = hourAt(G); nightTo = 1 - (h < 12 ? sstep(4.5, 7, h) : 1 - sstep(18, 20.5, h));
      }
      nightK = nightK < 0 ? nightTo : nightK + (nightTo - nightK) * Math.min(1, dt * 0.5);   // (eased: a column widens at dusk, never in steps)
      camera.getWorldPosition(cam);
      _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(_pm);
      const under = cam.y < TIDE.y - 0.2;
      const P = player ? player.position : cam;
      const dv = player && (player.mode === 'dive' || player.mode === 'swim') ? diver : null;
      if (dv) { dv.x = P.x; dv.y = P.y; dv.z = P.z; }
      stats.fish = 0; stats.predators = 0; stats.simBalls = 0; stats.tornados = 0;
      for (const k in pools) pools[k]?.begin();
      for (const k in pred) pred[k].begin();
      // bait balls
      SITES.baitball.length = 0;
      let foamB = null;
      for (const b of live) {
        b.age = G - b.start; const u = b.age / b.life;
        b.x = b.x0 + Math.sin(b.dir) * b.drift * b.age; b.z = b.z0 + Math.cos(b.dir) * b.drift * b.age;
        b.form = sstep(0, 25, b.age); b.formed = b.form > 0.6 && u < 0.97;
        b.pressure = (0.5 + 0.5 * Math.sin(b.age * TAU / 47 + b.phase0)) * b.form * (1 - sstep(0.9, 1, u));
        const surf = ocean.heightAt(b.x, b.z, t);
        b.y = -8.5 + 5.6 * sstep(0.2, 0.9, b.pressure);
        b.r = 2.4 + b.n * 0.0028;
        b.boil = sstep(0.55, 0.85, b.pressure) * b.form;
        b.dist = Math.hypot(b.x - fx, b.z - fz);
        if (b.formed) SITES.baitball.push(b);
        if (b.dist < SPRAY_R && b.boil > 0.05) {   // surface boil: spray where fish and predators break the surface
          b.sprayT -= dt * (0.5 + 5 * b.boil);
          if (b.sprayT <= 0) { b.sprayT = 1; const a = (t * 7.31 + b.seed) % TAU, rr = b.r * 1.1 * ((t * 3.7) % 1); if (SEA && b.dist < 110) SEA.plunge(b.x + Math.sin(a) * rr, b.z + Math.cos(a) * rr, 0.08 + 0.1 * b.boil, 3.5 + 2.5 * b.boil, 0, 0, 0.5); else spray.burst(b.x + Math.sin(a) * rr, surf, b.z + Math.cos(a) * rr, 8 + Math.round(14 * b.boil), 2.2 + 3 * b.boil, 0.3 + 0.3 * b.boil); }
          if (!foamB || b.dist < foamB.dist) foamB = b;
        }
        const camD = Math.hypot(b.x - cam.x, b.z - cam.z);
        const sim = camD < SIM_R && (under || camD < DRAW_ABOVE + b.r);
        if (b.dist < 400) {   // predators keep hunting while the player is near (so a ball looks the same when you dive in)
          const draw = sim && inView(b.x, b.y, b.z, b.r + 12);
          stepActors(b, dt, t, surf, draw);
          if (draw) { stats.simBalls++; drawBall(b, t, dt, dv, surf); }
          if (dv && b.actors) { sight(pools.bait.sp.id, b.x, b.y, b.z, P); for (const A of b.actors) sight(A.pool.sp.id, A.x, A.y, A.z, P); }
        } else b.actors = null;
      }
      if (foamB) foam.set(foamB.x, foamB.z, foamB.r * 4.5, 0.95 * foamB.boil, t); else foam.set(0, 0, 1, 0, t);
      // tornados
      let nT = 0;
      for (const T of tornados) {
        T.active = false;
        const d = Math.hypot(T.x - cam.x, T.z - cam.z);
        if (d > SIM_R || (!under && d > DRAW_ABOVE) || nT >= 3) continue;
        if (!siteReady(T)) continue;
        if (pools[T.pool] && !livesHere(pools[T.pool].sp)) continue;   // Phase 13 fix: only a fish the region lists turns in a tornado here
        if (!inView(T.x, (T.yBot + T.yTop) * 0.5, T.z, T.R * 3 + T.H)) continue;
        T.active = true; nT++; drawTornado(T, t, dt, dv);
        if (dv) sight(pools[T.pool].sp.id, T.x, (T.yBot + T.yTop) * 0.5, T.z, P);
      }
      stats.tornados = nT;
      spray.update(dt);
      if (under) { spray.mesh.visible = false; foam.mesh.visible = false; }   // above-water effects: seen from the air only
      let tris = 0, draws = 0;
      for (const k in pools) if (pools[k]) { pools[k].end(); tris += pools[k].tris; draws += (pools[k].a > 0) + (pools[k].b > 0); }
      for (const k in pred) { pred[k].end(); tris += pred[k].tris; draws += pred[k].a > 0; }
      draws += (spray.count > 0) + foam.mesh.visible;
      stats.tris = tris; stats.draws = draws; stats.balls = live.length;
      stats.ms += (performance.now() - t0 - stats.ms) * 0.05;
    },
    dispose() {
      for (const k in pools) pools[k]?.dispose();
      for (const k in pred) pred[k].dispose();
      spray.dispose(); foam.dispose(); SITES.baitball.length = 0;
    },
  };
  return api;
}
