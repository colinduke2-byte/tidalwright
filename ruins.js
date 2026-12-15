// Tidewright: the drowned ruins of the Tavari, a lost coastal people (Phase 4, agent M). Story: story.js, docs/STORY-RUINS.md.
//
//   installRuinsGround(terrainNS) -> how       BEFORE createWorld: raises the drowned hill under the Star Ring through
//                                              terrain.addGroundMod (agent L's seam). Pure function: ruinsGroundMod.
//   createRuins({ scene, world, state, player, camera, menu?, story? }) -> api
//     api.update(dt, t, focus)                 streams the six sites near the focus (built over frames, disposed when far)
//     api.collide(p, r) -> bool                push a sphere out of walls, columns, statues and the burial mound
//     api.solidAt(x, y, z) -> bool             for the camera boom
//     api.boatGround(x, z) -> number|null      the stone posts and stones that stand out of the water: the boat treats them as land
//     api.mapPlaces() -> [{ id, kind, name, x, z }] found sites ('ruin') and rumoured ones ('ruin-rumour', always: true);
//                                              kept in step inside the shared world.mapPlaces list that map.js draws
//     api.sites                                [{ id, name, x, z, found }]; api.story (story.js); api.darkness (0..1, the burial cave)
//     api.onFind(fn), api.onRead(fn)           first find of a site; a fragment read ({ id, first, n, total, reveal, epilogue })
//
// Every site is one merged, vertex-coloured mesh on the shared rock material (poi-props Batch), plus a few fish living in
// the houses (one InstancedMesh). Walls, columns, steps and stones are boxes and cylinders in a small grid (Solids): the
// same list draws them and collides with the diver and the camera. The colossal head and the burial mound are signed
// distance functions (poi-sdf meshSDF), so what you see is what you bump into. Surface hints (the temple column and the
// mooring posts at Seren, the farewell stone at the Last Landing) are kept as a tiny far mesh so they show from the boat.
import * as THREE from 'three';
import { ISLANDS } from './atlas.js';
import { meshSDF, pushOut, noise3, fbm3, sdSphere, sdBox, sdCylY, sdEllipsoid, sdCapsule, smin, ssub, rockMaterial } from './poi-sdf.js';
import * as P from './poi-props.js';
import { makeToonMaterial } from './shared.js';
import { createStory, SITES as SITE_INFO, FRAGMENTS } from './story.js';
import { kbd } from './controls-settings.js';   // hints show the player's chosen key
import { homeLayer } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));
const TAU = Math.PI * 2;
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------------------------------------------------------------
// Loot (bag items; prices in catch.js LOOT_PRICES under 'loot-<id>')
// ---------------------------------------------------------------------------------------------------------------------
export const RUIN_LOOT = {
  'ru-jar':      { name: 'Painted jar', weight: 3.5, length: 0.5 },
  'ru-lamp':     { name: 'Clay oil lamp', weight: 0.4, length: 0.14 },
  'ru-earrings': { name: 'Gold earrings', weight: 0.02, length: 0.04 },
  'ru-hooks':    { name: 'Bronze fishhooks', weight: 0.3, length: 0.08 },
  'ru-mirror':   { name: 'Bronze mirror', weight: 0.9, length: 0.22 },
  'ru-astro':    { name: 'Bronze sighting rod', weight: 1.2, length: 0.6 },
  'ru-armband':  { name: 'Gold armband', weight: 0.15, length: 0.09 },
  'ru-pendant':  { name: 'Gold star pendant', weight: 0.05, length: 0.06 },
};

// ---------------------------------------------------------------------------------------------------------------------
// The drowned hill under the Star Ring (a seabed change: agent L's terrain.addGroundMod seam)
// ---------------------------------------------------------------------------------------------------------------------
export const SEAMOUNT = { x: -1300, z: 3000, top: -16, r0: 30, r1: 240 };
/** fn(x, z, h) -> h: a rounded hill with a flat, slightly uneven top. Never lowers the seabed. */
export function ruinsGroundMod(x, z, h) {
  const S = SEAMOUNT, dx = x - S.x, dz = z - S.z;
  if (dx > S.r1 || dx < -S.r1 || dz > S.r1 || dz < -S.r1) return h;
  const d = Math.sqrt(dx * dx + dz * dz); if (d >= S.r1) return h;
  const a = Math.atan2(dx, dz), k = Math.pow(sstep(S.r1, S.r0, d), 1.6);
  const ridge = 2.2 * Math.max(0, Math.sin(a * 5 + 1.3)) * sstep(S.r0 + 10, S.r1 * 0.7, d) * sstep(S.r1, S.r1 * 0.6, d);
  const top = S.top - 0.6 * sstep(8, S.r0, d) + 0.35 * Math.sin(x * 0.21 + z * 0.13) * Math.cos(z * 0.17 - x * 0.07);
  return Math.max(h, mix(h, top, k) + ridge * k);
}
/** Install the seabed change. Call before createWorld. Returns the hook used, or null (the Star Ring then sits on the open floor). */
export function installRuinsGround(T) {
  if (T && typeof T.addGroundMod === 'function') { const R = SEAMOUNT.r1 + 2; T.addGroundMod(ruinsGroundMod, { box: [SEAMOUNT.x - R, SEAMOUNT.z - R, SEAMOUNT.x + R, SEAMOUNT.z + R] }); return 'addGroundMod'; }
  if (T && typeof T.setSeabedMod === 'function') {
    console.info('Ruins: terrain.addGroundMod is not there yet; using setSeabedMod for the Star Ring hill (it takes that single slot).');
    T.setSeabedMod(ruinsGroundMod); return 'setSeabedMod';
  }
  console.info('Ruins: no terrain ground hook; the Star Ring stands on the open sea floor.');
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Solids: boxes, cylinders, spheres and SDF pieces in a grid; sdf(x, y, z) is the collider for the diver and the camera
// ---------------------------------------------------------------------------------------------------------------------
class Solids {
  constructor() { this.p = []; this.grid = null; this.sdf = (x, y, z) => this.eval(x, y, z); }
  box(x, y, z, hx, hy, hz, ry = 0) {
    const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), ex = c * hx + s * hz, ez = s * hx + c * hz;
    this.p.push({ t: 0, x, y, z, hx, hy, hz, ry, x0: x - ex, x1: x + ex, y0: y - hy, y1: y + hy, z0: z - ez, z1: z + ez });
  }
  cyl(x, z, r, y0, y1) { this.p.push({ t: 1, x, z, r, y0, y1, x0: x - r, x1: x + r, z0: z - r, z1: z + r }); }
  sph(x, y, z, r) { this.p.push({ t: 2, x, y, z, r, x0: x - r, x1: x + r, y0: y - r, y1: y + r, z0: z - r, z1: z + r }); }
  fn(f, x0, x1, y0, y1, z0, z1) { this.p.push({ t: 3, f, x0, x1, y0, y1, z0, z1 }); }
  finish(cell = 3, pad = 1.2) {
    if (!this.p.length) return;
    let X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity, Z0 = Infinity, Z1 = -Infinity;
    for (const q of this.p) { X0 = Math.min(X0, q.x0); X1 = Math.max(X1, q.x1); Y0 = Math.min(Y0, q.y0); Y1 = Math.max(Y1, q.y1); Z0 = Math.min(Z0, q.z0); Z1 = Math.max(Z1, q.z1); }
    X0 -= pad; Z0 -= pad; X1 += pad; Z1 += pad;
    const nx = Math.max(1, Math.ceil((X1 - X0) / cell)), nz = Math.max(1, Math.ceil((Z1 - Z0) / cell)), cells = Array.from({ length: nx * nz }, () => []);
    this.p.forEach((q, i) => {
      const i0 = clamp(Math.floor((q.x0 - pad - X0) / cell), 0, nx - 1), i1 = clamp(Math.floor((q.x1 + pad - X0) / cell), 0, nx - 1);
      const k0 = clamp(Math.floor((q.z0 - pad - Z0) / cell), 0, nz - 1), k1 = clamp(Math.floor((q.z1 + pad - Z0) / cell), 0, nz - 1);
      for (let k = k0; k <= k1; k++) for (let j = i0; j <= i1; j++) cells[j + k * nx].push(i);
    });
    this.grid = { X0, X1, Y0: Y0 - pad, Y1: Y1 + pad, Z0, Z1, nx, nz, cell, cells: cells.map((c) => Int32Array.from(c)) };
  }
  eval(x, y, z) {
    const G = this.grid; if (!G || x < G.X0 || x > G.X1 || z < G.Z0 || z > G.Z1 || y < G.Y0 || y > G.Y1) return 9;
    const ids = G.cells[Math.min(G.nx - 1, Math.floor((x - G.X0) / G.cell)) + Math.min(G.nz - 1, Math.floor((z - G.Z0) / G.cell)) * G.nx];
    let d = 9;
    for (let i = 0; i < ids.length; i++) {
      const q = this.p[ids[i]]; let e;
      if (q.t === 0) e = sdBox(x, y, z, q.x, q.y, q.z, q.hx, q.hy, q.hz, q.ry);
      else if (q.t === 1) e = sdCylY(x, y, z, q.x, q.z, q.r, q.y0, q.y1);
      else if (q.t === 2) e = sdSphere(x, y, z, q.x, q.y, q.z, q.r);
      else { if (x < q.x0 - 1 || x > q.x1 + 1 || y < q.y0 - 1 || y > q.y1 + 1 || z < q.z0 - 1 || z > q.z1 + 1) continue; e = q.f(x, y, z); }
      if (e < d) d = e;
    }
    return d;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Building kit: stone, overgrowth, sand (all into one Batch per site)
// ---------------------------------------------------------------------------------------------------------------------
const TM = {};
const tmpl = (k, f) => TM[k] || (TM[k] = f());
const BOX = () => P.boxG(), CYL = () => P.cylG(), SPH = () => P.sphG(), CONE = () => P.coneG();
const ICO = () => tmpl('ico', () => new THREE.IcosahedronGeometry(0.5, 0));
const CYL6 = () => tmpl('cyl6', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 6));
const CYL16 = () => tmpl('cyl16', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 16));
const RING = () => tmpl('ring', () => new THREE.TorusGeometry(0.5, 0.12, 4, 14));
const STONE = ['#b9ae95', '#aba08a', '#c2b79d', '#a2998a', '#b4a68c'];
const ALGAE = ['#5f7d4a', '#6f8a4c', '#7c7a42', '#4f6e48', '#8a8c50'];
const ENCRUST = ['#c98b8f', '#d49a6a', '#b77aa6', '#cfa071', '#9b8fb8'];
const SPONGE = ['#e08a3c', '#8a5aa8', '#d8c050', '#c4553f', '#5a8fb0'];
const SAND = '#d9c9a0';
/** Batch -> mesh on the rock material, copied into typed arrays a slice at a time (a big town is ~100k vertices).
 *  lightAt(x, y, z) -> 0..1 for cave light (null: open water). Same result as Batch.mesh / meshGen. */
function* batchMesh(b, clock, lightAt = null) {
  const n = b.pos.length / 3, ni = b.idx.length;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), L = new Float32Array(n);
  const idx = n > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  for (let i0 = 0; i0 < n; i0 += 4096) {
    const i1 = Math.min(n, i0 + 4096);
    for (let i = i0 * 3; i < i1 * 3; i++) { pos[i] = b.pos[i]; nor[i] = b.nor[i]; col[i] = b.col[i]; }
    for (let i = i0; i < i1; i++) L[i] = lightAt ? 0.12 + 0.88 * lightAt(pos[i * 3], pos[i * 3 + 1] + 0.3, pos[i * 3 + 2]) : 1;
    if (clock.over()) yield;
  }
  for (let i0 = 0; i0 < ni; i0 += 16384) { const i1 = Math.min(ni, i0 + 16384); for (let i = i0; i < i1; i++) idx[i] = b.idx[i]; if (clock.over()) yield; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aLight', new THREE.BufferAttribute(L, 1));
  g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  if (clock.over()) yield;
  const m = new THREE.Mesh(g, rockMaterial()); m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = true;
  return m;
}

