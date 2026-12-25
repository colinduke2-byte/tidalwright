// Tidewright: what comes and goes on the open water between the islands (when and where: opensea-rules.js; what stands there for good:
// opensea-places.js). Nothing here speaks: a cloud of gannets, a blow on the skyline, lamps on the water after dark.
//   createOpenSea({ scene, world, ocean, camera, boat, player, state, net, encounters, say }) -> { update(dt, t, focus), stats, dispose() }
// In co-op everyone sees the same wreckage (it goes by the shared clock), and a sea chest is each player's own find, once, as every other find in
// the sea is (landmarks.js, wrecks, discs.js): nothing about it is sent.
// Nothing is built until it is first wanted; what is out of sight is hidden, and the lists are looked over once a second, one kind a frame.
import { cutFlat, cutAir } from './hullcut.js';   // nothing of the sea inside a hull
import * as THREE from 'three';
import * as P from './poi-props.js';
import { craftGeo, stampBatch } from './npcboats.js';
import { SHARED, makeToonMaterial } from './shared.js';
import { BALL_SOURCES } from './birds.js';
import { sharedDay } from './net.js';           // in co-op everyone goes by the host's day
import { isPlainPrompt } from './prompts.js';
import { traderSteps, dismastTrader, buildFarTrader, traderProfile } from './trader-boat.js';
import { lampPoints } from './opensea-places.js';
import { waterMaterial } from './animalwater.js';   // the spray's colour at this hour
import * as R from './opensea-rules.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), hyp = Math.hypot;
const WORKED = { 'os-organ': [34, 26], 'os-steamer': [-38, 30], 'os-wreck': [-46, -34] };   // birds feed beside these by day

