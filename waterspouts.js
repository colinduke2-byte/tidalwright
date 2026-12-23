// Tidewright: waterspouts. Under a squall or a storm cell a spout sometimes forms: a dark spot on the water beneath the
// cloud, pale and dark streaks spiralling round it, a ring of spray, then a narrow funnel coming down from the cloud base.
// It wanders with its cell for a couple of minutes and then lifts away. A boat that keeps clear only feels its wind; one
// that gets close is carried round it and turned; one caught in the foot of it is thrown aside and her crew with her.
//
// const spouts = createWaterspouts({ scene, camera, ocean, boat, player, net, time, weatherAt, cellAt, cells, drift });
//   (weather.js makes it and steps it: time() is the weather clock, weatherAt and cellAt are its drifting pattern)
//   spouts.update(dt, t, focus)    once per frame, before the boat is stepped
//   spouts.list                    the spouts that exist now (reused objects: { id, x, z, vx, vz, age, k, dark, streaks,
//                                  ring, grow, power, spin, dist })
//   spouts.nearest                 the one nearest the focus, or null
//   spouts.spawn(opts)             make one by hand (tests): { x, z, dir, speed, age, life }; spouts.clear() removes it
//   spouts.snapshot() / apply()    co-op: only a hand-made spout needs sending
//   spouts.glassNote(x, z)         what a barometer adds: a spout is near, or will form near, within a few minutes
//   spouts.auto                    false: none of the weather's own (tests); none either while weather.js forces fair weather
//
// When and where is a pure function of the weather clock (spoutOf below), like the weather pattern itself: a save resumes
// with the same spout, and a co-op guest, who follows the host's clock, sees the host's spouts in the host's places with
// nothing extra sent. Each player's game moves its own boat. Nothing here touches the sea, the wind or the boat while no
// spout is near (the sailing trace stays identical).
import { SEA } from './sealevel.js';   // the tide: SEA.y, the level of the sea now
import { seamless } from './noise.js';
import * as THREE from 'three';
import { climate as regionClimate, islandNear, onWorldChange } from './region.js';   // Phase 11 (2.5): the current region's climate and islands (the atlas itself at home)
import { audio as sharedAudio } from './audio.js';
import { guided, noteHeld } from './hour-flag.js';   // the guided first hour holds random events (firsthour.js)
import { holdsScreen } from './rogue.js';   // the newest held warning owns the screen
import { onShift, shiftXZ } from './origin.js';   // Phase 11: the moving origin (places here are local metres)

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (a, b, c) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

// ───────────────────────── Every number, in one table ─────────────────────────
export const SPOUT = {
  slot: 300,             // each storm cell may grow one spout per slot of this many seconds of weather time
  life: 170,             // seconds from the dark spot to the funnel lifting away
  chance: { warm: 0.16, cool: 0.04 },   // chance per cell per slot in the warm months and in the cool ones
  warmth: 0.6,           // how warm the year counts as while no calendar is wired (setSpoutSeason), 0 cool .. 1 warm
  minSigma: 0.3,         // the weather under it must be at least a squall (weather sigma); full strength from fullSigma
  fullSigma: 0.45,
  place: [0.05, 0.45],   // where under its cell it forms: this share of the cell's radius ahead of the middle (downwind)
  across: 0.4,           // and up to this share to either side
  follow: 0.55,          // it travels at this share of its cell's speed (cells cross at 7 to 11 m/s: a spout at 8 to 12 knots)
  wander: 40,            // how far it wanders about that track (m)
  wanderRate: [0.03, 0.07],   // how fast (rad/s, two swings)
  land: [60, 220],       // it dies within the first distance of an island and is whole beyond the second (m)
  site: { k: 0.4, r: 0.45, speed: 3 },   // places that brew their own storms (atlas CLIMATE, storminess from k up) grow them too, within this share of their radius, drifting downwind at this speed (m/s)
  // Stages by age (s): [starts, complete]. The last `fade` seconds everything lifts away again.
  stage: { spot: [0, 18], streaks: [14, 34], ring: [30, 50], funnel: [44, 72], fade: 26 },
  top: 230,              // height of the cloud base it hangs from (m; the lightning's too)
  spotR: 34,             // radius of the dark spot on the water (m)
  core: 14,              // radius of the foot of the funnel: inside it a boat is thrown (m)
  reach: 120,            // beyond this a boat feels nothing (m)
  wind: 9,               // how fast the air turns at the edge of the foot (m/s)
  carry: 0.55, suck: 0.3,   // share of that wind that carries a boat round it, and that draws her in
  draw: 2,               // more of it draws her in close to the foot (from three foot radii in); the tests are tuned to 2
  turn: 0.5,             // how readily it turns her (share of the whirl's own turning rate)
  held: 0.35,            // share of all that a boat at anchor feels
  buffet: { from: 3, every: 1.3, k: 0.12, perMs: 0.03 },   // from this wind (m/s) up: a gust lays her over every so many seconds (boat.knock strength)
  throw: { power: 0.5, within: 1.4, k: 1.25, speed: 8, spin: 1.3, time: 1.6, cool: 25, overboard: 0.8, say: 3.5 },   // caught in the foot (within this many foot radii): knock strength, how fast and how long she is flung, the wait before it can happen again, from what power the crew go over the side, and how long the message stays up (s)
  swim: 3,               // the fastest it carries a swimmer (m/s)
  sight: { ring: 1600, funnel: 2600 },   // how far off the ring of spray and the funnel are called out (m)
  glass: { ahead: 240, step: 60, range: 2600 },   // the barometer notes one this many seconds ahead, within this range (m)
  keep: 5,               // a warning stays on screen this long, whatever else is said meanwhile (s)
  drawn: 2,              // how many are drawn at once (the nearest)
  stout: 500,            // the funnel is drawn this much stouter per this many metres off (up to four times)
  far: 5200,             // beyond this one is not drawn (m)
  hand: { speed: 8, life: 170 },   // a hand-made one (tests): how fast it drifts downwind
  spray: 220,            // points of spray round the foot
  roar: { gain: 0.5, near: 40, far: 800 },   // its roar: loudest inside the first distance, silent beyond the second (m)
};
export const SPOUT_TEXT = {
  ring: (where) => `A ring of spray is forming ${where}.`,
  sighted: 'Waterspout sighted. Keep clear of its track.',
  thrown: 'The waterspout caught her and threw her aside.',
  glass: 'The glass is dipping sharply. Watch the cloud base.',
};