function kit(b, sol, rng, G) {
  const K = {
    b, sol, rng, G,
    stoneCol: () => STONE[Math.floor(rng() * STONE.length)],
    /** A solid stone block (drawn and collided). */
    block(x, y, z, hx, hy, hz, ry = 0, color = null, solid = true) {
      b.add(BOX(), x, y, z, { ry, sx: hx * 2, sy: hy * 2, sz: hz * 2, color: color || K.stoneCol(), jitter: 0.09 });
      if (solid) sol.box(x, y, z, hx, hy, hz, ry);
    },
    /** A ruined wall from a to b: blocks of about 1.2 m with ragged tops, set 0.8 m into the ground. gaps: [[u0, u1, lintel]] in metres along it. */
    wall(ax, az, bx, bz, floor, hMin, hMax, t = 0.55, gaps = [], grow = 1) {
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, ry = Math.atan2(-dz, dx);
      const n = Math.max(1, Math.round(L / 1.2)), seg = L / n;
      let h = mix(hMin, hMax, rng());
      const tops = [];
      for (let k = 0; k < n; k++) {
        const u0 = k * seg, u1 = u0 + seg, uc = (u0 + u1) / 2;
        h = clamp(h + (rng() - 0.5) * 1.1, hMin, hMax); tops.push(h);
        if (gaps.some(([g0, g1]) => uc > g0 && uc < g1)) continue;
        const x = ax + ux * uc, z = az + uz * uc, yb = Math.min(floor, G(x, z)) - 0.8, top = floor + h;
        K.block(x, (yb + top) / 2, z, seg / 2 - 0.02, (top - yb) / 2, t / 2, ry);
        if (grow) K.growTop(x, top, z, seg, t, ry, grow);
        if (rng() < 0.18 * grow) K.encrust(x + uz * t * 0.52 * (rng() < 0.5 ? 1 : -1), floor + h * rng() * 0.8, z - ux * t * 0.52, ry);
      }
      for (const [g0, g1, lintel] of gaps) {
        if (!lintel) continue;
        const x = ax + ux * (g0 + g1) / 2, z = az + uz * (g0 + g1) / 2;
        K.block(x, floor + 2.35, z, (g1 - g0) / 2 + 0.35, 0.22, t / 2 + 0.04, ry);
      }
      return tops;
    },
    /** Algae, coral, sponges and sea fans on the top of a block. */
    growTop(x, y, z, len, t, ry, k = 1) {
      const r = rng();
      if (r < 0.55 * k) b.add(ICO(), x + (rng() - 0.5) * len * 0.4, y + 0.04, z + (rng() - 0.5) * 0.2, { ry: ry + rng(), sx: len * (0.4 + rng() * 0.4), sy: 0.14 + rng() * 0.12, sz: t * (0.7 + rng() * 0.5), color: ALGAE[Math.floor(rng() * ALGAE.length)], jitter: 0.2 });
      const q = rng();
      if (q < 0.06 * k) P.coral(b, x, y - 0.12, z, 0.45 + rng() * 0.3, rng);
      else if (q < 0.15 * k) K.sponge(x + (rng() - 0.5) * len * 0.3, y, z, 0.6 + rng() * 0.6);
      else if (q < 0.2 * k) K.fan(x, y, z, ry + Math.PI / 2 + (rng() - 0.5), 0.6 + rng() * 0.5);
      else if (q < 0.3 * k) K.weed(x + (rng() - 0.5) * len * 0.3, y, z, 0.6 + rng() * 0.9);
    },
    sponge(x, y, z, s) {
      const c = SPONGE[Math.floor(rng() * SPONGE.length)], n = 2 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        const a = rng() * TAU, r = rng() * 0.18 * s, h = (0.3 + rng() * 0.5) * s, xx = x + Math.cos(a) * r, zz = z + Math.sin(a) * r;
        b.add(CYL6(), xx, y + h / 2, zz, { rx: (rng() - 0.5) * 0.3, rz: (rng() - 0.5) * 0.3, sx: 0.14 * s, sy: h, sz: 0.14 * s, color: c, jitter: 0.12 });
        b.add(CYL6(), xx, y + h + 0.005, zz, { sx: 0.1 * s, sy: 0.02, sz: 0.1 * s, color: '#2a2220', jitter: 0 });
      }
    },
    fan(x, y, z, ry, s) {
      b.add(ICO(), x, y + 0.45 * s, z, { ry, sx: 0.9 * s, sy: 0.85 * s, sz: 0.06, color: rng() < 0.5 ? '#9b5aa0' : '#d77a4a', jitter: 0.18 });
    },
    weed(x, y, z, s) {
      const n = 2 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) b.add(CONE(), x + (rng() - 0.5) * 0.25, y + 0.45 * s, z + (rng() - 0.5) * 0.25, { rx: (rng() - 0.5) * 0.4, rz: (rng() - 0.5) * 0.4, sx: 0.09, sy: 0.9 * s, sz: 0.09, color: rng() < 0.5 ? '#5d6e33' : '#7b6a34', jitter: 0.15 });
    },
    encrust(x, y, z, ry) {
      b.add(ICO(), x, y, z, { ry, sx: 0.5 + rng() * 0.5, sy: 0.3 + rng() * 0.3, sz: 0.1, color: ENCRUST[Math.floor(rng() * ENCRUST.length)], jitter: 0.15 });
    },
    /** A drift of sand: a low mound half burying what it leans on. */
    sand(x, z, r, ry = 0, h = 0.35) {
      b.add(SPH(), x, G(x, z) - r * h * 0.25, z, { ry, sx: r * 2, sy: r * h * 1.4, sz: r * 1.3, color: SAND, jitter: 0.05 });
    },
    /** A standing or fallen column; solid. */
    column(x, y, z, r, h, ry = 0, opts = {}) {
      P.column(b, x, y, z, ry, r, h, { color: '#b7ab92', ...opts });
      if (opts.fallen) sol.box(x + Math.sin(ry) * h / 2, y + r * 0.92, z + Math.cos(ry) * h / 2, r, r, h / 2, ry);
      else sol.cyl(x, z, r * 1.05, y - 1, y + h);
    },
    /** A stone tablet set in the ground or on a ledge (the look of a fragment). */
    tablet(x, y, z, ry, w = 0.7, h = 0.5, tilt = -0.25) {
      b.add(BOX(), x, y + h * 0.45, z, { ry, rx: tilt, sx: w, sy: h, sz: 0.12, color: '#a59c86', jitter: 0.05 });
      for (let k = 0; k < 3; k++) b.add(BOX(), x + Math.sin(ry) * 0.065, y + h * (0.25 + k * 0.2), z + Math.cos(ry) * 0.065, { ry, rx: tilt, sx: w * 0.7, sy: 0.025, sz: 0.02, color: '#5f574a', jitter: 0 });
    },
  };
  return K;
}

// ---- fish that live in the houses: one small InstancedMesh per site, moved on the CPU while you are near
let FISH_GEO = null, FISH_MAT = null;
function fishGeometry() {
  if (FISH_GEO) return FISH_GEO;
  const b = new P.Batch();
  b.add(SPH(), 0, 0, 0, { sx: 0.12, sy: 0.17, sz: 0.36, color: '#ffffff', jitter: 0 });
  b.add(CONE(), 0, 0, -0.22, { rx: -Math.PI / 2, sx: 0.02, sy: 0.14, sz: 0.2, color: '#ffffff', jitter: 0 });
  b.add(CONE(), 0, 0.1, 0.02, { sx: 0.02, sy: 0.12, sz: 0.14, color: '#ffffff', jitter: 0 });
  const m = b.mesh(); FISH_GEO = m.geometry;
  return FISH_GEO;
}
const FISH_COLS = [['#f2c94c', '#3d7fbf'], ['#7fd0e8', '#2f5f9a'], ['#f08a5d', '#ffd27a'], ['#c9d6df', '#8aa1b1'], ['#9b6ad0', '#f0c040']];
function fishSwarm(homes, n, rng, palette = FISH_COLS[Math.floor(rng() * FISH_COLS.length)]) {
  if (!FISH_MAT) FISH_MAT = makeToonMaterial({});
  const im = new THREE.InstancedMesh(fishGeometry(), FISH_MAT, n); im.name = 'ruins-fish'; im.frustumCulled = false;
  const fish = [], col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const h = homes[i % homes.length];
    fish.push({ hx: h.x, hy: h.y, hz: h.z, r: (h.r || 1.6) * (0.4 + rng() * 0.6), ph: rng() * TAU, w: (0.35 + rng() * 0.5) * (rng() < 0.5 ? 1 : -1), s: 0.55 + rng() * 0.7, ox: 0, oy: 0, oz: 0, yb: (rng() - 0.5) * 0.8 });
    im.setColorAt(i, col.set(palette[i % 2 === 0 || rng() < 0.3 ? 0 : 1]));
  }
  im.instanceColor.needsUpdate = true;
  const q = new THREE.Quaternion(), m = new THREE.Matrix4(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  im.userData.fishTick = (dt, t, pp) => {
    for (let i = 0; i < n; i++) {
      const f = fish[i]; f.ph += f.w * dt;
      let x = f.hx + Math.cos(f.ph) * f.r + f.ox, y = f.hy + f.yb + Math.sin(f.ph * 2.3) * 0.25 + f.oy, z = f.hz + Math.sin(f.ph) * f.r * 0.7 + f.oz;
      if (pp) {   // dart away from the diver, drift back home
        const dx = x - pp.x, dy = y - pp.y, dz = z - pp.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 9) { const k = (3 - Math.sqrt(d2)) * 2.5 * dt / Math.max(0.3, Math.sqrt(d2)); f.ox += dx * k; f.oy += dy * k * 0.5; f.oz += dz * k; }
      }
      const back = Math.min(1, dt * 0.4); f.ox -= f.ox * back; f.oy -= f.oy * back; f.oz -= f.oz * back;
      const yaw = Math.atan2(-Math.sin(f.ph) * f.r * Math.sign(f.w), Math.cos(f.ph) * f.r * 0.7 * Math.sign(f.w));
      q.setFromAxisAngle(up, yaw); sc.set(f.s, f.s, f.s); m.compose(v.set(x, y, z), q, sc); im.setMatrixAt(i, m);
    }
    im.instanceMatrix.needsUpdate = true;
  };
  im.userData.fishTick(0, 0, null);
  return im;
}

// ---------------------------------------------------------------------------------------------------------------------
// The sites. Each def: { id, x, z, R, findR, build*(ctx) -> { group, solids, pickups, posts, fish, lightAt, tris } }
// Pickups: { id, x, y, z, kind: 'frag' | 'loot', frag | loot, label, reach?, draw?(batch) (loot only: removed when taken) }
// ---------------------------------------------------------------------------------------------------------------------

