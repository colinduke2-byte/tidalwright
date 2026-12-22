// Tidewright seafloor geology (Phase 4, agent L): the shape of the sea floor as places you can dive.
//
//   withSeafloor()                       call BEFORE createWorld (idempotent): adds the ground mods through
//                                        terrain.addGroundMod, so groundAt and the terrain tiles include the walls, the
//                                        canyon, the dune field, the lava bench and (later, as they erupt) the lava lobes
//   createSeafloor({ scene, world, state, player, ocean, camera, danger? }) -> api
//     api.update(dt, t, focus)           streams everything near the focus (built over frames, disposed when far)
//     api.collide(p, r) -> bool          push a sphere out of the wall faces, spires, arches, caves and off the brine
//                                        lake (chain into player.collide)
//     api.solidAt(x, y, z) -> bool       for the camera boom (chain into cam.solidAt)
//     api.airAt(p) -> bool               inside an air pocket of a cave (chain into player.airAt)
//     api.places                         [{ id, name, x, z, kind, found }] like discoveries.places (journal, map)
//     api.onFind(fn), api.isFound(id), api.buildNow(x, z, r), api.stats, api.erupt(k?), api.dune (phase, items)
//
// What is here:
//   Walls        The Whalebone Wall (the trench edge off Whalebone) and the Ember Drop (off Emberpeak): the height field
//                steps down a hundred metres and more; the visible face is a mesh in front of that step (ledges,
//                overhangs, crevices, sponges and sea fans that thin with depth) and the same function is the collider.
//   The Cleft    a canyon cut into Whalebone's sandy shelf, with a rock arch across it.
//   Dunes        The Shifting Ground on the wreck plain: dunes that move a step with every saved day, covering and
//                uncovering old cargo. Fan the sand off a mound with E.
//   Lava         The Pillow Fields on a bench off Emberpeak: pillow lava, cracks that glow at night, hot shimmering
//                water, and now and then a fresh eruption that adds a lobe to the terrain for good.
//   Caves        Ember Bore (a lava tube) and the Hollow Tooth (a sea cave in a pinnacle), both with air to breathe.
//   Brine        The Brine Falls: brine too heavy to mix with the sea runs over the shelf, falls into a still lake and
//                spills on over the wall into the trench.
//   Landmarks    The Span, Cinder Arch, the Sentinel, the Organ Pipes.
// Everything saved goes into state.g.found under 'geo:...' keys (places, pickups, dug mounds, lava lobes).
import * as THREE from 'three';
import { SHARED, makeToonMaterial } from './shared.js';
import { rockLook } from './coral-look.js';
import { addGroundMod, groundModsChanged, N, fbm, sm, mix, mulberry } from './terrain.js';
import { meshSDF, pushOut, noise3, fbm3, sdSphere, sdCapsule, sdEllipsoid, smin, ssub, rockMaterial } from './poi-sdf.js';
import * as P from './poi-props.js';
import { kbd } from './controls-settings.js';   // hints show the player's chosen key
import { homeLayer } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const angDiff = (a, b) => { let d = a - b; d -= TAU * Math.round(d / TAU); return d; };
const hash1 = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------------------------------------------------------------
// Layout (all static: the ground mods are pure functions of position)
// ---------------------------------------------------------------------------------------------------------------------
const WHALE = { x: 700, z: 5700 }, EMBER = { x: -2700, z: 1500 };

// Walls: an arc around an island. a = angle from th0 (radians), u = a * R0 (metres along the lip), s = metres seaward of
// the lip. The height field steps from the plateau (s < 0) to the foot (s > 0) exactly at s = 0; the face mesh stands
// 1 to 20 m in front of that step.
const WALLS = [
  { id: 'whalewall', name: 'The Whalebone Wall', kind: 'wall', cx: WHALE.x, cz: WHALE.z, R0: 585, th0: 0, half: 0.82, fade: 0.17, top: -24, base: -150, seed: 11.3,
    style: 'lime', ledges: [{ y: -36, w: 3.6, under: 7 }, { y: -55, w: 5.2, under: 10 }, { y: -82, w: 4.2, under: 9 }, { y: -116, w: 6, under: 12 }],
    brine: { u: -150, s0: -14, ru: 26, rs: 21, lake: -44, springS: -84 } },
  { id: 'emberwall', name: 'The Ember Drop', kind: 'wall', cx: EMBER.x, cz: EMBER.z, R0: 325, th0: 6.35, half: 0.55, fade: 0.15, top: -18, base: -122, seed: 23.7,
    style: 'basalt', ledges: [{ y: -31, w: 3.2, under: 6 }, { y: -52, w: 4.6, under: 9 }, { y: -84, w: 5, under: 11 }] },
];
for (const W of WALLS) {
  W.rMin = W.R0 - 130; W.rMax = W.R0 + 245; W.rMin2 = W.rMin * W.rMin; W.rMax2 = W.rMax * W.rMax; W.len = 2 * W.half * W.R0;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let k = 0; k <= 40; k++) for (const r of [W.rMin, W.rMax]) { const th = W.th0 - W.half + 2 * W.half * k / 40, x = W.cx + Math.sin(th) * r, z = W.cz + Math.cos(th) * r; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  W.box = [x0 - 2, z0 - 2, x1 + 2, z1 + 2];
}
const wig = (W, a) => 7 * N(a * 3.1 + W.seed, 1.7) + 3 * N(a * 9.3 - W.seed, 4.1);
const _wl = { a: 0, u: 0, s: 0, d: 0 };
/** Wall coordinates of a point; false when it is outside the wall's reach. */
function wallLocal(W, x, z) {
  const dx = x - W.cx, dz = z - W.cz, d2 = dx * dx + dz * dz;
  if (d2 < W.rMin2 || d2 > W.rMax2) return false;
  const a = angDiff(Math.atan2(dx, dz), W.th0);
  if (a <= -W.half || a >= W.half) return false;
  _wl.a = a; _wl.u = a * W.R0; _wl.d = Math.sqrt(d2); _wl.s = _wl.d - W.R0 - wig(W, a);
  return true;
}
function wallWorld(W, u, s, out) { const a = u / W.R0, th = W.th0 + a, r = W.R0 + wig(W, a) + s; out.x = W.cx + Math.sin(th) * r; out.z = W.cz + Math.cos(th) * r; out.th = th; return out; }
// The Organ Pipes stand on the Ember Drop's plateau, 20 m back from the lip. They were at u = -70 until Emberpeak's flank
// collapse (islands/volcano.js) pushed a lava delta out over that stretch of the plateau and buried them under dry land
// (ground +7 m, over their -4.5 m tops); at u = 118 the plateau is still flat open water at about -19 m.
const ORGAN = { u: 118, s: -20, top: -4.5 };
wallWorld(WALLS[1], ORGAN.u, ORGAN.s, ORGAN);

// The brine works on the Whalebone Wall's plateau: a spring, a channel, a bowl holding the lake, a notch in the sill.
const riverU = (B, s) => B.u + 5 * Math.sin((s + 34) / 13);
function brineShape(B, u, s, t) {
  const du = u - B.u;
  if (du < -42 || du > 42 || s < -96) return t;
  if (s < -30 && s > -92) {   // the channel from the spring, and the spring's own little crater
    const dv = u - riverU(B, s);
    t -= 0.85 * sm(2.6, 0.9, Math.abs(dv)) * sm(-90, -85, s);
    t -= 1.3 * Math.exp(-(dv * dv + (s - B.springS) * (s - B.springS)) / 12);
  }
  const e = Math.hypot(du / B.ru, (s - B.s0) / B.rs);
  if (e < 1) {
    t = mix(t, B.lake - 2.6, sm(1, 0.6, e));
    if (s > -6) t = Math.max(t, B.lake + 0.22 - 0.8 * sm(3.4, 1.6, Math.abs(du)));   // the sill, and the notch the brine spills through
  }
  return t;
}
function plateauTop(W, x, z, a, s) {
  const t = W.top + 2.2 * N(x * 0.03 + W.seed, z * 0.03) + 0.8 * N(x * 0.11, z * 0.11);
  return W.brine ? brineShape(W.brine, a * W.R0, s, t) : t;
}
function wallMod(W, x, z, h) {
  if (!wallLocal(W, x, z)) return h;
  const a = _wl.a, s = _wl.s, e = sm(W.half, W.half - W.fade, Math.abs(a));
  let v;
  if (s < 0) { if (s < -125) return h; v = mix(h, plateauTop(W, x, z, a, s), sm(-125, -34, s) * sm(-6, -14, h)); }
  else { const lo = Math.min(h, W.base + 5 * N(x * 0.02 + 7, z * 0.02)); v = s < 130 ? lo : Math.min(h, mix(lo, h, sm(130, 235, s))); }
  return mix(h, v, e);
}
const MINERAL = new THREE.Color('#5d5236'), MINERAL2 = new THREE.Color('#2f2b25');
function wallPaint(W, x, z, h, ny, out) {
  const B = W.brine; if (!B || !wallLocal(W, x, z)) return;
  const u = _wl.u, s = _wl.s, e = Math.hypot((u - B.u) / B.ru, (s - B.s0) / B.rs);
  if (e < 1.3) out.lerp(MINERAL, 0.7 * sm(1.3, 0.85, e)).lerp(MINERAL2, 0.8 * sm(0.86, 0.66, e));   // stained rock round the lake, black below the brine
  if (s < -28 && s > -92) { const dv = Math.abs(u - riverU(B, s)); if (dv < 5) out.lerp(MINERAL, 0.75 * sm(5, 1.5, dv)); }
}

// The Cleft: a canyon cut radially into Whalebone's beach-side shelf.
const CAN = { cx: WHALE.x, cz: WHALE.z, b0: 3.6, r0: 425, r1: 650 };
const canBearing = (r) => CAN.b0 + 0.075 * Math.sin((r - 430) / 52);
const canFloor = (r) => -6.5 - 44 * Math.pow(sm(CAN.r0, 640, r), 0.75);
const canHalf = (r) => 5.5 + 2.5 * sm(430, 640, r) + 1.5 * N(r * 0.03, 9.1);
{ let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let r = CAN.r0 - 10; r <= CAN.r1 + 10; r += 10) for (const o of [-44, 44]) { const b = canBearing(r) + o / r, x = CAN.cx + Math.sin(b) * r, z = CAN.cz + Math.cos(b) * r; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  CAN.box = [x0, z0, x1, z1]; }
function canyonMod(x, z, h) {
  const dx = x - CAN.cx, dz = z - CAN.cz, r = Math.hypot(dx, dz);
  if (r < CAN.r0 - 6 || r > CAN.r1 || h > -4.5) return h;
  const v = Math.abs(angDiff(Math.atan2(dx, dz), canBearing(r)) * r), wf = canHalf(r);
  if (v > wf + 30) return h;
  const fl = canFloor(r) + 0.5 * N(x * 0.11, z * 0.11), side = v - wf;
  let c = fl;
  if (side > 0) { const rise = side / 0.34; c = fl + rise - 2.6 * sm(7, 10.5, rise) * sm(16, 11, rise) + 2.2 * N(x * 0.07 + 3, z * 0.07) * sm(0, 5, side); }
  c = mix(h, c, sm(CAN.r1, CAN.r1 - 30, r));   // fades out where the shelf has already dropped away
  return c < h ? c : h;
}

// The Shifting Ground: a dune field on the wreck plain. The dunes march along `dir` by `step` metres per day.
const DUNE = { id: 'dunes', x: 3150, z: -2830, rx: 135, rz: 95, rot: 0.5, dir: 1.1, lam: 30, step: 6.5, A: 1.75 };
DUNE.c = Math.cos(DUNE.rot); DUNE.s = Math.sin(DUNE.rot); DUNE.dx = Math.sin(DUNE.dir); DUNE.dz = Math.cos(DUNE.dir);
DUNE.box = [DUNE.x - 140, DUNE.z - 140, DUNE.x + 140, DUNE.z + 140];
const DYN = { phase: 0, items: [], lobes: [] };   // what the mods read besides position: changed in steps, then groundModsChanged
function duneMask(x, z) {
  const dx = x - DUNE.x, dz = z - DUNE.z, u = (dx * DUNE.c + dz * DUNE.s) / DUNE.rx, v = (-dx * DUNE.s + dz * DUNE.c) / DUNE.rz, q = u * u + v * v;
  return q >= 1 ? 0 : sm(1, 0.7, Math.sqrt(q));
}
/** Dune height above the flat floor at a point, for dune phase ph (whole days). */
function duneDelta(x, z, ph) {
  const m = duneMask(x, z); if (m <= 0) return 0;
  const p = x * DUNE.dx + z * DUNE.dz, r = -x * DUNE.dz + z * DUNE.dx;
  const warp = 10 * N(r * 0.011 + 3.1, p * 0.004 + 0.5) + 3.5 * N(r * 0.045, p * 0.02);
  let f = (p + warp - DUNE.step * ph) / DUNE.lam; f -= Math.floor(f);
  const prof = f < 0.7 ? sm(0, 0.7, f) : sm(1, 0.7, f);
  const amp = DUNE.A * (0.65 + 0.45 * N(x * 0.012 + 0.37 * ph, z * 0.012 - 0.21 * ph));
  return m * amp * (prof - 0.42);
}
function duneMod(x, z, h) {
  h += duneDelta(x, z, DYN.phase);
  const it = DYN.items;
  for (let i = 0; i < it.length; i++) {
    const q = it[i]; if (q.pit === 0 && q.bump === 0) continue;
    const dx = x - q.x, dz = z - q.z, r2 = dx * dx + dz * dz; if (r2 > 12) continue;
    h += q.bump * Math.exp(-r2 / 0.9) - q.pit * Math.exp(-r2 / 2.2);
  }
  return h;
}
const DUNE_SAND = new THREE.Color('#e9d9ae');
const DUNE_LAG = new THREE.Color('#8f846f');
function dunePaint(x, z, h, ny, out) {   // pale crests, a darker lag of shell grit in the troughs: the relief has to read through hazy water
  const m = duneMask(x, z); if (m <= 0) return;
  const d = duneDelta(x, z, DYN.phase) / (DUNE.A * (m > 0.05 ? m : 0.05));
  out.lerp(DUNE_SAND, 0.8 * m).lerp(DUNE_LAG, 0.6 * m * sm(-0.08, -0.38, d)).multiplyScalar(1 + 0.3 * m * clamp(d, -0.3, 0.6));
}

// The Pillow Fields: a lava bench built out from Emberpeak's flank, and the lobes later eruptions add to it.
const BENCH = { id: 'bench', th0: 3.8, half: 0.44, rIn: 252, rOut: 318, y: -22 };
BENCH.x = EMBER.x + Math.sin(BENCH.th0) * 287; BENCH.z = EMBER.z + Math.cos(BENCH.th0) * 287;
BENCH.box = [BENCH.x - 190, BENCH.z - 190, BENCH.x + 190, BENCH.z + 190];
const LOBE_SITES = [[-0.2, 301], [0.14, 296], [-0.06, 283], [0.3, 304], [-0.33, 292]].map(([a, r], k) => ({ k, x: EMBER.x + Math.sin(BENCH.th0 + a) * r, z: EMBER.z + Math.cos(BENCH.th0 + a) * r, R: 8.5 + (k % 3), H: 3.6 + 0.5 * (k % 2) }));
function benchWeight(x, z) {
  const dx = x - EMBER.x, dz = z - EMBER.z, r = Math.hypot(dx, dz);
  if (r < BENCH.rIn - 6 || r > BENCH.rOut + 8) return 0;
  const a = Math.abs(angDiff(Math.atan2(dx, dz), BENCH.th0)); if (a > BENCH.half) return 0;
  return sm(BENCH.rIn - 6, BENCH.rIn + 12, r) * sm(BENCH.rOut + 8, BENCH.rOut - 6, r) * sm(BENCH.half, BENCH.half - 0.1, a);
}
function benchMod(x, z, h) {
  const w = benchWeight(x, z);
  if (w > 0) h = mix(h, BENCH.y + 1.6 * N(x * 0.035 + 4, z * 0.035) + 0.7 * N(x * 0.13, z * 0.13), w * sm(-5, -11, h));
  const L = DYN.lobes;
  for (let i = 0; i < L.length; i++) { const q = L[i], dx = x - q.x, dz = z - q.z, r2 = dx * dx + dz * dz; if (r2 < q.R * q.R * 4) h += q.H * Math.exp(-r2 / (q.R * q.R * 0.45)) * (1 + 0.12 * N(x * 0.3, z * 0.3)); }
  return h;
}
const BASALT = new THREE.Color('#2b2a2c'), BLACKSAND = new THREE.Color('#3a3736');
function benchPaint(x, z, h, ny, out) {
  const dx = x - EMBER.x, dz = z - EMBER.z, r = Math.hypot(dx, dz), a = Math.abs(angDiff(Math.atan2(dx, dz), BENCH.th0));
  const w = sm(BENCH.rOut + 60, BENCH.rOut, r) * sm(BENCH.half + 0.22, BENCH.half, a) * sm(-3, -9, h);
  if (w > 0) out.lerp(BLACKSAND, 0.8 * w).lerp(BASALT, 0.6 * w * sm(-0.1, 0.4, N(x * 0.06, z * 0.06)));
  const L = DYN.lobes;
  for (let i = 0; i < L.length; i++) { const q = L[i], d2 = (x - q.x) * (x - q.x) + (z - q.z) * (z - q.z); if (d2 < q.R * q.R * 2.2) out.lerp(BASALT, 0.9 * sm(q.R * q.R * 2.2, q.R * q.R * 0.8, d2)); }
}