// The calendar: how warm the season is at weather time T (0 cool .. 1 warm). seasons.js may set it; it must be a pure
// function of T so that co-op players agree.
let warmthAt = () => SPOUT.warmth;
export function setSpoutSeason(fn) { warmthAt = typeof fn === 'function' ? fn : () => SPOUT.warmth; }
export const spoutChance = (T) => lerp(SPOUT.chance.cool, SPOUT.chance.warm, clamp(+warmthAt(T) || 0, 0, 1));

// ───────────────────────── When and where (pure: tests/wx/spout-rules.mjs) ─────────────────────────
const sitesOf = (C) => (C && C.storminess ? C.storminess : []).filter((s) => s.k >= SPOUT.site.k);
let SITES = sitesOf(regionClimate());   // the current region's stormy places (region-local, as its climate is); rebuilt on a change
onWorldChange(() => { SITES = sitesOf(regionClimate()); });
/** How many places can grow a spout: the weather's wet cells, then the stormy places. */
export const spoutParents = (cells) => cells + SITES.length;

/** The stages of a spout of that age (s) and strength k (0..1), into out: dark (the spot), streaks, ring (of spray),
 *  grow (how far down the funnel has come, 1 = on the water), power (what a boat feels, 0..1), cloud. */
export function spoutStage(age, k, out = {}, life = SPOUT.life) {
  const G = SPOUT.stage, left = 1 - sstep(life - G.fade, life, age), late = 1 - sstep(life - G.fade * 0.4, life, age);
  out.dark = sstep(G.spot[0], G.spot[1], age) * late * k;
  out.streaks = sstep(G.streaks[0], G.streaks[1], age) * left * k;
  out.ring = sstep(G.ring[0], G.ring[1], age) * left * k;
  out.grow = sstep(G.funnel[0], G.funnel[1], age) * (1 - sstep(life - G.fade, life - G.fade * 0.25, age)) * Math.min(1, k * 1.4);
  out.power = out.ring * (0.3 + 0.7 * sstep(0.8, 1, out.grow));
  out.cloud = sstep(0, 30, age) * late * Math.min(1, k * 1.5);
  return out;
}
const _w = { sigma: 0, fog: 0, veer: 0 };
// A spout forms in the leading half of its cell and travels at a share of the cell's own speed, so the cloud slowly
// overtakes it; a stormy place's spout drifts slowly downwind. On top of that it wanders.
function placeOf(P, i, m, T, t0, out) {
  let px, pz, pr, vx, vz;
  if (i < P.cells) {
    let c = P.cellAt(i, t0); px = c.x; pz = c.z; pr = c.r;
    c = P.cellAt(i, t0 + 1); vx = c.x - px; vz = c.z - pz;
    if (Math.hypot(vx, vz) > 20) { vx = 0; vz = 0; }   // (the cell's run ended in that second)
  } else {
    const s = SITES[i - P.cells], d = P.drift || 0; px = s.x; pz = s.z; pr = s.r * SPOUT.site.r;
    vx = Math.sin(d) * SPOUT.site.speed / SPOUT.follow; vz = Math.cos(d) * SPOUT.site.speed / SPOUT.follow;
  }
  const sp = Math.hypot(vx, vz), hx = sp > 1e-6 ? vx / sp : 0, hz = sp > 1e-6 ? vz / sp : 1;
  const age = T - t0, along = lerp(SPOUT.place[0], SPOUT.place[1], hash(i, m, 14)) * pr, across = (hash(i, m, 15) * 2 - 1) * SPOUT.across * pr;
  const p1 = hash(i, m, 16) * TAU, p2 = hash(i, m, 17) * TAU, W = SPOUT.wander, w1 = SPOUT.wanderRate[0], w2 = SPOUT.wanderRate[1];
  out.x = px + hx * along + hz * across + vx * SPOUT.follow * age + W * (Math.sin(age * w1 + p1) + 0.5 * Math.sin(age * w2 + p2));
  out.z = pz + hz * along - hx * across + vz * SPOUT.follow * age + W * (Math.cos(age * w1 * 0.83 + p2) + 0.5 * Math.sin(age * w2 * 1.3 + p1));
  return out;
}
const _q = { x: 0, z: 0 };
/** The spout that parent i (a wet cell, or a stormy place) has at weather time T, written into out, or null.
 *  P: { cells, cellAt(i, T) -> { x, z, r }, weatherAt(x, z, T, out) -> { sigma }, drift (rad, the way the weather drifts) } (weather.js). */