// ---- Seren, the sunken town (west side of Palm Ring's lagoon). Local frame: world axes, offsets from the atoll centre.
function seren(G) {
  const A = ISL.atoll, ox = A.x, oz = A.z, at = (u, v) => ({ x: ox + u, z: oz + v });
  const ST = { v: 40, u0: -252, u1: -207 };                       // the steps from the islet down into the lagoon
  const MOLE = { u0: -92, u1: -32, v: 32, top: -1.4, half: 1.3 };  // harbour mole, top just under the water
  const LH = { u: -27, v: 32, r: 3.4 };                           // lighthouse base at the mole's end
  const TEMPLE = { u: -104, v: 14 };
  const posts = [];
  for (let u = MOLE.u0 + 5; u <= MOLE.u1 - 2; u += 7.5) { const p = at(u, MOLE.v + MOLE.half + 0.1); posts.push({ x: p.x, z: p.z, r: 0.34, top: 0.75 }); }
  const colTop = 0.55, col = at(TEMPLE.u + 4.2, TEMPLE.v - 2.2);
  const c = at(-130, 36);
  const def = { id: 'seren', x: c.x, z: c.z, R: 140, findR: 75, posts: [...posts, { x: col.x, z: col.z, r: 0.5, top: colTop }] };
  // tiny far mesh: what breaks the surface (the posts, the broken column top, the top of the steps)
  def.beacon = () => {
    const b = new P.Batch();
    for (const p of posts) b.add(CYL6(), p.x, (p.top - 1.6) / 2, p.z, { sx: p.r * 2, sy: p.top + 1.6, sz: p.r * 2, color: '#a59a83' });
    b.add(CYL6(), col.x, colTop - 1.2, col.z, { sx: 0.95, sy: 2.4, sz: 0.95, color: '#b7ab92' });
    for (let k = 0; k < 4; k++) { const p = at(ST.u0 + 1.5 * k + 0.75, ST.v), y = 0.45 - k * 0.45; b.add(BOX(), p.x, y - 0.4, p.z, { sx: 1.45, sy: 0.8, sz: 4, color: '#b4a68c' }); }
    return b.mesh();
  };
  def.build = function* (ctx) {
    const rng = mulberry(7001), b = new P.Batch(), sol = new Solids(), K = kit(b, sol, rng, G), pickups = [], homes = [];
    // the steps: from the islet down into the lagoon, each a solid block
    {
      const n = Math.round((ST.u1 - ST.u0) / 1.5), yTop = 0.45, yBot = Math.min(G(ox + ST.u1, oz + ST.v), -4.6);
      for (let k = 0; k < n; k++) {
        const u = ST.u0 + (k + 0.5) * 1.5, p = at(u, ST.v), y = mix(yTop, yBot, k / (n - 1)), yb = Math.min(G(p.x, p.z), y) - 1.2;
        K.block(p.x, (y + yb) / 2, p.z, 0.74, (y - yb) / 2, 2.0, 0, k % 3 ? '#b4a68c' : '#a99c84');
        for (const sd of [-1, 1]) { const q = at(u, ST.v + sd * 2.35); K.block(q.x, (y + 0.5 + yb) / 2, q.z, 0.75, (y + 0.5 - yb) / 2, 0.3, 0); if (y < -1 && rng() < 0.3) K.growTop(q.x, y + 0.5, q.z, 1.5, 0.6, 0); }
        if (y < -1.5 && rng() < 0.25) K.sand(p.x + (rng() - 0.5), p.z + 1.4, 0.8);
        if (ctx.clock.over()) yield;
      }
    }
    // main street and the cross lane: paving that follows the floor, broken and half lost under sand
    const pave = function* (u0, u1, v0, v1) {
      for (let u = u0; u < u1; u += 1.3) {
        for (let v = v0; v < v1; v += 1.3) {
          if (rng() < 0.16) continue;
          const p = at(u + 0.65 + (rng() - 0.5) * 0.1, v + 0.65), g = G(p.x, p.z);
          b.add(BOX(), p.x, g + 0.02, p.z, { ry: (rng() - 0.5) * 0.12, rx: (rng() - 0.5) * 0.06, sx: 1.22, sy: 0.22, sz: 1.22, color: rng() < 0.3 ? '#a3987f' : '#b3a78d', jitter: 0.08 });
        }
        if (ctx.clock.over()) yield;
      }
    };
    yield* pave(-206, -118, ST.v - 2.6, ST.v + 2.6); yield* pave(-167, -161, 0, ST.v - 2.6); yield* pave(-167, -161, ST.v + 2.6, 76);
    // houses along the street: [u centre, side (-1 north row, +1 south row), width, depth, special]
    const HOUSES = [[-198, -1, 6, 5], [-190, -1, 6.5, 5.5, 'toy'], [-181, -1, 6, 5], [-172, -1, 6.5, 5.5], [-155, -1, 8.5, 6.5, 'mosaic'], [-143, -1, 6, 5], [-133, -1, 6.5, 5.5, 'lamp'],
      [-199, 1, 6.5, 5.5], [-190, 1, 6, 5], [-180, 1, 7, 5.5, 'jar'], [-171, 1, 6, 5], [-155, 1, 6.5, 5.5], [-145, 1, 6, 5, 'roof'], [-135, 1, 7, 6]];
    // a back row on the slope behind the north houses
    for (const u of [-192, -178, -150, -138]) HOUSES.push([u, -2, 6, 5]);
    for (const [hu, side, w, d, sp] of HOUSES) {
      const vEdge = side === -2 ? ST.v - 3 - 5.5 - 2.5 : side < 0 ? ST.v - 3 : ST.v + 3;
      const sgn = side < 0 ? -1 : 1, vc = vEdge + sgn * d / 2, c0 = at(hu, vc), floor = G(c0.x, c0.z) + 0.05;
      const u0 = hu - w / 2, u1 = hu + w / 2, vf = vEdge, vb = vEdge + sgn * d;
      const d0 = w / 2 - 0.75 + (rng() - 0.5) * 1.2, doorGap = [d0, d0 + 1.5, rng() < 0.55];
      const roof = sp === 'roof' || rng() < 0.22, hMax = roof ? 2.9 + rng() * 0.4 : 1.6 + rng() * 1.6, lo = roof ? 2.6 : 0;
      const A0 = at(u0, vf), A1 = at(u1, vf), B0 = at(u0, vb), B1 = at(u1, vb);
      K.wall(A0.x, A0.z, A1.x, A1.z, floor, doorGap[2] ? 2.55 : Math.max(lo, 0.9), Math.max(2.8, hMax), 0.55, [doorGap]);
      K.wall(B0.x, B0.z, B1.x, B1.z, floor, Math.max(lo, 0.5), hMax, 0.55, rng() < 0.4 ? [[w / 2 - 0.5, w / 2 + 0.5, false]] : []);
      K.wall(A0.x, A0.z, B0.x, B0.z, floor, Math.max(lo, 0.6), hMax, 0.55, rng() < 0.5 ? [[d / 2 - 0.45, d / 2 + 0.45, false]] : []);
      K.wall(A1.x, A1.z, B1.x, B1.z, floor, Math.max(lo, 0.6), hMax, 0.55);
      if (ctx.clock.over()) yield;
      // inside: a hearth ring, a quern, a fallen roof beam or two, sand in a corner, pots
      const inside = (fu, fv) => at(u0 + 0.6 + fu * (w - 1.2), vf + sgn * (0.6 + fv * (d - 1.2)));
      const hearth = inside(0.5, 0.55);
      for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; b.add(ICO(), hearth.x + Math.cos(a) * 0.45, floor + 0.08, hearth.z + Math.sin(a) * 0.45, { sx: 0.24, sy: 0.16, sz: 0.2, color: '#8d8574' }); }
      const qn = inside(0.15, 0.85); b.add(CYL(), qn.x, floor + 0.12, qn.z, { sx: 0.6, sy: 0.24, sz: 0.6, color: '#8f8778' }); b.add(CYL(), qn.x, floor + 0.3, qn.z, { sx: 0.5, sy: 0.12, sz: 0.5, color: '#9e9686' });
      if (rng() < 0.6) { const bm = inside(0.3 + rng() * 0.4, 0.3 + rng() * 0.3); b.add(BOX(), bm.x, floor + 0.35, bm.z, { ry: rng() * TAU, rz: 0.25, sx: w * 0.6, sy: 0.3, sz: 0.35, color: '#9d9381' }); }
      const sd = inside(rng() < 0.5 ? 0.1 : 0.9, rng()); K.sand(sd.x, sd.z, 1.1 + rng() * 0.6, rng() * TAU);
      if (rng() < 0.7) { const pp = inside(0.75 + rng() * 0.2, 0.2 + rng() * 0.6); P.amphora(b, pp.x, floor, pp.z, rng() * TAU, rng() < 0.6, 0.6 + rng() * 0.3, rng() < 0.5 ? '#a8583a' : '#9a6a4a'); }
      if (roof) {   // a roof slab still spanning the room: swim under it
        const r0 = at(hu, vf + sgn * d * 0.55);
        K.block(r0.x, floor + 2.55, r0.z, w / 2 + 0.15, 0.18, d * 0.22, 0, '#a89e88');
        K.growTop(r0.x, floor + 2.73, r0.z, w * 0.6, d * 0.4, 0, 1.5);
      }
      homes.push({ x: c0.x, y: floor + 1.1, z: c0.z, r: Math.min(w, d) * 0.32 });
      if (sp === 'mosaic') {   // fragment 2: the fleet mosaic on the floor
        const m0 = inside(0.5, 0.45);
        for (let i = 0; i < 12; i++) for (let j = 0; j < 7; j++) {
          const sea = j > 3, star = !sea && (i * 13 + j * 5) % 11 === 0, fish = sea && (i * 7 + j * 3) % 5 === 0, boat = j === 3 && i > 3 && i < 9;
          const colr = boat ? '#a8653a' : star ? '#efe3b0' : fish ? '#d6b84e' : sea ? (j % 2 ? '#4e7c8a' : '#5f8f99') : '#34445e';
          b.add(BOX(), m0.x + (i - 5.5) * 0.36, floor + 0.07, m0.z + (j - 3) * 0.36, { sx: 0.33, sy: 0.08, sz: 0.33, color: colr, jitter: 0.12 });
        }
        pickups.push({ id: 'f02', kind: 'frag', frag: 'f02', x: m0.x, y: floor + 0.2, z: m0.z, label: 'look at the floor mosaic', reach: 3 });
      } else if (sp === 'toy') {   // fragment 3: the toy boat
        const t0 = inside(0.85, 0.85);
        b.add(SPH(), t0.x, floor + 0.08, t0.z, { ry: 0.6, sx: 0.12, sy: 0.08, sz: 0.34, color: '#b9774a' });
        b.add(CYL6(), t0.x, floor + 0.2, t0.z, { sx: 0.02, sy: 0.22, sz: 0.02, color: '#8b5a36' });
        pickups.push({ id: 'f03', kind: 'frag', frag: 'f03', x: t0.x, y: floor + 0.1, z: t0.z, label: 'pick up the clay boat' });
      } else if (sp === 'jar') {   // fragment 6: the painted jar, and a smaller one you can take
        const j0 = inside(0.2, 0.3);
        b.add(SPH(), j0.x, floor + 0.55, j0.z, { sx: 0.7, sy: 1.0, sz: 0.7, color: '#b56a3e' });
        b.add(CYL(), j0.x, floor + 1.1, j0.z, { sx: 0.32, sy: 0.3, sz: 0.32, color: '#b56a3e' });
        for (let k = 0; k < 3; k++) b.add(CYL16(), j0.x, floor + 0.38 + k * 0.17, j0.z, { sx: 0.69 - Math.abs(k - 1) * 0.05, sy: 0.045, sz: 0.69 - Math.abs(k - 1) * 0.05, color: k === 1 ? '#7a2a1c' : '#2a221c', jitter: 0 });
        pickups.push({ id: 'f06', kind: 'frag', frag: 'f06', x: j0.x, y: floor + 0.6, z: j0.z, label: 'look at the painted jar' });
        const j1 = inside(0.75, 0.75);
        pickups.push({ id: 'ru-l-jar', kind: 'loot', loot: 'ru-jar', x: j1.x, y: floor, z: j1.z, label: 'take the painted jar', draw: (q) => { q.add(SPH(), j1.x, floor + 0.25, j1.z, { sx: 0.34, sy: 0.46, sz: 0.34, color: '#b56a3e' }); q.add(CYL16(), j1.x, floor + 0.27, j1.z, { sx: 0.35, sy: 0.05, sz: 0.35, color: '#2a221c', jitter: 0 }); } });
      } else if (sp === 'lamp') {
        const l0 = inside(0.2, 0.8);
        pickups.push({ id: 'ru-l-lamp', kind: 'loot', loot: 'ru-lamp', x: l0.x, y: floor, z: l0.z, label: 'take the clay lamp', draw: (q) => { q.add(SPH(), l0.x, floor + 0.05, l0.z, { sx: 0.16, sy: 0.08, sz: 0.24, color: '#a8653a' }); q.add(CYL6(), l0.x, floor + 0.08, l0.z + 0.12, { sx: 0.05, sy: 0.05, sz: 0.05, color: '#3a2a1a' }); } });
      }
      if (ctx.clock.over()) yield;
    }
    // the square with the well
    const W0 = at(-105, ST.v), wf = G(W0.x, W0.z);
    yield* pave(-118, -92, 22, 58);
    for (let k = 0; k < 10; k++) { const a = k / 10 * TAU, x = W0.x + Math.cos(a) * 1.05, z = W0.z + Math.sin(a) * 1.05; K.block(x, wf + 0.3, z, 0.36, 0.55, 0.2, -a + Math.PI / 2, '#a99f88'); }
    b.add(CYL16(), W0.x, wf - 0.2, W0.z, { sx: 1.6, sy: 0.1, sz: 1.6, color: '#1d2a2c', jitter: 0 });
    K.growTop(W0.x + 1, wf + 0.85, W0.z, 1, 0.4, 0, 2);
    pickups.push({ id: 'f04', kind: 'frag', frag: 'f04', x: W0.x + 1.1, y: wf + 0.9, z: W0.z, label: 'read the words on the well' });
    // a fallen statue base and broken columns about the square
    { const p = at(-112, 26); K.column(p.x, G(p.x, p.z), p.z, 0.45, 4.2, 1.1, { fallen: true }); K.sand(p.x + 1.4, p.z + 0.5, 1.2, 1.1); }
    { const p = at(-96, 52), g = G(p.x, p.z); K.block(p.x, g + 0.5, p.z, 1.1, 0.8, 1.1, 0.3); K.growTop(p.x, g + 1.3, p.z, 1.8, 1.8, 0.3, 2); }
    if (ctx.clock.over()) yield;
    // the temple: a platform, two rows of columns (one breaks the surface), the stele of the navigators
    {
      const T0 = at(TEMPLE.u, TEMPLE.v), tg = G(T0.x, T0.z), top = tg + 1.0;
      K.block(T0.x, (top + tg - 1.2) / 2, T0.z, 8, (top - tg + 1.2) / 2, 5.5, 0, '#b0a58e');
      for (let k = 0; k < 5; k++) { const p = at(TEMPLE.u - 3 + k * 1.5, TEMPLE.v + 5.5 + 0.5); K.block(p.x, top - 0.6 - k * 0.0, p.z, 0.75, 0.25, 0.6, 0, '#a99c84'); }
      const cols = [[-4.2, -2.2], [0, -2.2], [4.2, -2.2], [-4.2, 2.6], [0, 2.6], [4.2, 2.6]];
      cols.forEach(([cu, cv], i) => {
        const p = at(TEMPLE.u + cu, TEMPLE.v + cv);
        if (i === 2) K.column(p.x, top, p.z, 0.47, colTop - top, 0.2, { broken: true });          // the one that breaks the surface
        else if (i === 4) K.column(p.x, top, p.z, 0.45, 4.5, 0.4, { fallen: true });
        else K.column(p.x, top, p.z, 0.45, 2 + rng() * 3.2, 0, { broken: rng() < 0.7 });
        K.growTop(p.x, top + 0.2, p.z, 0.8, 0.8, 0, 1);
      });
      if (ctx.clock.over()) yield;
      const s0 = at(TEMPLE.u, TEMPLE.v - 4.1);
      K.block(s0.x, top + 1.3, s0.z, 0.75, 1.3, 0.22, 0, '#a59c86');
      for (let k = 0; k < 8; k++) b.add(BOX(), s0.x, top + 0.5 + k * 0.24, s0.z - 0.23, { sx: 1.1, sy: 0.04, sz: 0.02, color: '#5f574a', jitter: 0 });
      pickups.push({ id: 'f07', kind: 'frag', frag: 'f07', x: s0.x, y: top + 1.3, z: s0.z - 0.75, label: 'read the stele of the navigators', reach: 3 });
      const e0 = at(TEMPLE.u + 1.6, TEMPLE.v - 4.9);
      pickups.push({ id: 'ru-l-earrings', kind: 'loot', loot: 'ru-earrings', x: e0.x, y: top, z: e0.z, label: 'take the gold earrings', draw: (q) => { for (const s of [-1, 1]) q.add(RING(), e0.x + s * 0.06, top + 0.03, e0.z, { rx: Math.PI / 2, sx: 0.07, sy: 0.07, sz: 0.07, color: '#e0ae45', jitter: 0 }); } });
      homes.push({ x: T0.x, y: top + 1.6, z: T0.z, r: 4 });
      K.sand(T0.x - 6, T0.z + 4, 2.2, 0.4);
    }
    if (ctx.clock.over()) yield;
    // the harbour mole, its mooring posts and the lighthouse base at its end
    {
      const n = Math.round((MOLE.u1 - MOLE.u0) / 2);
      for (let k = 0; k < n; k++) {
        const u = MOLE.u0 + (k + 0.5) * 2, p = at(u, MOLE.v), yb = G(p.x, p.z) - 0.8, top = MOLE.top - (k % 4 === 3 ? 0.35 : 0) - (k === 9 ? 1.1 : 0);
        K.block(p.x, (top + yb) / 2, p.z, 1, (top - yb) / 2, MOLE.half, 0, k % 2 ? '#aea28a' : '#a3987f');
        K.growTop(p.x, top, p.z, 2, MOLE.half * 2, 0, 1.4);
        if (rng() < 0.35) K.encrust(p.x, top - 1.2 - rng() * 2, p.z + MOLE.half + 0.04, 0);
        if (ctx.clock.over()) yield;
      }
      for (const pst of posts) { b.add(CYL6(), pst.x, (pst.top + MOLE.top - 0.2) / 2, pst.z, { sx: pst.r * 2, sy: pst.top - MOLE.top + 0.2, sz: pst.r * 2, color: '#a59a83', jitter: 0.1 }); sol.cyl(pst.x, pst.z, pst.r, MOLE.top - 0.3, pst.top); b.add(ICO(), pst.x, MOLE.top + 0.45, pst.z, { sx: 0.8, sy: 0.25, sz: 0.8, color: ALGAE[0] }); }
      const tal = at(-63, MOLE.v - MOLE.half + 0.5);
      K.tablet(tal.x, MOLE.top - 0.02, tal.z, Math.PI, 0.7, 0.45);
      pickups.push({ id: 'f01', kind: 'frag', frag: 'f01', x: tal.x, y: MOLE.top + 0.3, z: tal.z, label: 'read the clay tally', reach: 2.8 });
      const L0 = at(LH.u, LH.v), lg = G(L0.x, L0.z), ltop = -1.0, N = 12;
      for (let k = 0; k < N; k++) {
        const a = (k + 0.5) / N * TAU; if (k === 0) continue;            // the doorway faces south, off the mole
        const x = L0.x + Math.sin(a) * LH.r, z = L0.z + Math.cos(a) * LH.r, top = ltop - (k % 5 === 2 ? 0.8 : 0);
        K.block(x, (top + lg - 0.8) / 2, z, LH.r * Math.sin(Math.PI / N) + 0.05, (top - lg + 0.8) / 2, 0.45, a, '#b1a58c');
        K.growTop(x, top, z, 1.6, 0.9, a, 1.6);
      }
      const dA = 0.5 / N * TAU, dX = L0.x + Math.sin(dA) * LH.r, dZ = L0.z + Math.cos(dA) * LH.r;
      K.block(dX, lg + 2.5, dZ, 1.1, 0.25, 0.5, dA, '#a59c86');
      pickups.push({ id: 'f05', kind: 'frag', frag: 'f05', x: dX, y: lg + 2.3, z: dZ, label: 'read the lintel over the door', reach: 2.8 });
      homes.push({ x: L0.x, y: lg + 1.5, z: L0.z, r: 1.8 });
      b.add(CYL16(), L0.x, lg + 0.1, L0.z, { sx: LH.r * 1.7, sy: 0.2, sz: LH.r * 1.7, color: '#9a8f78' });
    }
    if (ctx.clock.over()) yield;
    // loose blocks, sand drifts and a few corals across the town
    for (let k = 0; k < 26; k++) {
      const p = at(-205 + rng() * 120, 4 + rng() * 64), g = G(p.x, p.z);
      if (rng() < 0.5) P.rocks(b, p.x, g, p.z, 0.8 + rng() * 0.6, rng, '#a39a86');
      else if (rng() < 0.6) P.coral(b, p.x, g - 0.05, p.z, 0.6 + rng() * 0.4, rng); else K.sponge(p.x, g, p.z, 0.8);
      if (ctx.clock.over()) yield;
    }
    for (let k = 0; k < 10; k++) { const p = at(-200 + rng() * 100, rng() < 0.5 ? ST.v + 2.5 : ST.v - 2.5); K.sand(p.x, p.z, 1.2 + rng(), rng() * TAU); }
    if (ctx.clock.over()) yield;
    sol.finish();
    const group = new THREE.Group(); group.name = 'ruins-seren';
    group.add(yield* batchMesh(b, ctx.clock));
    const fish = fishSwarm(homes, 72, rng); group.add(fish);
    return { group, solids: sol, pickups, fish, tris: b.tris };
  };
  return def;
}