let installed = false;
/** Add the seafloor's ground mods. Call before createWorld (idempotent; createSeafloor calls it too and, when it was late, asks the tiles to rebuild). */
export function withSeafloor() {
  if (installed) return false;
  installed = true;
  for (const W of WALLS) addGroundMod((x, z, h) => wallMod(W, x, z, h), { box: W.box, paint: W.brine ? (x, z, h, ny, out) => wallPaint(W, x, z, h, ny, out) : null });
  addGroundMod(canyonMod, { box: CAN.box });
  addGroundMod(duneMod, { box: DUNE.box, paint: dunePaint });
  addGroundMod(benchMod, { box: BENCH.box, paint: benchPaint });
  return true;
}
export const SEAFLOOR_LAYOUT = { WALLS, CAN, DUNE, BENCH, LOBE_SITES, ORGAN };

// Bag items found on the sea floor (prices: catch.js LOOT_PRICES 'loot-<key>').
export const GEO_LOOT = {
  amphora:   { name: 'Old amphora', weight: 6, length: 0.7 },
  ring:      { name: 'Gold ring', weight: 0.01, length: 0.02 },
  goblet:    { name: 'Silver goblet', weight: 0.4, length: 0.18 },
  compass:   { name: 'Brass compass', weight: 0.5, length: 0.12 },
  obsidian:  { name: 'Ember glass', weight: 0.6, length: 0.15 },
  sulphur:   { name: 'Sulphur crystals', weight: 0.3, length: 0.12 },
  fireopal:  { name: 'Fire opal', weight: 0.05, length: 0.04 },
  whaletooth:{ name: 'Whale tooth', weight: 0.9, length: 0.2 },
  scrimshaw: { name: 'Scrimshaw tooth', weight: 0.9, length: 0.2 },
  brinesalt: { name: 'Brine crystal', weight: 0.4, length: 0.1 },
};

// ---------------------------------------------------------------------------------------------------------------------
// Wall faces: s = faceS(u, y) is where the rock face stands in front of the height field's step. One function draws the
// mesh and is the collider. Not a height field: under a ledge the face runs back in (an overhang), crevices cut slots.
// ---------------------------------------------------------------------------------------------------------------------
const fr = (x) => x - Math.floor(x);
function faceS(W, u, y, yT, yB) {
  const H = yT - yB, k = 1 - clamp((y - yB) / H, 0, 1);
  let f = 8.5 + 5 * k * k + 5 * fbm(u * 0.028 + W.seed, y * 0.04 - W.seed, 3) + 1.2 * N(u * 0.15, y * 0.2 + W.seed);
  for (let i = 0; i < W.ledges.length; i++) {
    const L = W.ledges[i], yL = L.y + 5 * N(u * 0.012 + i * 7.7, W.seed);
    if (y > yL + 0.4 || y < yL - L.under) continue;
    const pres = sm(-0.1, 0.25, N(u * 0.021 + i * 3.3, 5.5 + W.seed)) * sm(yT - 3, yT - 6, yL) * sm(yB + 4, yB + 8, yL);
    f += L.w * pres * sm(yL + 0.4, yL - 0.4, y) * sm(yL - L.under, yL - 1.2, y);
  }
  const cr = 1 - Math.abs(N(u * 0.05 + W.seed * 2, 0.5));
  if (cr > 0.9) f -= 5.5 * sm(0.9, 0.985, cr) * sm(yB + 8, yB + 26, y);
  if (W.style === 'basalt') f += 1.3 * Math.abs(2 * fr(u / 6 + 0.37 * Math.floor((y - yB) / 11)) - 1) - 0.65;   // columns
  const lip = sm(yT - 2.5, yT, y); f -= 2.2 * lip * lip;
  f = 1.2 + (f - 1.2) * sm(1.5, 12, H);
  return f < 1.2 ? 1.2 : f > 20 ? 20 : f;
}
const LIP_DU = 1.5;
const _lip = { t: 0, b: 0 };
function lipAt(W, u) {   // plateau height and foot height at the step (sampled once from the real ground)
  let fi = (u + W.len / 2) / LIP_DU; const n = W.yT.length - 1;
  fi = fi < 0 ? 0 : fi > n - 0.001 ? n - 0.001 : fi;
  const i = Math.floor(fi), t = fi - i;
  _lip.t = W.yT[i] + (W.yT[i + 1] - W.yT[i]) * t; _lip.b = W.yB[i] + (W.yB[i + 1] - W.yB[i]) * t;
}
/** Distance estimate to a wall's rock (negative inside): the face in front of the step, capped at the plateau height. */
function wallDist(W, x, y, z) {
  if (!wallLocal(W, x, z)) return 1e9;
  const u = _wl.u, s = _wl.s;
  if (s > 24 || s < -9) return 1e9;
  lipAt(W, u); const yT = _lip.t, yB = _lip.b;
  if (yT - yB < 1.5 || y < yB - 4) return 1e9;
  if (s < 0) return y >= yT ? Math.hypot(s, y - yT) : -s;   // behind the lip the height field is the collider; the rock skin starts at the step
  const yc = y < yT - 0.02 ? y : yT - 0.02, f = faceS(W, u, yc, yT, yB);
  const fy = (faceS(W, u, yc + 0.3, yT, yB) - faceS(W, u, yc - 0.3, yT, yB)) / 0.6, fu = (faceS(W, u + 0.5, yc, yT, yB) - faceS(W, u - 0.5, yc, yT, yB));
  const dFace = (s - f) / Math.sqrt(1 + fy * fy + fu * fu), dTop = y - yT;
  return dFace > dTop ? dFace : dTop;
}
/** Push a sphere out of a wall. The distance field does the work; where it cannot settle (a kink in the face between a
 *  crevice and the lip) the sphere is moved straight out to sea, in front of the face on both sides of it. */
function wallPush(W, p, r) {
  let hit = pushOut(W.sdf, p, r);
  // Repeat the straight-out move until the sphere is clear: beside the steep side of a crevice one step out to the face's
  // own s is not enough (the face slopes away sideways, so the rock is still nearer than s says).
  for (let it = 0; it < 4; it++) {
    const d = wallDist(W, p.x, p.y, p.z);
    if (d >= r * 0.5) return hit;
    if (!wallLocal(W, p.x, p.z) || _wl.s < 0) return hit;
    const u = _wl.u, s = _wl.s, th = W.th0 + _wl.a; let F = 0, inside = false;
    for (let k = -1; k <= 1; k++) {
      lipAt(W, u + k * 0.4); const yT = _lip.t, yB = _lip.b; if (yT - yB < 1.5 || p.y > yT + r * 0.5 || p.y < yB - 4) continue;
      inside = true; for (let j = -1; j <= 1; j++) { const f = faceS(W, u + k * 0.4, Math.min(p.y + j * 0.25, yT - 0.02), yT, yB); if (f > F) F = f; }
    }
    if (!inside) return hit;
    const ds = Math.max(F + r * 0.75 - s, r * 0.75 - d); p.x += Math.sin(th) * ds; p.z += Math.cos(th) * ds; hit = true;
  }
  return hit;
}
function wallSolid(W, x, y, z, pad) {
  if (!wallLocal(W, x, z)) return false;
  const u = _wl.u, s = _wl.s; if (s > 22 || s < -pad) return false;
  lipAt(W, u); const yT = _lip.t, yB = _lip.b;
  if (yT - yB < 1.5 || y > yT + pad || y < yB - 4) return false;
  return s < faceS(W, u, Math.min(y, yT - 0.02), yT, yB) + pad;
}

const SEG = 48, CORAL = ['#d9707e', '#e8a05a', '#9b72c4', '#6fb59c', '#e5d27a', '#d65f8d', '#f0b46a'];
const _col = new THREE.Color(), _col2 = new THREE.Color(), _w0 = { x: 0, z: 0, th: 0 };
let FAN_G = null, WHIP_G = null;
function fanG() {   // a sea fan: a ragged half disc standing in the XY plane, drawn from both sides
  if (FAN_G) return FAN_G;
  const pos = [0, 0, 0], nor = [0, 0, 1], idx = [], n = 9;
  for (let i = 0; i <= n; i++) { const a = Math.PI * (0.06 + 0.88 * i / n), r = 0.5 * (0.72 + 0.28 * hash1(i * 3.1)); pos.push(Math.cos(a) * r, Math.sin(a) * r, 0); nor.push(0, 0, 1); }
  for (let i = 1; i <= n; i++) idx.push(0, i, i + 1);
  const m = pos.length / 3;
  for (let i = 0; i < m; i++) { pos.push(pos[i * 3], pos[i * 3 + 1], -0.01); nor.push(0, 0, -1); }
  for (let i = 1; i <= n; i++) idx.push(m, m + i + 1, m + i);
  FAN_G = new THREE.BufferGeometry(); FAN_G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); FAN_G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); FAN_G.setIndex(idx);
  return FAN_G;
}
function whipG() { return WHIP_G || (WHIP_G = new THREE.CylinderGeometry(0.2, 0.5, 1, 5, 1).translate(0, 0.5, 0)); }

function wallRockColor(W, u, y, f, ny, out) {
  const d = -y, n = N(u * 0.09 + 3, y * 0.12), n2 = N(u * 0.31, y * 0.27 + 9);
  if (W.style === 'basalt') { _col.set('#6f6864').lerp(_col2.set('#4b505a'), sm(15, 90, d)); _col.multiplyScalar(1 + 0.16 * n + 0.1 * Math.abs(2 * fr(u / 6) - 1)); if (n2 > 0.45) _col.lerp(_col2.set('#7a5230'), 0.5 * sm(0.45, 0.7, n2)); }
  else { _col.set('#cbc2aa').lerp(_col2.set('#8f9ca6'), sm(18, 105, d)); _col.multiplyScalar(1 + 0.14 * n); }
  // encrusting life: bright patches near the top, thinning with depth
  const life = sm(0.18 + d * 0.006, 0.42 + d * 0.006, fbm(u * 0.11 + 5, y * 0.13 - 2, 2) + 0.25 * n2) * (1 - sm(28, 95, d));
  if (life > 0) { const ci = Math.floor(fr(N(u * 0.04 + 1, y * 0.05) * 3.1 + 0.5) * CORAL.length); _col.lerp(_col2.set(CORAL[ci]), 0.8 * life); }
  if (ny > 0.55) _col.lerp(_col2.set(W.style === 'basalt' ? '#6a645e' : '#c2b99f'), sm(0.55, 0.85, ny) * 0.8);   // silt on ledge tops
  else if (ny < -0.35) _col.multiplyScalar(0.62);                                                                 // the underside of an overhang
  out.r = _col.r; out.g = _col.g; out.b = _col.b;
}