export function spoutOf(P, i, T, out) {
  const S = SPOUT, h = hash(i, 11, 0), m = Math.floor(T / S.slot + h), t0 = (m - h) * S.slot + hash(i, m, 13) * (S.slot - S.life), age = T - t0;
  if (age < 0 || age >= S.life) return null;
  if (i >= P.cells && !SITES[i - P.cells]) return null;   // (a stormy place of another region's climate)
  if (hash(i, m, 12) >= spoutChance(t0)) return null;
  placeOf(P, i, m, T, t0, out);
  const k = sstep(S.minSigma, S.fullSigma, P.weatherAt(out.x, out.z, T, _w).sigma) * sstep(S.land[0], S.land[1], islandNear(out.x, out.z).dist);
  if (k <= 0) return null;
  placeOf(P, i, m, T - 1, t0, _q);
  out.vx = out.x - _q.x; out.vz = out.z - _q.z;   // its track over the last second (m/s)
  out.id = i * 100000 + (((m % 100000) + 100000) % 100000); out.age = age; out.k = k; out.life = S.life;
  out.spin = hash(i, m, 18) < 0.5 ? -1 : 1; out.phase = hash(i, m, 19) * TAU;
  spoutStage(age, k, out);
  return out;
}

/** How a spout of the given power moves a boat that lies (bx, bz) from it (the vector from the boat to the spout):
 *  into out { vx, vz (m/s over the ground), yaw (rad/s), wind (m/s where she is), d }. Zero beyond its reach. */
export function spoutPush(bx, bz, power, spin, held, out = {}) {
  const S = SPOUT, d = Math.hypot(bx, bz) || 1e-3;
  out.d = d; out.vx = 0; out.vz = 0; out.yaw = 0; out.wind = 0;
  if (d >= S.reach || power <= 0) return out;
  const ux = bx / d, uz = bz / d, tx = -uz * spin, tz = ux * spin;
  const v = S.wind * power * (d < S.core ? d / S.core : Math.pow(S.core / d, 0.8)) * (1 - sstep(S.reach * 0.6, S.reach, d)), h = held ? S.held : 1;
  out.wind = v;
  const inK = S.suck + S.draw * sstep(3 * S.core, S.core, d);
  out.vx = (tx * S.carry + ux * inK) * v * h; out.vz = (tz * S.carry + uz * inK) * v * h;
  out.yaw = spin * S.turn * v / Math.max(d, S.core) * h;
  return out;
}
/** Where something lies from her: 'ahead' | 'astern' | 'to port' | 'to starboard'. (bx, bz): the vector from her to it. */
export function bearingOf(heading, bx, bz) {
  const fx = Math.sin(heading), fz = Math.cos(heading), d = Math.hypot(bx, bz) || 1, a = (bx * fx + bz * fz) / d;
  return a >= 0.64 ? 'ahead' : a <= -0.64 ? 'astern' : bx * fz - bz * fx > 0 ? 'to port' : 'to starboard';
}

// ───────────────────────── What is seen: funnel, spray and cloud, all shaped on the GPU ─────────────────────────
const FUNNEL_GLSL = /* glsl */`
  uniform vec3 uBase; uniform float uTop, uGrow, uT, uSpin, uPh, uFar; uniform vec2 uLean;
  // The funnel's middle line at height share v: it leans with its track and writhes slowly.
  vec2 twAxis(float v) {
    float s = sin(v * 3.14159);
    return uLean * pow(v, 1.4) + vec2(sin(v * 5.2 + uT * 0.5 + uPh), cos(v * 4.1 - uT * 0.37 + uPh * 1.7)) * (8.0 * s * (0.35 + 0.65 * v));
  }
  float twRadius(float v) { return (3.0 + 5.0 * v) * (1.0 + uFar) + 30.0 * pow(v, 3.0); }   // (drawn stouter far off, so it still reads as a line against the sky)
`;
function tube(nu, nv) {
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3), idx = [];
  for (let j = 0, o = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, o += 3) { pos[o] = i / nu; pos[o + 1] = j / nv; pos[o + 2] = 0; }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}