// ---- The Watcher: the colossal head of Ama Tavi, half buried on the shelf north of Whalebone (the side toward home), looking toward Seren
function watcher(G) {
  const Wb = ISL.whalebone, A = ISL.atoll;
  let d = 470; while (d < 700 && G(Wb.x, Wb.z - d) > -13.5) d += 5;
  const x = Wb.x + 8, z = Wb.z - d, gy = G(x, z);
  const yaw = Math.atan2(A.x - x, A.z - z) + 0.35;   // looks toward Seren, a little to one side
  const def = { id: 'watcher', x, z, R: 26, findR: 24 };
  const cy = Math.cos(yaw), sy = Math.sin(yaw), tilt = 0.16, roll = 0.09, ct = Math.cos(tilt), st = Math.sin(tilt), cr = Math.cos(roll), sr = Math.sin(roll);
  const base = gy - 1.6;   // the neck base: the chin is in the sand
  /** Head-local coordinates (face toward +z) from world. */
  function local(px, py, pz, out) {
    const dx = px - x, dz = pz - z, dy = py - base;
    let lx = dx * cy - dz * sy, lz = dx * sy + dz * cy, ly = dy;
    const ly2 = ly * ct - lz * st, lz2 = ly * st + lz * ct; ly = ly2; lz = lz2;            // leaning back
    const lx2 = lx * cr - ly * sr, ly3 = lx * sr + ly * cr; out[0] = lx2; out[1] = ly3; out[2] = lz;   // and to one side
    return out;
  }
  const L = [0, 0, 0];
  function head(px, py, pz) {
    local(px, py, pz, L); const X = L[0], Y = L[1], Z = L[2], ax = Math.abs(X);
    let dd = smin(sdEllipsoid(X, Y, Z, 0, 4.6, -0.2, 2.5, 3.3, 2.8), sdEllipsoid(X, Y, Z, 0, 3.0, 0.6, 2.2, 2.6, 2.3), 0.8);
    dd = smin(dd, sdBox(X, Y, Z, 0, 1.4, 0.8, 1.6, 0.9, 1.6) - 0.3, 0.6);
    dd = smin(dd, sdCylY(X, Y, Z, 0, -0.2, 1.8, -3, 1.6), 0.5);
    dd = smin(dd, sdBox(X, Y, Z, 0, 4.55, 2.3, 2.0, 0.26, 0.45) - 0.1, 0.35);                       // brow
    dd = smin(dd, sdCapsule(X, Y, Z, 0, 4.3, 2.6, 0, 3.05, 3.2, 0.4), 0.3);                         // nose
    dd = smin(dd, sdEllipsoid(X, Y, Z, 0, 3.0, 3.0, 0.75, 0.38, 0.42), 0.25);
    dd = smin(dd, sdEllipsoid(X, Y, Z, 0, 2.15, 2.6, 0.95, 0.32, 0.42), 0.2);                       // lips
    dd = ssub(dd, sdBox(X, Y, Z, 0, 2.15, 3.0, 0.8, 0.045, 0.45), 0.06);                           // the line of the mouth
    dd = smin(dd, sdEllipsoid(X, Y, Z, 0, 1.35, 2.2, 0.9, 0.55, 0.6), 0.4);                         // chin
    dd = ssub(dd, sdEllipsoid(ax, Y, Z, 0.85, 3.85, 2.55, 0.58, 0.32, 0.45), 0.15);                // eye sockets
    dd = Math.min(dd, sdEllipsoid(ax, Y, Z, 0.85, 3.82, 2.36, 0.42, 0.22, 0.3));                   // heavy-lidded eyes
    dd = smin(dd, sdEllipsoid(ax, Y, Z, 2.25, 3.6, 0.3, 0.32, 1.05, 0.55), 0.2);                    // ears
    dd = smin(dd, sdEllipsoid(X, Y, Z, 0, 6.6, -0.2, 2.62, 1.1, 2.92), 0.5);                         // cap
    dd = Math.min(dd, sdEllipsoid(X, Y, Z, 0, 6.05, -0.2, 2.74, 0.3, 3.04));                        // its band
    return dd + 0.07 * noise3(px * 1.3, py * 1.3, pz * 1.3) + 0.03 * noise3(px * 4.1, py * 4.1, pz * 4.1);
  }
  const brow = { x: x + Math.sin(yaw) * 3.1, y: base + 5.0, z: z + Math.cos(yaw) * 3.1 };
  def.build = function* (ctx) {
    const rng = mulberry(7101), sol = new Solids(), b = new P.Batch(), K = kit(b, sol, rng, G), pickups = [];
    const x0 = x - 4.4, x1 = x + 4.4, z0 = z - 4.4, z1 = z + 4.4, y0 = gy - 0.9, y1 = base + 8.4;
    const res = yield* meshSDF({ sdf: head, x0, y0, z0, x1, y1, z1, h: 0.22, clock: ctx.clock, decay: 0.9, minLight: 0.35,
      color(px, py, pz, nx, ny, nz, l, out) {
        const n = fbm3(px * 0.35, py * 0.35, pz * 0.35), up = sstep(0.45, 0.85, ny);
        let r = 0.66 + 0.06 * n, g = 0.62 + 0.05 * n, bb = 0.54 + 0.04 * n;
        const green = up * sstep(-0.1, 0.35, n), pink = sstep(0.25, 0.5, noise3(px * 0.8 + 3, py * 0.8, pz * 0.8)) * (1 - up);
        r = mix(r, 0.36, green); g = mix(g, 0.46, green); bb = mix(bb, 0.27, green);
        r = mix(r, 0.78, pink * 0.6); g = mix(g, 0.52, pink * 0.6); bb = mix(bb, 0.55, pink * 0.6);
        const dark = mix(0.75, 1, l); out[0] = r * dark; out[1] = g * dark; out[2] = bb * dark;
      } });
    sol.fn(head, x0, x1, y0, y1, z0, z1);
    // the offering bowl at the chin, hooks in it; sand piled round the neck
    const fx = Math.sin(yaw), fz = Math.cos(yaw), sx = Math.cos(yaw), sz = -Math.sin(yaw);
    const bw = { x: x + fx * 4.6 + sx * 0.8, z: z + fz * 4.6 + sz * 0.8 }, bg = G(bw.x, bw.z);
    b.add(CYL16(), bw.x, bg + 0.25, bw.z, { sx: 1.5, sy: 0.5, sz: 1.5, color: '#a0977f' }); b.add(CYL16(), bw.x, bg + 0.49, bw.z, { sx: 1.2, sy: 0.04, sz: 1.2, color: '#3e4440', jitter: 0 });
    sol.cyl(bw.x, bw.z, 0.75, bg - 0.5, bg + 0.5);
    for (let k = 0; k < 9; k++) b.add(RING(), bw.x + (rng() - 0.5) * 0.8, bg + 0.52, bw.z + (rng() - 0.5) * 0.8, { rx: Math.PI / 2, rz: rng() * TAU, sx: 0.09, sy: 0.09, sz: 0.09, color: '#6f7a4c', jitter: 0.1 });
    pickups.push({ id: 'f09', kind: 'frag', frag: 'f09', x: bw.x, y: bg + 0.6, z: bw.z, label: 'look into the offering bowl' });
    pickups.push({ id: 'ru-l-hooks', kind: 'loot', loot: 'ru-hooks', x: bw.x + sx * 0.3, y: bg + 0.55, z: bw.z + sz * 0.3, label: 'take a handful of bronze hooks', reach: 2.2,
      draw: (q) => { for (let k = 0; k < 4; k++) q.add(RING(), bw.x + sx * 0.3 + k * 0.06, bg + 0.54, bw.z + sz * 0.3, { rx: Math.PI / 2, sx: 0.08, sy: 0.08, sz: 0.08, color: '#b0793a', jitter: 0 }); } });
    pickups.push({ id: 'f08', kind: 'frag', frag: 'f08', x: brow.x, y: brow.y, z: brow.z, label: 'read the words on the brow', reach: 3.2 });
    for (let k = 0; k < 9; k++) { const a = k / 9 * TAU, r = 3.6 + rng() * 1.5; K.sand(x + Math.sin(a) * r, z + Math.cos(a) * r, 1.6 + rng(), a); }
    for (let k = 0; k < 6; k++) { const a = rng() * TAU, r = 6 + rng() * 9, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r, g = G(px, pz); if (rng() < 0.5) K.block(px, g + 0.2, pz, 0.6 + rng() * 0.5, 0.45, 0.5 + rng() * 0.4, rng() * TAU); else P.coral(b, px, g, pz, 0.7, rng); }
    // growth on the cap
    for (let k = 0; k < 7; k++) { const a = rng() * TAU, r = rng() * 2; const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r; let py = base + 9; while (py > base && head(px, py, pz) > 0) py -= 0.2; if (py > base + 4) { if (rng() < 0.5) K.sponge(px, py - 0.05, pz, 0.8); else K.weed(px, py - 0.05, pz, 0.9); } }
    if (ctx.clock.over()) yield;
    sol.finish();
    const group = new THREE.Group(); group.name = 'ruins-watcher';
    const rm = new THREE.Mesh(res.geometry, rockMaterial()); rm.matrixAutoUpdate = false; rm.updateMatrix(); rm.receiveShadow = true; group.add(rm);
    group.add(yield* batchMesh(b, ctx.clock));
    const fish = fishSwarm([{ x: x + fx * 3.5, y: base + 4, z: z + fz * 3.5, r: 3 }, { x: x - fx * 1, y: base + 7.5, z: z - fz, r: 2.5 }, { x: bw.x, y: bg + 1.2, z: bw.z, r: 1.4 }], 34, rng, FISH_COLS[1]);
    group.add(fish);
    return { group, solids: sol, pickups, fish, tris: res.tris + b.tris };
  };
  return def;
}