export function createOpenSea({ scene, world, ocean, boat = null, player = null, state, net = null, encounters = null, say = null }) {
  const root = new THREE.Group(); root.name = 'opensea'; scene.add(root);
  const depth = (x, z) => -world.groundAt(x, z), surf = (x, z, t) => (ocean ? ocean.heightAt(x, z, t) : 0);
  const day = () => (sharedDay(net ? net() : null, state.g.day || 1, state.g.time || 0, R.DAY)), clock = () => day() * R.DAY + (state.g.time || 0);
  const stats = { boils: 0, blows: 0, drift: 0, boats: 0, ghost: 0, lamps: 0, builtMs: 0 };
  let boils = [], blows = [], drift = [], turn = 0, wait = 0;
  const F = { x: 0, z: 0 };

  // ---- the birds find the fish: birds.js works any place given here
  const source = (fx, fz, out) => {
    for (let i = 0; i < boils.length && i < 3; i++) out.push(boils[i]);
    const h = R.hourOf(clock()); if (h > 6 && h < 18.8) for (const p of R.PLACES) { const o = WORKED[p.id]; if (o && hyp(p.x - fx, p.z - fz) < 1700) out.push({ x: p.x + o[0], z: p.z + o[1] }); }
  };
  BALL_SOURCES.add(source);

  // ---- herring at the top of the water: they skip clear of it, and the water under them is broken white. One mesh for every boil in sight
  const NB = 3, FISH = 120, FOAM = 90; let boilMesh = null;
  function makeBoils() {
    const n = NB * (FISH + FOAM), q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0, 0.16, 0, 0.5, 0, 0, 0, -0.16, 0], 3)); q.setIndex([0, 2, 1, 0, 3, 2]);
    const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const u = i % (FISH + FOAM); a.set([Math.floor(i / (FISH + FOAM)), R.hash(i, 1), R.hash(i, 2), u < FISH ? 0 : 1], i * 4); } q.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 4)); q.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uAt: { value: Array.from({ length: NB }, () => new THREE.Vector4(0, -99, 0, 0)) }, uTilt: { value: Array.from({ length: NB }, () => new THREE.Vector2()) }, uSun: { value: waterMaterial().uniforms.uCol.value } },
      vertexShader: `attribute vec4 aS; uniform float uT; uniform vec4 uAt[${NB}]; uniform vec2 uTilt[${NB}]; varying vec3 vC; varying float vA; uniform vec3 uSun;
        void main() { int k = int(aS.x + 0.5); vec4 A = uAt[k]; vec2 T = uTilt[k]; float per = 0.9 + aS.y * 1.3, c = uT / per + aS.z * 7.0, f = fract(c), id = floor(c), r1 = fract(sin(id * 12.9 + aS.y * 78.2) * 43758.5), r2 = fract(sin(id * 39.3 + aS.z * 11.1) * 24634.6);
          float ang = r1 * 6.2832, rad = (2.0 + 9.0 * sqrt(r2)) * (0.8 + 0.2 * sin(uT * 0.3)), dir = ang + 1.6 + aS.y; vec2 o = vec2(sin(ang), cos(ang)) * rad; vec3 p;
          if (aS.w < 0.5) { float u = f * 2.2, on = step(u, 1.0); vec2 d = vec2(sin(dir), cos(dir)); float vy = 1.0 - 2.0 * u; o += d * (u - 0.5) * 1.1; vec3 ax = normalize(vec3(d.x, vy * 1.1, d.y)); p = vec3(o.x, 0.8 * 4.0 * u * (1.0 - u) - 0.03, o.y) + ax * position.x * 0.62 * on + vec3(0.0, 1.0, 0.0) * position.y * 0.85 * on; vC = mix(vec3(0.5, 0.62, 0.68), vec3(0.95, 0.98, 1.0), step(0.0, position.y)) * uSun; vA = on; }
          else { float s = (0.7 + 1.9 * f) * (0.6 + r2), ca = cos(ang), sa = sin(ang); vec2 q = vec2(position.x, position.y * 2.4) * s; p = vec3(o.x + q.x * ca - q.y * sa, 0.1, o.y + q.x * sa + q.y * ca); vC = vec3(0.93, 0.97, 1.0) * uSun; vA = 0.8 * sin(3.1416 * f); }
          p.y += A.y + T.x * p.x + T.y * p.z; p.xz += A.xz; vec4 mv = viewMatrix * vec4(p, 1.0); float far = smoothstep(40.0, 260.0, -mv.z); vA *= A.w * (1.0 - far * (aS.w < 0.5 ? 0.5 : 0.8));   // (seen low from far off the patches lie one behind another: they closed up into a solid white lump)
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'varying vec3 vC; varying float vA; void main() { if (vA < 0.02) discard; gl_FragColor = vec4(vC, vA); }' });
    cutFlat(m, 'p', 'aS.w > 0.5'); cutAir(m, 'p', 'aS.w < 0.5');
    boilMesh = new THREE.Mesh(q, m); boilMesh.frustumCulled = false; boilMesh.renderOrder = 4; boilMesh.name = 'opensea-boils'; root.add(boilMesh);
  }

  // ---- whales a long way off: the blow, a leaning plume that hangs and thins, and a dark back that rolls under it
  const NW = 8; let blowMesh = null, backs = null; const blowAttr = [];
  function makeBlows() {
    const per = 7, n = NW * per, base = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.setAttribute('position', base.attributes.position);
    const at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), sd = new Float32Array(n * 2); for (let i = 0; i < n; i++) { sd[i * 2] = (i % per) / per; sd[i * 2 + 1] = R.hash(i, 5); } g.setAttribute('aAt', at); g.setAttribute('aSd', new THREE.InstancedBufferAttribute(sd, 2)); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uSun: { value: 1 } },
      vertexShader: `attribute vec4 aAt; attribute vec2 aSd; varying vec2 vU; varying float vA; void main() { float t = aAt.w, q = clamp(t / 0.7, 0.0, 1.0), up = q * (2.0 - q), h = aSd.x; vec3 p = aAt.xyz + vec3(h * h * 1.1 + t * 0.55 * h, up * h * 7.6 + 0.3, h * 0.6 + t * 0.2 * h);
        float s = (0.7 + h * 2.0) * (0.45 + 0.75 * up) + t * 0.45; vA = t < 0.0 ? 0.0 : (0.95 - 0.2 * h) * (1.0 - smoothstep(1.2, 4.2, t)); vU = position.xy * 2.0; vec4 mv = viewMatrix * vec4(p, 1.0); mv.xy += position.xy * s * (0.8 + 0.4 * aSd.y); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'uniform float uSun; varying vec2 vU; varying float vA; void main() { float a = vA * (1.0 - smoothstep(0.1, 1.0, length(vU))); if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.96, 0.98, 1.0) * uSun, a); }' });
    blowMesh = new THREE.Mesh(g, m); blowMesh.frustumCulled = false; blowMesh.renderOrder = 7; blowMesh.name = 'opensea-blows'; root.add(blowMesh); blowAttr.push(at);
    // the back: a long low curve with the small fin well aft
    const b = new P.Batch(); b.add(P.sphG(), 0, -0.55, 0, { sx: 2.3, sy: 1.9, sz: 9.5, color: '#2c343c', jitter: 0.04 }); b.add(P.coneG(), 0, 0.42, -2.6, { rx: -0.5, sx: 0.28, sy: 0.75, sz: 1.2, color: '#262d34' });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3)); geo.setIndex(b.idx);
    backs = new THREE.InstancedMesh(geo, makeToonMaterial({ vertexColors: true, key: 'os-back' }), NW); backs.frustumCulled = false; backs.name = 'opensea-backs'; root.add(backs);
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  let met = new Set();

  // ---- wreckage: five kinds, each one merged mesh, made the first time one is seen
  const MODEL = {}, shown = new Map();
  function driftModel(kind) {
    if (MODEL[kind]) return MODEL[kind];
    const b = new P.Batch(), rng = (() => { let i = kind.length * 7; return () => R.hash(++i, 9); })(), box = (x, y, z, sx, sy, sz, color, o = {}) => b.add(P.boxG(), x, y, z, { sx, sy, sz, color, jitter: 0.12, ...o }), log = (x, y, z, l, r, ry, c) => b.add(P.cylG(), x, y, z, { ry, rx: Math.PI / 2, order: 'YXZ', sx: r * 2, sy: l, sz: r * 2, color: c, jitter: 0.12 });
    const plank = (n, R0) => { for (let k = 0; k < n; k++) { const a = rng() * TAU, q = R0 * (0.5 + rng()); box(Math.sin(a) * q, 0.02, Math.cos(a) * q, 0.26, 0.07, 1.2 + rng() * 2, ['#8a7354', '#a08a68', '#6f5c44'][k % 3], { ry: rng() * 6, rx: (rng() - 0.5) * 0.1 }); } };
    const cask = (x, z, ry, up = 0) => { b.add(P.cylG(), x, 0.12 + up, z, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.74, sy: 0.96, sz: 0.74, color: '#8a6238' }); b.add(P.sphG(), x, 0.12 + up, z, { ry, sx: 0.88, sy: 0.88, sz: 0.98, color: '#7a5530', jitter: 0.1 }); for (const e of [-0.26, 0.26]) b.add(P.cylG(), x + Math.sin(ry) * e, 0.12 + up, z + Math.cos(ry) * e, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.89, sy: 0.07, sz: 0.89, color: '#4a4642' }); };
    const crate = (x, z, s, ry, y = 0.1) => { box(x, y, z, s, s * 0.8, s, '#a88a5c', { ry, rz: 0.12 }); for (const e of [-1, 1]) box(x + Math.cos(ry) * e * s * 0.44, y + 0.01, z - Math.sin(ry) * e * s * 0.44, 0.09, s * 0.84, s * 1.04, '#7d623e', { ry, rz: 0.12 }); box(x, y + s * 0.41, z, s * 1.02, 0.05, 0.12, '#7d623e', { ry, rz: 0.12 }); for (const e of [-0.34, 0.34]) box(x, y + s * e, z, s * 1.05, s * 0.13, s * 1.05, '#8f7148', { ry, rz: 0.12 }); };
    if (kind === 'spars') { log(0, 0.08, 0, 8.4, 0.2, 0.2, '#a08a68'); log(0.9, 0.12, 0.6, 5.6, 0.13, 1.1, '#8a7354'); log(-0.8, 0.04, -1.2, 4.4, 0.11, 0.55, '#b39c76'); for (let k = 0; k < 5; k++) b.add(P.sphG(), -0.7 + k * 0.55, 0.05, 0.9 + Math.sin(k) * 0.4, { ry: k, sx: 1.5, sy: 0.16, sz: 1.2, color: k % 2 ? '#c4b794' : '#b3a683', jitter: 0.08 }); plank(4, 2.6); }
    else if (kind === 'casks') { cask(0, 0, 0.4); cask(1.5, 0.8, 1.9, -0.06); cask(-1.2, 1.4, 2.8, -0.14); cask(0.5, -1.7, 1, -0.05); plank(5, 2.2); }
    else if (kind === 'crates') { crate(0, 0, 1, 0.3); crate(1.6, 0.7, 0.8, 1.2, 0.02); crate(-1.1, 1.3, 0.9, 2, -0.05); plank(6, 2.4); }
    else if (kind === 'boat') {   // a ship's boat, swamped to her gunwales
      stampBatch(b, craftGeo('punt', { hull: '#3f6a72', trim: '#b9b39c', seed: 9, bare: true, ashore: true }, 0).geo, -0.46, 1.3);
      log(1.6, 0.05, 0.4, 2.8, 0.045, 0.3, '#b39c76'); box(1.98, 0.05, 1.66, 0.2, 0.05, 0.6, '#b39c76', { ry: 0.3 }); }
    else { const lie = (x, l, d, c) => b.add(P.cylG(), x * Math.cos(0.4), 0.3, -x * Math.sin(0.4), { ry: 0.4, rz: Math.PI / 2, order: 'YXZ', sx: d, sy: l, sz: d, color: c, jitter: 0.08 });   // a sea chest with a round lid, iron bound, roped to a raft of planks
      box(0, 0.06, 0, 1.2, 0.5, 0.72, '#6a4529', { ry: 0.4 }); lie(0, 1.2, 0.74, '#563620'); for (const x of [-0.42, 0.42]) { lie(x, 0.09, 0.8, '#5b5d61'); box(x * Math.cos(0.4), 0.06, -x * Math.sin(0.4), 0.09, 0.5, 0.78, '#5b5d61', { ry: 0.4 }); } box(Math.sin(0.4) * 0.38, 0.3, Math.cos(0.4) * 0.38, 0.17, 0.22, 0.07, '#c9a64a', { ry: 0.4 });
      for (const k of [-1, 0, 1]) box(k * 0.42, -0.12, 0.05 * k, 0.38, 0.09, 2.1 + 0.2 * k, k ? '#8a7354' : '#a08a68', { ry: 0.03 * k }); log(1.4, 0.02, 0.9, 3, 0.1, 0.9, '#8a7354'); plank(4, 2.2); }
    if (kind !== 'chest') for (let k = 0; k < 9; k++) { const a = rng() * TAU, q = rng() * 1.8; b.add(P.coneG(), Math.sin(a) * q, -0.14, Math.cos(a) * q, { rx: Math.PI, sx: 0.3, sy: 0.5, sz: 0.12, color: k % 2 ? '#7a7a34' : '#8f7f3a', jitter: 0.2 }); }   // weed that has begun to grow on it
    return (MODEL[kind] = b.mesh());
  }
  const LOOT = ['goblet', 'compass'], NAMES = { goblet: ['Silver goblet', 0.4, 0.18], compass: ['Brass compass', 0.5, 0.12] };
  const foundMap = () => (state.g.found && typeof state.g.found === 'object' ? state.g.found : (state.g.found = {})), key = (id) => 'osd:' + id;
  let chestNear = null;
  function openChest(c) {
    const loot = LOOT[Math.floor(c.r * 1.99)], [name, weight, length] = NAMES[loot], coins = 25 + Math.round(c.r * 9) * 5, f = foundMap();
    if ((state.bagFull && state.bagFull()) || !state.addLoot || !state.addLoot({ speciesId: 'loot-' + loot, name, length, weight, loot })) { say && say('Your bag is full', `Sell or drop something to make room for the ${name.toLowerCase()}.`, true); return; }
    state.addMoney(coins); say && say(`The chest held ${coins} coins and a ${name.toLowerCase()}`, 'The coins are in your purse; the rest is in your bag.');
    for (const k of Object.keys(f)) if (k.startsWith('osd:') && f[k] < day() - 3) delete f[k];   // (a tangle lasts a day and a half: old ones need no remembering)
    f[key(c.id)] = day(); state.emit && state.emit('change'); state.save && state.save(); chestNear = null;
  }
  const PROMPT = 'E open the chest';
  if (player) for (const [k, mine] of [['onInteract', () => { if (!chestNear || player.prompt !== PROMPT) return false; openChest(chestNear); return true; }], ['onNear', () => { if (chestNear && isPlainPrompt(player.prompt, PROMPT)) player.prompt = PROMPT; }]]) {   // in front of what already answers, as encounters.js does
    const prev = Object.getOwnPropertyDescriptor(player, k); let other = prev && !prev.get ? prev.value : null; const inner = () => (prev && prev.get ? prev.get() : other);
    const fn = k === 'onInteract' ? (t) => mine() || (inner() ? inner()(t) : false) : () => { const f = inner(); if (f) f(); mine(); };
    Object.defineProperty(player, k, { configurable: true, get: () => fn, set: (f) => { if (prev && prev.set) prev.set(f); else other = f; } });
  }

  // ---- the lamp boats: two hulls made once and shared; each lies to her net with a line of floats streaming from her bow
  const HULLS = [['#3f5a6e', 3], ['#7a4a32', 5]]; let kits = null, making = null; const fleet = []; let lamps = null;
  function* makeKit(i) {   // a part a frame
    const T = yield* traderSteps('#e9dfc6', HULLS[i][0], HULLS[i][1]); yield; dismastTrader(T); yield; const Tf = yield* traderSteps('#e9dfc6', HULLS[i][0], HULLS[i][1], 1); dismastTrader(Tf); yield;   // (and as she is drawn beyond 110 m)
    const b = new P.Batch(), rng = (() => { let n = i * 50; return () => R.hash(++n, 13); })();
    // on her deck: fish baskets, a heap of net, a lamp on a boom over the side; ahead of her the corks of the net in a long curve
    for (const [x, z] of [[-1.35, -0.2], [1.3, -0.7], [1.0, 2.3], [-0.95, -4.1]]) { b.add(P.cylG(), x, 1.2, z, { sx: 0.6, sy: 0.42, sz: 0.6, color: '#b08a52', jitter: 0.12 }); b.add(P.sphG(), x, 1.4, z, { sx: 0.5, sy: 0.22, sz: 0.5, color: '#b9c6cc', jitter: 0.12 }); }
    for (let k = 0; k < 5; k++) b.add(P.sphG(), (rng() - 0.5) * 1, 1.5, 3 + (rng() - 0.5) * 1.2, { sx: 0.9, sy: 0.36, sz: 0.8, color: k % 2 ? '#4f7f7a' : '#5f8a6e', jitter: 0.15 });
    for (const [z, x1] of [[1.7, 2.9], [-2.9, -2.9]]) { const dx = x1;   // (from the masts)
      b.add(P.boxG(), dx / 2, 2.45, z, { rz: Math.atan2(0.7, dx) * 1, sx: Math.abs(dx) * 1.05, sy: 0.08, sz: 0.08, color: '#8a6238' }); b.add(P.cylG(), dx, 2.55, z, { sx: 0.24, sy: 0.32, sz: 0.24, color: '#3a3f42' }); b.add(P.coneG(), dx, 2.8, z, { sx: 0.34, sy: 0.18, sz: 0.34, color: '#3a3f42' }); }
    const deck = b.mesh(); yield;
    const c = new P.Batch(); for (let k = 0; k < 30; k++) { const s = 7.5 + k * 1.7, x = 5.5 * Math.sin(k * 0.1 + i) - 5.5 * Math.sin(i); c.add(P.sphG(), x, 0.05, s, { sx: 0.32, sy: 0.24, sz: 0.32, color: k % 6 ? '#d8a45a' : '#c8492f', jitter: 0.05 }); if (k === 29) { c.add(P.cylG(), x, 0.7, s + 1.4, { rz: 0.1, sx: 0.07, sy: 2.2, sz: 0.07, color: '#8a6238' }); c.add(P.boxG(), x - 0.05, 1.6, s + 1.75, { sx: 0.03, sy: 0.4, sz: 0.62, color: '#c8492f' }); c.add(P.sphG(), x, 0.06, s + 1.4, { sx: 0.6, sy: 0.4, sz: 0.6, color: '#d8a45a' }); } }
    return { hull: T.hull, far: Tf.hull.geometry, near: T.hull.geometry, deck, corks: c.mesh() };
  }
  const LAMPS_A = [[2.9, 2.4, 1.7], [-2.9, 2.4, -2.9], [0, 9.9, 1.7]], NL = LAMPS_A.length;   // two over the side, one at the masthead (her frame)
  const GLOW = [[7.5, '#ffb454'], [7.5, '#ffb454'], [4.2, '#fff0c8']];
  function lampBoats(G, t, dt) {
    let n = 0;
    for (let i = 0; i < R.GROUNDS.length; i++) { const g = R.GROUNDS[i], d = hyp(g.x - F.x, g.z - F.z); if (d > 2300 || !R.groundOn(i, G)) continue; for (let k = 0; k < g.n && n < 5; k++) { let B = fleet[n];
      if (!B) { if (!kits) kits = []; const j = n % 2; if (!kits[j]) { const a = performance.now(), it = making || (making = makeKit(j)); let q; do q = it.next(); while (!q.done && performance.now() - a < 0.8); if (q.done) { kits[j] = q.value; making = null; } stats.builtMs = Math.max(stats.builtMs, performance.now() - a); break; }   // a part a frame, and only the first time
        const K = kits[j], r = new THREE.Group(), cp = (m) => { const q = new THREE.Mesh(m.geometry, m.material); q.receiveShadow = true; if (m.customDepthMaterial) q.customDepthMaterial = m.customDepthMaterial; return q; }; r.rotation.order = 'YXZ'; const hull = cp(K.hull), deck = cp(K.deck), corks = cp(K.corks), net2 = new THREE.Group(); net2.add(corks); r.add(hull, deck); root.add(r, net2); r.name = 'opensea-lampboat'; B = fleet[n] = { r, hull, K, net: net2, deck, corks, y: 0, p: 0, l: 0 }; }
      const at = R.lampBoat(i, k, G), x = at.x, z = at.z, h = at.h, bd = hyp(x - F.x, z - F.z), s = Math.sin(h), c = Math.cos(h); B.x = x; B.z = z; B.h = h; B.on = true; B.d = bd; B.r.visible = bd < 1900; B.deck.visible = bd < 420; { const q = bd < 110 ? B.K.near : B.K.far; if (B.hull.geometry !== q) B.hull.geometry = q; if (ocean && ocean.hulls && ocean.hulls.add) { if (!B.sea) { B.sea = ocean.hulls.add({ object: B.r, profile: traderProfile() }); B.sea.solid = false; } B.sea.on = bd < 110; } }   // (near by the sea parts round her; she is solid through boatGround)
      B.net.visible = bd < 420;
      if (bd < 700) { const a = surf(x + s * 4, z + c * 4, t), b = surf(x - s * 4, z - c * 4, t), e = surf(x + c * 1.6, z - s * 1.6, t), f = surf(x - c * 1.6, z + s * 1.6, t); B.y = (a + b) / 2; B.p = -Math.atan((a - b) / 8) * 0.8; B.l = Math.atan((e - f) / 3.2) * 0.7; } else { B.y = 0; B.p = 0; B.l = 0.02 * Math.sin(t * 0.8 + k); }
      B.r.position.set(x, B.y, z); B.r.rotation.set(B.p, h, B.l); if (B.net.visible) { const a = surf(x + s * 10, z + c * 10, t), b = surf(x + s * 50, z + c * 50, t); B.net.position.set(x, a + 0.02, z); B.net.rotation.set(-Math.atan((b - a) / 40) * 0.8, h, 0, 'YXZ'); }
      n++; } if (n >= 5 || making) break; }
    for (let k = n; k < fleet.length; k++) { fleet[k].on = false; if (fleet[k].sea) fleet[k].sea.on = false; fleet[k].r.visible = fleet[k].net.visible = false; }
    stats.boats = n;
    if (n && SHARED.night.value > 0.03 && !lamps) { const L = []; for (let i = 0; i < 5 * NL; i++) L.push({ x: 0, y: -99, z: 0, size: GLOW[i % NL][0], color: GLOW[i % NL][1] }); lamps = lampPoints(L); root.add(lamps); }
    if (lamps) { lamps.userData.tick(t); if (!n) lamps.visible = false; if (lamps.visible) { const p = lamps.geometry.attributes.position; for (let i = 0; i < 5; i++) for (let j = 0; j < NL; j++) { const B = fleet[i]; if (!B || !B.on) { p.setXYZ(i * NL + j, 0, -99, 0); continue; } const [u, y, v] = LAMPS_A[j], s = Math.sin(B.h), c = Math.cos(B.h); p.setXYZ(i * NL + j, B.x + u * c + v * s - B.l * y * c, B.y + y + B.l * u, B.z - u * s + v * c + B.l * y * s); } p.needsUpdate = true; } }
  }
  // solid for the player's boat (index.html boatWorld)
  function boatGround(x, z) { for (const B of fleet) if (B.on && B.d < 200) { const dx = x - B.x, dz = z - B.z, s = Math.sin(B.h), c = Math.cos(B.h), u = dx * c - dz * s, v = dx * s + dz * c; if (Math.abs(v) < 6.6 && Math.abs(u) < 2.5 * Math.sqrt(Math.max(0, 1 - (v / 6.9) ** 2)) + 0.3) return 1.2; } return null; }

  // ---- the night of lamps: clay bowls with a flame in each, coming down the stream from the temple
  let bowls = null, flames = null; const LQ = { x: 0, z: 0, k: 0 };
  function lampStream(G, t) {
    const T = R.PLACE['os-temple'], on = R.lampNight(G) && hyp(T.x - F.x, T.z - F.z) < 2400; stats.lamps = on ? R.LAMPS.n : 0;
    if (!on) { if (bowls) bowls.visible = flames.visible = false; return; }
    if (!bowls) { const b = new P.Batch(); b.add(P.sphG(), 0, 0.02, 0, { sx: 0.5, sy: 0.26, sz: 0.5, color: '#b0603a' }); b.add(P.cylG(), 0, 0.12, 0, { sx: 0.4, sy: 0.05, sz: 0.4, color: '#5a2c1c' }); b.add(P.coneG(), 0, 0.27, 0, { sx: 0.1, sy: 0.28, sz: 0.1, color: '#ffd27a', jitter: 0 }); const m = b.mesh(); bowls = new THREE.InstancedMesh(m.geometry, makeToonMaterial({ vertexColors: true, key: 'os-bowl' }), R.LAMPS.n); bowls.frustumCulled = false; bowls.name = 'opensea-bowls'; flames = lampPoints(Array.from({ length: R.LAMPS.n }, () => ({ x: 0, y: 0, z: 0, size: 3.6, color: '#ff9c40' }))); root.add(bowls, flames); }
    flames.userData.tick(t); const p = flames.geometry.attributes.position; let near = false;
    for (let k = 0; k < R.LAMPS.n; k++) { R.lampAt(k, G, LQ); const d = hyp(LQ.x - F.x, LQ.z - F.z), y = d < 260 ? surf(LQ.x, LQ.z, t) : 0.1; p.setXYZ(k, LQ.x, LQ.k > 0.1 ? y + 0.34 : -99, LQ.z); if (d < 120) near = true; _m.makeRotationY(k); _m.setPosition(LQ.x, LQ.k > 0.1 ? y : -99, LQ.z); bowls.setMatrixAt(k, _m); }
    p.needsUpdate = true; bowls.visible = near; if (near) bowls.instanceMatrix.needsUpdate = true;
  }

  // ---- the pale ship: seen across the water late on some nights; come close and there is only the sea
  let ghost = null, gone = -1, fade = 0; const GQ = {};
  function paleShip(G, t, dt) {
    const g = R.ghostNight(G, GQ), d = g ? hyp(g.x - F.x, g.z - F.z) : 1e9; if (g && d < R.GHOST.near) gone = g.night;
    const want = g && d < 1500 && gone !== g.night ? g.k * clamp((1500 - d) / 350, 0, 1) * clamp((d - R.GHOST.near) / 160, 0, 1) : 0; fade += clamp(want - fade, -dt / 3, dt / 5); stats.ghost = fade;
    if (fade < 0.01) { if (ghost) ghost.visible = false; return; }
    if (!ghost) {
      const a = performance.now(), T = buildFarTrader(GHOST_RIG, { hull: '#cfe6e4', stripe: '#eefaf6', bottom: '#9fc4c4', canvas: '#f2fffb' }, 77), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 }, uT: { value: 0 } },
        vertexShader: 'attribute vec3 color; varying vec3 vC; varying float vY; varying vec3 vP; void main() { vC = color; vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: 'uniform float uK, uT; varying vec3 vC; varying float vY; varying vec3 vP; void main() { float mist = 0.72 + 0.28 * sin(vP.y * 0.9 + vP.z * 0.5 + uT * 0.5) * sin(vP.z * 0.8 - uT * 0.3), foot = smoothstep(-0.2, 2.6, vY); gl_FragColor = vec4(vec3(0.42, 0.66, 0.62) * (0.35 + 0.65 * vC.g) * mist * foot * uK * 0.34, 1.0); }' });
      ghost = new THREE.Group(); ghost.rotation.order = 'YXZ'; T.root.traverse((o) => { if (o.isMesh && o !== T.lamps && o.geometry.attributes.color) { const q = new THREE.Mesh(o.geometry, m); q.scale.copy(o.scale); q.position.copy(o.position); q.renderOrder = 6; ghost.add(q); } }); ghost.scale.setScalar(1.25); ghost.name = 'opensea-pale-ship'; ghost.userData.m = m; root.add(ghost); stats.builtMs = Math.max(stats.builtMs, performance.now() - a);
    }
    ghost.visible = true; ghost.userData.m.uniforms.uK.value = fade; ghost.userData.m.uniforms.uT.value = t; ghost.position.set(g ? g.x : ghost.position.x, 0.1 + 0.12 * Math.sin(t * 0.5), g ? g.z : ghost.position.z); if (g) ghost.rotation.set(0.01 * Math.sin(t * 0.6), g.h, 0.05 + 0.025 * Math.sin(t * 0.43));
  }
  let GHOST_RIG = null; import('./ship.js').then((S) => { GHOST_RIG = S.RIG[3] || S.RIG[2]; }).catch(() => {});

  // ---- looking about: one list a quarter second
  function look(G) {
    turn = (turn + 1) & 3;
    if (turn === 0) { const old = boils; boils = []; R.herringAt(F.x, F.z, 1500, G, depth, (x, z, id) => { if (boils.length < 5) { const o = old.find((q) => q.id === id) || { id, a: 0 }; o.x = x; o.z = z; o.d = hyp(x - F.x, z - F.z); boils.push(o); } }); boils.sort((a, b) => a.d - b.d); stats.boils = boils.length; }
    else if (turn === 1) { const old = blows; blows = []; R.blowsAt(F.x, F.z, 1500, G, depth, (x, z, a, n, id) => { if (met.has(id) || blows.length > 1) return; const o = old.find((q) => q.id === id) || { id }; o.x = x; o.z = z; o.a = a; o.n = n; o.d = hyp(x - F.x, z - F.z); blows.push(o); }); stats.blows = blows.length;
      // come near them and they are the whales themselves (encounters.js), not a sign of them
      // (not in the guided first hour; a co-op guest near the host starts none of its own: the host's come to it, and the sign goes when they do)
      const own = !encounters || !encounters.mayStart || encounters.mayStart(), ready = encounters && (own ? !encounters.active.length : encounters.active.includes('pod'));
      for (const b of blows) if (b.d < 340 && ready && player && (player.mode === 'helm' || player.mode === 'crew')) { met.add(b.id); if (met.size > 30) met = new Set([b.id]); blows = blows.filter((q) => q !== b); if (own) encounters.force('pod'); break; } }
    else if (turn === 2) { drift = []; const f = foundMap(); R.driftAt(F.x, F.z, 420, G, depth, (x, z, kind, r, id, k) => { if (drift.length < 6) drift.push({ x, z, kind, r, id, k, taken: kind === 'chest' && !!f[key(id)] }); }); stats.drift = drift.length; for (const [id, m] of shown) if (!drift.some((q) => q.id === id)) { root.remove(m); shown.delete(id); } }
    else { chestNear = null; const p = player && player.position, m = player && player.mode, afloat = m === 'helm' || m === 'crew'; if (p) for (const c of drift) if (c.kind === 'chest' && !c.taken) { const o = afloat && boat ? boat.position : p, slow = !afloat || !boat || Math.abs(boat.speed || 0) < 2.5; if (slow && hyp(c.x - o.x, c.z - o.z) < (afloat ? 9 : 3)) { chestNear = c; break; } } }
  }

  const api = {
    stats, root, boatGround, get boils() { return boils; }, get blows() { return blows; }, get drift() { return drift; }, clock,
    update(dt, t, focus) {
      F.x = focus.x; F.z = focus.z; const G = clock(), sun = 1 - 0.72 * SHARED.night.value;
      if ((wait -= dt) <= 0) { wait = 0.25; look(G); }
      // herring
      { let any = false; for (let i = 0; i < NB; i++) { const b = boils[i], v = b && b.d < 700; if (v && !boilMesh) makeBoils(); if (!boilMesh) continue; const A = boilMesh.material.uniforms.uAt.value[i], T = boilMesh.material.uniforms.uTilt.value[i]; if (!v) { A.w = 0; continue; } any = true; b.a = Math.min(1, b.a + dt / 4); A.set(b.x, surf(b.x, b.z, t), b.z, b.a); T.set((surf(b.x + 5, b.z, t) - surf(b.x - 5, b.z, t)) / 10, (surf(b.x, b.z + 5, t) - surf(b.x, b.z - 5, t)) / 10); }
        if (boilMesh) { boilMesh.visible = any; boilMesh.material.uniforms.uT.value = t; boilMesh.material.uniforms.uSun.value = waterMaterial().uniforms.uCol.value; } }
      // whales
      if (blows.length && !blowMesh) makeBlows();
      if (blowMesh) { const vis = blowMesh.visible = backs.visible = blows.length > 0; if (vis) { blowMesh.material.uniforms.uSun.value = sun; const at = blowAttr[0]; let w = 0; stats.spout = false;
        for (const b of blows) for (let k = 0; k < b.n && w < NW; k++, w++) { const per = 21 + k * 2.3, u = (t + k * 6.1 + R.hash(k, w) * 9) % per, side = (k - (b.n - 1) / 2) * 14, lag = Math.sin(k * 2.2) * 12, s = Math.sin(b.a), c = Math.cos(b.a), _ = u > 0.8 && u < 1.8 && (stats.spout = true), x = b.x + c * side + s * lag, z = b.z - s * side + c * lag, y = surf(x, z, t);
          for (let j = 0; j < 7; j++) at.setXYZW(w * 7 + j, x + s * 3, y + 0.2, z + c * 3, u < 5 ? u : -1);
          const v = clamp((u + 0.6) / 1.2, 0, 1) * clamp((6.5 - u) / 2.5, 0, 1); _e.set(0.13 * (u - 3), b.a, 0); _q.setFromEuler(_e); _p.set(x + s * u * 0.9, y - 1.7 + 1.75 * v, z + c * u * 0.9); _m.compose(_p, _q, _s); backs.setMatrixAt(w, v > 0 ? _m : ZERO); }
        for (; w < NW; w++) { for (let j = 0; j < 7; j++) at.setXYZW(w * 7 + j, 0, -99, 0, -1); backs.setMatrixAt(w, ZERO); } at.needsUpdate = true; backs.instanceMatrix.needsUpdate = true; } }
      // wreckage
      let made = false;
      for (const w of drift) { let m = shown.get(w.id); if (w.taken) { if (m) { root.remove(m); shown.delete(w.id); } continue; } if (!m) { if (made) continue; made = !MODEL[w.kind]; const q = driftModel(w.kind); m = new THREE.Mesh(q.geometry, q.material); m.rotation.order = 'YXZ'; m.rotation.y = w.r * TAU; m.name = 'opensea-drift'; root.add(m); shown.set(w.id, m); }
        const a = surf(w.x + 1.4, w.z, t) - surf(w.x - 1.4, w.z, t), b = surf(w.x, w.z + 1.4, t) - surf(w.x, w.z - 1.4, t); m.position.set(w.x, surf(w.x, w.z, t) - 0.9 * (1 - w.k), w.z); const yw = m.rotation.y += dt * 0.012, s = Math.sin(yw), c = Math.cos(yw), gx = a / 2.8, gz = b / 2.8; m.rotation.x = -Math.atan(gx * s + gz * c); m.rotation.z = Math.atan(gx * c - gz * s); }
      if (chestNear && foundMap()[key(chestNear.id)]) chestNear = null;
      lampBoats(G, t, dt); lampStream(G, t); if (GHOST_RIG) paleShip(G, t, dt);
    },
    dispose() { BALL_SOURCES.delete(source); scene.remove(root); },
  };
  if (state.on) state.on('load', () => { chestNear = null; for (const m of shown.values()) root.remove(m); shown.clear(); drift = []; blows = []; boils = []; met.clear(); gone = -1; });
  return api;
}