function createLook(look, shared) {
  const U = {   // one spout's own values; colours and fog are shared between the two
    uBase: { value: new THREE.Vector3() }, uTop: { value: SPOUT.top }, uGrow: { value: 0 }, uT: shared.uT, uSpin: { value: 1 }, uPh: { value: 0 },
    uLean: { value: new THREE.Vector2() }, uFar: { value: 0 }, uK: { value: 0 }, uRing: { value: 0 }, uCloud: { value: 0 }, uTouch: { value: 0 },
    uDark: shared.uDark, uLight: shared.uLight, uFoam: shared.uFoam, uFogCol: shared.uFogCol, uFog: shared.uFog, uScale: shared.uScale,
  };
  const FOG = /* glsl */`uniform vec3 uFogCol; uniform vec2 uFog; varying float vDist;
    vec3 twFog(vec3 c) { return mix(c, uFogCol, smoothstep(uFog.x, uFog.y, vDist) * 0.4); }`;
  const END = /* glsl */`
        #include <tonemapping_fragment>
        #include <colorspace_fragment>`;
  const funnel = new THREE.Mesh(tube(28, 44), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */`${FUNNEL_GLSL}
      uniform float uTouch;
      varying float vV, vU, vRim, vDist, vTip;
      void main() {
        float tip = 1.0 - uGrow, v = mix(tip, 1.0, position.y), a = position.x * 6.28318;
        float r = twRadius(v) * mix(smoothstep(0.0, 0.14, position.y), 1.0, uTouch);   // a pointed tip until it touches the water
        vec2 ax = twAxis(v);
        vec3 n = vec3(cos(a), 0.0, sin(a)), p = uBase + vec3(ax.x, v * uTop, ax.y) + n * r;
        vec3 view = normalize(p - cameraPosition);
        vRim = 1.0 - abs(dot(n, view)); vV = v; vU = position.x; vTip = position.y; vDist = distance(p, cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`uniform vec3 uDark, uLight; uniform float uK, uT, uSpin, uGrow; ${FOG}
      varying float vV, vU, vRim, vTip;
      void main() {
        float band = 0.5 + 0.5 * sin(vU * 6.28318 * 5.0 + vV * 44.0 * uSpin - uT * 8.0 * uSpin);
        float a = (0.42 + 0.5 * pow(max(vRim, 0.0), 1.5)) * (0.72 + 0.28 * band) * uK * smoothstep(0.0, 0.05, uGrow) * (1.0 - 0.5 * smoothstep(0.82, 1.0, vV));
        if (a < 0.004) discard;
        gl_FragColor = vec4(twFog(mix(uDark, uLight, vRim * 0.55 + band * 0.18)), a);
        ${END}
      }`,
  }));
  const sheath = new THREE.Mesh(tube(24, 6), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */`uniform vec3 uBase; uniform float uT, uSpin;
      varying float vV, vU, vRim, vDist;
      void main() {
        float v = position.y, a = position.x * 6.28318 + uT * 0.9 * uSpin;
        float r = 8.0 + 11.0 * v + 1.2 * sin(a * 3.0 + uT * 2.0);
        vec3 n = vec3(cos(a), 0.0, sin(a)), p = uBase + vec3(0.0, v * 17.0 - 0.4, 0.0) + n * r;
        vRim = 1.0 - abs(dot(n, normalize(p - cameraPosition))); vV = v; vU = position.x; vDist = distance(p, cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`uniform vec3 uFoam; uniform float uRing, uT, uSpin; ${FOG}
      varying float vV, vU, vRim;
      void main() {
        float band = 0.5 + 0.5 * sin(vU * 6.28318 * 7.0 - vV * 9.0 - uT * 5.0 * uSpin);
        float a = uRing * pow(max(1.0 - vV, 0.0), 1.3) * smoothstep(0.0, 0.08, vV) * (0.22 + 0.4 * vRim) * (0.6 + 0.4 * band);
        if (a < 0.004) discard;
        gl_FragColor = vec4(twFog(uFoam * 0.93), a);
        ${END}
      }`,
  }));
  const N = SPOUT.spray, seed = new Float32Array(N * 3), extra = new Float32Array(N);
  let s = 99173;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < N; i++) { seed[i * 3] = rnd(); seed[i * 3 + 1] = rnd(); seed[i * 3 + 2] = rnd(); extra[i] = rnd(); }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(seed, 3)); pg.setAttribute('aW', new THREE.BufferAttribute(extra, 1));
  const spray = new THREE.Points(pg, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`uniform vec3 uBase; uniform float uT, uSpin, uRing, uScale; attribute float aW;
      varying float vA, vDist;
      void main() {
        float life = fract(position.z + uT * (0.22 + 0.3 * aW));
        float r = mix(6.0, 19.0, position.y) * (0.7 + 0.6 * life);
        float a = position.x * 6.28318 + uSpin * uT * 9.0 / r;
        vec3 p = uBase + vec3(cos(a) * r, life * mix(3.0, 24.0, aW), sin(a) * r);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vA = uRing * sin(life * 3.14159) * 0.5; vDist = -mv.z;
        gl_PointSize = vA > 0.003 ? clamp((1.2 + 2.6 * aW) * uScale / -mv.z, 1.5, 48.0) : 0.0;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`uniform vec3 uFoam; ${FOG} varying float vA;
      void main() { float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0 || vA <= 0.003) discard;
        gl_FragColor = vec4(twFog(uFoam), (1.0 - d) * (1.0 - d) * vA);
        ${END}
      }`,
  }));
  const cloud = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */`${FUNNEL_GLSL}
      varying float vR, vDist;
      void main() { vec2 ax = twAxis(1.0); vec3 p = uBase + vec3(ax.x + position.x * 210.0, uTop + 6.0, ax.y + position.z * 210.0);
        vR = length(position.xz); vDist = distance(p, cameraPosition); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: /* glsl */`uniform vec3 uDark; uniform float uCloud; ${FOG} varying float vR;
      void main() { float a = (1.0 - smoothstep(0.12, 1.0, vR)) * 0.8 * uCloud; if (a < 0.004) discard;
        gl_FragColor = vec4(twFog(uDark * 0.8), a);
        ${END}
      }`,
  }));
  const group = new THREE.Group(); group.name = 'tw-waterspout'; group.visible = false;
  funnel.name = 'tw-spout-funnel'; sheath.name = 'tw-spout-spray'; spray.name = 'tw-spout-drops'; cloud.name = 'tw-spout-cloud';
  cloud.renderOrder = 5; funnel.renderOrder = 6; sheath.renderOrder = 7; spray.renderOrder = 7;
  for (const m of [cloud, funnel, sheath, spray]) { m.frustumCulled = false; group.add(m); }
  return { group, U, funnel, sheath, spray, cloud };
}