// ---- The Tide Stair: steps down the drop-off west of Tangle Isles, with salt pans at the top
function stair(G) {
  const M = ISL.mangrove, bear = 5.25, fx = Math.sin(bear), fz = Math.cos(bear), sx = Math.cos(bear), sz = -Math.sin(bear);
  let d0 = 300; while (d0 < 800 && G(M.x + fx * d0, M.z + fz * d0) > -3.6) d0 += 3;
  let d1 = d0 + 10; while (d1 < d0 + 160 && G(M.x + fx * d1, M.z + fz * d1) > -27) d1 += 2;
  const top = { x: M.x + fx * d0, z: M.z + fz * d0 }, len = d1 - d0;
  const def = { id: 'stair', x: M.x + fx * (d0 + len / 2), z: M.z + fz * (d0 + len / 2), R: len / 2 + 30, findR: len / 2 + 14 };
  def.build = function* (ctx) {
    const rng = mulberry(7201), b = new P.Batch(), sol = new Solids(), K = kit(b, sol, rng, G), pickups = [], homes = [];
    const at = (f, s) => ({ x: top.x + fx * f + sx * s, z: top.z + fz * f + sz * s });
    const ry = Math.atan2(-fz, fx);   // box local x along the stair
    const yT = G(top.x, top.z) + 0.25, yB = G(top.x + fx * len, top.z + fz * len) + 0.3;
    const N = Math.max(20, Math.round((yT - yB) / 0.5)), run = len / N, HW = 2.8;
    let lastY = yT;
    for (let k = 0; k < N; k++) {
      const f = (k + 0.5) * run, p = at(f, 0), lin = mix(yT, yB, k / (N - 1)), y = Math.max(lin, Math.min(lastY, G(p.x, p.z) + 0.25));
      lastY = y;
      const landing = k > 0 && k % 12 === 0, yb = Math.min(G(p.x, p.z), y) - 1.2;
      K.block(p.x, (y + yb) / 2, p.z, run / 2 + (landing ? 0.6 : 0.02), (y - yb) / 2, HW, ry, k === 0 ? '#9d927a' : k % 2 ? '#b4a68c' : '#aa9e86');
      if (rng() < 0.12) K.sand(p.x + sx * (rng() - 0.5) * 3, p.z + sz * (rng() - 0.5) * 3, 0.7, ry);
      for (const s of [-1, 1]) {   // side walls, about a metre above the step
        const q = at(f, s * (HW + 0.35)), wt = y + 1.1 + (rng() < 0.15 ? -0.7 : 0);
        K.block(q.x, (wt + yb) / 2, q.z, run / 2 + 0.02, (wt - yb) / 2, 0.35, ry);
        if (rng() < 0.35) K.growTop(q.x, wt, q.z, run, 0.7, ry, 1.2);
      }
      if (k % 9 === 4) homes.push({ x: p.x, y: y + 1.2, z: p.z, r: 2.2 });
      if (k === 0) { K.tablet(p.x - sx * 1.2, y, p.z - sz * 1.2, bear + Math.PI, 0.9, 0.5, -0.5); pickups.push({ id: 'f12', kind: 'frag', frag: 'f12', x: p.x, y: y + 0.4, z: p.z, label: 'look at the last step' }); }
      if (k === 6) {   // the tide marks on the north side wall, growing further apart toward the top
        const q = at(f, -(HW - 0.02));
        for (let m = 0; m < 7; m++) { const yy = y + 0.1 + m * (0.08 + m * 0.03); b.add(BOX(), q.x, yy, q.z, { ry, sx: run * 3.5, sy: 0.04, sz: 0.04, color: m % 2 ? '#7a2a1c' : '#3a3026', jitter: 0 }); }
        pickups.push({ id: 'f10', kind: 'frag', frag: 'f10', x: q.x + sx * 0.6, y: y + 0.6, z: q.z + sz * 0.6, label: 'look at the marks on the wall' });
      }
      if (ctx.clock.over()) yield;
    }
    // flanking pillars at the bottom, one fallen
    { const p = at(len + 1.5, -HW - 0.5), q = at(len + 1.5, HW + 0.5); K.column(p.x, G(p.x, p.z), p.z, 0.55, 4, bear); K.column(q.x, G(q.x, q.z), q.z, 0.55, 4, bear + 1.3, { fallen: true }); }
    // salt pans on the flats behind the top: two rows of four shallow basins with low walls
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const cf = -6 - j * 5.2, cs = (i - 1.5) * 4.6, c0 = at(cf, cs), g = G(c0.x, c0.z) + 0.05;
      for (const [a, bb] of [[[-2.2, -2.3], [-2.2, 2.3]], [[2.2, -2.3], [2.2, 2.3]], [[-2.2, -2.3], [2.2, -2.3]], [[-2.2, 2.3], [2.2, 2.3]]]) {
        const A0 = at(cf + a[0], cs + a[1]), B0 = at(cf + bb[0], cs + bb[1]);
        K.wall(A0.x, A0.z, B0.x, B0.z, g, 0.25, 0.45, 0.4, [], 0.4);
      }
      b.add(BOX(), c0.x, g + 0.02, c0.z, { ry, sx: 4.2, sy: 0.06, sz: 4.4, color: i === 1 && j === 0 ? '#e9e2cf' : '#cfc5a7', jitter: 0.06 });
    }
    { const p = at(-4.5, -11.5), g = G(p.x, p.z); K.block(p.x, g + 0.5, p.z, 0.25, 0.8, 0.55, ry + 0.2); K.tablet(p.x + fx * 0.4, g, p.z + fz * 0.4, bear, 0.7, 0.4);
      pickups.push({ id: 'f11', kind: 'frag', frag: 'f11', x: p.x + fx * 0.5, y: g + 0.6, z: p.z + fz * 0.5, label: 'read the tablet by the salt pans' }); }
    { const c0 = at(-11.2, 2.3), g = G(c0.x, c0.z);
      pickups.push({ id: 'ru-l-mirror', kind: 'loot', loot: 'ru-mirror', x: c0.x, y: g + 0.1, z: c0.z, label: 'take the bronze mirror', draw: (q) => { q.add(CYL16(), c0.x, g + 0.1, c0.z, { rx: 0.2, sx: 0.24, sy: 0.02, sz: 0.24, color: '#7b8a5a' }); q.add(BOX(), c0.x + sx * 0.18, g + 0.1, c0.z + sz * 0.18, { ry, sx: 0.16, sy: 0.03, sz: 0.04, color: '#6a5a3a' }); } }); }
    for (let k = 0; k < 16; k++) { const p = at(rng() * len, (rng() < 0.5 ? -1 : 1) * (HW + 1.5 + rng() * 5)), g = G(p.x, p.z); if (rng() < 0.5) P.coral(b, p.x, g, p.z, 0.7, rng); else K.sponge(p.x, g, p.z, 1); }
    if (ctx.clock.over()) yield;
    sol.finish();
    const group = new THREE.Group(); group.name = 'ruins-stair';
    group.add(yield* batchMesh(b, ctx.clock));
    const fish = fishSwarm(homes, 36, rng, FISH_COLS[2]); group.add(fish);
    return { group, solids: sol, pickups, fish, tris: b.tris };
  };
  return def;
}