/** One stretch of wall face as geometry arrays. lod 0: 1.5 m x 1.25 m cells with growth; lod 1: 6 m x 5 m, bare. A generator (yields on clock.over()). */
function* buildWallSegment(W, k, lod, clock, paint) {
  const u0 = -W.len / 2 + k * SEG, du = lod ? 6 : 1.5, dy = lod ? 5 : 1.25, nu = Math.round(SEG / du) + 1;
  let Hmax = 0;
  for (let i = 0; i < nu; i++) { lipAt(W, u0 + i * du); Hmax = Math.max(Hmax, _lip.t - _lip.b); }
  if (Hmax < 1.5) return null;
  const ny = Math.max(3, Math.ceil((Hmax + 2.5) / dy) + 1), rows = ny + 2, nv = nu * rows;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), lit = new Float32Array(nv), glo = new Float32Array(nv), fs = new Float32Array(nv);
  let yLo = Infinity, yHi = -Infinity;
  for (let i = 0; i < nu; i++) {
    const u = u0 + i * du; lipAt(W, u); const yT = _lip.t, yB = _lip.b, dead = yT - yB < 1.5;
    for (let j = 0; j < rows; j++) {
      const v = (i * rows + j) * 3; let s, y;
      if (dead) { s = -1; y = yB - 1 - 0.1 * (rows - j); }
      else if (j < ny) { y = yB - 2.5 + (yT - yB + 2.5) * j / (ny - 1); s = faceS(W, u, Math.min(y, yT - 0.02), yT, yB); }
      else if (j === ny) { s = -1.2; y = yT - 0.12; } else { s = -5; y = yT - 0.9; }   // the cap back onto the plateau
      wallWorld(W, u, s, _w0); pos[v] = _w0.x; pos[v + 1] = y; pos[v + 2] = _w0.z; fs[i * rows + j] = s;
      if (y < yLo) yLo = y; if (y > yHi) yHi = y;
    }
    if (clock.over()) yield;
  }
  // normals from the grid, then colour
  const P3 = (i, j, o) => pos[(i * rows + j) * 3 + o], c = { r: 0, g: 0, b: 0 };
  for (let i = 0; i < nu; i++) {
    const u = u0 + i * du; lipAt(W, u); const yT = _lip.t;
    for (let j = 0; j < rows; j++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(nu - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(rows - 1, j + 1);
      const ax = P3(i1, j, 0) - P3(i0, j, 0), ay = P3(i1, j, 1) - P3(i0, j, 1), az = P3(i1, j, 2) - P3(i0, j, 2);
      const bx = P3(i, j1, 0) - P3(i, j0, 0), by = P3(i, j1, 1) - P3(i, j0, 1), bz = P3(i, j1, 2) - P3(i, j0, 2);
      let nx = ay * bz - az * by, nY = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, nY, nz) || 1; nx /= l; nY /= l; nz /= l;
      const n = i * rows + j, v = n * 3;
      // shading normal: a sheer face would sit wholly in the toon shadow band, so it is tipped up towards the light (not on undersides)
      { const up = nY > -0.25 ? 0.8 : 0, sl = Math.hypot(nx, nY + up, nz) || 1; nor[v] = nx / sl; nor[v + 1] = (nY + up) / sl; nor[v + 2] = nz / sl; }
      const y = pos[v + 1], s = fs[n];
      if (j >= ny - 1 && paint) { paint(pos[v], pos[v + 2], yT, 1, _col); c.r = _col.r; c.g = _col.g; c.b = _col.b; }
      else wallRockColor(W, u, y, s, nY, c);
      // crevices and the backs of overhangs sit in shadow
      const fL = fs[i0 * rows + j], fR = fs[i1 * rows + j], rec = clamp(((fL + fR) * 0.5 - s) / 3, 0, 1);
      const shade = j >= ny - 1 ? 1 : (1 - 0.4 * rec) * (1 + 0.9 * sm(20, 90, -y));   // deep rock is drawn paler than it is, or the wall is lost in the dark   // in the colour, not aLight: aLight would also darken the water haze in front of a far wall
      lit[n] = 1;
      col[v] = c.r * shade; col[v + 1] = c.g * shade; col[v + 2] = c.b * shade;
    }
    if (clock.over()) yield;
  }
  const idx = [];
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < rows - 1; j++) { const a = i * rows + j, b = a + rows, c2 = a + 1, d = b + 1; idx.push(a, b, c2, b, d, c2); }
  // growth: sea fans, sponges, whips, plate corals; fewer and paler the deeper it gets
  let extra = null;
  if (!lod) {
    const b = new P.Batch(), rng = mulberry(Math.floor(W.seed * 100) + k * 31);
    for (let n = 0; n < 150; n++) {
      const u = u0 + rng() * SEG; lipAt(W, u); const yT = _lip.t, yB = _lip.b; if (yT - yB < 8) continue;
      const y = yT - 1.5 - (yT - yB - 6) * Math.pow(rng(), 2.4), d = -y, pick = rng(), sz = rng();
      if (rng() > Math.exp(-(d - 26) / 55)) continue;
      const s = faceS(W, u, y, yT, yB), sUp = faceS(W, u, y + 0.6, yT, yB), onLedge = s - sUp > 0.8;
      wallWorld(W, u, s - 0.15, _w0); const x = _w0.x, z = _w0.z, th = _w0.th;
      if (onLedge && d < 70) { wallWorld(W, u, s - 0.9, _w0); b.add(P.cylG(), _w0.x, y + 0.75, _w0.z, { sx: 1.1 + sz, sy: 0.14, sz: 0.9 + sz, color: CORAL[n % CORAL.length], jitter: 0.12 }); b.add(P.cylG(), _w0.x, y + 0.35, _w0.z, { sx: 0.3, sy: 0.75, sz: 0.3, color: '#b8ab8f' }); }
      else if (d > 80 || (d > 45 && pick < 0.45)) b.add(whipG(), x, y, z, { ry: th + Math.PI / 2, rz: 1.0 + 0.4 * rng(), sx: 0.12, sy: 1.6 + 2.2 * sz, sz: 0.12, color: d > 80 ? '#cfd6d2' : '#d9b56a', jitter: 0.08 });
      else if (pick < 0.55) b.add(fanG(), x, y, z, { ry: th + Math.PI / 2 + (rng() - 0.5) * 0.5, rz: Math.PI / 2 - 0.25 - 0.5 * rng(), sx: 1.3 + 1.5 * sz, sy: 1.2 + 1.6 * sz, sz: 1, color: ['#c9403a', '#e07a2e', '#8a4fb5', '#d8b23a'][n % 4], jitter: 0.18 });
      else if (pick < 0.78) b.add(whipG(), x, y - 0.2, z, { ry: th + Math.PI / 2, rz: 0.9, sx: 0.7 + 0.5 * sz, sy: 0.8 + 0.6 * sz, sz: 0.7 + 0.5 * sz, color: ['#8c5a3c', '#a8442f', '#6d5a8c'][n % 3], jitter: 0.12 });   // barrel sponge
      else for (let q = 0; q < 3; q++) b.add(P.cylG(), x + (rng() - 0.5) * 0.5, y + 0.3, z + (rng() - 0.5) * 0.5, { ry: th + Math.PI / 2, rz: 0.5 + 0.6 * rng(), sx: 0.16, sy: 0.7 + 0.8 * rng(), sz: 0.16, color: ['#e6c93f', '#a25ad1', '#49b6c8'][n % 3], jitter: 0.1 });   // tube sponges
      if ((n & 15) === 15 && clock.over()) yield;
    }
    if (b.pos.length) extra = b;
  }
  const ne = extra ? extra.pos.length / 3 : 0, tot = nv + ne;
  const g = new THREE.BufferGeometry();
  const cat = (a, e, w) => { if (!ne) return a; const o = new Float32Array(tot * w); o.set(a); if (e) o.set(e, nv * w); return o; };
  g.setAttribute('position', new THREE.BufferAttribute(cat(pos, extra && extra.pos, 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(cat(nor, extra && extra.nor, 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(cat(col, extra && extra.col, 3), 3));
  const L = cat(lit, null, 1); if (ne) L.fill(1, nv);
  g.setAttribute('aLight', new THREE.BufferAttribute(L, 1));
  g.setAttribute('aGlow', new THREE.BufferAttribute(cat(glo, null, 1), 1));
  if (ne) for (let i = 0; i < extra.idx.length; i++) idx.push(extra.idx[i] + nv);
  g.setIndex(tot > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, wallMaterial()); m.userData.sharedMaterial = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.name = `geo-wall-${W.id}-${k}${lod ? '-far' : ''}`; m.receiveShadow = false;
  m.userData.tris = idx.length / 3;
  return m;
}

// ---------------------------------------------------------------------------------------------------------------------
// Rock places (signed distance rock, poi-sdf.js): spires, arches, caves. Each def: { id, name, kind, x, y, z, R, box,
// findR, build*(ctx) -> { group, solid, lightAt, pickups, air, airY, tris, ticks } }.
// ---------------------------------------------------------------------------------------------------------------------
function* heightGrid(fn, x0, z0, x1, z1, step, clock) {
  const nx = Math.ceil((x1 - x0) / step) + 1, nz = Math.ceil((z1 - z0) / step) + 1, a = new Float32Array(nx * nz);
  for (let k = 0; k < nz; k++) { for (let i = 0; i < nx; i++) a[i + k * nx] = fn(x0 + i * step, z0 + k * step); if ((k & 3) === 3 && clock.over()) yield; }
  const hg = { gx: 0, gz: 0, sample(x, z) {
    let fi = (x - x0) / step, fk = (z - z0) / step;
    fi = Math.max(0, Math.min(nx - 1.001, fi)); fk = Math.max(0, Math.min(nz - 1.001, fk));
    const i = Math.floor(fi), k = Math.floor(fk), u = fi - i, v = fk - k, n = i + k * nx;
    const h00 = a[n], h10 = a[n + 1], h01 = a[n + nx], h11 = a[n + nx + 1];
    hg.gx = ((h10 - h00) * (1 - v) + (h11 - h01) * v) / step; hg.gz = ((h01 - h00) * (1 - u) + (h11 - h10) * u) / step;
    return h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v;
  } };
  return hg;
}
function pathDist(path, x, y, z, out) {   // nearest point on a polyline: out.d, out.t (0..1 along), out.y
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = dx * dx + dy * dy + dz * dz;
    const t = L > 0 ? clamp(((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / L, 0, 1) : 0;
    const d = Math.hypot(x - a.x - dx * t, y - a.y - dy * t, z - a.z - dz * t);
    if (d < best) { best = d; out.d = d; out.t = (i + t) / (path.length - 1); out.y = a.y + dy * t; }
  }
  return out;
}
const _pd = { d: 0, t: 0, y: 0 };
function setRock(out, style, x, y, z, ny, L) {
  const n = noise3(x * 0.3, y * 0.3, z * 0.3), d = -y;
  if (style === 'basalt') { _col.set('#4a4443').lerp(_col2.set('#2a2c32'), sm(8, 70, d) * 0.8 + 0.15 * n); if (n > 0.5) _col.lerp(_col2.set('#3b2f46'), 0.6); }
  else { _col.set('#a79d86').lerp(_col2.set('#55616a'), sm(10, 90, d) * 0.85 + 0.12 * n); }
  const life = sm(0.25, 0.55, noise3(x * 0.16 + 3, y * 0.16, z * 0.16) + 0.2 * n) * (1 - sm(22, 70, d)) * (L > 0.6 ? 1 : 0);
  if (life > 0) _col.lerp(_col2.set(CORAL[Math.floor(fr(noise3(x * 0.07, y * 0.07, z * 0.07) * 2.7 + 0.5) * CORAL.length)]), 0.75 * life);
  if (ny > 0.7) _col.lerp(_col2.set(style === 'basalt' ? '#625d58' : '#bdb49b'), 0.6);
  else if (ny < -0.5) _col.multiplyScalar(0.7);
  out[0] = _col.r; out[1] = _col.g; out[2] = _col.b;
}
function rockMesh(res, name) { const m = new THREE.Mesh(res.geometry, rockMaterial()); m.matrixAutoUpdate = false; m.updateMatrix(); m.name = name; return m; }
/** Drop from (x, y, z) to the first rock or ground below. */
function floorBelow(solid, ground, x, y, z) { const g = ground(x, z); for (let k = 0; k < 300; k++) { const yy = y - k * 0.15; if (yy <= g) return g; if (solid(x, yy, z) < 0.02) return yy; } return g; }
/** Scatter sea fans and sponges over a rock: marched in from outside along random horizontal rays. */
function dressRock(b, solid, cx, cz, rMax, y0, y1, n, rng) {
  for (let k = 0; k < n; k++) {
    const a = rng() * TAU, y = y1 - (y1 - y0) * Math.pow(rng(), 1.8); let r = rMax, hit = false;
    for (let q = 0; q < 60 && r > 0.5; q++, r -= 0.35) if (solid(cx + Math.sin(a) * r, y, cz + Math.cos(a) * r) < 0) { hit = true; break; }
    if (!hit || rng() > Math.exp((y + 20) / 45)) continue;
    const x = cx + Math.sin(a) * (r + 0.2), z = cz + Math.cos(a) * (r + 0.2), sz = rng();
    if (rng() < 0.6) b.add(fanG(), x, y, z, { ry: a + Math.PI / 2 + (rng() - 0.5) * 0.5, rz: Math.PI / 2 - 0.3 - 0.4 * rng(), sx: 1.1 + 1.3 * sz, sy: 1.1 + 1.4 * sz, sz: 1, color: ['#c9403a', '#e07a2e', '#8a4fb5', '#d8b23a'][k % 4], jitter: 0.18 });
    else b.add(whipG(), x, y - 0.2, z, { ry: a + Math.PI / 2, rz: 0.9, sx: 0.6 + 0.5 * sz, sy: 0.7 + 0.6 * sz, sz: 0.6 + 0.5 * sz, color: ['#8c5a3c', '#a8442f', '#6d5a8c'][k % 3], jitter: 0.12 });
  }
}

/** A free-standing spire from the floor to `top`. */
function spireDef({ id, name, x, z, top, r0, r1, style, lean = 2, seed = 1, findR = 30 }, env) {
  const base = env.ground(x, z), R = r0 + 4;
  const def = { id, name, kind: 'pinnacle', x, z, y: top, R, findR, box: { x0: x - R, x1: x + R, y0: base - 2, y1: top + 2, z0: z - R, z1: z + R } };
  def.build = function* (ctx) {
    const solid = (px, py, pz) => {
      const t = clamp((py - base) / (top - base), 0, 1), cx = x + lean * Math.sin(py * 0.031 + seed), cz = z + lean * Math.cos(py * 0.027 + seed * 2);
      const rad = mix(r0, r1, Math.pow(t, 0.7)) + 1.4 * Math.sin(py * 0.21 + seed) + 1.5 * fbm3(px * 0.13, py * 0.1, pz * 0.13);
      return -smin(-(Math.hypot(px - cx, pz - cz) - rad), top - py, 2.5);
    };
    const color = (px, py, pz, nx, ny, nz, L, out) => setRock(out, style, px, py, pz, ny, L);
    const res = yield* meshSDF({ sdf: solid, ...def.box, h: top - base > 60 ? 1.3 : 0.9, color, clock: ctx.clock });
    const group = new THREE.Group(); group.add(rockMesh(res, 'geo-' + id));
    const b = new P.Batch(); dressRock(b, solid, x, z, R, Math.max(base, top - 70), top - 1, 70, mulberry(seed * 77 + 5));
    if (ctx.clock.over()) yield;
    if (b.pos.length) group.add(b.mesh());
    return { group, solid, lightAt: null, pickups: [], tris: res.tris + b.tris };
  };
  return def;
}

/** A rock arch from foot A to foot B. */
function archDef({ id, name, ax, az, bx, bz, ay, by, rise, rad, style, seed = 1, findR = 26 }, env) {
  const path = [], n = 10;
  for (let i = 0; i <= n; i++) { const t = i / n; path.push({ x: mix(ax, bx, t), y: mix(ay, by, t) + rise * Math.sin(Math.PI * t), z: mix(az, bz, t) }); }
  const mx = (ax + bx) / 2, mz = (az + bz) / 2, R = Math.hypot(bx - ax, bz - az) / 2 + rad + 3, yTop = Math.max(ay, by) + rise + rad + 1.5, yLo = Math.min(ay, by) - rad - 1;
  const def = { id, name, kind: 'arch', x: mx, z: mz, y: yTop - rad, R, findR, box: { x0: Math.min(ax, bx) - rad - 3, x1: Math.max(ax, bx) + rad + 3, y0: yLo, y1: yTop, z0: Math.min(az, bz) - rad - 3, z1: Math.max(az, bz) + rad + 3 } };
  def.build = function* (ctx) {
    const solid = (px, py, pz) => {
      pathDist(path, px, py, pz, _pd);
      const e = Math.abs(_pd.t - 0.5) * 2;
      return _pd.d - rad * (0.72 + 0.5 * e * e) - 0.9 * fbm3(px * 0.2 + seed, py * 0.2, pz * 0.2);
    };
    const color = (px, py, pz, nx, ny, nz, L, out) => setRock(out, style, px, py, pz, ny, L);
    const res = yield* meshSDF({ sdf: solid, ...def.box, h: 0.8, color, clock: ctx.clock });
    const group = new THREE.Group(); group.add(rockMesh(res, 'geo-' + id));
    const b = new P.Batch(), rng = mulberry(seed * 91 + 3);
    for (let k = 0; k < 16; k++) {   // fans hanging under the span, sponges on top
      const p = path[1 + Math.floor(rng() * (n - 1))], under = rng() < 0.6;
      let y = p.y + (under ? -rad - 1 : rad + 1); const stepY = under ? 0.2 : -0.2;
      for (let q = 0; q < 30 && solid(p.x, y, p.z) > 0; q++) y += stepY;
      if (under) b.add(fanG(), p.x + (rng() - 0.5), y + 0.1, p.z + (rng() - 0.5), { ry: rng() * TAU, rz: Math.PI, sx: 1 + rng(), sy: 1 + 1.2 * rng(), sz: 1, color: ['#c9403a', '#e07a2e', '#8a4fb5'][k % 3], jitter: 0.18 });
      else P.coral(b, p.x + (rng() - 0.5), y - 0.1, p.z + (rng() - 0.5), 0.6 + rng() * 0.5, rng);
    }
    if (ctx.clock.over()) yield;
    group.add(b.mesh());
    return { group, solid, lightAt: null, pickups: [], tris: res.tris + b.tris };
  };
  return def;
}

/** The Organ Pipes: a cluster of basalt columns. */
function organDef({ id, name, x, z, top }, env) {
  const base = env.ground(x, z), rng = mulberry(404), cols = [];
  for (let k = 0; k < 13; k++) { const a = k * 2.4, r = 1.1 * Math.sqrt(k) * 1.55; cols.push({ x: x + Math.sin(a) * r, z: z + Math.cos(a) * r, r: 1.25 + 0.5 * rng(), top: mix(top, base + 5, Math.pow(r / 6.2, 1.4)) + (rng() - 0.5) * 2.5 }); }
  const R = 10; let lo = base; for (const c of cols) lo = Math.min(lo, env.ground(c.x, c.z));   // the box reaches the lowest floor under any column
  const def = { id, name, kind: 'pinnacle', x, z, y: top, R, findR: 24, box: { x0: x - R, x1: x + R, y0: lo - 1.5, y1: top + 2, z0: z - R, z1: z + R } };
  def.build = function* (ctx) {
    const solid = (px, py, pz) => {
      let d = 1e9;
      for (let i = 0; i < cols.length; i++) { const c = cols[i], dr = Math.hypot(px - c.x, pz - c.z) - c.r, dy = py - c.top; const q = Math.min(Math.max(dr, dy), 0) + Math.hypot(Math.max(dr, 0), Math.max(dy, 0)); if (q < d) d = q; }
      return d - 0.12;
    };
    const color = (px, py, pz, nx, ny, nz, L, out) => { setRock(out, 'basalt', px, py * 0.2, pz, ny, L); const band = 0.9 + 0.14 * Math.sin(py * 2.1 + px); out[0] *= band; out[1] *= band; out[2] *= band; };
    const res = yield* meshSDF({ sdf: solid, ...def.box, h: 0.55, color, clock: ctx.clock });
    const group = new THREE.Group(); group.add(rockMesh(res, 'geo-' + id));
    const b = new P.Batch(), r2 = mulberry(405);
    for (const c of cols) if (r2() < 0.7) P.coral(b, c.x, c.top - 0.05, c.z, 0.5 + r2() * 0.5, r2);
    group.add(b.mesh());
    return { group, solid, lightAt: null, pickups: [], tris: res.tris + b.tris };
  };
  return def;
}

/** The Hollow Tooth: a pinnacle on the Whalebone plateau with a chamber inside, air trapped under its roof. */
function toothDef({ id, name, x, z, top, mouthTh }, env) {
  const base = env.ground(x, z), R = 14, ch = { x, y: -15, z, rx: 4.6, ry: 6.5 }, airY = -11.5;
  const mx = Math.sin(mouthTh), mz = Math.cos(mouthTh);
  const tun = [{ x: x + mx * 13, y: base + 2.3, z: z + mz * 13 }, { x: x + mx * 6, y: base + 2.6, z: z + mz * 6 }, { x: x + mx * 1.5, y: ch.y - 3.5, z: z + mz * 1.5 }];
  const sky = [{ x: x - mx * 1.0, y: -9.6, z: z - mz * 1.0 }, { x: x - mx * 3.4, y: top + 1.5, z: z - mz * 3.4 }];
  const def = { id, name, kind: 'cave', x, z, y: ch.y, R, findR: 12, findIn: true, airY, box: { x0: x - R, x1: x + R, y0: base - 2, y1: top + 2, z0: z - R, z1: z + R } };
  def.build = function* (ctx) {
    const hg = yield* heightGrid(env.ground, def.box.x0 - 1, def.box.z0 - 1, def.box.x1 + 1, def.box.z1 + 1, 1, ctx.clock);
    const body = (px, py, pz) => {
      const t = clamp((py - base) / (top - base), 0, 1), rad = mix(9.6, 4.6, Math.pow(t, 0.8)) + 0.9 * Math.sin(py * 0.45) + 1.3 * fbm3(px * 0.14, py * 0.12, pz * 0.14);
      return -smin(-(Math.hypot(px - x, pz - z) - rad), top - py, 2.2);
    };
    const cavity = (px, py, pz) => {
      let d = sdEllipsoid(px, py, pz, ch.x, ch.y, ch.z, ch.rx, ch.ry, ch.rx) + 0.5 * noise3(px * 0.4, py * 0.4, pz * 0.4);
      d = smin(d, sdCapsule(px, py, pz, tun[0].x, tun[0].y, tun[0].z, tun[1].x, tun[1].y, tun[1].z, 2.0), 1.2);
      d = smin(d, sdCapsule(px, py, pz, tun[1].x, tun[1].y, tun[1].z, tun[2].x, tun[2].y, tun[2].z, 1.9), 1.2);
      return smin(d, sdCapsule(px, py, pz, sky[0].x, sky[0].y, sky[0].z, sky[1].x, sky[1].y, sky[1].z, 0.8), 0.6);
    };
    const solid = (px, py, pz) => {
      const b = body(px, py, pz), slab = Math.max(py - hg.sample(px, pz) - 0.15, b - 0.5);
      return Math.min(ssub(b, cavity(px, py, pz), 1.0), slab);
    };
    const color = (px, py, pz, nx, ny, nz, L, out) => { setRock(out, 'lime', px, py, pz, ny, L); if (L < 0.5 && ny < 0.3) { out[0] *= 0.9; out[1] *= 0.95; } };
    const res = yield* meshSDF({ sdf: solid, ...def.box, h: 0.8, color, clock: ctx.clock, decay: 0.9 });
    const group = new THREE.Group(); group.add(rockMesh(res, 'geo-' + id));
    const b = new P.Batch(), rng = mulberry(606);
    for (let k = 0; k < 26; k++) {   // stalactites under the dome
      const a = rng() * TAU, r = rng() * 3.6, sx = x + Math.sin(a) * r, sz = z + Math.cos(a) * r; let y = airY - 0.5;
      for (let q = 0; q < 40 && solid(sx, y, sz) > 0; q++) y += 0.2;
      const L = 0.5 + rng() * 1.5; b.add(P.coneG(), sx, y - L * 0.45, sz, { rx: Math.PI, sx: 0.3 + rng() * 0.3, sy: L, sz: 0.3 + rng() * 0.3, color: '#b3ac97' });
    }
    dressRock(b, solid, x, z, R, base + 1, top - 0.5, 46, rng);
    const fy = floorBelow(solid, env.ground, x - mx * 1.8, ch.y, z - mz * 1.8), fx = x - mx * 1.8, fz = z - mz * 1.8;
    b.add(P.boxG(), fx, fy + 0.25, fz, { ry: mouthTh, sx: 1.3, sy: 0.5, sz: 0.8, color: '#8f8875' });   // a flat stone someone set here
    for (const [ox, oz, rr] of [[1.6, 0.6, 0.4], [-1.5, 1.1, 2.0], [0.4, -1.9, 4.1]]) { const px = x + ox, pz = z + oz, py = floorBelow(solid, env.ground, px, ch.y, pz); b.add(whipG(), px, py - 0.1, pz, { rz: 1.25, ry: rr, sx: 0.28, sy: 2.2, sz: 0.28, color: '#e9e4d2', jitter: 0.03 }); }   // old ribs
    group.add(yield* b.meshGen(res.lightAt, ctx.clock));
    const shaft = P.lightShaft(sky[0].x, sky[1].y, sky[0].z, ch.y - ch.ry * 0.6, 0.7, 1.9, '#d8f3ff', 0.26); group.add(shaft);
    const ar = ch.rx * Math.sqrt(1 - ((airY - ch.y) / ch.ry) ** 2) + 0.4;
    const surf = new THREE.Mesh(new THREE.CircleGeometry(ar, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#bfe8f2', transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
    surf.position.set(x, airY, z); surf.renderOrder = 3; group.add(surf);
    const air = (p) => p.y > airY - 0.4 && p.y < ch.y + ch.ry + 0.5 && Math.hypot(p.x - x, p.z - z) < ar;
    const pickups = [
      { id: 'geo:tooth-scrim', x: fx, y: fy + 0.5, z: fz, kind: 'loot', loot: 'scrimshaw', label: 'take the carved whale tooth', draw: (q) => q.add(whipG(), fx, fy + 0.52, fz, { rz: 1.45, ry: mouthTh + 0.6, sx: 0.16, sy: 0.42, sz: 0.16, color: '#f1ead6', jitter: 0.02 }) },
      { id: 'geo:tooth-coins', x: x + 1.9, y: floorBelow(solid, env.ground, x + 1.9, ch.y, z - 1.2), z: z - 1.2, kind: 'money', amount: 45, label: 'pick up the coins', draw: (q) => P.coins(q, x + 1.9, floorBelow(solid, env.ground, x + 1.9, ch.y, z - 1.2), z - 1.2, 9, 0.3, mulberry(9)) },
    ];
    return { group, solid, lightAt: res.lightAt, pickups, air, airY, tris: res.tris + b.tris + 60, ticks: [shaft] };
  };
  return def;
}

/** Ember Bore: an old lava tube lying on the bench, with a collapsed skylight and a gas-blister dome that still holds air. */
function boreDef({ id, name }, env) {
  const pts = [], n = 8;
  for (let i = 0; i <= n; i++) { const t = i / n, th = BENCH.th0 - 0.12 + 0.17 * t, r = 277 + 4 * Math.sin(t * 5), x = EMBER.x + Math.sin(th) * r, z = EMBER.z + Math.cos(th) * r; pts.push({ x, y: env.ground(x, z) + 1.75, z }); }
  for (let i = 1; i < pts.length; i++) pts[i].y = clamp(pts[i].y, pts[i - 1].y - 0.5, pts[i - 1].y + 0.5);
  const end = pts[n], mouth = pts[0], dome = { x: end.x, y: end.y + 1.0, z: end.z, r: 4.1 }, airY = dome.y + 1.5;
  const mdir = { x: mouth.x - pts[1].x, z: mouth.z - pts[1].z }; { const l = Math.hypot(mdir.x, mdir.z); mdir.x /= l; mdir.z /= l; }
  const cav = [{ x: mouth.x + mdir.x * 6, y: mouth.y, z: mouth.z + mdir.z * 6 }, ...pts];
  const skyP = pts[4], crack = pts[6];
  const xs = cav.map((p) => p.x), zs = cav.map((p) => p.z);
  const box = { x0: Math.min(...xs) - 10, x1: Math.max(...xs) + 10, y0: Math.min(...pts.map((p) => p.y)) - 4, y1: dome.y + 9.5, z0: Math.min(...zs) - 10, z1: Math.max(...zs) + 10 };
  const mid = pts[4];
  const def = { id, name, kind: 'cave', x: mid.x, z: mid.z, y: mid.y, R: Math.max(box.x1 - box.x0, box.z1 - box.z0) / 2 + 2, findR: 14, box, mouth: cav[0], dome, airY };
  def.build = function* (ctx) {
    const hg = yield* heightGrid(env.ground, box.x0 - 1, box.z0 - 1, box.x1 + 1, box.z1 + 1, 1, ctx.clock);
    const mound = (px, py, pz) => {
      pathDist(pts, px, py, pz, _pd);
      const d = _pd.d - 4.7 - 0.5 * Math.sin(_pd.t * 19) - 0.9 * fbm3(px * 0.2, py * 0.2, pz * 0.2);
      return smin(d, sdSphere(px, py, pz, end.x, end.y + 1.3, end.z, 7.4) + 1.0 * fbm3(px * 0.17, py * 0.17, pz * 0.17), 2.5);
    };
    const cavity = (px, py, pz) => {
      pathDist(cav, px, py, pz, _pd);
      let d = _pd.d - 2.45 - 0.35 * noise3(px * 0.5, py * 0.5, pz * 0.5);
      d = smin(d, sdSphere(px, py, pz, dome.x, dome.y, dome.z, dome.r), 1.2);
      d = smin(d, sdCapsule(px, py, pz, skyP.x, skyP.y, skyP.z, skyP.x + 0.6, skyP.y + 9, skyP.z + 0.4, 1.15), 0.8);
      return smin(d, sdCapsule(px, py, pz, crack.x, crack.y + 1.5, crack.z, crack.x - 0.5, crack.y + 9, crack.z + 0.8, 0.75), 0.6);
    };
    const solid = (px, py, pz) => {
      const m = mound(px, py, pz), slab = Math.max(py - hg.sample(px, pz) - 0.15, m - 0.5);
      return Math.min(ssub(m, cavity(px, py, pz), 1.0), slab);
    };
    const color = (px, py, pz, nx, ny, nz, L, out) => {
      const nn = noise3(px * 0.6, py * 2.2, pz * 0.6), rope = 0.5 + 0.5 * Math.sin(py * 7 + nn * 3);
      _col.set('#2a282c').lerp(_col2.set('#46403e'), rope * 0.6 + 0.2);
      if (nn > 0.45) _col.lerp(_col2.set('#4a3552'), 0.7); else if (nn < -0.55) _col.lerp(_col2.set('#8a6a2a'), 0.7);   // glassy sheen, sulphur streaks
      if (ny > 0.75) _col.lerp(_col2.set('#57514b'), 0.7);
      out[0] = _col.r; out[1] = _col.g; out[2] = _col.b;
    };
    const res = yield* meshSDF({ sdf: solid, ...box, h: 0.8, color, clock: ctx.clock, decay: 0.9 });
    const group = new THREE.Group(); group.add(rockMesh(res, 'geo-' + id));
    const b = new P.Batch(), rng = mulberry(717);
    const fl = (px, pz, y) => floorBelow(solid, env.ground, px, y, pz);
    for (let k = 0; k < 9; k++) { const p = pts[1 + Math.floor(rng() * (n - 2))], px = p.x + (rng() - 0.5) * 2, pz = p.z + (rng() - 0.5) * 2; P.rocks(b, px, fl(px, pz, p.y) - 0.1, pz, 0.7 + rng() * 0.6, rng, '#353235'); }
    for (let k = 0; k < 18; k++) {   // lava drips from the dome
      const a = rng() * TAU, r = rng() * 3.2, sx = dome.x + Math.sin(a) * r, sz = dome.z + Math.cos(a) * r; let y = airY + 0.3;
      for (let q = 0; q < 40 && solid(sx, y, sz) > 0; q++) y += 0.2;
      const L = 0.4 + rng() * 1.1; b.add(P.coneG(), sx, y - L * 0.45, sz, { rx: Math.PI, sx: 0.25 + rng() * 0.25, sy: L, sz: 0.25 + rng() * 0.25, color: '#3a3436' });
    }
    if (ctx.clock.over()) yield;
    group.add(yield* b.meshGen(res.lightAt, ctx.clock));
    const s1 = P.lightShaft(skyP.x + 0.3, skyP.y + 8, skyP.z + 0.2, skyP.y - 1.6, 1.0, 2.1, '#d8f3ff', 0.3), s2 = P.lightShaft(crack.x - 0.2, crack.y + 8, crack.z + 0.4, crack.y - 1.6, 0.6, 1.3, '#d8f3ff', 0.22);
    group.add(s1, s2);
    // a seam in the wall that never quite cooled
    const seam = []; for (let k = 0; k < 26; k++) { const p = pts[2 + (k % 5)], a = k * 0.9; const sx = p.x + Math.sin(a) * 2.2, sz = p.z + Math.cos(a) * 2.2, sy = p.y - 0.6 + 0.9 * hash1(k); if (solid(sx, sy, sz) < 0.5) seam.push(sx, sy, sz); }
    const glow = seam.length ? P.glowPoints(seam, '#ff7a2a', 0.3, 1) : null; if (glow) group.add(glow);
    const ar = Math.sqrt(Math.max(0.5, dome.r * dome.r - (airY - dome.y) ** 2)) + 0.3;
    const surf = new THREE.Mesh(new THREE.CircleGeometry(ar, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#f2c9a0', transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
    surf.position.set(dome.x, airY, dome.z); surf.renderOrder = 3; group.add(surf);
    const air = (p) => p.y > airY - 0.4 && p.y < dome.y + dome.r + 0.5 && Math.hypot(p.x - dome.x, p.z - dome.z) < ar;
    const o = pts[7], oy = fl(o.x + 1, o.z, o.y), g2 = pts[3], gy = fl(g2.x - 0.8, g2.z + 0.6, g2.y), s3 = pts[5], sy3 = fl(s3.x, s3.z - 1, s3.y);
    const pickups = [
      { id: 'geo:bore-opal', x: o.x + 1, y: oy, z: o.z, kind: 'loot', loot: 'fireopal', label: 'take the fire opal', draw: (q) => q.add(P.sphG(), o.x + 1, oy + 0.1, o.z, { sx: 0.2, sy: 0.16, sz: 0.2, color: '#ff8a4a', jitter: 0.25 }) },
      { id: 'geo:bore-glass', x: g2.x - 0.8, y: gy, z: g2.z + 0.6, kind: 'loot', loot: 'obsidian', label: 'take the lump of ember glass', draw: (q) => P.obsidian(q, g2.x - 0.8, gy, g2.z + 0.6, 0.7) },
      { id: 'geo:bore-sulphur', x: s3.x, y: sy3, z: s3.z - 1, kind: 'loot', loot: 'sulphur', label: 'take the sulphur crystals', draw: (q) => sulphurProp(q, s3.x, sy3, s3.z - 1) },
    ];
    return { group, solid, lightAt: res.lightAt, pickups, air, airY, tris: res.tris + b.tris + 60, ticks: glow ? [s1, s2, glow] : [s1, s2] };
  };
  return def;
}
function sulphurProp(q, x, y, z) { for (let k = 0; k < 5; k++) q.add(P.coneG(), x + Math.sin(k * 1.9) * 0.12, y + 0.1, z + Math.cos(k * 1.9) * 0.12, { rx: 0.5 * Math.sin(k * 2.3), rz: 0.5 * Math.cos(k * 1.7), sx: 0.09, sy: 0.22 + 0.06 * (k % 3), sz: 0.09, color: '#e7d23c', jitter: 0.08 }); }

// ---------------------------------------------------------------------------------------------------------------------
// UI: a toast, and the floating "E ..." prompt
// ---------------------------------------------------------------------------------------------------------------------
function makeUI() {
  const doc = globalThis.document; if (!doc) return { toast() {}, prompt() {} };
  const css = doc.createElement('style');
  css.textContent = `
.geo-toast { position: fixed; left: 50%; top: calc(112px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -10px); background: rgba(8, 30, 46, 0.88);
  color: #eaf7ff; padding: 10px 16px; border-radius: 10px; font: 14px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; opacity: 0; transition: opacity .3s, transform .3s;
  pointer-events: none; text-align: center; max-width: calc(100vw - 64px); z-index: 21; }
.geo-toast.show { opacity: 1; transform: translate(-50%, 0); }
.geo-toast b { color: #ffd27a; font-weight: 600; } .geo-toast span { display: block; color: #a9cbe0; font-size: 12.5px; margin-top: 2px; }
.geo-toast.warn b { color: #ffb4a0; }
.geo-prompt { position: fixed; left: 0; top: 0; transform: translate(-50%, -100%); background: rgba(8, 30, 46, 0.8); color: #eaf7ff; padding: 4px 9px; border-radius: 7px;
  font: 12.5px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; pointer-events: none; white-space: nowrap; z-index: 6; display: none; }
.geo-prompt kbd { color: #ffd27a; font: inherit; font-weight: 600; margin-right: 4px; }`;
  doc.head.appendChild(css);
  const toast = doc.createElement('div'); toast.className = 'geo-toast'; toast.setAttribute('role', 'status'); doc.body.appendChild(toast);
  const prompt = doc.createElement('div'); prompt.className = 'geo-prompt'; doc.body.appendChild(prompt);
  let tt = 0, last = '';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return {
    last: null,
    toast(title, sub = '', warn = false) {
      this.last = { title, sub };
      toast.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`; toast.classList.toggle('warn', !!warn); toast.classList.add('show');
      clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('show'), 4200);
    },
    prompt(label, x, y) {
      if (!label) { if (last) { prompt.style.display = 'none'; last = ''; } return; }
      if (label !== last) { prompt.innerHTML = `${kbd('E')}${esc(label)}`; last = label; prompt.style.display = 'block'; }
      prompt.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// createSeafloor
// ---------------------------------------------------------------------------------------------------------------------
export function createSeafloor({ scene, world, state, player = null, ocean = null, camera = null, danger = null }) {
  const late = withSeafloor();
  const root = new THREE.Group(); root.name = 'seafloor'; scene.add(root);
  const ground = (x, z) => world.groundAt(x, z);
  const field = world.field || null;
  const baseAt = (x, z) => (field && field.baseHeight ? field.baseHeight(x, z) : ground(x, z));
  const paintAt = field && field.paint ? (x, z, h, ny, out) => field.paint(x, z, h, ny, out) : null;
  const foundMap = () => (state.g.found || (state.g.found = {}));
  const found = (id) => foundMap()[id] != null;
  const ui = makeUI();
  const clock = { t0: 0, ms: 3, over() { return performance.now() - this.t0 > this.ms; } };
  const stats = { wallHi: 0, wallLo: 0, places: 0, jobs: 0, maxStepMs: 0, tris: 0, builds: 0 };
  const findFns = [], itemFns = [];
  const env = { ground, baseAt, world };
  let simT = 0;

  // ---- build jobs: one generator at a time, the nearest first, inside a few milliseconds per frame
  let jobs = [], cur = null;
  function addJob(gen, prio, done) { const j = { gen, prio, done, dead: false }; jobs.push(j); return j; }
  function runJobs(ms = clock.ms) {
    const saved = clock.ms; clock.ms = ms; clock.t0 = performance.now();
    for (let guard = 0; guard < 200; guard++) {
      if (!cur) {
        let bi = -1, bp = Infinity;
        for (let i = 0; i < jobs.length; i++) { const j = jobs[i]; if (j.dead) continue; const p = j.prio(); if (p < bp) { bp = p; bi = i; } }
        if (bi < 0) { if (jobs.length) jobs = []; break; }
        cur = jobs[bi]; jobs.splice(bi, 1);
      }
      if (cur.dead) { cur = null; continue; }
      let r;
      try { r = cur.gen.next(); } catch (e) { console.error('Seafloor: a build failed:', e); cur = null; continue; }
      if (r.done) { const j = cur; cur = null; stats.builds++; if (!j.dead) j.done(r.value); }
      if (clock.over()) break;
    }
    const ms1 = performance.now() - clock.t0; if (ms1 > stats.maxStepMs) stats.maxStepMs = ms1;
    clock.ms = saved; stats.jobs = jobs.length + (cur ? 1 : 0);
  }
  function freeMesh(m) { if (!m) return; if (m.parent) m.parent.remove(m); m.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== rockMaterial() && !o.userData.sharedMaterial) { if (Array.isArray(o.material)) o.material.forEach((q) => q.dispose()); else o.material.dispose(); } }); }

  // ---- pickups: a set per place; E takes the nearest (wrapped into player.onInteract below)
  const pickSets = [];
  function makePickSet(group, lightAt = null) {
    const set = { list: [], meshes: new Map(), glints: null, group, lightAt, live: true,
      add(p) { set.list.push(p); if (!found(p.id) && p.draw) { const b = new P.Batch(); p.draw(b); if (b.pos.length) { const m = b.mesh(lightAt); group.add(m); set.meshes.set(p.id, m); } } },
      drop(id) { const m = set.meshes.get(id); if (m) { group.remove(m); m.geometry.dispose(); set.meshes.delete(id); } },
      glint() {
        if (set.glints) { group.remove(set.glints); set.glints.geometry.dispose(); set.glints.material.dispose(); set.glints = null; }
        const pts = []; for (const p of set.list) if (!found(p.id) && (!p.ready || p.ready())) pts.push(p.x, p.y + 0.35, p.z);
        if (pts.length) { set.glints = P.glowPoints(pts, '#fff2c4', 0.35, 1); group.add(set.glints); }
      },
      dispose() { set.live = false; const i = pickSets.indexOf(set); if (i >= 0) pickSets.splice(i, 1); } };
    pickSets.push(set); return set;
  }
  const labelOf = (p) => (typeof p.label === 'function' ? p.label() : p.label);
  function take(set, p) {
    const day = state.g.day || 1;
    if (p.use) { const keep = p.use(); if (keep !== true) return; }
    else if (p.kind === 'loot' || p.kind === 'chest') {
      const L = GEO_LOOT[p.loot];
      const full = () => ui.toast('Your bag is full', `Sell or drop something to make room for the ${L.name.toLowerCase()}.`, true);
      if (state.bagFull && state.bagFull()) return full();
      const where = state.addLoot ? state.addLoot({ speciesId: 'loot-' + p.loot, name: L.name, length: L.length, weight: L.weight, loot: p.loot }) : null;
      if (!where) return full();
      if (p.kind === 'chest') { state.addMoney(p.amount); ui.toast(`The chest held ${p.amount} coins and a ${L.name.toLowerCase()}`, 'The coins are in your purse; the rest is in your bag.'); }
      else ui.toast(`Found: ${L.name}`, p.say || 'It is in your bag. The market buys treasure.');
    } else if (p.kind === 'money') { state.addMoney(p.amount); ui.toast(`Found ${p.amount} old coins`, p.say || 'They are in your purse.'); }
    foundMap()[p.id] = day;
    set.drop(p.id); set.glint();
    for (const fn of itemFns) { try { fn({ id: p.id, kind: p.kind, loot: p.loot ?? null }); } catch (e) { console.error(e); } }
    state.emit && state.emit('change'); state.save && state.save();
  }
  let near = null;
  function nearestPickup(pos) {
    let best = null, bd = Infinity;
    for (const set of pickSets) {
      if (!set.live) continue;
      for (const p of set.list) {
        if (found(p.id) || (p.ready && !p.ready())) continue;
        const dx = pos.x - p.x, dz = pos.z - p.z; if (dx > 6 || dx < -6 || dz > 6 || dz < -6) continue;
        const d = Math.hypot(dx, (pos.y - p.y) * 0.8, dz);
        if (d < (p.reach || 2.6) && d < bd) { bd = d; best = { set, p }; }
      }
    }
    return best;
  }

  // ---- walls
  // W.yT: the plateau at the lip. W.yB: the foot, the lowest ground under the face's skirt, so the face always reaches the floor.
  for (const W of WALLS) {
    const n = Math.ceil(W.len / LIP_DU) + 1; W.yT = new Float32Array(n + 1); W.yB = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) { const u = -W.len / 2 + i * LIP_DU; wallWorld(W, u, -0.05, _w0); W.yT[i] = ground(_w0.x, _w0.z); let lo = Infinity; for (let sv = 0.05; sv < 25; sv += 4) { wallWorld(W, u, sv, _w0); lo = Math.min(lo, ground(_w0.x, _w0.z)); } W.yB[i] = lo; }
    W.sdf = (x, y, z) => wallDist(W, x, y, z);
    W.segs = [];
    for (let k = 0; k < Math.ceil(W.len / SEG); k++) { wallWorld(W, -W.len / 2 + (k + 0.5) * SEG, 5, _w0); W.segs.push({ k, x: _w0.x, z: _w0.z, hi: null, lo: null, job: null, none: false, d: 1e9 }); }
    wallWorld(W, 0, 0, _w0); W.mx = _w0.x; W.mz = _w0.z;
  }
  function dropSeg(s, which) { if (which !== 'lo' && s.job) { s.job.dead = true; s.job = null; } if (which !== 'lo' && s.hi) { freeMesh(s.hi); s.hi = null; stats.wallHi--; } if (which !== 'hi' && s.lo) { freeMesh(s.lo); s.lo = null; stats.wallLo--; } }
  let loBudget = 1;
  function updateWalls(focus, wet, all = false) {
    loBudget = all ? 99 : 1;   // far versions are cheap, but still only one a frame
    for (const W of WALLS) {
      const far = Math.hypot(focus.x - W.mx, focus.z - W.mz) > W.len / 2 + 420;
      for (const s of W.segs) {
        if (s.none) continue;
        if (far) { if (s.hi || s.lo || s.job) dropSeg(s); continue; }
        const d = s.d = Math.hypot(focus.x - s.x, focus.z - s.z);
        const needLo = d < (s.lo ? 340 : 300), needHi = wet && d < (s.hi || s.job ? 195 : 160);
        if (!needLo) { if (s.lo) dropSeg(s, 'lo'); }
        else if (!s.lo && loBudget > 0) { loBudget--; const t0 = performance.now(), g = buildWallSegment(W, s.k, 1, { over: () => false }, paintAt); const m = g.next().value; if (m) { s.lo = m; root.add(m); stats.wallLo++; } else s.none = true; stats.maxLoMs = Math.max(stats.maxLoMs || 0, performance.now() - t0); }
        if (!needHi) { if (s.hi || s.job) dropSeg(s, 'hi'); }
        else if (!s.hi && !s.job) s.job = addJob(buildWallSegment(W, s.k, 0, clock, paintAt), () => s.d, (m) => { s.job = null; if (m) { s.hi = m; root.add(m); stats.wallHi++; } else s.none = true; });
        if (s.lo) s.lo.visible = !s.hi;
      }
    }
  }

  // ---- rock places
  const whale = WALLS[0], ember = WALLS[1];
  const defs = [];
  { const p = wallWorld(whale, 120, -50, {}); defs.push(toothDef({ id: 'tooth', name: 'The Hollow Tooth', x: p.x, z: p.z, top: -5.5, mouthTh: p.th }, env)); }
  { const p = wallWorld(whale, 262, 44, {}); defs.push(spireDef({ id: 'sentinel', name: 'The Sentinel', x: p.x, z: p.z, top: -13, r0: 10, r1: 3.4, style: 'lime', seed: 3, findR: 32 }, env)); }
  { const r = 532, b = canBearing(r), cx = CAN.cx + Math.sin(b) * r, cz = CAN.cz + Math.cos(b) * r, tx = Math.cos(b), tz = -Math.sin(b), hw = canHalf(r) + (ground(cx + tx * 40, cz + tz * 40) - canFloor(r)) * 0.34 + 5;
    const ay = ground(cx - tx * hw, cz - tz * hw) - 0.5, by = ground(cx + tx * hw, cz + tz * hw) - 0.5;
    defs.push(archDef({ id: 'span', name: 'The Span', ax: cx - tx * hw, az: cz - tz * hw, bx: cx + tx * hw, bz: cz + tz * hw, ay, by, rise: 3.2, rad: 2.6, style: 'lime', seed: 5, findR: 24 }, env)); }
  defs.push(boreDef({ id: 'bore', name: 'Ember Bore' }, env));
  { const th = BENCH.th0 + 0.27, r = 289, x = EMBER.x + Math.sin(th) * r, z = EMBER.z + Math.cos(th) * r, tx = Math.cos(th), tz = -Math.sin(th);
    defs.push(archDef({ id: 'cinder', name: 'Cinder Arch', ax: x - tx * 7, az: z - tz * 7, bx: x + tx * 7, bz: z + tz * 7, ay: ground(x - tx * 7, z - tz * 7) - 0.8, by: ground(x + tx * 7, z + tz * 7) - 0.8, rise: 7.5, rad: 1.7, style: 'basalt', seed: 8, findR: 18 }, env)); }
  defs.push(organDef({ id: 'organ', name: 'The Organ Pipes', x: ORGAN.x, z: ORGAN.z, top: ORGAN.top }, env));
  const recs = defs.map((d) => ({ d, state: 'far', job: null, res: null, set: null, dist: 1e9 }));
  function finishPlace(r, res) {
    r.job = null; r.res = res; r.state = 'live'; root.add(res.group); stats.places++;
    r.set = makePickSet(res.group, res.lightAt);
    for (const p of res.pickups) r.set.add(p);
    r.set.glint();
  }
  function dropPlace(r) {
    if (r.job) { r.job.dead = true; r.job = null; }
    if (r.state === 'live') { r.set.dispose(); freeMesh(r.res.group); r.res = null; r.set = null; stats.places--; }
    r.state = 'far';
  }
  function updatePlaces(focus) {
    for (const r of recs) {
      const d = r.dist = Math.hypot(focus.x - r.d.x, focus.z - r.d.z);
      if (r.state === 'far' && d < r.d.R + 170) { r.state = 'building'; r.job = addJob(r.d.build({ clock }), () => r.dist - 60, (res) => finishPlace(r, res)); }
      else if (r.state !== 'far' && d > r.d.R + 250) dropPlace(r);
    }
  }
  const inBox = (b, x, y, z, pad) => x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad && y > b.y0 - pad && y < b.y1 + pad;

  // ---- the dune field: buried cargo, the sand overlay with ripples, fanning
  const ITEM = { amphora: { sink: 0.1, top: 0.45 }, chest: { sink: 0.2, top: 0.8 }, anchor: { sink: 0.15, top: 0.75 }, bones: { sink: 0.25, top: 0.95 }, compass: { sink: 0.02, top: 0.2 }, goblet: { sink: 0.02, top: 0.3 }, ring: { sink: 0.02, top: 0.18 } };
  const ITEM_NAME = { amphora: 'an old amphora', chest: 'the corner of a chest', anchor: 'an old anchor', bones: 'the ribs of a whale', compass: 'a brass compass', goblet: 'a silver goblet', ring: 'a gold ring' };
  { const rng = mulberry(5150), kinds = ['amphora', 'chest', 'anchor', 'bones', 'amphora', 'compass', 'amphora', 'chest', 'goblet', 'amphora', 'anchor', 'bones', 'ring', 'amphora', 'amphora', 'amphora'];
    DYN.items = [];
    for (let k = 0; k < kinds.length; k++) {
      let x = 0, z = 0;
      for (let tries = 0; tries < 60; tries++) {
        const a = rng() * TAU, q = 0.66 * Math.sqrt(rng()), u = Math.cos(a) * q * DUNE.rx, v = Math.sin(a) * q * DUNE.rz;
        x = DUNE.x + u * DUNE.c - v * DUNE.s; z = DUNE.z + u * DUNE.s + v * DUNE.c;
        if (DYN.items.every((o) => Math.hypot(o.x - x, o.z - z) > 15)) break;
      }
      const T = ITEM[kinds[k]];
      DYN.items.push({ k, id: 'geo:dune-' + k, type: kinds[k], x, z, ry: rng() * TAU, y0: baseAt(x, z) - 0.8 * duneMask(x, z) - T.sink,   // resting at the level of the deepest troughs
        top: T.top, cover: 0, pit: 0, bump: 0, st: 'deep', surf: 0 });
    } }
  function duneSync() {   // which cargo the sand covers in this dune phase, and which mounds have been fanned open
    const ph = DYN.phase;
    for (const q of DYN.items) {
      const surf = baseAt(q.x, q.z) + duneDelta(q.x, q.z, ph), dug = foundMap()['geo:dig:' + q.k] === ph + 1;
      q.cover = surf - (q.y0 + q.top);
      q.pit = dug ? clamp(q.cover + q.top - 0.12, 0, 1.9) : 0;
      q.st = dug || q.cover < -0.15 ? 'out' : q.cover < 0.8 ? 'mound' : 'deep';
      q.bump = q.st === 'mound' && q.cover > 0.05 && !found(q.id) ? 0.16 : 0;
      q.surf = surf + q.bump - q.pit;
    }
  }
  const dune = { live: false, group: null, set: null, ov: null, ovKey: '', ovJob: null, puff: null, puffT: 0, puffV: null };
  function setPhase(ph) {
    if (ph === DYN.phase && dune.synced) return;
    DYN.phase = ph; dune.synced = true; duneSync();
    groundModsChanged(...DUNE.box); dune.ovKey = '';
    if (dune.set) { for (const p of dune.set.list) if (p.fan) p.y = p.q.surf; dune.set.glint(); }
  }
  function dig(q) {
    foundMap()['geo:dig:' + q.k] = DYN.phase + 1; duneSync();
    groundModsChanged(q.x - 6, q.z - 6, q.x + 6, q.z + 6); dune.ovKey = '';
    puff(q.x, q.surf + q.pit + 0.2, q.z);
    ui.toast('You fan the sand away', `Under it: ${ITEM_NAME[q.type]}.`);
    if (dune.set) dune.set.glint();
    state.save && state.save();
  }
  function puff(x, y, z) {
    if (!dune.puff) return;
    const a = dune.puff.geometry.attributes.position, v = dune.puffV;
    for (let i = 0; i < a.count; i++) { const an = hash1(i * 1.7) * TAU, r = 0.3 + 0.9 * hash1(i * 3.3); a.setXYZ(i, x + Math.cos(an) * r * 0.4, y + 0.1 * hash1(i), z + Math.sin(an) * r * 0.4); v[i * 3] = Math.cos(an) * r * 1.6; v[i * 3 + 1] = 0.5 + 1.3 * hash1(i * 5.1); v[i * 3 + 2] = Math.sin(an) * r * 1.6; }
    a.needsUpdate = true; dune.puffT = 1.8; dune.puff.visible = true; dune.puff.material.opacity = 0.75;
  }
  function buildDunes() {
    const g = new THREE.Group(); g.name = 'geo-dunes'; root.add(g); dune.group = g; dune.live = true;
    const b = new P.Batch(), set = dune.set = makePickSet(g);
    for (const q of DYN.items) {
      const y = q.y0, T = q.type, ready = () => q.st === 'out';
      const base = { id: q.id, x: q.x, y: y + q.top * 0.5, z: q.z, ready, q };
      if (T === 'anchor') { P.anchor(b, q.x, y, q.z, q.ry, 0.9, q.k % 2 ? 'iron' : 'stone', 0.3); set.add({ ...base, kind: 'money', amount: 30 + 5 * q.k, label: 'search round the old anchor', say: 'Coins, fused to the shank. They are in your purse.' }); }
      else if (T === 'bones') { for (let i = 0; i < 6; i++) { const o = (i - 2.5) * 0.7; b.add(whipG(), q.x + Math.sin(q.ry) * o, y, q.z + Math.cos(q.ry) * o, { ry: q.ry, rz: 0.5 * (i % 2 ? 1 : -1), sx: 0.2, sy: 1.25 - 0.1 * Math.abs(i - 2.5), sz: 0.2, color: '#ebe5d2', jitter: 0.04 }); }
        b.add(P.cylG(), q.x, y + 0.12, q.z, { ry: q.ry, rx: Math.PI / 2, sx: 0.3, sy: 4.2, sz: 0.3, color: '#e4dcc6' });
        set.add({ ...base, kind: 'loot', loot: 'whaletooth', label: 'take a whale tooth', draw: (m) => m.add(whipG(), q.x + 0.4, y + 0.3, q.z + 0.3, { rz: 1.4, ry: q.ry, sx: 0.14, sy: 0.36, sz: 0.14, color: '#f3eddc', jitter: 0.02 }) }); }
      else if (T === 'chest') set.add({ ...base, kind: 'chest', amount: 140 + 20 * q.k, loot: 'ring', label: 'open the chest', draw: (m) => P.chest(m, q.x, y, q.z, q.ry, 1.05) });
      else if (T === 'amphora') set.add({ ...base, kind: 'loot', loot: 'amphora', label: 'take the amphora', draw: (m) => P.amphora(m, q.x, y, q.z, q.ry, true, 0.95, '#a2643f') });
      else if (T === 'compass') set.add({ ...base, kind: 'loot', loot: 'compass', label: 'take the brass compass', draw: (m) => P.compassProp(m, q.x, y, q.z, q.ry) });
      else if (T === 'goblet') set.add({ ...base, kind: 'loot', loot: 'goblet', label: 'take the silver goblet', draw: (m) => P.goblet(m, q.x, y, q.z) });
      else set.add({ ...base, kind: 'loot', loot: 'ring', label: 'take the gold ring', draw: (m) => m.add(P.cylG(), q.x, y + 0.05, q.z, { sx: 0.09, sy: 0.03, sz: 0.09, color: '#e3bd4e', jitter: 0.02 }) });
      set.add({ id: 'geo:fan-' + q.k, x: q.x, y: q.surf, z: q.z, fan: true, q, reach: 2.8, ready: () => q.st === 'mound' && !found(q.id), label: 'fan the sand off the mound', use: () => { dig(q); return false; } });
    }
    g.add(b.mesh()); set.glint();
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(70 * 3), 3));
    dune.puff = new THREE.Points(pg, new THREE.PointsMaterial({ color: '#eadbb0', size: 0.55, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true }));
    dune.puff.frustumCulled = false; dune.puff.visible = false; dune.puffV = new Float32Array(70 * 3); g.add(dune.puff);
  }
  function dropDunes() { if (!dune.live) return; if (dune.ovJob) { dune.ovJob.dead = true; dune.ovJob = null; } dune.set.dispose(); freeMesh(dune.group); dune.group = null; dune.set = null; dune.ov = null; dune.ovKey = ''; dune.puff = null; dune.live = false; }
  const OV = 64, OVV = OV + 1;
  function* buildOverlay(cx, cz) {   // the sand right round the diver, drawn again with ripples: the same 1 m lattice as the finest terrain tiles
    const x0 = cx - OV / 2, z0 = cz - OV / 2, W2 = OVV + 2, H = new Float32Array(W2 * W2);
    for (let j = 0; j < W2; j++) { for (let i = 0; i < W2; i++) H[j * W2 + i] = ground(x0 + i - 1, z0 + j - 1); if ((j & 7) === 7 && clock.over()) yield; }
    const pos = new Float32Array(OVV * OVV * 3), nor = new Float32Array(OVV * OVV * 3), col = new Float32Array(OVV * OVV * 3), rip = new Float32Array(OVV * OVV), idx = new Uint16Array(OV * OV * 6);
    let any = false;
    for (let j = 0; j < OVV; j++) {
      for (let i = 0; i < OVV; i++) {
        const v = j * OVV + i, p = v * 3, h = H[(j + 1) * W2 + i + 1], x = x0 + i, z = z0 + j;
        const gx = (H[(j + 1) * W2 + i + 2] - H[(j + 1) * W2 + i]) / 2, gz = (H[(j + 2) * W2 + i + 1] - H[j * W2 + i + 1]) / 2, il = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
        const e = Math.max(Math.abs(i - OV / 2), Math.abs(j - OV / 2)) / (OV / 2), fade = sm(1, 0.72, e), m = sm(0.02, 0.3, duneMask(x, z));
        pos[p] = x; pos[p + 1] = h + 0.06 - 0.5 * (1 - fade) * (1 - fade); pos[p + 2] = z;
        nor[p] = -gx * il; nor[p + 1] = il; nor[p + 2] = -gz * il;
        if (paintAt) paintAt(x, z, h, il, _col); else _col.copy(DUNE_SAND);
        col[p] = _col.r; col[p + 1] = _col.g; col[p + 2] = _col.b; rip[v] = fade * m; if (m > 0) any = true;
      }
      if ((j & 3) === 3 && clock.over()) yield;
    }
    if (!any) return null;
    let n = 0;
    for (let j = 0; j < OV; j++) for (let i = 0; i < OV; i++) {
      const a = j * OVV + i, b = a + 1, c = a + OVV, d = c + 1;
      if ((i + j + x0 + z0) & 1) { idx[n++] = a; idx[n++] = c; idx[n++] = b; idx[n++] = b; idx[n++] = c; idx[n++] = d; } else { idx[n++] = a; idx[n++] = c; idx[n++] = d; idx[n++] = a; idx[n++] = d; idx[n++] = b; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aRip', new THREE.BufferAttribute(rip, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, rippleMaterial()); mesh.matrixAutoUpdate = false; mesh.name = 'geo-dune-ripples'; mesh.userData.sharedMaterial = true; mesh.receiveShadow = true;
    return mesh;
  }
  function updateDunes(dt, focus, wet) {
    const d = Math.hypot(focus.x - DUNE.x, focus.z - DUNE.z);
    if (!dune.live && d < 330) buildDunes(); else if (dune.live && d > 420) dropDunes();
    if (!dune.live) return;
    const wantOv = wet && d < DUNE.rx + 50 && (focus.y ?? 0) < -2;
    if (wantOv) {
      const cx = Math.round(focus.x / 8) * 8, cz = Math.round(focus.z / 8) * 8, key = cx + ',' + cz + ',' + DYN.phase;
      if (key !== dune.ovKey && !dune.ovJob) {
        dune.ovJob = addJob(buildOverlay(cx, cz), () => -50, (m) => { dune.ovJob = null; dune.ovKey = key; if (!dune.live) { if (m) freeMesh(m); return; } if (dune.ov) freeMesh(dune.ov); dune.ov = m; if (m) dune.group.add(m); });
      }
    }
    if (dune.ov) dune.ov.visible = wantOv;
    RIPPLE.phase.value = DYN.phase * 1.7 + simT * 0.04;
    if (dune.puffT > 0) {
      dune.puffT -= dt; const a = dune.puff.geometry.attributes.position, v = dune.puffV, k = Math.exp(-dt * 2.2);
      for (let i = 0; i < a.count; i++) { v[i * 3] *= k; v[i * 3 + 1] = v[i * 3 + 1] * k - 0.25 * dt; v[i * 3 + 2] *= k; a.array[i * 3] += v[i * 3] * dt; a.array[i * 3 + 1] += v[i * 3 + 1] * dt; a.array[i * 3 + 2] += v[i * 3 + 2] * dt; }
      a.needsUpdate = true; dune.puff.material.opacity = 0.75 * clamp(dune.puffT / 1.2, 0, 1); dune.puff.material.size = 0.55 + 0.6 * (1.8 - dune.puffT);
      if (dune.puffT <= 0) dune.puff.visible = false;
    }
  }

  // ---- the lava bench off Emberpeak: pillow lava, fissures, hot water, eruptions
  const volc = { live: false, job: null, group: null, chunks: [], lobe: null, set: null, shim: null, bub: null, erBub: null, halo: null };
  const er = { state: 'idle', k: -1, t: 0, wait: -1, hurtT: 0, warnT: 0, count: 0 };
  const LOBE_N = 30;
  const _m4 = new THREE.Matrix4(), _q4 = new THREE.Quaternion(), _e3 = new THREE.Euler(), _s3 = new THREE.Vector3(), _p3 = new THREE.Vector3(), _c3 = new THREE.Color();
  const lobeH = (S, x, z) => S.H * Math.exp(-((x - S.x) ** 2 + (z - S.z) ** 2) / (S.R * S.R * 0.45));
  const lobeActive = (k) => DYN.lobes.includes(LOBE_SITES[k]);
  function placeLobe(k, grow, heat) {   // the pile of pillows on lobe k: grow 0..1 while it erupts, then it sits on the new ground
    const S = LOBE_SITES[k], M = volc.lobe; if (!M) return;
    const active = lobeActive(k), hA = M.geometry.attributes.aHeat;
    for (let i = 0; i < LOBE_N; i++) {
      const n = k * LOBE_N + i, a = hash1(n * 1.31) * TAU, r = S.R * 1.12 * Math.sqrt(hash1(n * 2.77)), x = S.x + Math.sin(a) * r, z = S.z + Math.cos(a) * r, s = (1.0 + 1.5 * hash1(n * 4.1)) * (0.2 + 0.8 * grow);
      const g = ground(x, z), y = active ? g : g + lobeH(S, x, z) * grow - 0.6 * (1 - grow);
      _e3.set(0.3 * (hash1(n * 5.3) - 0.5), a * 3, 0.3 * (hash1(n * 6.7) - 0.5)); _q4.setFromEuler(_e3);
      _s3.set(s * (0.9 + 0.5 * hash1(n * 7.9)), grow > 0 ? s * 0.62 : 0, s * (0.9 + 0.5 * hash1(n * 8.3))); _p3.set(x, y + 0.15 * s, z);
      M.setMatrixAt(n, _m4.compose(_p3, _q4, _s3)); hA.array[n] = heat * (0.75 + 0.25 * hash1(n * 9.1));
    }
    M.instanceMatrix.needsUpdate = true; hA.needsUpdate = true;
  }
  function addLobeLoot(k) {
    const S = LOBE_SITES[k];
    for (let j = 0; j < 3; j++) {
      const a = k * 2.1 + j * 2.2, r = S.R * 1.02, x = S.x + Math.sin(a) * r, z = S.z + Math.cos(a) * r, y = ground(x, z), loot = j === 2 ? 'sulphur' : 'obsidian';
      volc.set.add({ id: `geo:lobe-${k}-${j}`, x, y, z, kind: 'loot', loot, label: loot === 'sulphur' ? 'take the sulphur crystals' : 'take the ember glass', say: 'Still warm. It is in your bag.',
        draw: (q) => (loot === 'sulphur' ? sulphurProp(q, x, y, z) : P.obsidian(q, x, y, z, a)) });
    }
    volc.set.glint();
  }
  function* buildVolcano() {
    const g = new THREE.Group(); g.name = 'geo-lava';
    const rng = mulberry(888), NC = 8, lists = Array.from({ length: NC }, () => []), avoid = defs.filter((d) => d.id === 'bore' || d.id === 'cinder').map((d) => d.box);
    for (let tries = 0; tries < 1600; tries++) {
      const a = (rng() * 2 - 1) * BENCH.half * 0.97, r = mix(BENCH.rIn + 3, BENCH.rOut + 2, rng()), x = EMBER.x + Math.sin(BENCH.th0 + a) * r, z = EMBER.z + Math.cos(BENCH.th0 + a) * r;
      const s = 0.7 + 1.7 * rng() * rng(), ry = rng() * TAU, tilt = rng(), heat = 0.1 + 0.55 * Math.pow(rng(), 3), shade = rng();
      if (fbm(x * 0.045 + 2, z * 0.045, 2) < -0.12 + 0.3 * rng()) continue;
      if (avoid.some((b) => x > b.x0 + 4 && x < b.x1 - 4 && z > b.z0 + 4 && z < b.z1 - 4)) continue;
      if (LOBE_SITES.some((S) => Math.hypot(x - S.x, z - S.z) < S.R * 1.3)) continue;
      lists[Math.min(NC - 1, Math.floor((a / BENCH.half + 1) / 2 * NC))].push({ x, y: ground(x, z), z, s, ry, tilt, heat, shade });
      if ((tries & 63) === 63 && clock.over()) yield;
    }
    const PG = pillowGeo(), mat = lavaMaterial();
    const inst = (count, name) => {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', PG.attributes.position); geo.setAttribute('normal', PG.attributes.normal); if (PG.index) geo.setIndex(PG.index);
      geo.setAttribute('aHeat', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
      const m = new THREE.InstancedMesh(geo, mat, count); m.name = name; m.userData.sharedMaterial = true; m.castShadow = false; m.receiveShadow = true; return m;
    };
    volc.chunks = [];
    for (let c = 0; c < NC; c++) {
      const L = lists[c]; if (!L.length) continue;
      const m = inst(L.length, 'geo-pillows'), hA = m.geometry.attributes.aHeat;
      L.forEach((q, i) => {
        _e3.set(0.25 * (q.tilt - 0.5), q.ry, 0.25 * (0.5 - q.tilt)); _q4.setFromEuler(_e3); _s3.set(q.s * (0.9 + 0.5 * q.tilt), q.s * 0.78, q.s * (1.4 - 0.5 * q.tilt)); _p3.set(q.x, q.y + 0.14 * q.s, q.z);
        m.setMatrixAt(i, _m4.compose(_p3, _q4, _s3)); hA.array[i] = q.heat;
        m.setColorAt(i, _c3.set(q.shade < 0.12 ? '#5a3f33' : '#3a3839').multiplyScalar(0.75 + 0.5 * q.shade));
      });
      m.computeBoundingSphere(); m.userData.c = m.boundingSphere.center.clone(); m.userData.r = m.boundingSphere.radius; g.add(m); volc.chunks.push(m);
      if (clock.over()) yield;
    }
    volc.lobe = inst(LOBE_SITES.length * LOBE_N, 'geo-lobes'); volc.lobe.frustumCulled = false;
    for (let i = 0; i < volc.lobe.count; i++) volc.lobe.setColorAt(i, _c3.set('#2e2c2e').multiplyScalar(0.8 + 0.4 * hash1(i * 3.7)));
    g.add(volc.lobe);
    for (let k = 0; k < LOBE_SITES.length; k++) placeLobe(k, lobeActive(k) ? 1 : 0, 0.35);
    // fissures: long cracks that glow, with shimmering water and thin bubble streams above them
    const fb = { pos: [], nor: [], heat: [], idx: [] }, vents = [];
    for (let f = 0; f < 6; f++) {
      let a = (rng() * 2 - 1) * BENCH.half * 0.8, r = mix(BENCH.rIn + 14, BENCH.rOut - 8, rng()), da = (rng() < 0.5 ? 1 : -1) * 0.011, px = 0, pz = 0, py = 0, has = false;
      for (let sgm = 0; sgm < 26; sgm++) {
        const x = EMBER.x + Math.sin(BENCH.th0 + a) * r, z = EMBER.z + Math.cos(BENCH.th0 + a) * r, y = ground(x, z) + 0.07;
        if (has) { const dx = x - px, dz = z - pz, l = Math.hypot(dx, dz) || 1, nx = -dz / l * 0.09, nz = dx / l * 0.09, b0 = fb.pos.length / 3;
          fb.pos.push(px - nx, py, pz - nz, px + nx, py, pz + nz, x - nx, y, z - nz, x + nx, y, z + nz); for (let q = 0; q < 4; q++) { fb.nor.push(0, 1, 0); fb.heat.push(0.9); }
          fb.idx.push(b0, b0 + 1, b0 + 2, b0 + 1, b0 + 3, b0 + 2); }
        if (sgm % 11 === 4) vents.push(x, y, z);
        px = x; pz = z; py = y; has = true; a += (da + (rng() - 0.5) * 0.008) * 0.45; r += (rng() - 0.5) * 2.2;
      }
    }
    { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(fb.pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(fb.nor, 3)); geo.setAttribute('aHeat', new THREE.Float32BufferAttribute(fb.heat, 1)); geo.setIndex(fb.idx);
      const m = new THREE.Mesh(geo, lavaMaterial('#17110f')); m.name = 'geo-fissures'; m.userData.sharedMaterial = true; m.matrixAutoUpdate = false; g.add(m); }
    volc.vents = vents;
    volc.shim = shimmerMesh(vents); g.add(volc.shim);
    volc.bub = bubbleMesh(vents, 9, 14, 0.5); g.add(volc.bub);
    volc.erBub = bubbleMesh([0, 0, 0], 160, 26, 1); volc.erBub.visible = false; g.add(volc.erBub);
    volc.halo = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: '#ff6a1a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    volc.halo.visible = false; volc.halo.renderOrder = 4; g.add(volc.halo);
    return g;
  }
  function finishVolcano(g) {
    volc.job = null; volc.group = g; volc.live = true; root.add(g);
    volc.set = makePickSet(g);
    const spots = [[-0.3, 268, 'sulphur'], [0.22, 300, 'obsidian'], [0.02, 262, 'sulphur']];
    spots.forEach(([a, r, loot], i) => { const x = EMBER.x + Math.sin(BENCH.th0 + a) * r, z = EMBER.z + Math.cos(BENCH.th0 + a) * r, y = ground(x, z);
      volc.set.add({ id: 'geo:bench-' + i, x, y, z, kind: 'loot', loot, label: loot === 'sulphur' ? 'take the sulphur crystals' : 'take the ember glass', draw: (q) => (loot === 'sulphur' ? sulphurProp(q, x, y, z) : P.obsidian(q, x, y, z, a)) }); });
    for (let k = 0; k < LOBE_SITES.length; k++) if (lobeActive(k)) addLobeLoot(k);
    volc.set.glint();
  }
  function dropVolcano() {
    if (volc.job) { volc.job.dead = true; volc.job = null; }
    if (!volc.live) return;
    if (er.state !== 'idle') { er.state = 'idle'; er.wait = -1; }   // an eruption nobody is near to see is put off
    volc.set.dispose(); freeMesh(volc.group); volc.group = null; volc.lobe = null; volc.chunks = []; volc.live = false;
  }
  function hurtPlayer(amount) {
    const dg = api.danger || danger;
    if (dg && typeof dg.hurt === 'function') dg.hurt(amount, { by: 'the eruption', text: 'The eruption scalded you' });
    else ui.toast('Scalded', 'The water round the lava is boiling. Get clear.', true);
    er.count++;
  }
  function startEruption(k) {
    er.state = 'rumble'; er.t = 0; er.k = k; er.hurtT = 0;
    const S = LOBE_SITES[k], y = ground(S.x, S.z);
    volc.erBub.position.set(S.x, y, S.z); volc.erBub.visible = true; volc.erBub.material.uniforms.uOn.value = 0;
    volc.halo.position.set(S.x, y + 1, S.z); volc.halo.visible = true;
    ui.toast('The seabed is shaking', 'Something is pushing up through the lava field. Keep well clear of the glow.', true);
    if (player) player.say('The sea floor is trembling.', simT);
  }
  const ER = { rumble: 14, erupt: 22, cool: 36, push: 17, burn: 8.5 };
  function updateVolcano(dt, t, focus, wet) {
    const d = Math.hypot(focus.x - BENCH.x, focus.z - BENCH.z);
    if (!volc.live && !volc.job && d < 380) volc.job = addJob(buildVolcano(), () => d - 80, finishVolcano);
    else if ((volc.live || volc.job) && d > 480) dropVolcano();
    if (!volc.live) return;
    const camWet = SHARED.uw.value.x > 0.5;
    // under water nothing shows past about 100 m; from the boat the near field shows through the surface
    for (const m of volc.chunks) { const cd = Math.hypot(focus.x - m.userData.c.x, focus.z - m.userData.c.z) - m.userData.r; m.visible = camWet ? cd < 78 : cd < 60; }
    volc.lobe.count = (DYN.lobes.length + (er.state !== 'idle' ? 1 : 0)) ? LOBE_SITES.length * LOBE_N : 0;
    volc.shim.material.uniforms.uTime.value = t; volc.bub.material.uniforms.uTime.value = t; volc.erBub.material.uniforms.uTime.value = t;
    if (volc.set.glints) volc.set.glints.userData.tick(t);
    // eruptions: rare, only with somebody near to see them, and never two in a day
    if (er.state === 'idle') {
      const k = LOBE_SITES.findIndex((S, i) => !found('geo:lobe:' + i));
      if (k < 0 || d > 300) return;
      const day = state.g.day || 1; let last = 0; for (let i = 0; i < LOBE_SITES.length; i++) last = Math.max(last, foundMap()['geo:lobe:' + i] || 0);
      if (last >= day) return;
      if (er.wait < 0) er.wait = last ? 300 + 420 * hash1(day * 3.3 + k) : 70 + 110 * hash1(day * 1.7 + k);
      er.wait -= dt; if (er.wait <= 0) { er.wait = -1; startEruption(k); }
      return;
    }
    er.t += dt;
    const S = LOBE_SITES[er.k], gy = ground(S.x, S.z), uOn = volc.erBub.material.uniforms.uOn;
    if (er.state === 'rumble') {
      const k = er.t / ER.rumble; uOn.value = 0.15 + 0.5 * k;
      volc.halo.scale.setScalar(2 + 5 * k); volc.halo.material.opacity = (0.1 + 0.25 * k) * (0.75 + 0.25 * Math.sin(t * 9));
      if (er.t >= ER.rumble) { er.state = 'erupt'; er.t = 0; er.hurtT = 3; /* the first seconds only push: nobody is burned for having been slow */ ui.toast('Eruption', 'Lava is breaking out on the sea floor. Stay back.', true); }
    } else if (er.state === 'erupt') {
      const k = clamp(er.t / ER.erupt, 0, 1); uOn.value = 1;
      placeLobe(er.k, sm(0, 1, k), 1);
      volc.halo.scale.setScalar(7 + 5 * k); volc.halo.material.opacity = 0.42 * (0.8 + 0.2 * Math.sin(t * 11));
      if (er.t >= ER.erupt) { er.state = 'cool'; er.t = 0; }
    } else if (er.state === 'cool') {
      const k = clamp(er.t / ER.cool, 0, 1); uOn.value = 0.6 * (1 - k);
      placeLobe(er.k, 1, mix(1, 0.4, k)); volc.halo.material.opacity = 0.3 * (1 - k);
      if (er.t >= ER.cool) {
        foundMap()['geo:lobe:' + er.k] = state.g.day || 1; DYN.lobes.push(S);
        groundModsChanged(S.x - S.R * 2.2, S.z - S.R * 2.2, S.x + S.R * 2.2, S.z + S.R * 2.2);
        placeLobe(er.k, 1, 0.4); addLobeLoot(er.k);
        volc.erBub.visible = false; volc.halo.visible = false; er.state = 'idle'; er.wait = -1;
        ui.toast('The lava has set', 'A new lobe of pillow lava. Minerals have crystallised round its edge.');
        state.save && state.save();
      }
    }
    // the hot zone: pushed back by the boiling water, burned only right at the vent
    if (player && (player.mode === 'dive' || player.mode === 'swim') && (er.state === 'erupt' || (er.state === 'cool' && er.t < 12))) {
      const p = player.position, dx = p.x - S.x, dy = p.y - (gy + 2), dz = p.z - S.z, dist = Math.hypot(dx, dy, dz), R = er.state === 'erupt' ? ER.push : ER.push * 0.6;
      if (dist < R) {
        const hd = Math.hypot(dx, dz) || 1, sp = (1 - dist / R) * 9 + 1.5;
        p.x += dx / hd * sp * dt; p.z += dz / hd * sp * dt; if (p.y < -1.5) p.y += 0.25 * sp * dt;
        er.warnT -= dt; if (er.warnT <= 0) { er.warnT = 4; player.say('Too hot. The water is pushing you back.', simT); }
        er.hurtT -= dt;
        if (dist < ER.burn && er.state === 'erupt' && er.hurtT <= 0) { er.hurtT = 1.2; hurtPlayer(0.12); }
      }
    }
  }

  // ---- the brine: spring, river, the fall into the bowl, the lake, the fall over the wall
  const BR = whale.brine, brine = { live: false, group: null, set: null, crabs: null, crabData: [], mats: [], bounceT: 0 };
  { const p = wallWorld(whale, BR.u, BR.s0, {}); BR.x = p.x; BR.z = p.z; }
  function inLake(x, z) {
    if (Math.abs(x - BR.x) > 34 || Math.abs(z - BR.z) > 34) return false;
    if (!wallLocal(whale, x, z)) return false;
    const e = Math.hypot((_wl.u - BR.u) / BR.ru, (_wl.s - BR.s0) / BR.rs);
    return e < 1 && _wl.s < -1.2 && ground(x, z) < BR.lake;   // the lake ends at the lip: beyond it the brine falls
  }
  function shorePoint(phi, out, lift = 0.12) {   // where the lake meets the bowl's side, on a ray from its middle
    let lo = 0.3, hi = 1.0;
    for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; wallWorld(whale, BR.u + Math.cos(phi) * m * BR.ru, BR.s0 + Math.sin(phi) * m * BR.rs, out); if (ground(out.x, out.z) < BR.lake + lift) lo = m; else hi = m; }
    wallWorld(whale, BR.u + Math.cos(phi) * hi * BR.ru, BR.s0 + Math.sin(phi) * hi * BR.rs, out); out.y = ground(out.x, out.z); out.e = hi; return out;
  }
  function buildBrine() {
    const g = new THREE.Group(); g.name = 'geo-brine'; root.add(g); brine.group = g; brine.live = true;
    const W = whale, w = {};
    // the lake: flat, still, a mirror
    { const pos = [], sh = [], idx = [], n = 34, id = new Int32Array((n + 1) * (n + 1)).fill(-1);
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const u = BR.u + (i / n * 2 - 1) * BR.ru, s = BR.s0 + (j / n * 2 - 1) * BR.rs; wallWorld(W, u, s, w);
        const dep = BR.lake - ground(w.x, w.z); if (dep < -0.9 || s > -0.6) continue;
        id[j * (n + 1) + i] = pos.length / 3; pos.push(w.x, BR.lake, w.z); sh.push(clamp(dep / 0.7, 0, 1));
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = id[j * (n + 1) + i], b = id[j * (n + 1) + i + 1], c = id[(j + 1) * (n + 1) + i], d = id[(j + 1) * (n + 1) + i + 1]; if (a < 0 || b < 0 || c < 0 || d < 0) continue; idx.push(a, b, c, b, d, c); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aShore', new THREE.Float32BufferAttribute(sh, 1)); geo.setIndex(idx);
      const mat = lakeMaterial(); brine.mats.push(mat);
      const m = new THREE.Mesh(geo, mat); m.name = 'geo-brine-lake'; m.renderOrder = 2; m.matrixAutoUpdate = false; g.add(m); brine.lake = m; }
    // the flowing brine: a ribbon from the spring down the channel, down the bowl's side, across the lake's far sill and down the wall
    const rb = { pos: [], uv: [], al: [], idx: [] };
    const strip = (pts) => {   // pts: [x, y, z, halfWidth, alpha, nx, nz]
      let len = 0; const b0 = rb.pos.length / 3;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
        if (i) len += Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
        let tx = p[5], tz = p[6];
        if (tx == null) { const dx = q[0] - o[0], dz = q[2] - o[2], l = Math.hypot(dx, dz) || 1; tx = -dz / l; tz = dx / l; }
        rb.pos.push(p[0] - tx * p[3], p[1], p[2] - tz * p[3], p[0] + tx * p[3], p[1], p[2] + tz * p[3]); rb.uv.push(-1, len, 1, len); rb.al.push(p[4], p[4]);
        if (i) { const a = b0 + i * 2 - 2; rb.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
    };
    { const pts = []; let sEnd = -40;
      for (let s = BR.springS; s <= -4; s += 1) {
        const u = s < -30 ? riverU(BR, s) : mix(riverU(BR, -30), BR.u, sm(-30, -22, s)); wallWorld(W, u, s, w);
        const gy = ground(w.x, w.z); if (gy < BR.lake + 0.1) { sEnd = s; pts.push([w.x, BR.lake + 0.05, w.z, 1.9, 0]); break; }
        pts.push([w.x, gy + 0.28, w.z, s < -80 ? 0.5 + 0.3 * (s - BR.springS) : 1.5 + 0.5 * sm(-40, -25, s), sm(BR.springS, BR.springS + 3, s) * 0.9]);
      }
      strip(pts); brine.fallTop = sEnd; }
    { const pts = [], ut = Math.cos(w.th = wallWorld(W, BR.u, 0, w).th), uz = -Math.sin(w.th);
      for (let s = -8; s <= 1.2; s += 1.2) { wallWorld(W, BR.u, s, w); pts.push([w.x, Math.max(ground(w.x, w.z), s > 0 ? -1e9 : BR.lake - 0.5) + 0.3, w.z, 1.5, sm(-8, -5, s) * 0.9, ut, uz]); }
      lipAt(W, BR.u); const yT = _lip.t, yB = _lip.b; let run = 1.2;
      for (let y = yT - 0.3; y > Math.max(yB + 6, yT - 84); y -= 1.5) {
        run = Math.max(run - 0.12, faceS(W, BR.u, y, yT, yB) + 0.45); wallWorld(W, BR.u, run, w);
        const k = (yT - y) / 84; pts.push([w.x, y, w.z, 1.6 + 2.6 * k, 0.92 * sm(1, 0.35, k), ut, uz]);
      }
      strip(pts); }
    { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(rb.pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(rb.uv, 2)); geo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(rb.al, 1)); geo.setIndex(rb.idx);
      const mat = flowMaterial(); brine.mats.push(mat);
      const m = new THREE.Mesh(geo, mat); m.name = 'geo-brine-flow'; m.renderOrder = 3; m.matrixAutoUpdate = false; m.frustumCulled = false; g.add(m); }
    // life at the edge: mussels crowd the shore line, tube worms stand in clumps, and nothing at all lives in the brine
    const b = new P.Batch(), rng = mulberry(4401), sp = {}, glow = [], set = brine.set = makePickSet(g);
    for (let i = 0; i < 150; i++) {
      const phi = rng() * TAU; shorePoint(phi, sp, 0.1 + 0.9 * rng() * rng());
      if (ground(sp.x, sp.z) > BR.lake + 1.6) continue;
      const s = 0.22 + 0.3 * rng();
      b.add(P.sphG(), sp.x + (rng() - 0.5) * 0.7, sp.y + 0.05, sp.z + (rng() - 0.5) * 0.7, { ry: rng() * TAU, rz: 0.5 * (rng() - 0.5), sx: s, sy: s * 0.5, sz: s * 0.55, color: rng() < 0.3 ? '#4d4a63' : '#2d2f45', jitter: 0.12 });
    }
    for (let c = 0; c < 9; c++) {
      const phi = c / 9 * TAU + rng(); shorePoint(phi, sp, 0.7 + 0.5 * rng());
      for (let k = 0; k < 7; k++) { const x = sp.x + (rng() - 0.5) * 1.5, z = sp.z + (rng() - 0.5) * 1.5, y = ground(x, z), h = 0.5 + 0.9 * rng(), tl = 0.25 * (rng() - 0.5);
        b.add(P.cylG(), x, y + h / 2, z, { rz: tl, sx: 0.07, sy: h, sz: 0.07, color: '#e9e4d6', jitter: 0.05 });
        b.add(P.sphG(), x - Math.sin(tl) * h * 0.5, y + h, z, { sx: 0.1, sy: 0.16, sz: 0.1, color: '#c8343a', jitter: 0.1 }); }
      if (c % 3 === 0) glow.push(sp.x, sp.y + 0.5, sp.z);
    }
    for (let i = 0; i < 26; i++) { shorePoint(rng() * TAU, sp, 0.05); glow.push(sp.x + (rng() - 0.5) * 2, BR.lake + 0.1 + 0.5 * rng(), sp.z + (rng() - 0.5) * 2); }
    g.add(b.mesh());
    brine.glow = P.glowPoints(glow, '#9fffe6', 0.2, 1); g.add(brine.glow);
    // pale crabs walk the shore
    { const NCR = 9, geo = new THREE.SphereGeometry(1, 7, 5), mat = makeToonMaterial({ color: '#efe6da', key: 'geo-crab' });
      brine.crabs = new THREE.InstancedMesh(geo, mat, NCR); brine.crabs.name = 'geo-brine-crabs'; brine.crabs.frustumCulled = false; g.add(brine.crabs);
      brine.crabData = Array.from({ length: NCR }, (_, i) => ({ phi: i / NCR * TAU + rng(), v: (rng() < 0.5 ? -1 : 1) * (0.012 + 0.012 * rng()), lift: 0.25 + 0.5 * rng(), ph: rng() * 9 })); }
    // salt crystals growing where the brine laps the rock
    [0.6, 2.5, 4.4].forEach((phi, i) => { shorePoint(phi, sp, 0.35); const x = sp.x, y = sp.y, z = sp.z;
      set.add({ id: 'geo:brine-salt-' + i, x, y, z, kind: 'loot', loot: 'brinesalt', label: 'break off a brine crystal', say: 'Heavy, clear and bitter. It is in your bag.',
        draw: (q) => { for (let k = 0; k < 6; k++) q.add(P.boxG(), x + Math.sin(k * 2.2) * 0.14, y + 0.12, z + Math.cos(k * 2.2) * 0.14, { rx: 0.5 * Math.sin(k * 3.1), rz: 0.5 * Math.cos(k * 1.7), ry: k, sx: 0.09, sy: 0.3 + 0.05 * k, sz: 0.09, color: '#dff3f2', jitter: 0.05 }); } }); });
    set.glint();
  }
  function dropBrine() { if (!brine.live) return; brine.set.dispose(); for (const m of brine.mats) m.dispose(); brine.mats = []; freeMesh(brine.group); brine.group = null; brine.crabs = null; brine.live = false; }
  const _sp = {};
  function updateBrine(dt, t, focus) {
    const d = Math.hypot(focus.x - BR.x, focus.z - BR.z);
    if (!brine.live && d < 300) buildBrine(); else if (brine.live && d > 380) dropBrine();
    if (!brine.live) return;
    brine.group.visible = SHARED.uw.value.x > 0.5 || d < 60;
    if (!brine.group.visible) return;
    for (const m of brine.mats) m.uniforms.uTime.value = t;
    brine.glow.userData.tick(t); if (brine.set.glints) brine.set.glints.userData.tick(t);
    if (d < 120) {
      brine.crabData.forEach((c, i) => {
        const walk = Math.sin(t * 0.21 + c.ph) > -0.3 ? 1 : 0; c.phi += c.v * walk * dt;
        shorePoint(c.phi, _sp, c.lift);
        _e3.set(0, -c.phi + (c.v > 0 ? 0 : Math.PI), 0); _q4.setFromEuler(_e3); _s3.set(0.2, 0.08, 0.14); _p3.set(_sp.x, _sp.y + 0.09 + 0.015 * walk * Math.sin(t * 9 + c.ph), _sp.z);
        brine.crabs.setMatrixAt(i, _m4.compose(_p3, _q4, _s3));
      });
      brine.crabs.instanceMatrix.needsUpdate = true;
    }
  }

  // ---- collision, camera and air
  let airNow = null, airSaid = 0;
  /** Push a sphere (p, r) out of the walls, the rock places and the brine. Returns true when it moved p. */
  function collide(p, r = 0.45) {
    let hit = false;
    for (const W of WALLS) { const b = W.box; if (p.x < b[0] || p.x > b[2] || p.z < b[1] || p.z > b[3]) continue; if (!wallPush(W, p, r)) continue; hit = true;
      // pinched between the face and the floor at its foot: settle on the floor and clear the face again, so the caller's own ground clamp cannot lift the diver back into the rock
      for (let k = 0; k < 2; k++) { const gy = ground(p.x, p.z) + r; if (p.y >= gy) break; p.y = gy; if (!wallPush(W, p, r)) break; } }
    for (const rc of recs) {
      if (rc.state !== 'live' || !rc.res.solid || !inBox(rc.d.box, p.x, p.y, p.z, r + 0.5)) continue;
      if (pushOut(rc.res.solid, p, r)) hit = true;
      if (rc.res.air && rc.res.air(p) && p.y > rc.res.airY - 0.15) { p.y = rc.res.airY - 0.15; }   // the pocket's own water surface: head in the air, body in the water
    }
    if (p.y < BR.lake + 0.4 && p.y > BR.lake - 3 && inLake(p.x, p.z)) {   // brine is far denser than sea water: a diver floats on it
      p.y = BR.lake + 0.4; hit = true;
      if (player && p === player.position && simT - brine.bounceT > 25) { brine.bounceT = simT; ui.toast('You cannot sink into the brine', 'It is so salty and heavy that you float on it like a cork. Nothing lives in it.'); }
    }
    return hit;
  }
  /** True when a point is inside rock or within `pad` of it (for the camera: cam.solidAt calls it with three arguments). */
  function solidAt(x, y, z, pad = 0.3) {
    for (const W of WALLS) { const b = W.box; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue; if (wallSolid(W, x, y, z, pad)) return true; }
    for (const rc of recs) if (rc.state === 'live' && rc.res.solid && inBox(rc.d.box, x, y, z, 0.5) && rc.res.solid(x, y, z) < pad) return true;
    return false;
  }
  /** True when a point is in the air trapped inside a cave. */
  function airAt(p) {
    for (const rc of recs) if (rc.state === 'live' && rc.res.air && rc.res.air(p)) return true;
    return false;
  }

  // ---- places for the map and the journal
  const placeDefs = [
    { id: 'whalewall', name: whale.name, kind: 'wall', x: whale.mx, z: whale.mz, say: 'The shelf ends here. Below you the rock drops more than a hundred metres into the trench.',
      test: (p) => p.y < -8 && wallNear(whale, p) },
    { id: 'emberwall', name: ember.name, kind: 'wall', x: ember.mx, z: ember.mz, say: 'Black columns of basalt, straight down into the dark.', test: (p) => p.y < -8 && wallNear(ember, p) },
    { id: 'cleft', name: 'The Cleft', kind: 'canyon', x: CAN.cx + Math.sin(canBearing(540)) * 540, z: CAN.cz + Math.cos(canBearing(540)) * 540, say: 'A canyon cut into the shelf. It runs out to the deep.',
      test: (p) => { const dx = p.x - CAN.cx, dz = p.z - CAN.cz, r = Math.hypot(dx, dz); return r > 450 && r < 630 && p.y < -9 && Math.abs(angDiff(Math.atan2(dx, dz), canBearing(r)) * r) < canHalf(r) + 6; } },
    { id: 'dunes', name: 'The Shifting Ground', kind: 'dunes', x: DUNE.x, z: DUNE.z, say: 'The dunes here move a little every day. What they cover today they may uncover tomorrow.', test: (p) => p.y < -5 && duneMask(p.x, p.z) > 0.2 },
    { id: 'bench', name: 'The Pillow Fields', kind: 'lava', x: BENCH.x, z: BENCH.z, say: 'Pillow lava, still warm in places. If the seabed shakes, get clear.', test: (p) => p.y < -8 && benchWeight(p.x, p.z) > 0.5 },
    { id: 'brine', name: 'The Brine Falls', kind: 'brine', x: BR.x, z: BR.z, say: 'A lake under the sea. The brine in it is too heavy to mix with the water above.', test: (p) => p.y < -26 && Math.hypot(p.x - BR.x, p.z - BR.z) < 40 },
    ...defs.map((d) => ({ id: d.id, name: d.name, kind: d.kind, x: d.x, z: d.z, say: d.say || '', test: (p) => Math.hypot(p.x - d.x, p.z - d.z) < d.findR && p.y < (d.box ? d.box.y1 + 12 : 0) })),
  ];
  function wallNear(W, p) { if (!wallLocal(W, p.x, p.z)) return false; const e = sm(W.half, W.half - W.fade, Math.abs(_wl.a)); return e > 0.6 && _wl.s > -4 && _wl.s < 45; }
  const places = placeDefs.map((d) => ({ id: 'geo-' + d.id, name: d.name, x: d.x, z: d.z, kind: d.kind, get found() { return found('geo:place:' + d.id); } }));
  let findT = 0, nearT = 0;
  const _pp = new THREE.Vector3();

  // ---- E and the prompt: ours first, then whoever had the hooks before (discoveries, crew)
  if (player) {
    const wrap = (key, make) => {
      const prev = Object.getOwnPropertyDescriptor(player, key);
      const prevGet = () => (prev && prev.get ? prev.get.call(player) : holder.v), holder = { v: prev && !prev.get ? prev.value : null };
      const mine = homeLayer(make(prevGet), prevGet);   // Phase 11 (2.2): away from home the layers under ours answer
      Object.defineProperty(player, key, { configurable: true, enumerable: true, get: () => mine, set: (f) => { if (prev && prev.set) prev.set.call(player, f); else holder.v = f; } });
    };
    wrap('onInteract', (prev) => (t) => {
      const m = player.mode;
      if (m !== 'helm' && m !== 'crew' && near) { take(near.set, near.p); near = nearestPickup(player.position); return true; }
      const f = prev(); return f ? f(t) : false;
    });
    wrap('onNear', (prev) => () => {
      const f = prev(); if (f) f();
      const m = player.mode;
      if (m !== 'helm' && m !== 'crew' && near && !player.near?.boat && !player.near?.dock) player.prompt = 'E ' + labelOf(near.p);
    });
  }

  // ---- saved state
  function sync(first) {
    DYN.lobes = LOBE_SITES.filter((S) => found('geo:lobe:' + S.k));
    dune.synced = false; setPhase(Math.max(0, (state.g.day || 1) - 1));
    if (!first) {   // another save was loaded: rebuild what depends on it
      dropDunes(); dropVolcano(); dropBrine(); for (const r of recs) dropPlace(r);
      er.state = 'idle'; er.wait = -1;
      groundModsChanged(...BENCH.box);
    }
  }
  sync(true);
  if (late) { for (const W of WALLS) groundModsChanged(...W.box); groundModsChanged(...CAN.box); groundModsChanged(...BENCH.box); }
  if (state.on) state.on('load', () => sync(false));

  const api = {
    THREE, places, layout: SEAFLOOR_LAYOUT, stats, defs, recs, dyn: DYN, eruption: er, ui,
    collide, solidAt, airAt,
    danger,   // danger.js when the page has it (set api.danger later if it is created after us)
    isFound: (id) => found(id) || found('geo:place:' + String(id).replace(/^geo-/, '')),
    onFind(fn) { findFns.push(fn); }, onItem(fn) { itemFns.push(fn); },
    /** What the seafloor is drawing now: { tris, calls } over its visible meshes (before frustum culling). */
    drawn() { let n = 0, calls = 0; root.traverseVisible((o) => { if (!o.isMesh && !o.isPoints) return; calls++; if (o.isPoints) return; const g = o.geometry, c = g.index ? g.index.count : g.attributes.position.count; n += c / 3 * (o.isInstancedMesh ? o.count : 1); }); return { tris: Math.round(n), calls }; },
    /** Test and debug: start the eruption of lobe k now (the lava field must be streamed in). */
    erupt(k = LOBE_SITES.findIndex((S, i) => !found('geo:lobe:' + i))) { if (!volc.live || er.state !== 'idle' || k < 0 || found('geo:lobe:' + k)) return false; startEruption(k); return true; },
    setPhase, dig, dune, volc, brine, duneItems: () => DYN.items, wallDist: (i, x, y, z) => wallDist(WALLS[i], x, y, z), faceAt: (i, u, y) => { const W = WALLS[i]; lipAt(W, u); return { s: faceS(W, u, Math.min(y, _lip.t - 0.02), _lip.t, _lip.b), yT: _lip.t, yB: _lip.b }; },
    wallWorld: (i, u, s) => wallWorld(WALLS[i], u, s, {}), wallLocal: (i, x, z) => (wallLocal(WALLS[i], x, z) ? { ..._wl } : null),
    /** Build everything within r of a point now (tests and screenshots). */
    buildNow(x, z, y = -10) { const f = { x, y, z }; for (let i = 0; i < 400; i++) { step(0, simT, f, true); runJobs(50); if (!jobs.length && !cur) break; } },
    update(dt, t, focus) { step(dt, t, focus, false); },
  };
  function step(dt, t, focus, sync2) {
    simT = t;
    const day = Math.max(0, (state.g.day || 1) - 1); if (day !== DYN.phase) setPhase(day);
    const wet = !player || player.mode === 'dive' || player.mode === 'swim' || SHARED.uw.value.x > 0.5 || sync2;
    const f = player && !sync2 && (player.mode === 'dive' || player.mode === 'swim') ? player.position : focus;
    updateWalls(focus, wet, sync2); updatePlaces(focus); updateDunes(dt, f, wet); updateVolcano(dt, t, focus, wet); updateBrine(dt, t, focus);
    if (!sync2) runJobs();
    for (const r of recs) if (r.state === 'live') { if (r.res.ticks) for (const o of r.res.ticks) if (o.userData.tick) o.userData.tick(t); if (r.set.glints) r.set.glints.userData.tick(t); }
    if (dune.live && dune.set.glints) dune.set.glints.userData.tick(t);
    if (!player || sync2) return;
    const pos = player.position, m = player.mode, inWater = m === 'swim' || m === 'dive';
    findT -= dt;
    if (findT <= 0 && inWater) {
      findT = 0.3;
      for (let i = 0; i < placeDefs.length; i++) {
        const d = placeDefs[i]; if (found('geo:place:' + d.id) || !d.test(pos)) continue;
        foundMap()['geo:place:' + d.id] = state.g.day || 1; state.save && state.save();
        ui.toast(`You found ${/^The /.test(d.name) ? 'the ' + d.name.slice(4) : d.name}`, d.say);
        for (const fn of findFns) { try { fn(places[i]); } catch (e) { console.error(e); } }
      }
      const a = airAt(pos); if (a && !airNow && simT - airSaid > 30) { airSaid = simT; ui.toast('Air', 'A pocket of air is trapped under the rock. You can breathe here.'); } airNow = a;
    }
    nearT -= dt;
    if (nearT <= 0) { nearT = 0.1; near = m === 'helm' || m === 'crew' ? null : nearestPickup(pos); }
    if (near && camera) { _pp.set(near.p.x, near.p.y + 0.7, near.p.z).project(camera); ui.prompt(_pp.z < 1 ? labelOf(near.p) : null, (_pp.x + 1) / 2 * innerWidth, (1 - _pp.y) / 2 * innerHeight); }
    else ui.prompt(null);
  }
  return api;
}

// ---------------------------------------------------------------------------------------------------------------------
// Materials and small effect meshes
// ---------------------------------------------------------------------------------------------------------------------
const RIPPLE = { dir: { value: new THREE.Vector2(DUNE.dx, DUNE.dz) }, phase: { value: 0 } };
let _ripMat = null;
function rippleMaterial() {
  if (_ripMat) return _ripMat;
  _ripMat = makeToonMaterial({ vertexColors: true, key: 'geo-ripple', onShader(sh) {
    sh.uniforms.uRipDir = RIPPLE.dir; sh.uniforms.uRipPhase = RIPPLE.phase;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float aRip;\nvarying float vRip;\nvarying vec3 vRipW;\nvoid main() {\n  vRip = aRip; vRipW = position;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying float vRip; varying vec3 vRipW; uniform vec2 uRipDir; uniform float uRipPhase;
      float geoRipW() { float rp = dot(vRipW.xz, uRipDir); float rc = dot(vRipW.xz, vec2(-uRipDir.y, uRipDir.x)); return rp * 4.6 + 1.9 * sin(rc * 0.33 + rp * 0.09) + 0.8 * sin(rc * 1.1 + 2.0) + uRipPhase; }
      void main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float geoRipK = vRip * (1.0 - smoothstep(14.0, 44.0, length(vViewPosition)));
        diffuseColor.rgb *= 1.0 - 0.3 * geoRipK * (0.5 - 0.5 * sin(geoRipW()));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 geoVd = normalize((viewMatrix * vec4(uRipDir.x, 0.0, uRipDir.y, 0.0)).xyz); normal = normalize(normal - geoVd * (0.9 * geoRipK * cos(geoRipW()))); }`);
  } });
  _ripMat.polygonOffset = true; _ripMat.polygonOffsetFactor = -2; _ripMat.polygonOffsetUnits = -2;
  return _ripMat;
}

// The wall faces: the rock material's look, plus the side light a sheer face gets from the open water in front of it.
// Without it a wall below 30 m is the same dark blue as the water and cannot be read at all.
let _wallMat = null;
function wallMaterial() {
  if (_wallMat) return _wallMat;
  return (_wallMat = makeToonMaterial({ vertexColors: true, key: 'geo-wall', onShader(sh) {
    rockLook(sh, true);
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
      if (uTwUw.x > 0.5) { float gd = length(vTwWorld - cameraPosition);
        gl_FragColor.rgb += diffuseColor.rgb * vec3(0.03, 0.125, 0.19) * uTwClarity * exp(-gd * 0.014) * (0.55 + 0.45 * clamp(vTwNormal.y * 0.5 + 0.5, 0.0, 1.0)); }`);
  } }));
}
const _lavaMats = {};
function lavaMaterial(color = '#ffffff') {
  if (_lavaMats[color]) return _lavaMats[color];
  const mat = makeToonMaterial({ color, key: 'geo-lava', onShader(sh) {
    sh.uniforms.uGeoNight = SHARED.night;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float aHeat;\nvarying float vHeat;\nvarying vec3 vLavaP;\nvoid main() {\n  vHeat = aHeat; vLavaP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vHeat; varying vec3 vLavaP; uniform float uGeoNight;\nvoid main() {')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        { vec3 gq = vLavaP * 3.4;
          float gc = abs(sin(gq.x * 1.7 + 1.3 * sin(gq.z * 2.1)) * sin(gq.y * 2.3 + gq.x) + 0.5 * sin(gq.z * 3.9 + 1.7 * sin(gq.y * 1.3)));
          float crack = smoothstep(0.2, 0.0, gc);
          float gl = vHeat * crack * (0.22 + 0.78 * uGeoNight) + smoothstep(0.62, 1.0, vHeat) * (0.55 + 0.45 * crack);
          float gf = uTwUw.x > 0.5 ? exp(-length(vTwWorld - cameraPosition) * uTwUw.y) : exp(-max(-vTwWorld.y, 0.0) / 7.0);
          gl_FragColor.rgb += vec3(1.0, 0.36, 0.07) * gl * gf * 1.9; }`);
  } });
  return (_lavaMats[color] = mat);
}
let _pillow = null;
function pillowGeo() {
  if (_pillow) return _pillow;
  const g = new THREE.SphereGeometry(1, 7, 5), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < -0.25) p.setY(i, -0.25 + (y + 0.25) * 0.2); }
  g.computeVertexNormals();
  return (_pillow = g);
}
const UW_FOG_GLSL = `uniform vec4 uTwUw; uniform vec3 uTwUwFog[3];
  vec3 geoFog(vec3 c, vec3 wp) { if (uTwUw.x < 0.5) return c; vec3 to = wp - cameraPosition; float d = length(to); float up = to.y / max(d, 0.001);
    vec3 f = up > 0.0 ? mix(uTwUwFog[1], uTwUwFog[0], smoothstep(0.0, 1.0, up)) : mix(uTwUwFog[1], uTwUwFog[2], smoothstep(0.0, 1.0, -up)); return mix(c, f, 1.0 - exp(-d * uTwUw.y)); }
  float geoFogK(vec3 wp) { return uTwUw.x < 0.5 ? 1.0 : exp(-length(wp - cameraPosition) * uTwUw.y); }`;
/** Columns of shimmering hot water above the vents (two crossed quads each). */
function shimmerMesh(vents) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < vents.length; i += 3) for (let k = 0; k < 2; k++) {
    const x = vents[i], y = vents[i + 1], z = vents[i + 2], dx = k ? 0.9 : 0, dz = k ? 0 : 0.9, b = pos.length / 3, h = 7.5;
    pos.push(x - dx, y, z - dz, x + dx, y, z + dz, x - dx * 1.8, y + h, z - dz * 1.8, x + dx * 1.8, y + h, z + dz * 1.8); uv.push(-1, 0, 1, 0, -1, 1, 1, 1); idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uTwUw: SHARED.uw, uTwUwFog: SHARED.uwFog },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
    fragmentShader: `uniform float uTime; varying vec2 vUv; varying vec3 vW; ${UW_FOG_GLSL}
      void main(){ float w = sin(vW.y * 5.0 - uTime * 3.1 + 3.0 * sin(vW.y * 1.3 + uTime + vUv.x * 2.0)) * 0.5 + 0.5;
        float a = (1.0 - vUv.x * vUv.x) * (1.0 - vUv.y) * smoothstep(0.0, 0.08, vUv.y) * (0.05 + 0.13 * w * w);
        gl_FragColor = vec4(vec3(0.82, 0.95, 1.0), a * geoFogK(vW)); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  m.name = 'geo-shimmer'; m.renderOrder = 5; m.frustumCulled = false; m.matrixAutoUpdate = true;
  return m;
}
/** Bubble streams: `per` bubbles above each base point, rising `height` metres and starting again. uOn 0..1 = how many are out. */
function bubbleMesh(bases, per, height, on) {
  const n = bases.length / 3 * per, pos = new Float32Array(n * 3), seed = new Float32Array(n * 3), spread = per > 40 ? 5 : 0.35;
  for (let i = 0; i < n; i++) { const b = Math.floor(i / per) * 3, a = hash1(i * 1.9) * TAU, r = spread * Math.sqrt(hash1(i * 2.3));
    pos[i * 3] = bases[b] + Math.cos(a) * r; pos[i * 3 + 1] = bases[b + 1]; pos[i * 3 + 2] = bases[b + 2] + Math.sin(a) * r; seed[i * 3] = hash1(i * 3.1); seed[i * 3 + 1] = hash1(i * 4.7); seed[i * 3 + 2] = hash1(i * 6.1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOn: { value: on }, uH: { value: height }, uTwUw: SHARED.uw },
    vertexShader: `attribute vec3 aSeed; uniform float uTime; uniform float uOn; uniform float uH; varying float vA;
      void main(){ float k = fract(aSeed.x + uTime * (0.09 + 0.07 * aSeed.y)); vec3 p = position; p.y += k * uH; p.x += 0.35 * k * sin(uTime * 2.1 + aSeed.z * 40.0); p.z += 0.35 * k * cos(uTime * 1.7 + aSeed.y * 40.0);
        vec4 wp = modelMatrix * vec4(p, 1.0); if (wp.y > -0.2) k = 1.0; vec4 mv = viewMatrix * wp; gl_Position = projectionMatrix * mv;
        vA = step(aSeed.z, uOn) * smoothstep(0.0, 0.06, k) * (1.0 - smoothstep(0.75, 1.0, k)) * exp(mv.z * 0.02);
        gl_PointSize = (0.07 + 0.1 * aSeed.y) * (0.6 + 0.8 * k) * 900.0 / max(-mv.z, 0.5); }`,
    fragmentShader: 'varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5 || vA < 0.01) discard; float ring = smoothstep(0.5, 0.36, r) * (0.35 + 0.65 * smoothstep(0.2, 0.46, r)); gl_FragColor = vec4(vec3(0.86, 0.96, 1.0), ring * vA * 0.7); }',
    transparent: true, depthWrite: false, fog: false }));
  m.name = 'geo-bubbles'; m.frustumCulled = false; m.renderOrder = 6;
  return m;
}
/** The brine lake's surface: dark, dead still, mirroring the water above it. */
function lakeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uTwUw: SHARED.uw, uTwUwFog: SHARED.uwFog },
    vertexShader: 'attribute float aShore; varying float vShore; varying vec3 vW; void main(){ vShore = aShore; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
    fragmentShader: `uniform float uTime; varying float vShore; varying vec3 vW; ${UW_FOG_GLSL}
      void main(){ vec3 v = normalize(cameraPosition - vW); float nv = clamp(v.y, 0.0, 1.0);
        float fres = 0.12 + 0.88 * pow(1.0 - nv, 3.0);
        vec3 deep = vec3(0.012, 0.035, 0.045);
        vec3 sky = mix(uTwUwFog[1], uTwUwFog[0], 0.75) * 1.15;
        float slow = 0.5 + 0.5 * sin(vW.x * 0.35 + 0.07 * uTime) * sin(vW.z * 0.29 - 0.05 * uTime);
        vec3 c = mix(deep, sky, fres) + vec3(0.05, 0.11, 0.1) * slow * (1.0 - nv) * 0.6;
        float edge = smoothstep(0.0, 0.25, vShore) * (1.0 - smoothstep(0.25, 0.75, vShore));
        c += vec3(0.04, 0.16, 0.17) * (0.35 + 0.65 * fres);   // a cold light of its own, so it reads in the dark of the bowl
        c += vec3(0.5, 0.85, 0.8) * edge * 0.7;   // the pale line where brine meets sea water
        gl_FragColor = vec4(geoFog(c, vW), smoothstep(0.0, 0.3, vShore) * 0.96); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
}
/** Flowing brine: a heavy, milky, slow sheet with a shimmer in it. uv.x = across (-1..1), uv.y = metres along the flow. */
function flowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uTwUw: SHARED.uw, uTwUwFog: SHARED.uwFog },
    vertexShader: 'attribute float aAlpha; varying float vA; varying vec2 vUv; varying vec3 vW; void main(){ vA = aAlpha; vUv = uv; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
    fragmentShader: `uniform float uTime; varying float vA; varying vec2 vUv; varying vec3 vW; ${UW_FOG_GLSL}
      void main(){ float l = vUv.y - uTime * 0.55;
        float st = 0.5 + 0.5 * sin(l * 1.6 + 2.2 * sin(vUv.x * 3.0 + l * 0.35));
        float fine = 0.5 + 0.5 * sin(l * 7.0 + vUv.x * 9.0 + 2.0 * sin(l * 0.9));
        float sh = pow(0.5 + 0.5 * sin(l * 3.1 + vUv.x * 14.0 + uTime * 0.8), 6.0);
        float side = 1.0 - smoothstep(0.45, 1.0, abs(vUv.x));
        vec3 c = mix(vec3(0.16, 0.33, 0.36), vec3(0.62, 0.86, 0.84), 0.35 * st + 0.2 * fine) + vec3(0.5) * sh * 0.5;
        gl_FragColor = vec4(geoFog(c, vW), vA * side * (0.5 + 0.3 * st + 0.2 * sh)); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
}