// ───────────────────────── What is heard: a roar that grows as it nears (the shared audio bus) ─────────────────────────
function createRoar() {
  let ctx = null, gain = null, filter = null, failed = false;
  function start() {
    if (ctx || failed) return;
    try {
      ctx = sharedAudio.ctx; if (!ctx) { failed = true; return; }
      const len = ctx.sampleRate * 3, data = new Float32Array(len);
      let b = 0, s = 55667;
      for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; b = (b + 0.06 * (s / 2147483648 - 1)) / 1.06; data[i] = b * 2.6; }
      const loop = seamless(data), buf = ctx.createBuffer(1, loop.length, ctx.sampleRate); buf.copyToChannel(loop, 0);
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = 240; filter.Q.value = 0.6;
      gain = ctx.createGain(); gain.gain.value = 0;
      src.connect(filter); filter.connect(gain); gain.connect(sharedAudio.out); src.start(0);
    } catch (e) { failed = true; ctx = null; gain = null; }
  }
  if (typeof document !== 'undefined') sharedAudio.onReady(start);
  let was = 0;
  return {
    /** level 0..1 (how strong and how near), t for a slow throb. */
    update(level, t) {
      if (!gain || (level <= 0 && was <= 0)) return;
      was = level;
      const now = ctx.currentTime;
      gain.gain.setTargetAtTime(SPOUT.roar.gain * level * (0.85 + 0.15 * Math.sin(t * 2.3)), now, 0.4);
      filter.frequency.setTargetAtTime(200 + 260 * level, now, 0.6);
    },
  };
}