// ---- The Star Ring: standing stones on the drowned hill between Emberpeak and Whalebone
function ring(G) {
  const S = SEAMOUNT, x = S.x, z = S.z;
  const def = { id: 'ring', x, z, R: 26, findR: 26 };
  def.build = function* (ctx) {
    const rng = mulberry(7301), b = new P.Batch(), sol = new Solids(), K = kit(b, sol, rng, G), pickups = [], homes = [];
    const N = 14, RR = 10.5, gy0 = G(x, z), morning = 1.75;   // the morning star rises toward the east-north-east
    const stones = [];
    for (let k = 0; k < N; k++) {
      const a = k / N * TAU, px = x + Math.sin(a) * RR, pz = z + Math.cos(a) * RR, g = G(px, pz), ry = a, h = 3 + rng() * 1.2;
      const fallen = k === 3 || k === 8 || k === 11;
      if (fallen) {
        const fa = a + (rng() - 0.5) * 1.2, cx = px + Math.sin(fa) * 1.6, cz = pz + Math.cos(fa) * 1.6;
        K.block(cx, g + 0.35, cz, 0.6, 0.4, h / 2, fa, null); K.growTop(cx, g + 0.75, cz, 2, 1, -fa, 1.5);
      } else {
        K.block(px, g + h / 2 - 0.5, pz, 0.62, h / 2 + 0.5, 0.36, ry);
        K.block(px, g + h + 0.1, pz, 0.5, 0.25, 0.3, ry, null, false);
        K.growTop(px, g + h + 0.35, pz, 1, 0.6, ry, 1.6);
        if (rng() < 0.5) K.encrust(px + Math.sin(a) * 0.38, g + 1 + rng() * 1.5, pz + Math.cos(a) * 0.38, ry);
      }
      stones.push({ a, x: px, z: pz, g, h, fallen });
    }
    for (const k of [0, 5, 9]) {   // lintels across neighbouring pairs
      const s0 = stones[k], s1 = stones[(k + 1) % N]; if (s0.fallen || s1.fallen) continue;
      const mx = (s0.x + s1.x) / 2, mz = (s0.z + s1.z) / 2, top = Math.min(s0.g + s0.h, s1.g + s1.h) + 0.35;
      K.block(mx, top, mz, Math.hypot(s1.x - s0.x, s1.z - s0.z) / 2 + 0.6, 0.3, 0.4, Math.atan2(-(s1.z - s0.z), s1.x - s0.x));
      K.growTop(mx, top + 0.3, mz, 3, 0.8, Math.atan2(-(s1.z - s0.z), s1.x - s0.x), 2);
    }
    if (ctx.clock.over()) yield;
    // the altar and three sight stones outside the ring, one on the line of the morning star
    K.block(x, gy0 + 0.45, z, 1.3, 0.55, 0.75, 0.3, '#a59c86'); K.growTop(x, gy0 + 1, z, 2.4, 1.4, 0.3, 1);
    pickups.push({ id: 'f13', kind: 'frag', frag: 'f13', x: x + 0.4, y: gy0 + 1.1, z: z - 0.3, label: 'pick up the bronze piece on the altar' });
    pickups.push({ id: 'ru-l-astro', kind: 'loot', loot: 'ru-astro', x: x - 0.6, y: gy0 + 1.0, z: z + 0.2, label: 'take the bronze sighting rod',
      draw: (q) => { q.add(CYL6(), x - 0.6, gy0 + 1.03, z + 0.2, { rz: Math.PI / 2, ry: 0.3, sx: 0.04, sy: 0.6, sz: 0.04, color: '#7c8a55' }); q.add(RING(), x - 0.9, gy0 + 1.03, z + 0.29, { ry: 0.3, sx: 0.12, sy: 0.12, sz: 0.12, color: '#7c8a55' }); } });
    b.add(CYL16(), x + 0.4, gy0 + 1.01, z - 0.3, { sx: 0.32, sy: 0.02, sz: 0.32, color: '#8a8a52' });
    { const s = stones[3], p = { x: s.x + 1.2, z: s.z }, g = G(p.x, p.z); b.add(CYL16(), p.x, g + 0.06, p.z, { rx: 0.3, sx: 0.3, sy: 0.02, sz: 0.3, color: '#8a8a52' });
      pickups.push({ id: 'f14', kind: 'frag', frag: 'f14', x: p.x, y: g + 0.3, z: p.z, label: 'pull the bronze piece from under the stone' }); }
    for (const [da, r, frag] of [[0, 19, 'f15'], [2.2, 17, null], [-2.0, 18, null]]) {
      const a = morning + da, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r, g = G(px, pz);
      K.block(px, g + 0.9, pz, 0.45, 1.4, 0.45, -a); b.add(CYL6(), px + Math.sin(a) * 0.46, g + 1.6, pz + Math.cos(a) * 0.46, { rx: Math.PI / 2, ry: a, order: 'YXZ', sx: 0.2, sy: 0.04, sz: 0.2, color: '#2a2a26', jitter: 0 });
      K.growTop(px, g + 2.3, pz, 0.9, 0.9, -a, 1.5);
      if (frag) { b.add(CYL16(), px - Math.sin(a) * 0.46, g + 1.2, pz - Math.cos(a) * 0.46, { rx: Math.PI / 2, ry: a, order: 'YXZ', sx: 0.34, sy: 0.03, sz: 0.34, color: '#8a8a52' });
        pickups.push({ id: frag, kind: 'frag', frag, x: px - Math.sin(a) * 0.7, y: g + 1.2, z: pz - Math.cos(a) * 0.7, label: 'work the bronze piece out of the sight stone' }); }
      homes.push({ x: px, y: g + 1.5, z: pz, r: 2 });
    }
    for (let k = 0; k < 22; k++) { const a = rng() * TAU, r = 4 + rng() * 18, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r, g = G(px, pz); const q = rng(); if (q < 0.4) P.coral(b, px, g, pz, 0.8 + rng() * 0.5, rng); else if (q < 0.7) K.sponge(px, g, pz, 1.1); else K.fan(px, g, pz, rng() * TAU, 1); }
    homes.push({ x, y: gy0 + 2, z, r: 6 });
    if (ctx.clock.over()) yield;
    sol.finish();
    const group = new THREE.Group(); group.name = 'ruins-ring';
    group.add(yield* batchMesh(b, ctx.clock));
    const fish = fishSwarm(homes, 40, rng, FISH_COLS[3]); group.add(fish);
    return { group, solids: sol, pickups, fish, tris: b.tris };
  };
  return def;
}

// ---- The Quiet Halls: a burial mound in deep water east of Gullhaven, where the two white stacks line up at sunset
function halls(G) {
  // On the line through Gullhaven's two eastern sea stacks (islands/cliffs.js), on the side away from the evening sun.
  const x = -1096, z = -3479, dir = { x: -0.23, z: 0.97 };   // the entrance looks along the line toward the stacks
  const gy = G(x, z);
  const def = { id: 'halls', x, z, R: 22, findR: 20 };
  const C = { x: x - dir.x * 1.5, y: gy + 1.1, z: z - dir.z * 1.5 };            // the chamber
  const E0 = { x: x + dir.x * 14, y: gy + 1.4, z: z + dir.z * 14 };              // outside the entrance
  const side = { x: dir.z, z: -dir.x };
  const niches = [[side.x * 4.4, 0.2, side.z * 4.4], [-side.x * 4.4, 0.2, -side.z * 4.4], [-dir.x * 4.0, 0.4, -dir.z * 4.0]].map(([a, b, c]) => ({ x: C.x + a, y: C.y + b, z: C.z + c }));
  function mound(px, py, pz) {
    let d = sdEllipsoid(px, py, pz, x, gy - 2.2, z, 12.5, 8.8, 11) + 1.2 * fbm3(px * 0.13, py * 0.13, pz * 0.13);
    d = smin(d, sdEllipsoid(px, py, pz, x + side.x * 7, gy - 1, z + side.z * 7, 5, 4.5, 5) + 0.6 * noise3(px * 0.4, py * 0.4, pz * 0.4), 2);
    d = ssub(d, sdCapsule(px, py, pz, E0.x, E0.y, E0.z, C.x, C.y + 0.1, C.z, 1.45), 0.5);
    d = ssub(d, sdEllipsoid(px, py, pz, C.x, C.y, C.z, 4.6, 2.5, 4.1), 0.7);
    for (const n of niches) d = ssub(d, sdSphere(px, py, pz, n.x, n.y, n.z, 1.15), 0.3);
    return d;
  }
  def.build = function* (ctx) {
    const rng = mulberry(7401), b = new P.Batch(), sol = new Solids(), K = kit(b, sol, rng, G), pickups = [];
    const x0 = x - 15, x1 = x + 15, z0 = z - 15, z1 = z + 15, y0 = gy - 1.6, y1 = gy + 8.5;
    const res = yield* meshSDF({ sdf: mound, x0, y0, z0, x1, y1, z1, h: 0.42, clock: ctx.clock, decay: 0.86, minLight: 0.06,
      color(px, py, pz, nx, ny, nz, l, out) {
        const n = fbm3(px * 0.3, py * 0.3, pz * 0.3), up = sstep(0.5, 0.85, ny) * sstep(0.4, 0.9, l);
        let r = 0.5 + 0.05 * n, g = 0.48 + 0.04 * n, bb = 0.44 + 0.04 * n;
        r = mix(r, 0.34, up); g = mix(g, 0.42, up); bb = mix(bb, 0.26, up);
        if (l > 0.5 && noise3(px * 0.7, py * 0.7, pz * 0.7) > 0.35) { r = 0.72; g = 0.5; bb = 0.52; }
        out[0] = r; out[1] = g; out[2] = bb;
      } });
    sol.fn(mound, x0, x1, y0, y1, z0, z1);
    const lightAt = res.lightAt;
    // two standing stones at the entrance
    for (const s of [-1, 1]) { const px = x + dir.x * 11.5 + side.x * s * 2.4, pz = z + dir.z * 11.5 + side.z * s * 2.4, g = G(px, pz); K.block(px, g + 1.3, pz, 0.5, 2, 0.35, Math.atan2(-dir.z, dir.x)); K.growTop(px, g + 3.3, pz, 1, 0.7, 0, 1.5); }
    // biers along the chamber walls; the navigator's in the far niche
    const fl = (p) => G(p.x, p.z);
    for (const [k, n] of niches.entries()) {
      const g = fl(n), ry = Math.atan2(n.x - C.x, n.z - C.z);
      K.block(n.x - (n.x - C.x) * 0.08, g + 0.35, n.z - (n.z - C.z) * 0.08, 0.6, 0.4, 1.1, ry, '#8f8878');
      if (k === 2) {
        b.add(BOX(), n.x, g + 0.8, n.z, { ry, sx: 0.12, sy: 0.06, sz: 0.9, color: '#8a6a3a' });   // the bronze steering-oar fitting
        b.add(CYL6(), n.x, g + 0.8, n.z + 0.4, { ry, rx: Math.PI / 2, sx: 0.14, sy: 0.18, sz: 0.14, color: '#7c6a3a' });
        pickups.push({ id: 'f16', kind: 'frag', frag: 'f16', x: n.x, y: g + 0.95, z: n.z, label: 'look at the navigator\'s bier' });
      }
      if (k === 0) {
        K.tablet(n.x + (C.x - n.x) * 0.18, g + 0.75, n.z + (C.z - n.z) * 0.18, ry + Math.PI, 0.45, 0.35);
        b.add(CYL16(), n.x, g + 1.25, n.z, { rx: Math.PI / 2, ry, order: 'YXZ', sx: 0.3, sy: 0.02, sz: 0.36, color: '#b2622e', jitter: 0 });   // ochre handprint
        pickups.push({ id: 'f18', kind: 'frag', frag: 'f18', x: n.x + (C.x - n.x) * 0.2, y: g + 1.0, z: n.z + (C.z - n.z) * 0.2, label: 'read the small tablet' });
      }
    }
    // the wall painting: red and black strokes on the chamber wall, by the far side of the opposite niche
    {
      let wxd = -side.x * 0.55 + dir.x * 0.85, wzd = -side.z * 0.55 + dir.z * 0.85; const wl = Math.hypot(wxd, wzd); wxd /= wl; wzd /= wl;
      const py = C.y + 0.5; let s = 1; while (s < 7 && mound(C.x + wxd * s, py, C.z + wzd * s) > 0.05) s += 0.1;
      const wx = C.x + wxd * (s - 0.08), wz = C.z + wzd * (s - 0.08), tx = wzd, tz = -wxd, ry = Math.atan2(-tz, tx);
      for (let k = 0; k < 9; k++) b.add(BOX(), wx + tx * (k - 4) * 0.28, py + Math.sin(k * 1.3) * 0.32, wz + tz * (k - 4) * 0.28, { ry, rz: Math.sin(k * 2.1) * 0.7, sx: 0.42, sy: 0.06, sz: 0.04, color: k % 3 ? '#7a2a1c' : '#1f1a16', jitter: 0 });
      pickups.push({ id: 'f17', kind: 'frag', frag: 'f17', x: wx - wxd * 0.9, y: py, z: wz - wzd * 0.9, label: 'look at the painting on the wall', reach: 3 });
    }
    for (let k = 0; k < 14; k++) { const a = rng() * TAU, r = 9 + rng() * 6, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r, g = G(px, pz); if (mound(px, g + 0.3, pz) < 0) continue; if (rng() < 0.5) K.sponge(px, g, pz, 1.2); else P.rocks(b, px, g, pz, 1.2, rng, '#7f7a70'); }
    if (ctx.clock.over()) yield;
    sol.finish();
    const group = new THREE.Group(); group.name = 'ruins-halls';
    const rm = new THREE.Mesh(res.geometry, rockMaterial()); rm.matrixAutoUpdate = false; rm.updateMatrix(); rm.receiveShadow = true; group.add(rm);
    group.add(yield* batchMesh(b, ctx.clock, lightAt));
    const fish = fishSwarm([{ x: E0.x, y: gy + 3, z: E0.z, r: 3 }, { x: x + side.x * 9, y: gy + 7, z: z + side.z * 9, r: 3 }], 22, rng, FISH_COLS[4]); group.add(fish);
    return { group, solids: sol, pickups, fish, lightAt, tris: res.tris + b.tris };
  };
  return def;
}

// ---- The Last Landing: a short quay and the farewell stone at the eastern tip of the Lantern Cays sandbar
function landing(G) {
  const Cy = ISL.cays, bear = 1.18, fx = Math.sin(bear), fz = Math.cos(bear), sx = Math.cos(bear), sz = -Math.sin(bear);
  let d = 330; while (d < 560 && G(Cy.x + fx * d, Cy.z + fz * d) > -4.6) d += 4;
  const q0 = { x: Cy.x + fx * d, z: Cy.z + fz * d }, at = (f, s) => ({ x: q0.x + fx * f + sx * s, z: q0.z + fz * f + sz * s });
  const stone = at(19.5, 0), stoneTop = 0.4;
  const def = { id: 'landing', x: at(9, 0).x, z: at(9, 0).z, R: 30, findR: 24, posts: [{ x: stone.x, z: stone.z, r: 0.55, top: stoneTop }] };
  const ry = Math.atan2(-fz, fx);
  def.beacon = () => { const b = new P.Batch(); b.add(BOX(), stone.x, stoneTop - 1, stone.z, { ry, sx: 0.5, sy: 2, sz: 1.1, color: '#a59c86' }); return b.mesh(); };
  def.build = function* (ctx) {
    const rng = mulberry(7501), b = new P.Batch(), sol = new Solids(), K = kit(b, sol, rng, G), pickups = [], homes = [];
    for (let k = 0; k < 9; k++) {   // the quay, running east into deeper water
      const p = at(k * 2 + 1, 0), yb = G(p.x, p.z) - 0.8, top = -2.1 - k * 0.05 - (k === 6 ? 0.6 : 0);
      K.block(p.x, (top + yb) / 2, p.z, 1, (top - yb) / 2, 1.7, ry, k % 2 ? '#b0a58e' : '#a59a83');
      K.growTop(p.x, top, p.z, 2, 3.4, ry, 1.4);
      if (k % 3 === 1) homes.push({ x: p.x + sx * 2.8, y: top - 1.5, z: p.z + sz * 2.8, r: 2 });
    }
    // the farewell stone at the end, its top just out of the water
    { const g = G(stone.x, stone.z); K.block(stone.x, (stoneTop + g - 1) / 2, stone.z, 0.25, (stoneTop - g + 1) / 2, 0.55, ry, '#a59c86');
      for (let k = 0; k < 6; k++) b.add(BOX(), stone.x - fx * 0.26, g + 0.8 + k * 0.32, stone.z - fz * 0.26, { ry, sx: 0.02, sy: 0.03, sz: 0.8, color: '#5f574a', jitter: 0 });
      K.growTop(stone.x, g + 3.2, stone.z, 0.5, 1, ry, 0.6);
      pickups.push({ id: 'f19', kind: 'frag', frag: 'f19', x: stone.x - fx * 0.8, y: g + 1.6, z: stone.z - fz * 0.8, label: 'read the farewell stone', reach: 3 }); }
    // a stone bench with the last tally, mooring stones, and the cache they left
    { const p = at(4, -3.6), g = G(p.x, p.z); K.block(p.x, g + 0.3, p.z, 1.1, 0.4, 0.4, ry); K.tablet(p.x, g + 0.7, p.z, bear + Math.PI / 2, 0.55, 0.38, -0.6);
      pickups.push({ id: 'f20', kind: 'frag', frag: 'f20', x: p.x, y: g + 0.9, z: p.z, label: 'read the clay tally on the bench' }); }
    for (let k = 0; k < 4; k++) { const p = at(3 + k * 4, 3.2), g = G(p.x, p.z); P.anchor(b, p.x, g - 0.1, p.z, rng() * TAU, 1.1, 'stone', 0.2); }
    { const p = at(9, -4.2), g = G(p.x, p.z);
      for (const [a, c] of [[0, 1], [Math.PI / 2, 0.7], [Math.PI, 1], [-Math.PI / 2, 0.7]]) { const ox = Math.sin(ry + a) * 0.75 * c, oz = Math.cos(ry + a) * 0.75 * c; K.block(p.x + ox, g + 0.15, p.z + oz, a % Math.PI ? 0.95 : 0.65, 0.35, 0.1, ry + a, '#9e9580'); }
      b.add(BOX(), p.x + 0.9, g + 0.45, p.z + 0.4, { ry: ry + 0.5, rz: 0.2, sx: 1.6, sy: 0.14, sz: 1.2, color: '#a59c86' });   // the lid, pushed aside
      pickups.push({ id: 'ru-l-armband', kind: 'loot', loot: 'ru-armband', x: p.x - 0.2, y: g + 0.1, z: p.z, label: 'take the gold armband', draw: (q) => q.add(RING(), p.x - 0.2, g + 0.1, p.z, { rx: Math.PI / 2, sx: 0.22, sy: 0.22, sz: 0.22, color: '#e0ae45', jitter: 0 }) });
      pickups.push({ id: 'ru-l-pendant', kind: 'loot', loot: 'ru-pendant', x: p.x + 0.25, y: g + 0.1, z: p.z + 0.15, label: 'take the gold star pendant', draw: (q) => { for (let k = 0; k < 5; k++) q.add(CONE(), p.x + 0.25, g + 0.1, p.z + 0.15, { rx: Math.PI / 2, rz: k / 5 * TAU, order: 'XZY', sx: 0.05, sy: 0.12, sz: 0.02, color: '#e8b84a', jitter: 0 }); } }); }
    for (let k = 0; k < 8; k++) { const p = at(rng() * 20, (rng() - 0.5) * 16), g = G(p.x, p.z); if (rng() < 0.6) P.coral(b, p.x, g, p.z, 0.7, rng); else K.sand(p.x, p.z, 1.4, rng() * TAU); }
    if (ctx.clock.over()) yield;
    sol.finish();
    const group = new THREE.Group(); group.name = 'ruins-landing';
    group.add(yield* batchMesh(b, ctx.clock));
    const fish = fishSwarm(homes, 30, rng, FISH_COLS[0]); group.add(fish);
    return { group, solids: sol, pickups, fish, tris: b.tris };
  };
  return def;
}

// ---------------------------------------------------------------------------------------------------------------------
// The module
// ---------------------------------------------------------------------------------------------------------------------
const LOAD_PAD = 200, UNLOAD_PAD = 320, BEACON_D = 1600, REACH = 2.4, FISH_D = 70;