// ───────────────────────── The spouts ─────────────────────────
export function createWaterspouts({ scene = null, camera = null, ocean, boat = null, player = null, net = null, time, weatherAt, cellAt, cells = 0, drift = 0, quiet = null }) {
  // drift: a number, or a function read each time (weather.js: the current region's prevailing wind, 2.5)
  const P = { cells, cellAt, weatherAt, get drift() { return typeof drift === 'function' ? drift() : drift; } }, MAX = 6;
  let NP = spoutParents(cells);
  const offRegion = onWorldChange(() => { NP = spoutParents(cells); });   // (the region's stormy places: after the module's own listener)
  // The weather's own spouts form only while auto is on and the weather is not forced fair (quiet(), weather.js); hand-made ones always.
  let auto = true;
  const own = () => auto && !(quiet && quiet()) && !(guided() && noteHeld('spout'));   // (not while the guided first hour runs: hour-flag.js)
  const blank = () => ({ id: 0, x: 0, z: 0, vx: 0, vz: 0, age: 0, k: 0, life: SPOUT.life, spin: 1, phase: 0, dark: 0, streaks: 0, ring: 0, grow: 0, power: 0, cloud: 0, dist: 1e9 });
  const pool = Array.from({ length: MAX }, blank), list = [], tmp = blank();
  const hand = { on: false, remote: false, id: 0, x: 0, z: 0, T0: 0, dir: P.drift, speed: SPOUT.hand.speed, life: SPOUT.hand.life }, snap = [0, 0, 0, 0, 0, 0, 0];
  const said = { ring: 0, sighted: 0 }, thr = { t: 0, x: 0, z: 0, yaw: 0, cool: 0, n: 0 }, _push = {};
  let nearest = null, marked = false, buffet = 0, simT = 0, lastThrow = null, lastT = NaN;

  // ---- what is seen
  const draw = [];
  let shared = null;
  if (scene && typeof document !== 'undefined') {
    shared = { uT: { value: 0 }, uDark: { value: new THREE.Color('#3d4750') }, uLight: { value: new THREE.Color('#9aa7b0') }, uFoam: { value: new THREE.Color('#f4fbff') },
      uFogCol: { value: new THREE.Color('#aab6bd') }, uFog: { value: new THREE.Vector2(900, 4000) }, uScale: { value: 800 } };
    for (let i = 0; i < SPOUT.drawn; i++) { const L = createLook(ocean.look, shared); scene.add(L.group); draw.push(L); }
    const size = new THREE.Vector2();
    draw[0].funnel.onBeforeRender = (renderer, sc, cam) => { renderer.getDrawingBufferSize(size); shared.uScale.value = size.y * 0.5 * cam.projectionMatrix.elements[5]; };
  }
  const roar = shared ? createRoar() : null;
  // The origin moved (origin.js, Phase 11): the hand-made spout's start, the spouts found this frame and where they are drawn.
  // (The weather's own spouts are worked out afresh from its cells, which weather.js hands over in local metres; thr is a speed.)
  const offShift = onShift((dx, dz) => {
    shiftXZ(dx, dz, hand, ...list);
    for (const L of draw) { L.U.uBase.value.x -= dx; L.U.uBase.value.z -= dz; }
  }, 'waterspouts');
  function show(t) {
    if (!shared) return;
    roar.update(nearest ? Math.max(nearest.ring * 0.4, nearest.power) * (1 - sstep(SPOUT.roar.near, SPOUT.roar.far, nearest.dist)) ** 2 : 0, t);
    const look = ocean.look;
    shared.uT.value = t;
    if (look) {
      shared.uFogCol.value.copy(look.fogCol.value); shared.uFoam.value.copy(look.foam.value);
      shared.uDark.value.copy(look.fogCol.value).multiplyScalar(0.22); shared.uLight.value.copy(look.fogCol.value).multiplyScalar(0.62);
      const n = look.fogNear && look.fogNear.value, f = look.fogFar && look.fogFar.value;
      if (Number.isFinite(n) && Number.isFinite(f) && f > n) shared.uFog.value.set(n, f);
    }
    for (let i = 0; i < draw.length; i++) {
      const L = draw[i], sp = i < list.length && list[i].dist < SPOUT.far ? list[i] : null;
      L.group.visible = !!sp;
      if (!sp) continue;
      const U = L.U, sea = SEA.y + (ocean.heightAt(sp.x, sp.z, t) - SEA.y) * 0.6;
      U.uBase.value.set(sp.x, sea, sp.z); U.uGrow.value = sp.grow; U.uSpin.value = sp.spin; U.uPh.value = sp.phase;
      U.uLean.value.set(-sp.vx * 4.5, -sp.vz * 4.5); U.uFar.value = clamp(sp.dist / SPOUT.stout, 0, 3);   // the cloud end trails behind its track
      U.uK.value = Math.min(1, sp.k * 1.3); U.uRing.value = sp.ring; U.uCloud.value = sp.cloud; U.uTouch.value = sstep(0.9, 1, sp.grow);
      L.funnel.visible = sp.grow > 0.02; L.sheath.visible = L.spray.visible = sp.ring > 0.02; L.cloud.visible = sp.cloud > 0.02;
    }
  }

  // ---- which exist now
  function handPos(a, o) {
    const W = SPOUT.wander * 0.4, w1 = SPOUT.wanderRate[0], w2 = SPOUT.wanderRate[1];
    o.x = hand.x + Math.sin(hand.dir) * hand.speed * a + W * Math.sin(a * w1 * 2) + 0.5 * W * Math.sin(a * w2);
    o.z = hand.z + Math.cos(hand.dir) * hand.speed * a + W * (Math.cos(a * w1 * 1.7) - 1) + 0.5 * W * Math.sin(a * w2 * 1.3);
  }
  const byDist = (a, b) => a.dist - b.dist;
  function handAt(T, out) {
    const age = T - hand.T0;
    if (!hand.on || age < 0 || age >= hand.life) return null;
    handPos(age, out); handPos(age - 1, _q);
    out.vx = out.x - _q.x; out.vz = out.z - _q.z; out.id = 9000000 + hand.id; out.age = age; out.k = 1; out.life = hand.life; out.spin = hand.id % 2 ? 1 : -1; out.phase = hand.id * 1.7;
    spoutStage(age, 1, out, hand.life);
    return out;
  }
  function scan(T, fx, fz) {
    list.length = 0;
    for (let i = own() ? 0 : NP; i <= NP && list.length < MAX; i++) {
      const o = pool[list.length], sp = i < NP ? spoutOf(P, i, T, o) : handAt(T, o);
      if (!sp) continue;
      o.dist = Math.hypot(o.x - fx, o.z - fz);
      list.push(o);
    }
    if (list.length > 1) list.sort(byDist);
    nearest = list.length ? list[0] : null;
  }

  // ---- what is felt and said
  const aboard = () => !!player && (player.mode === 'helm' || player.mode === 'crew');
  const hold = { text: '', until: 0, then: '' };   // a warning stays up for a few seconds, whatever else is said meanwhile
  const say = (text, t, keep = 0) => { if (!player || !player.say) return; player.say(text, t); hold.text = keep > 0 ? text : ''; hold.until = t + keep; hold.then = ''; if (keep > 0) player.heldWarn = { owner: hold, until: t + keep }; };
  function feel(dt, t) {
    thr.cool = Math.max(0, thr.cool - dt); buffet = Math.max(0, buffet - dt);
    const sp = nearest, S = SPOUT;
    const mine = !!boat && !boat.puppet;
    if (thr.t > 0 && mine) {   // still being flung from the last throw
      thr.t = Math.max(0, thr.t - dt);
      if (!sp || sp.dist >= S.reach || sp.power <= 0) { const q = thr.t / S.throw.time; boat.shove(thr.x * q, thr.z * q, thr.yaw * q); }
    } else if (thr.t > 0) thr.t = Math.max(0, thr.t - dt);
    if (!sp || sp.power <= 0) return;
    if (boat) {
      const bx = sp.x - boat.position.x, bz = sp.z - boat.position.z, p = spoutPush(bx, bz, sp.power, sp.spin, !!boat.anchored, _push);
      if (p.d < S.reach) {
        const ux = bx / p.d, uz = bz / p.d, tx = -uz * sp.spin, tz = ux * sp.spin;
        // Caught in the foot of it: thrown aside, and whoever is on deck goes over the side.
        if (p.d < S.core * S.throw.within && sp.power >= S.throw.power && thr.cool <= 0 && !(boat.moor && boat.moor.on)) {
          thr.cool = S.throw.cool; thr.t = S.throw.time; thr.n++;
          const ox = -ux * 0.6 + tx * 0.8, oz = -uz * 0.6 + tz * 0.8;
          thr.x = ox * S.throw.speed; thr.z = oz * S.throw.speed; thr.yaw = sp.spin * S.throw.spin;
          lastThrow = { id: sp.id, at: t, d: p.d, power: sp.power, overboard: false };
          const was = aboard();
          if (mine) boat.knock?.(tx, tz, S.throw.k * Math.min(1, sp.power + 0.2), 'waterspout');
          if (aboard() && sp.power >= S.throw.overboard) lastThrow.overboard = !!player.knockOverboard?.(tx, tz);
          // The damage and the swim are reported by their own modules as a wave's; the spout is named first, then the way back aboard.
          if (was) { const then = lastThrow.overboard ? player.message : ''; say(SPOUT_TEXT.thrown, t, S.throw.say); hold.then = then || ''; }
        }
        if (mine) {
          const q = thr.t / S.throw.time, grip = 1 - thr.cool / S.throw.cool;   // once thrown she is clear of it: its hold comes back slowly
          boat.shove(p.vx * grip + thr.x * q, p.vz * grip + thr.z * q, p.yaw * grip + thr.yaw * q);
          if (p.wind >= S.buffet.from && buffet <= 0 && thr.t <= 0) { buffet = S.buffet.every; boat.knock?.(tx, tz, Math.min(0.45, S.buffet.k + S.buffet.perMs * p.wind), 'waterspout'); }
        }
      }
    }
    if (player && player.mode === 'swim' && player.position) {   // a swimmer is carried round it too
      const bx = sp.x - player.position.x, bz = sp.z - player.position.z, p = spoutPush(bx, bz, sp.power, sp.spin, false, _push);
      if (p.d < S.reach) { const v = Math.hypot(p.vx, p.vz), k = v > S.swim ? S.swim / v : 1; player.position.x += p.vx * k * dt; player.position.z += p.vz * k * dt; }
    }
  }
  function call(t) {
    const sp = nearest;
    if (!sp || !player || player.indoors || (camera && camera.position.y < SEA.y + 0.1)) return;
    const b = aboard() && boat ? boat : null, where = b ? bearingOf(b.heading, sp.x - b.position.x, sp.z - b.position.z) : 'on the water';
    if (sp.grow >= 0.5 && sp.dist < SPOUT.sight.funnel) { if (said.sighted !== sp.id) { said.sighted = sp.id; said.ring = sp.id; say(SPOUT_TEXT.sighted, t, SPOUT.keep); } }
    else if (sp.ring >= 0.3 && sp.dist < SPOUT.sight.ring && said.ring !== sp.id) { said.ring = sp.id; say(SPOUT_TEXT.ring(where), t, SPOUT.keep); }
  }

  return {
    list, hand, offShift,
    get auto() { return auto; }, set auto(v) { auto = !!v; },   // tests may switch the weather's own spouts off
    get nearest() { return nearest; },
    get lastThrow() { return lastThrow; },
    get throws() { return thr.n; },
    get drawn() { return draw; },
    update(dt, t, focus) {
      simT = t;
      const fx = focus ? focus.x : 0, fz = focus ? focus.z : 0;
      const T = time(), running = T !== lastT;   // (in a menu the game clock stands still: the spout waits, and moves nobody)
      if (hand.on && hand.remote && !(net && net.mode === 'guest')) { hand.on = false; hand.remote = false; }   // the host's spout is only the guest's while she is a guest
      lastT = T; scan(T, fx, fz);
      if (nearest && nearest.dist < 1500 && (nearest.dark > 0 || nearest.ring > 0)) {
        marked = true;
        ocean.setSpout?.({ x: nearest.x, z: nearest.z, r: SPOUT.spotR, dark: nearest.dark, streaks: nearest.streaks, ring: nearest.ring, spin: nearest.spin * t * 1.6 });
      } else if (marked) { marked = false; ocean.setSpout?.(null); }
      if (running) feel(dt, t);
      if (hold.text && t < hold.until && holdsScreen(player, hold, t)) { if (player.message !== hold.text) player.say(hold.text, t); } else { if (hold.text && hold.then) player.say(hold.then, t); hold.text = ''; hold.then = ''; }
      call(t);
      show(t);
    },
    /** Make one by hand at (x, z) (default: 400 m ahead of the boat), drifting along dir (rad, default downwind). */
    spawn(o = {}) {
      const T = time(), ahead = boat ? { x: boat.position.x + Math.sin(boat.heading) * 400, z: boat.position.z + Math.cos(boat.heading) * 400 } : { x: 0, z: 0 };
      hand.on = true; hand.remote = false; hand.id = (hand.id % 9999) + 1; hand.x = o.x ?? ahead.x; hand.z = o.z ?? ahead.z; hand.dir = o.dir ?? P.drift;
      hand.speed = o.speed ?? SPOUT.hand.speed; hand.life = o.life ?? SPOUT.hand.life; hand.T0 = T - (o.age ?? 0);
      return hand.id;
    },
    clear() { hand.on = false; hand.remote = false; },
    glassNote(x, z) {
      const G = SPOUT.glass, T = time();
      const i0 = own() ? 0 : NP;
      for (let k = 0; k <= G.ahead; k += G.step) {
        for (let i = i0; i <= NP; i++) {
          const sp = i < NP ? spoutOf(P, i, T + k, tmp) : handAt(T + k, tmp);
          if (sp && Math.hypot(sp.x - x, sp.z - z) < G.range) return SPOUT_TEXT.glass;
        }
      }
      return '';
    },
    /** Co-op, host: a hand-made spout as numbers (a reused array), or 0. The weather's own need no sending. */
    snapshot() {
      if (!hand.on || time() - hand.T0 >= hand.life) return 0;
      snap[0] = hand.id; snap[1] = Math.round(hand.x); snap[2] = Math.round(hand.z); snap[3] = Math.round(hand.T0 * 10) / 10;
      snap[4] = Math.round(hand.dir * 1000); snap[5] = Math.round(hand.speed * 10); snap[6] = Math.round(hand.life);
      return snap;
    },
    /** Co-op, guest: the host's hand-made spout. Bad data is ignored. */
    apply(p) {
      if (!Array.isArray(p)) { if (p === 0 && hand.on && net && net.mode === 'guest') { hand.on = false; hand.remote = false; } return; }
      if (p.length < 7 || !p.every(Number.isFinite) || (hand.on && p[0] === hand.id && p[3] === hand.T0)) return;
      hand.on = true; hand.remote = true; hand.id = p[0]; hand.x = p[1]; hand.z = p[2]; hand.T0 = p[3]; hand.dir = p[4] / 1000; hand.speed = clamp(p[5] / 10, 0, 30); hand.life = clamp(p[6], 1, 600);
    },
  };
}