export function createRuins({ scene, world, state, player = null, camera = null, menu = null, story = null } = {}) {
  const G = (x, z) => world.groundAt(x, z);
  story = story || createStory({ state, menu });
  const root = new THREE.Group(); root.name = 'ruins'; scene.add(root);
  const fmap = () => { if (!state.g.found || typeof state.g.found !== 'object') state.g.found = {}; return state.g.found; };
  const found = (id) => !!fmap()[id];
  const ui = makeUI();
  const findFns = [], readFns = [];
  const defs = [seren(G), watcher(G), stair(G), ring(G), halls(G), landing(G)];
  const recs = defs.map((d) => ({ d, state: 'far', gen: null, res: null, pickMeshes: new Map(), glints: null, beacon: null }));
  for (const r of recs) if (r.d.beacon) { r.beacon = r.d.beacon(); r.beacon.name = 'ruins-beacon-' + r.d.id; r.beacon.visible = false; root.add(r.beacon); }
  const sites = recs.map((r) => ({ id: r.d.id, name: SITE_INFO[r.d.id].name, x: r.d.x, z: r.d.z, get found() { return story.isFoundSite(r.d.id); } }));
  const clock = { t0: 0, ms: 4, over() { return performance.now() - this.t0 > this.ms; } };
  const stats = { live: 0, building: null, buildMs: {}, maxStepMs: 0, maxStepSite: null, stepLog: [], tris: {}, failed: [] };
  let building = null;

  function startBuild(r) { r.state = 'building'; r.gen = r.d.build({ clock }); r.ms = 0; r.steps = 0; building = r; }
  function finishBuild(r, res) {
    r.res = res; r.state = 'live'; r.gen = null; building = null; stats.buildMs[r.d.id] = Math.round(r.ms);
    root.add(res.group);
    for (const p of res.pickups) if (p.kind === 'loot' && !found(p.id)) addPickupMesh(r, p);
    refreshGlints(r);
    stats.tris[r.d.id] = res.tris; stats.live++;
    if (r.beacon) r.beacon.visible = false;
  }
  function addPickupMesh(r, p) { const b = new P.Batch(); p.draw(b); const m = b.mesh(r.res.lightAt || null); r.res.group.add(m); r.pickMeshes.set(p.id, m); }
  const unread = (p) => (p.kind === 'frag' ? !story.isRead(p.frag) : !found(p.id));
  function refreshGlints(r) {
    if (r.glints) { r.res.group.remove(r.glints); r.glints.geometry.dispose(); r.glints.material.dispose(); r.glints = null; }
    const pts = [];
    for (const p of r.res.pickups) if (unread(p)) pts.push(p.x, p.y + 0.3, p.z);
    if (pts.length) { r.glints = P.glowPoints(pts, '#fff2c4', 0.32, 1); r.glints.name = 'ruins-glints'; r.res.group.add(r.glints); }
  }
  function dispose(r) {
    if (r.state === 'building') { r.gen = null; building = null; r.state = 'far'; return; }
    if (r.state !== 'live') return;
    root.remove(r.res.group);
    r.res.group.traverse((o) => {
      if (o.isInstancedMesh) { o.dispose(); return; }   // the fish geometry and material are shared
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material !== rockMaterial()) o.material.dispose();
    });
    r.res = null; r.glints = null; r.pickMeshes.clear(); r.state = 'far'; stats.live--;
  }

  // ---- collisions
  const inBox = (r, x, y, z, pad) => {
    const g = r.res && r.res.solids && r.res.solids.grid; if (!g) return false;
    return x > g.X0 - pad && x < g.X1 + pad && z > g.Z0 - pad && z < g.Z1 + pad && y > g.Y0 - pad && y < g.Y1 + pad;
  };
  function collide(p, rad) {
    let moved = false;
    for (const r of recs) if (r.state === 'live' && inBox(r, p.x, p.y, p.z, rad)) { if (pushOut(r.res.solids.sdf, p, rad)) moved = true; }
    return moved;
  }
  function solidAt(x, y, z) {
    for (const r of recs) if (r.state === 'live' && inBox(r, x, y, z, 0.3)) { if (r.res.solids.sdf(x, y, z) < 0.3) return true; }
    return false;
  }
  function boatGround(x, z) {
    for (const r of recs) if (r.d.posts) for (const p of r.d.posts) { const dx = x - p.x, dz = z - p.z; if (dx * dx + dz * dz < (p.r + 0.3) * (p.r + 0.3)) return p.top; }
    return null;
  }
  function lightAt(p) {
    for (const r of recs) if (r.state === 'live' && r.res.lightAt && inBox(r, p.x, p.y, p.z, 0)) return r.res.lightAt(p.x, p.y, p.z);
    return 1;
  }

  // ---- reading and taking
  let near = null;
  function nearestPickup(pos) {
    let best = null, bd = Infinity;
    for (const r of recs) {
      if (r.state !== 'live') continue;
      if (Math.abs(pos.x - r.d.x) > r.d.R + 10 || Math.abs(pos.z - r.d.z) > r.d.R + 10) continue;
      for (const p of r.res.pickups) {
        if (p.kind === 'loot' && found(p.id)) continue;
        const d = Math.hypot(pos.x - p.x, (pos.y - p.y) * 0.8, pos.z - p.z);
        if (d < (p.reach || REACH) && d < bd) { bd = d; best = { r, p }; }
      }
    }
    return best;
  }
  function markSite(id) {
    if (story.isFoundSite(id)) return false;
    fmap()['ru-site:' + id] = state.g.day || 1; state.save && state.save();
    const rec = sites.find((s) => s.id === id);
    ui.toast(`You found ${SITE_INFO[id].name.replace(/^The /, 'the ')}`, id === 'seren' ? 'Stone streets under the lagoon. Look for carvings to read.' : id === 'halls' ? 'It is dark inside. A dive light helps.' : '');
    for (const fn of findFns) { try { fn(rec); } catch (e) { console.error(e); } }
    return true;
  }
  function take(n) {
    const { r, p } = n;
    if (p.kind === 'frag') {
      markSite(r.d.id);
      const res = story.read(p.frag);
      if (res && res.first) {
        const F = story.fragment(p.frag);
        if (res.reveal) ui.toast('The star disc is whole', 'Its line runs east past the Lantern Cays. The Last Landing is on your map.');
        else if (res.epilogue) ui.toast('The story of the Tavari is whole', 'Your journal has the last page, under Lost people.');
        else ui.toast(`${F.title}: fragment ${F.n} of ${res.total}`, `You have read ${res.n} of ${res.total}. Your journal keeps them under Lost people.`);
        refreshGlints(r);
      }
      for (const fn of readFns) { try { fn({ id: p.frag, ...res }); } catch (e) { console.error(e); } }
      return;
    }
    const L = RUIN_LOOT[p.loot];
    const item = { speciesId: 'loot-' + p.loot, name: L.name, length: L.length, weight: L.weight, loot: p.loot };
    const where = state.bagFull && state.bagFull() ? null : (state.addLoot ? state.addLoot(item) : null);
    if (!where) { ui.toast('Your bag is full', `Sell or drop something to make room for the ${L.name.toLowerCase()}.`, true); return; }
    ui.toast(`Found: ${L.name}`, 'It is in your bag. The market buys old things like this.');
    fmap()[p.id] = state.g.day || 1;
    markSite(r.d.id);
    const m = r.pickMeshes.get(p.id); if (m) { r.res.group.remove(m); m.geometry.dispose(); r.pickMeshes.delete(p.id); }
    refreshGlints(r);
    state.emit && state.emit('change'); state.save && state.save();
  }

  // player hooks: E reads or takes; our prompt wins when something of ours is in reach (wraps whatever is set already)
  if (player) {
    let otherI = player.onInteract || null, otherN = player.onNear || null;
    const mineI = (t) => {
      if (story.cardOpen) { story.close(); return true; }
      const m = player.mode;
      if (m !== 'helm' && m !== 'crew' && near) { take(near); near = nearestPickup(player.position); return true; }
      return otherI ? otherI(t) : false;
    };
    const mineN = () => {
      if (otherN) otherN();
      const m = player.mode;
      if (m !== 'helm' && m !== 'crew' && near && !player.near?.boat && !player.near?.dock) player.prompt = 'E ' + near.p.label;
    };
    const homeI = homeLayer(mineI, () => otherI), homeN = homeLayer(mineN, () => otherN);   // Phase 11 (2.2): away from home the layers under ours answer
    Object.defineProperty(player, 'onInteract', { configurable: true, get: () => homeI, set: (f) => { otherI = f; } });
    Object.defineProperty(player, 'onNear', { configurable: true, get: () => homeN, set: (f) => { otherN = f; } });
  }
  if (state.on) state.on('load', () => { for (const r of recs) dispose(r); near = null; story.close(); });

  // ---- map
  function mapPlaces() {
    const out = [], rum = story.rumours();
    for (const r of recs) {
      const id = r.d.id, S = SITE_INFO[id];
      if (story.isFoundSite(id)) out.push({ id: 'ruin-' + id, kind: 'ruin', name: S.short, x: r.d.x, z: r.d.z });
      else if (rum.has(id)) {   // an approximate spot: within about 150 m
        const h = (id.charCodeAt(0) * 37 + id.length * 11) % 360 / 360 * TAU;
        out.push({ id: 'ruin-' + id, kind: 'ruin-rumour', name: S.short + '?', x: r.d.x + Math.sin(h) * 110, z: r.d.z + Math.cos(h) * 110, r: 160, always: true });
      }
    }
    return out;
  }

  // world.mapPlaces is the shared list map.js reads (guides.js adds to it too): keep our entries (id 'ruin-<site>') in step
  function syncMap() {
    if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
    const L = world.mapPlaces;
    for (let i = L.length - 1; i >= 0; i--) if (L[i] && typeof L[i].id === 'string' && L[i].id.startsWith('ruin-')) L.splice(i, 1);
    for (const m of mapPlaces()) L.push(m);
  }
  story.onChange(syncMap); findFns.push(syncMap); syncMap();

  // ---- per frame
  let findT = 0, nearT = 0;
  const _pp = new THREE.Vector3();
  const api = {
    story, sites, stats, defs: recs, mapPlaces, RUIN_LOOT,
    darkness: 0,
    collide, solidAt, boatGround,
    onFind(fn) { findFns.push(fn); return () => { const i = findFns.indexOf(fn); if (i >= 0) findFns.splice(i, 1); }; },
    onRead(fn) { readFns.push(fn); return () => { const i = readFns.indexOf(fn); if (i >= 0) readFns.splice(i, 1); }; },
    get near() { return near ? { id: near.p.id, label: near.p.label, kind: near.p.kind, x: near.p.x, y: near.p.y, z: near.p.z } : null; },
    /** Read or take a pickup by id (tests). */
    use(id) { for (const r of recs) if (r.state === 'live') for (const p of r.res.pickups) if (p.id === id) { take({ r, p }); return true; } return false; },
    pickups(id) { const r = recs.find((q) => q.d.id === id); return r && r.res ? r.res.pickups.map((p) => ({ id: p.id, kind: p.kind, label: p.label, x: p.x, y: p.y, z: p.z })) : []; },
    /** Build every site within `radius` of (x, z) right now (tests and teleports). */
    buildNow(x, z, radius = 1e9) {
      for (const r of recs) {
        if (Math.hypot(r.d.x - x, r.d.z - z) > radius || r.state === 'live') continue;
        if (r.state !== 'building') { if (building && building !== r) { building.state = 'far'; building.gen = null; building = null; } startBuild(r); }
        const saved = clock.ms; clock.ms = 1e9; clock.t0 = performance.now();
        let s; do { s = r.gen.next(); } while (!s.done);
        clock.ms = saved; r.ms = performance.now() - clock.t0; finishBuild(r, s.value);
      }
    },
    update(dt, t, focus) {
      for (const r of recs) {
        const d = Math.hypot(focus.x - r.d.x, focus.z - r.d.z);
        if (r.state === 'far' && !building && d < r.d.R + LOAD_PAD) startBuild(r);
        else if ((r.state === 'live' || r.state === 'building') && d > r.d.R + UNLOAD_PAD) dispose(r);
        if (r.beacon) r.beacon.visible = r.state !== 'live' && d < BEACON_D;
      }
      if (building) {
        clock.t0 = performance.now();
        let s;
        try { s = building.gen.next(); }
        catch (e) { console.error(`Ruins: building ${building.d.id} failed:`, e); stats.failed.push(building.d.id); building.state = 'failed'; building = null; s = null; }
        const ms = performance.now() - clock.t0; if (stats.stepLog.length < 400) stats.stepLog.push(ms); if (ms > stats.maxStepMs) { stats.maxStepMs = ms; stats.maxStepSite = building ? building.d.id + ':' + building.steps : '?'; }
        if (building) building.steps = (building.steps || 0) + 1;
        if (building) { building.ms += ms; if (s && s.done) finishBuild(building, s.value); }
      }
      stats.building = building ? building.d.id : null;
      const pp = player ? player.position : null, inWater = player && (player.mode === 'swim' || player.mode === 'dive');
      for (const r of recs) if (r.state === 'live') {
        if (r.glints) r.glints.userData.tick(t);
        if (r.res.fish) { const near2 = pp && Math.hypot(pp.x - r.d.x, pp.z - r.d.z) < r.d.R + FISH_D; r.res.fish.visible = !!near2 || !pp; if (near2) r.res.fish.userData.fishTick(dt, t, inWater ? pp : null); }
      }
      if (story.cardOpen && state.paused && menu && menu.isOpen) story.close();
      if (!player) return;
      findT -= dt;
      if (findT <= 0) {
        findT = 0.3;
        if (inWater) for (const r of recs) if (r.state === 'live' && !story.isFoundSite(r.d.id) && Math.hypot(pp.x - r.d.x, pp.z - r.d.z) < r.d.findR) markSite(r.d.id);
      }
      nearT -= dt;
      const m = player.mode;
      if (nearT <= 0) { nearT = 0.1; near = m === 'helm' || m === 'crew' ? null : nearestPickup(pp); }
      if (near && camera && !story.cardOpen) { _pp.set(near.p.x, near.p.y + 0.7, near.p.z).project(camera); ui.prompt(_pp.z < 1 ? near.p.label : null, (_pp.x + 1) / 2 * innerWidth, (1 - _pp.y) / 2 * innerHeight); }
      else ui.prompt(null);
      api.darkness = 1 - lightAt(pp);
    },
    dispose() { for (const r of recs) { dispose(r); if (r.beacon) { root.remove(r.beacon); r.beacon.geometry.dispose(); } } scene.remove(root); },
  };
  return api;
}

// ---------------------------------------------------------------------------------------------------------------------
// UI: a toast and the floating "E read ..." prompt (the fragment page itself is in story.js)
// ---------------------------------------------------------------------------------------------------------------------
function makeUI() {
  const css = document.createElement('style');
  css.textContent = `
.ru-toast { position: fixed; left: 50%; top: calc(118px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -10px); background: rgba(8, 30, 46, 0.88);
  color: #eaf7ff; padding: 10px 16px; border-radius: 10px; font: 14px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; opacity: 0; transition: opacity .3s, transform .3s;
  pointer-events: none; text-align: center; max-width: calc(100vw - 64px); z-index: 21; }
.ru-toast.show { opacity: 1; transform: translate(-50%, 0); }
.ru-toast b { color: #ffd27a; font-weight: 600; } .ru-toast span { display: block; color: #a9cbe0; font-size: 12.5px; margin-top: 2px; }
.ru-toast.warn b { color: #ffb4a0; }
.ru-prompt { position: fixed; left: 0; top: 0; transform: translate(-50%, -100%); background: rgba(8, 30, 46, 0.8); color: #eaf7ff; padding: 4px 9px; border-radius: 7px;
  font: 12.5px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; pointer-events: none; white-space: nowrap; z-index: 6; display: none; }
.ru-prompt kbd { color: #ffd27a; font: inherit; font-weight: 600; margin-right: 4px; }`;
  document.head.appendChild(css);
  const toast = document.createElement('div'); toast.className = 'ru-toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast);
  const prompt = document.createElement('div'); prompt.className = 'ru-prompt'; document.body.appendChild(prompt);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let tt = 0, last = '';
  return {
    toast(title, sub = '', warn = false) {
      toast.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`; toast.classList.toggle('warn', !!warn); toast.classList.add('show');
      clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('show'), 4200);
    },
    prompt(label, x, y) {
      if (!label) { if (last) { prompt.style.display = 'none'; last = ''; } return; }
      if (label !== last) { prompt.innerHTML = `${kbd('E')}${esc(label)}`; last = label; prompt.style.display = 'block'; }
      prompt.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`;
    },
    get text() { return toast.textContent; },
  };
}
export { FRAGMENTS };
