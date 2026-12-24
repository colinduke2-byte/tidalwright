// Tidewright underwater places, treasure and dive gear (Phase 3, agent K).
//
//   withDiscoveries(kinds) -> kinds      wrap the island generators BEFORE createWorld: carves the blue hole into Palm Ring's
//                                        lagoon and the lava tube and temple terrace into Emberpeak's flank (groundAt and
//                                        the terrain tiles then include them). Without it those three places are skipped.
//   createDiscoveries({ scene, world, state, player, ocean, camera, market }) -> api
//     api.update(dt, t, focus)           streams places in near the focus (built over frames, disposed when far)
//     api.places                         [{ id, name, x, z, kind, found }] for the journal and the map; api.isFound(id)
//     api.notes                          [{ id, n, title, text, found }] the captain's notes, in story order
//     api.onFind(fn)                     fn(place) when a place is found for the first time; api.onItem(fn) fn(item) on pickup
//     api.collide(pos, r) -> bool        push a sphere out of cave rock (player.js calls it while swimming and diving)
//     api.airAt(pos) -> bool             inside an air pocket below the sea (the diving bell)
//     api.solidAt(x, y, z) -> bool       for the camera boom
//     api.boatGround(x, z) -> number|null rock that stands above the water (the sea stack): the boat treats it as land
//     api.breathSeconds()                breath with fins, breath training and the air tank
//     api.darkness                       0..1: how dark it is where the player is (deep in a cave = 1), for the dive light
//
// Places are hand placed against atlas islands and sited at build time from the real seabed (world.groundAt), so they
// follow the island shapes. Rock is a signed distance function (poi-sdf.js): one function draws the rock and is the
// collider. Every pickup is saved in state.g.found so nothing respawns.
import * as THREE from 'three';
import { fallbackShape } from './terrain.js';
import { ISLANDS } from './atlas.js';
import { meshSDF, pushOut, noise3, fbm3, sdSphere, sdCapsule, sdBox, sdEllipsoid, smin, ssub, rockMaterial } from './poi-sdf.js';
import * as P from './poi-props.js';
import { kbd } from './controls-settings.js';   // hints show the player's chosen key
import { homeLayer } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside
import { toolPic } from './shop-pics.js';   // a small picture for each thing on sale

const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));
const TAU = Math.PI * 2;
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const dir = (b) => ({ x: Math.sin(b), z: Math.cos(b) });

// ---------------------------------------------------------------------------------------------------------------------
// Loot, gear, notes
// ---------------------------------------------------------------------------------------------------------------------
// Bag items (sold at the market: prices in catch.js LOOT_PRICES). weight in kg, length in m (for the bag list).
export const LOOT = {
  pearl:      { name: 'Pearl', weight: 0.01, length: 0.01 },
  blackpearl: { name: 'Black pearl', weight: 0.01, length: 0.012 },
  giantpearl: { name: 'Giant pearl', weight: 0.08, length: 0.04 },
  amphora:    { name: 'Old amphora', weight: 6, length: 0.7 },
  goblet:     { name: 'Silver goblet', weight: 0.4, length: 0.18 },
  ring:       { name: 'Gold ring', weight: 0.01, length: 0.02 },
  compass:    { name: 'Brass compass', weight: 0.5, length: 0.12 },
  lantern:    { name: 'Ship\'s lantern', weight: 1.5, length: 0.35 },
  obsidian:   { name: 'Ember glass', weight: 0.6, length: 0.15 },
  idol:       { name: 'Ember idol', weight: 4, length: 0.45 },
};

// Dive gear (market tab "Dive gear"). Fins are the existing 'fins' upgrade (state.js); the rest live in state.g.upgrades too.
export const GEAR = {
  lungs:     { name: 'Breath training', levels: ['None', 'Lung training', 'Deep breathing', 'Freediver lungs'], price: [0, 150, 450, 1100], mult: [1, 1.2, 1.4, 1.65],
               what: 'Hold your breath longer underwater.' },
  diveLight: { name: 'Dive light', levels: ['None', 'Dive light'], price: [0, 250], what: 'A lamp for dark caves and night dives. Press L to switch it on and off.' },
  tank:      { name: 'Air tank', levels: ['None', 'Small air tank'], price: [0, 2400], extra: 150, needs: { lungs: 2 },
               what: 'Much longer dives: 150 more seconds of air. For the deepest places.' },
};

export const NOTES = [
  { id: 'note-1', title: 'A note in a bottle', text: 'To whoever finds this: I am Captain Edmund Hale of the Wren. Old charts speak of a temple under the sea off Emberpeak, sealed by a door with three suns carved on it. I mean to find it.' },
  { id: 'note-2', title: 'A second note', text: 'Gullhaven. A fisherman told us of a cave inside a sea stack where the sun comes through the roof. We found a stone tablet there with three suns on it. One sun is cut deep.' },
  { id: 'note-3', title: 'A third note', text: 'The lagoon at Palm Ring hides a hole so deep the water turns black. Tomas went down to the cave in its side and came back with the second tablet. He will not say what else he saw down there.' },
  { id: 'note-4', title: 'The captain\'s log', text: 'We lowered the bell off Emberpeak so a man can breathe at the bottom. Swim up inside it and the air is good. The door will not move. The third tablet must be in the burnt tunnel on the north side.' },
  { id: 'note-5', title: 'A crumpled note', text: 'Storm coming. The crew want to go home and I cannot blame them. I have all three tablets now. I am going down alone. If you find this, tell Mara I tried.' },
  { id: 'note-6', title: 'The last note', text: 'It opened. Everything they said was true. The Wren lies on the lip of the deep water off Whalebone. I am too tired to swim up. Whoever you are, it is yours now. Edmund Hale.' },
];

// ---------------------------------------------------------------------------------------------------------------------
// Carved sites: resolved from the island's own height before carving (withDiscoveries), shared with createDiscoveries.
// ---------------------------------------------------------------------------------------------------------------------
const SITES = {};
export function withDiscoveries(kinds = {}) {
  const out = { ...kinds };
  for (const kind of ['atoll', 'volcano']) {
    const mod = kinds[kind];
    out[kind] = { ...(mod || {}), shape(I) {
      let base = null;
      try { base = mod && typeof mod.shape === 'function' ? mod.shape(I) : null; }
      catch (e) { console.warn(`Island ${I.id}: shape() failed, using the built-in shape (${e.message})`); base = null; }
      if (!base || typeof base.height !== 'function') base = fallbackShape(I);
      const H = (x, z) => { const h = base.height(x, z); return h == null || !Number.isFinite(h) ? -40 : h; };
      const carve = kind === 'atoll' ? carveAtoll(resolveAtoll(H), H) : carveVolcano(resolveVolcano(H), H);
      const sh = Object.create(base);
      sh.height = (x, z) => { const h = base.height(x, z); return h == null || !Number.isFinite(h) ? h : carve(x, z, h); };
      return sh;
    } };
  }
  return out;
}

// ---- Palm Ring: the blue hole in the lagoon, with a cave in its side
const BH = { floor: -57, caveY: -31, caveR: 2.5, RC: 37 };   // RC: the carve reaches well past the widest wall so coarse terrain never shows in the hole
function holeRad(S, y) { const t = (S.top - y) / (S.top - S.floor); return 21 + 7 * sstep(0, 0.35, t) - 6 * sstep(0.55, 1, t); }
function resolveAtoll(H) {
  const I = ISL.atoll;
  let S = null;
  for (const b of [1.18, 2.3, 0.2, 3.6, 4.8, 5.6]) {
    for (let d = 60; d <= 150 && !S; d += 6) {
      const x = I.x + Math.sin(b) * d, z = I.z + Math.cos(b) * d, h = H(x, z);
      if (h > -4.5 || h < -14) continue;
      let ok = true;
      for (let a = 0; a < 12 && ok; a++) { const hh = H(x + Math.sin(a * TAU / 12) * 42, z + Math.cos(a * TAU / 12) * 42); if (hh > -2.5) ok = false; }
      if (ok) S = { x, z, top: h, bearing: b };
    }
    if (S) break;
  }
  if (!S) S = { x: I.x + 70, z: I.z + 30, top: H(I.x + 70, I.z + 30), bearing: 1.18 };
  S.floor = BH.floor; S.H = H;
  // the side cave runs out under the lagoon floor
  const a0 = S.bearing + 0.6, r0 = holeRad(S, BH.caveY);
  const at = (a, r, y) => ({ x: S.x + Math.sin(a) * r, y, z: S.z + Math.cos(a) * r });
  S.cave = [at(a0, r0 - 2.5, BH.caveY - 0.4), at(a0 + 0.05, r0 + 9, BH.caveY + 0.3), at(a0 + 0.22, r0 + 17, BH.caveY + 1.4)];
  S.chamber = { ...at(a0 + 0.3, r0 + 22.5, BH.caveY + 2.0), r: 4.6 };
  SITES.bluehole = S;
  return S;
}
function segDist2D(x, z, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz, t = L > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L)) : 0;
  return { d: Math.hypot(x - a.x - dx * t, z - a.z - dz * t), t };
}
function carveAtoll(S, H) {
  const pts = [...S.cave, S.chamber], minX = Math.min(S.x - BH.RC, ...pts.map((p) => p.x - 11)), maxX = Math.max(S.x + BH.RC, ...pts.map((p) => p.x + 11));
  const minZ = Math.min(S.z - BH.RC, ...pts.map((p) => p.z - 11)), maxZ = Math.max(S.z + BH.RC, ...pts.map((p) => p.z + 11));
  return (x, z, h) => {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return h;
    const r = Math.hypot(x - S.x, z - S.z);
    if (r < BH.RC) h = Math.min(h, mix(S.floor - 2.5, h, sstep(BH.RC - 2.5, BH.RC, r)));
    for (let i = 0; i < pts.length - 1; i++) {
      const { d } = segDist2D(x, z, pts[i], pts[i + 1]), w = (i === pts.length - 2 ? S.chamber.r : BH.caveR) + 5.5;
      if (d < w) h = Math.min(h, BH.caveY - 4.5);
    }
    return h;
  };
}

// ---- Emberpeak: the lava tube, the temple terrace and (not carved) the diving bell
const LT = { R: 2.7 };
const TM = { R: 24, Y: -23 };
function march(H, cx, cz, b, from, to, test, step = 3) {
  for (let d = from; d <= to; d += step) { const x = cx + Math.sin(b) * d, z = cz + Math.cos(b) * d; if (test(H(x, z), d)) return { x, z, d }; }
  return null;
}
function resolveVolcano(H) {
  const I = ISL.volcano;
  // lava tube: from about 8 m deep down the flank to about 30 m, under the slope, with one collapsed skylight
  const bT = 1.95;
  const a = march(H, I.x, I.z, bT, 60, 1200, (h) => h < -7.5) || { x: I.x + Math.sin(bT) * 300, z: I.z + Math.cos(bT) * 300, d: 300 };
  const b = march(H, I.x, I.z, bT, a.d + 20, a.d + 110, (h) => h < -22);
  const len = b ? Math.max(45, Math.min(62, b.d - a.d)) : 55;
  const path = [];
  const N = 8, side = { x: Math.cos(bT), z: -Math.sin(bT) };
  for (let i = 0; i <= N; i++) {
    const t = i / N, d = a.d - 4 + len * t, w = Math.sin(t * Math.PI * 1.6) * 4;
    const x = I.x + Math.sin(bT) * d + side.x * w, z = I.z + Math.cos(bT) * d + side.z * w, g = H(x, z);
    const cover = LT.R * 0.2 + (LT.R + 2.6) * Math.pow(Math.sin(t * Math.PI), 0.45);
    path.push({ x, y: g - cover, z });
  }
  // keep it going downhill without bumps
  for (let i = 1; i < path.length; i++) path[i].y = Math.min(path[i].y, path[i - 1].y + 0.5);
  const s = path[4];
  const tube = { path, sky: { x: s.x, y: s.y, z: s.z, top: H(s.x, s.z) + 3 }, bearing: bT, H };
  // temple terrace on another flank
  const bM = 2.75;
  const c = march(H, I.x, I.z, bM, 60, 1200, (h) => h < TM.Y + 1) || { x: I.x + Math.sin(bM) * 320, z: I.z + Math.cos(bM) * 320, d: 320 };
  const tx = c.x + Math.sin(bM) * 12, tz = c.z + Math.cos(bM) * 12;
  const temple = { x: tx, z: tz, y: TM.Y, ry: bM, bearing: bM, H };
  SITES.lavatube = tube; SITES.temple = temple;
  return { tube, temple };
}
function carveVolcano(V, H) {
  const { tube, temple } = V, pts = tube.path;
  const minX = Math.min(...pts.map((p) => p.x)) - 9, maxX = Math.max(...pts.map((p) => p.x)) + 9, minZ = Math.min(...pts.map((p) => p.z)) - 9, maxZ = Math.max(...pts.map((p) => p.z)) + 9;
  const TR = TM.R + 16;
  return (x, z, h) => {
    const dt = Math.hypot(x - temple.x, z - temple.z);
    if (dt < TR) h = mix(h, temple.y, sstep(TR, TM.R, dt));
    if (x < minX || x > maxX || z < minZ || z > maxZ) return h;
    for (let i = 0; i < pts.length - 1; i++) {
      const { d, t } = segDist2D(x, z, pts[i], pts[i + 1]);
      if (d < LT.R + 5) h = Math.min(h, mix(pts[i].y, pts[i + 1].y, t) - LT.R * 0.62 - 1.6);
    }
    return h;
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Helpers shared by the place builders
// ---------------------------------------------------------------------------------------------------------------------
/** A height grid over a box, built over frames; sample(x, z) is bilinear and also leaves the slope in hg.gx / hg.gz. */
function* heightGrid(fn, x0, z0, x1, z1, step, clock) {
  const nx = Math.ceil((x1 - x0) / step) + 1, nz = Math.ceil((z1 - z0) / step) + 1, a = new Float32Array(nx * nz);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { a[i + k * nx] = fn(x0 + i * step, z0 + k * step); if ((i & 7) === 7 && clock.over()) yield; }   // island heights can be slow: check often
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
/** Signed distance to the ground surface (lifted by `lift`), corrected for slope. */
function groundD(hg, x, y, z, lift = 0.12) { const h = hg.sample(x, z) + lift; return (y - h) / Math.sqrt(1 + hg.gx * hg.gx + hg.gz * hg.gz); }
/** Nearest point on a polyline: { d (3D distance to the axis), cy (axis height there), t (0..1 along) } */
const _np = { d: 0, cy: 0, t: 0 };
function nearestOnPath(path, x, y, z) {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = dx * dx + dy * dy + dz * dz;
    const t = L > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / L)) : 0;
    const d = Math.hypot(x - a.x - dx * t, y - a.y - dy * t, z - a.z - dz * t);
    if (d < best) { best = d; _np.d = d; _np.cy = a.y + dy * t; _np.t = (i + t) / (path.length - 1); }
  }
  return _np;
}
/** Drop from (x, y, z) to the first rock below; returns that height (or `fallback`). */
function floorBelow(solid, x, y, z, fallback, step = 0.15) {
  for (let k = 0; k < 400; k++) { if (solid(x, y - k * step, z) < 0.02) return y - k * step; }
  return fallback;
}
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function setMix(out, a, b, t, j = 1) { _c1.copy(P.C(a)).lerp(P.C(b), Math.max(0, Math.min(1, t))); out[0] = _c1.r * j; out[1] = _c1.g * j; out[2] = _c1.b * j; }
function paintGround(field, x, y, z, ny, out) {
  if (field && field.paint) { field.paint(x, z, y, ny, _c2); out[0] = _c2.r; out[1] = _c2.g; out[2] = _c2.b; return; }
  setMix(out, '#cdb88f', '#9a8d70', 0.3);
}
const CORAL = ['#d9707e', '#e8a05a', '#9b72c4', '#6fb59c', '#e5d27a', '#d65f8d'];

// ---------------------------------------------------------------------------------------------------------------------
// Place builders. Each returns a definition:
//   { id, name, kind, x, z, y, R, yMin, yMax, findR, listed, build*(ctx) } ; build fills: group, solid, lightAt, pickups,
//   air (tests), tick(dt, t), tris.
// Pickups: { id, x, y, z, label, kind: 'money'|'loot'|'chest'|'tablet'|'note', amount, loot, note, draw(batch) }
// ---------------------------------------------------------------------------------------------------------------------
function rockMeshFrom(res) { const m = new THREE.Mesh(res.geometry, rockMaterial()); m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = true; return m; }

function blueHole(S, env) {
  const pts = [...S.cave, S.chamber];
  const x0 = Math.min(S.x - 39, ...pts.map((p) => p.x - 11)), x1 = Math.max(S.x + 39, ...pts.map((p) => p.x + 11));
  const z0 = Math.min(S.z - 39, ...pts.map((p) => p.z - 11)), z1 = Math.max(S.z + 39, ...pts.map((p) => p.z + 11));
  const def = { id: 'bluehole', name: 'Palm Ring blue hole', kind: 'sinkhole', x: S.x, z: S.z, y: S.top, R: Math.max(x1 - x0, z1 - z0) / 2 + 2,
    yMin: S.floor - 3, yMax: S.top + 4, findR: 24, listed: true, bx0: x0, bx1: x1, bz0: z0, bz1: z1 };
  def.build = function* (ctx) {
    const hg = yield* heightGrid(S.H, x0 - 1, z0 - 1, x1 + 1, z1 + 1, 1, ctx.clock);
    let topMax = -Infinity; for (let x = x0; x <= x1; x += 4) for (let z = z0; z <= z1; z += 4) topMax = Math.max(topMax, hg.sample(x, z));
    const cave = S.cave, ch = S.chamber;
    const solid = (x, y, z) => {
      const dG = groundD(hg, x, y, z);
      const r = Math.hypot(x - S.x, z - S.z), n = 1.5 * fbm3(x * 0.11, y * 0.09, z * 0.11);
      const fy = S.floor + 3.5 * Math.min(1, (r / 22) ** 2) + 0.7 * noise3(x * 0.3, 0.5, z * 0.3);
      const dHole = Math.max(r - holeRad(S, y) - n, fy - y);
      let dCave = sdSphere(x, y, z, ch.x, ch.y, ch.z, ch.r);
      for (let i = 0; i < cave.length - 1; i++) dCave = smin(dCave, sdCapsule(x, y, z, cave[i].x, cave[i].y, cave[i].z, cave[i + 1].x, cave[i + 1].y, cave[i + 1].z, BH.caveR), 1.5);
      dCave = smin(dCave, sdCapsule(x, y, z, cave[2].x, cave[2].y, cave[2].z, ch.x, ch.y, ch.z, BH.caveR * 0.95), 1.5);
      dCave = Math.max(dCave + 0.5 * noise3(x * 0.4, y * 0.4, z * 0.4), ch.y - ch.r * 0.55 - y);   // flat-ish cave floor
      return ssub(dG, Math.min(dHole, dCave), 2.2);
    };
    const field = env.world.field;
    const color = (x, y, z, nx, ny, nz, L, out) => {
      const r = Math.hypot(x - S.x, z - S.z);
      if (ny > 0.5 && y > S.top - 2.2 && r > holeRad(S, y) + 0.5) return paintGround(field, x, y, z, ny, out);
      const deep = sstep(S.top - 2, S.top - 38, y), n = noise3(x * 0.25, y * 0.25, z * 0.25);
      setMix(out, '#c9c2a8', '#5d6870', deep * 0.9 + n * 0.12);
      if (y > S.top - 9 && n > 0.15 && ny > -0.4) { const c = P.C(CORAL[Math.floor((n * 7 + x * 0.1) % CORAL.length + CORAL.length) % CORAL.length]); out[0] = c.r; out[1] = c.g; out[2] = c.b; }
      else if (ny > 0.7 && y < S.top - 30) setMix(out, '#b9b19a', '#8d8a7a', n + 0.5);   // pale silt on ledges and the bottom
      else if (ny < -0.5) setMix(out, '#4c5660', '#3a434b', n + 0.5);
    };
    const res = yield* meshSDF({ sdf: solid, x0, y0: S.floor - 2, z0, x1, y1: topMax + 1.2, z1, h: 1.1, color, clock: ctx.clock, decay: 0.9 });
    const group = new THREE.Group(); group.add(rockMeshFrom(res));
    const b = new P.Batch(), rng = mulberry(91);
    // stalactites under the overhang (the hole was dry land in the ice age)
    for (let k = 0; k < 34; k++) {
      const a = rng() * TAU, y = mix(S.top - 22, S.top - 40, rng());
      let r = holeRad(S, y) - 3;
      for (let s = 0; s < 40 && solid(S.x + Math.sin(a) * r, y, S.z + Math.cos(a) * r) > 0; s++) r += 0.3;
      const x = S.x + Math.sin(a) * (r - 0.4), z = S.z + Math.cos(a) * (r - 0.4), L = 1 + rng() * 2.4;
      let top = y; for (let s = 0; s < 30 && solid(x, top, z) > 0; s++) top += 0.25;
      if (top - y > 6) continue;
      b.add(P.coneG(), x, top - L * 0.45, z, { rx: Math.PI, sx: 0.5 + rng() * 0.4, sy: L, sz: 0.5 + rng() * 0.4, color: '#9a978a' });
      if (ctx.clock.over()) yield;
    }
    // debris on the bottom: fallen blocks, an old anchor, broken pots
    for (let k = 0; k < 14; k++) { const a = rng() * TAU, r = rng() * 15, x = S.x + Math.sin(a) * r, z = S.z + Math.cos(a) * r; P.rocks(b, x, floorBelow(solid, x, S.floor + 8, z, S.floor) - 0.2, z, 1.4 + rng() * 2, rng, '#7b7a70'); if (ctx.clock.over()) yield; }
    { const x = S.x + 6, z = S.z - 4; P.anchor(b, x, floorBelow(solid, x, S.floor + 8, z, S.floor), z, 0.7, 1.1); }
    if (ctx.clock.over()) yield;
    // coral crowding the lip of the hole, where the light is
    for (let k = 0; k < 30; k++) {
      const a = (k + rng() * 0.6) / 30 * TAU, r = holeRad(S, S.top - 1) + 1 + rng() * 4, x = S.x + Math.sin(a) * r, z = S.z + Math.cos(a) * r;
      const y = hg.sample(x, z); if (solid(x, y + 0.6, z) < 0) continue;
      P.coral(b, x, y - 0.1, z, 0.6 + rng() * 0.6, rng);
    }
    if (ctx.clock.over()) yield;
    for (let k = 0; k < 4; k++) { const x = S.x - 5 + k * 1.3, z = S.z + 5 - k; P.amphora(b, x, floorBelow(solid, x, S.floor + 8, z, S.floor), z, k * 1.7, true, 0.9, '#8f5b3e'); }
    group.add(yield* b.meshGen(res.lightAt, ctx.clock));
    if (ctx.clock.over()) yield;
    // pickups
    const cfloor = floorBelow(solid, ch.x, ch.y, ch.z, ch.y - 2.5);
    const bx = S.x - 3, bz = S.z + 2, bfloor = floorBelow(solid, bx, S.floor + 8, bz, S.floor);
    const pickups = [
      { id: 'tablet-2', x: ch.x, y: cfloor, z: ch.z, kind: 'tablet', n: 2, label: 'take the stone tablet', draw: (q) => P.tablet(q, ch.x, cfloor, ch.z, 0.4, 2) },
      { id: 'bh-lantern', x: ch.x + 1.6, y: cfloor, z: ch.z - 1, kind: 'loot', loot: 'lantern', label: 'take the old lantern', draw: (q) => P.lantern(q, ch.x + 1.6, cfloor, ch.z - 1, 0.3) },
      { id: 'bh-chest', x: bx, y: bfloor, z: bz, kind: 'chest', amount: 240, loot: 'goblet', label: 'open the chest', draw: (q) => P.chest(q, bx, bfloor, bz, 0.8, 1.1) },
    ];
    return { group, solid, lightAt: res.lightAt, pickups, tris: res.tris + b.tris };
  };
  return def;
}

function lavaTube(S, env) {
  const pts = S.path, R = LT.R;
  const x0 = Math.min(...pts.map((p) => p.x)) - 10, x1 = Math.max(...pts.map((p) => p.x)) + 10, z0 = Math.min(...pts.map((p) => p.z)) - 10, z1 = Math.max(...pts.map((p) => p.z)) + 10;
  const yLo = Math.min(...pts.map((p) => p.y)) - R - 2.5;
  const mid = pts[Math.floor(pts.length / 2)];
  const def = { id: 'lavatube', name: 'Lava tube', kind: 'tunnel', x: mid.x, z: mid.z, y: mid.y, R: Math.max(x1 - x0, z1 - z0) / 2 + 2,
    yMin: yLo - 1, yMax: S.sky.top + 3, findR: 18, listed: true, bx0: x0, bx1: x1, bz0: z0, bz1: z1 };
  def.build = function* (ctx) {
    const hg = yield* heightGrid(S.H, x0 - 1, z0 - 1, x1 + 1, z1 + 1, 1, ctx.clock);
    let topMax = -Infinity; for (let x = x0; x <= x1; x += 3) for (let z = z0; z <= z1; z += 3) topMax = Math.max(topMax, hg.sample(x, z));
    const sky = S.sky;
    const solid = (x, y, z) => {
      const dG = groundD(hg, x, y, z);
      const np = nearestOnPath(pts, x, y, z), rr = R * (1 + 0.15 * Math.sin(np.t * 17)) + 0.55 * fbm3(x * 0.2, y * 0.2, z * 0.2);
      let dT = Math.max(np.d - rr, np.cy - R * 0.62 - y);
      dT = smin(dT, sdCapsule(x, y, z, sky.x, sky.y, sky.z, sky.x + 0.8, sky.top, sky.z + 0.5, 1.45 + 0.3 * noise3(x * 0.5, y * 0.5, z * 0.5)), 1.2);
      return ssub(dG, dT, 1.8);
    };
    const field = env.world.field;
    const color = (x, y, z, nx, ny, nz, L, out) => {
      const g = hg.sample(x, z);
      if (ny > 0.45 && y > g - 0.6) return paintGround(field, x, y, z, ny, out);
      const n = noise3(x * 0.6, y * 2.2, z * 0.6), rope = 0.5 + 0.5 * Math.sin(y * 7 + n * 3);
      setMix(out, '#2a282c', '#46403e', rope * 0.6 + 0.2);
      if (n > 0.45) setMix(out, '#3b2f46', '#5a3d5c', n);                 // glassy sheen
      else if (n < -0.55) setMix(out, '#7d5a2c', '#9a6a2e', -n);          // mineral streaks
      if (ny > 0.75) setMix(out, '#57514b', '#6d665c', n + 0.5);           // ash on the floor
    };
    const res = yield* meshSDF({ sdf: solid, x0, y0: yLo, z0, x1, y1: topMax + 1.2, z1, h: 0.9, color, clock: ctx.clock, decay: 0.89 });
    const group = new THREE.Group(); group.add(rockMeshFrom(res));
    const b = new P.Batch(), rng = mulberry(33);
    for (let k = 0; k < 10; k++) {   // fallen roof blocks inside
      const t = 0.12 + rng() * 0.8, i = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1))), u = t * (pts.length - 1) - i;
      const x = mix(pts[i].x, pts[i + 1].x, u) + (rng() - 0.5) * 2, z = mix(pts[i].z, pts[i + 1].z, u) + (rng() - 0.5) * 2;
      const y = floorBelow(solid, x, mix(pts[i].y, pts[i + 1].y, u), z, pts[i].y - R);
      P.rocks(b, x, y - 0.1, z, 0.8 + rng() * 0.6, rng, '#353235');
    }
    if (ctx.clock.over()) yield;
    const at = (t) => { const i = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1))), u = t * (pts.length - 1) - i; const x = mix(pts[i].x, pts[i + 1].x, u), z = mix(pts[i].z, pts[i + 1].z, u); return { x, z, y: floorBelow(solid, x, mix(pts[i].y, pts[i + 1].y, u), z, pts[i].y - R) }; };
    group.add(yield* b.meshGen(res.lightAt, ctx.clock));
    const shaft = P.lightShaft(sky.x + 0.4, Math.min(sky.top, topMax + 1), sky.z + 0.25, sky.y - R * 0.6, 1.1, 2.3, '#d8f3ff', 0.3);
    group.add(shaft);
    const pT = at(0.62), pO = at(0.34), pC = at(0.08);
    const pickups = [
      { id: 'tablet-3', ...pT, kind: 'tablet', n: 3, label: 'take the stone tablet', draw: (q) => P.tablet(q, pT.x, pT.y, pT.z, 1.2, 3) },
      { id: 'lt-glass', ...pO, kind: 'loot', loot: 'obsidian', label: 'take the lump of ember glass', draw: (q) => P.obsidian(q, pO.x, pO.y, pO.z, 0.5) },
      { id: 'lt-coins', ...pC, kind: 'money', amount: 30, label: 'pick up the coins', draw: (q) => P.coins(q, pC.x, pC.y, pC.z, 8, 0.3, mulberry(5)) },
    ];
    return { group, solid, lightAt: res.lightAt, pickups, tris: res.tris + b.tris, ticks: [shaft] };
  };
  return def;
}

function temple(S, env, tabletsFound) {
  const R = 13;
  const def = { id: 'temple', name: 'Sunken temple', kind: 'ruin', x: S.x, z: S.z, y: S.y, R: R + 12, yMin: S.y - 3, yMax: S.y + 10, findR: 22, listed: true };
  def.build = function* (ctx) {
    const b = new P.Batch(), rng = mulberry(77), ry = S.ry, y0 = S.y - 0.3;
    const boxes = [];
    const B = (ox, oy, oz, hx, hy, hz, color) => { const s = P.slab(b, S.x, S.z, ry, ox, oy, oz, hx, hy, hz, color); boxes.push(s); return s; };
    const L = (ox, oz) => ({ x: S.x + ox * Math.cos(ry) + oz * Math.sin(ry), z: S.z - ox * Math.sin(ry) + oz * Math.cos(ry) });   // local (across, forward) to world
    const ST = '#a49c88', ST2 = '#8f8875', MOSS = '#7f8f6a';
    // stepped platform
    B(0, y0 + 0.6, 0, 10, 0.6, 10, ST2); B(0, y0 + 1.8, -0.5, 7.5, 0.6, 7.5, ST); B(0, y0 + 2.9, -1, 5.5, 0.5, 5.5, ST);
    for (let k = 0; k < 8; k++) B(0, y0 + (k + 1) * 0.2125, 12.0 - k, 1.9, (k + 1) * 0.2125, 0.5, ST2);   // front stair, 8 steps up to the shrine
    // shrine: walls, doorway, roof
    const sy = y0 + 3.4, wh = 1.9;
    B(0, sy + wh, -1 - 3.7, 4, wh, 0.35, ST);                    // back
    B(-3.7, sy + wh, -1, 0.35, wh, 4, ST); B(3.7, sy + wh, -1, 0.35, wh, 4, ST);   // sides
    B(-2.45, sy + wh, 2.7, 1.25, wh, 0.35, ST); B(2.45, sy + wh, 2.7, 1.25, wh, 0.35, ST);   // front, either side of the door
    B(0, sy + 3.3, 2.7, 1.2, 0.5, 0.35, ST);                       // lintel
    B(0, sy + 4.05, -1, 4.5, 0.28, 4.5, MOSS);                     // roof slab, algae on top
    B(0, sy + 4.6, -1, 2.6, 0.3, 2.6, ST2);
    // altar inside
    B(0, sy + 0.5, -3.4, 0.9, 0.5, 0.6, ST2);
    // columns around the lower tier: some standing, some broken, three fallen across the terrace
    const caps = [];
    const colR = 0.45;
    for (let k = 0; k < 10; k++) {
      const a = k / 10 * TAU + 0.31, p = L(Math.sin(a) * 9.1, Math.cos(a) * 9.1 - 0.0), h = [6.2, 3.1, 6.2, 1.6, 4.4, 6.2, 2.2, 0, 5.1, 0][k];
      if (!h) continue;
      P.column(b, p.x, y0 + 1.2, p.z, ry + k, colR, h, { broken: h < 6 });
      caps.push({ ax: p.x, ay: y0 + 1.2, az: p.z, bx: p.x, by: y0 + 1.2 + h, bz: p.z, r: colR + 0.05 });
    }
    for (const [ox, oz, a] of [[11.5, 4, 0.9], [-12, -3, 2.3], [6, 13.5, 0.2]]) {
      const p = L(ox, oz), h = 5.4, fy = env.world.groundAt(p.x, p.z);
      P.column(b, p.x, fy - 0.15, p.z, ry + a, colR, h, { fallen: true });
      caps.push({ ax: p.x, ay: fy + colR * 0.8, az: p.z, bx: p.x + Math.sin(ry + a) * h, by: fy + colR * 0.8, bz: p.z + Math.cos(ry + a) * h, r: colR + 0.05 });
    }
    // a stone face half in the sand, looking out to sea
    { const p = L(-9, 12), fy = env.world.groundAt(p.x, p.z);
      b.add(P.sphG(), p.x, fy + 0.6, p.z, { ry: ry + 0.4, rz: 0.35, sx: 2.2, sy: 2.6, sz: 1.9, color: ST2 });
      const f = L(-9 + 0.3, 12 + 0.9);
      b.add(P.boxG(), f.x, fy + 0.9, f.z, { ry: ry + 0.4, rz: 0.35, sx: 0.35, sy: 0.9, sz: 0.5, color: ST2 });
      for (const sd of [-0.45, 0.45]) { const e = L(-9 + 0.25 + sd, 12 + 0.85); b.add(P.boxG(), e.x, fy + 1.35, e.z, { ry: ry + 0.4, rz: 0.35, sx: 0.45, sy: 0.14, sz: 0.2, color: '#5b564a' }); }
      caps.push({ ax: p.x, ay: fy + 0.6, az: p.z, bx: p.x, by: fy + 1.2, bz: p.z, r: 1.2 }); }
    // scattered blocks and coral on the terrace
    for (let k = 0; k < 22; k++) { const a = rng() * TAU, r = 11 + rng() * 9, p = L(Math.sin(a) * r, Math.cos(a) * r), fy = env.world.groundAt(p.x, p.z);
      if (rng() < 0.6) b.add(P.boxG(), p.x, fy + 0.2, p.z, { ry: rng() * 3, rx: (rng() - 0.5) * 0.4, sx: 0.8 + rng(), sy: 0.5 + rng() * 0.4, sz: 0.7 + rng() * 0.7, color: ST2 });
      else P.coral(b, p.x, fy - 0.05, p.z, 0.6 + rng() * 0.5, rng); }
    if (ctx.clock.over()) yield;
    // inside the shrine it is dim; everything else is open water
    const inside = (x, y, z) => { const c = Math.cos(ry), s = Math.sin(ry), dx = x - S.x, dz = z - S.z, u = dx * c - dz * s, v = dx * s + dz * c; return Math.abs(u) < 3.4 && v > -4.4 && v < 2.5 && y > sy - 0.2 && y < sy + 3.8; };
    const lightAt = (x, y, z) => (inside(x, y, z) ? 0.28 : 1);
    const group = new THREE.Group(); group.add(b.mesh(lightAt));
    // faint carvings on the outer walls, and the door
    const panels = [];
    for (const [ox, oz, rr] of [[-2.45, 3.08, 0], [2.45, 3.08, 0], [-4.08, -1, -Math.PI / 2], [4.08, -1, Math.PI / 2], [0, -5.08, Math.PI]]) {
      const p = L(ox, oz); panels.push({ x: p.x, y: sy + 2.0, z: p.z, ry: ry + rr, w: ox && oz > 0 ? 2.0 : 3.6, h: 1.8 });
    }
    const glyphs = P.glyphPanels(panels); group.add(glyphs);
    // the door: a separate mesh so it can sink into the floor
    const db = new P.Batch();
    const dp = L(0, 2.72);
    db.add(P.boxG(), dp.x, sy + 1.5, dp.z, { ry, sx: 2.3, sy: 3.0, sz: 0.5, color: '#8a826e' });
    const suns = [];
    for (let k = 0; k < 3; k++) { const p = L((k - 1) * 0.62, 2.99); db.add(P.cylG(), p.x, sy + 2.1, p.z, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.42, sy: 0.06, sz: 0.42, color: '#a59c84' }); suns.push(p.x, sy + 2.1, p.z); }
    const door = db.mesh(); door.matrixAutoUpdate = true; group.add(door);
    const doorBox = { x: dp.x, y: sy + 1.5, z: dp.z, hx: 1.2, hy: 1.5, hz: 0.3, ry };
    let sunGlow = null;
    const lit = () => {
      if (sunGlow) { group.remove(sunGlow); sunGlow.geometry.dispose(); sunGlow.material.dispose(); sunGlow = null; }
      const n = tabletsFound(), pts = [];
      for (let k = 0; k < 3; k++) if (n.includes(k + 1)) pts.push(suns[k * 3], suns[k * 3 + 1], suns[k * 3 + 2] + 0);
      if (pts.length) { sunGlow = P.glowPoints(pts, '#ffc861', 0.9, 0.4); group.add(sunGlow); }
    };
    lit();
    const doorState = { open: env.found('temple-door') ? 1 : 0, opening: false };
    const placeDoor = () => { door.position.y = -3.1 * doorState.open; if (sunGlow) sunGlow.position.y = door.position.y; };
    placeDoor();
    const solid = (x, y, z) => {
      let d = 1e9;
      for (let i = 0; i < boxes.length; i++) { const q = boxes[i]; d = Math.min(d, sdBox(x, y, z, q.x, q.y, q.z, q.hx, q.hy, q.hz, q.ry)); }
      for (let i = 0; i < caps.length; i++) { const c = caps[i]; d = Math.min(d, sdCapsule(x, y, z, c.ax, c.ay, c.az, c.bx, c.by, c.bz, c.r)); }
      if (doorState.open < 0.7) d = Math.min(d, sdBox(x, y + 3.1 * doorState.open, z, doorBox.x, doorBox.y, doorBox.z, doorBox.hx, doorBox.hy, doorBox.hz, ry));
      return d;
    };
    const ip = L(0, -3.4), np = L(1.6, -2.6), dpo = L(0, 4.2);
    const pickups = [
      { id: 'temple-idol', x: ip.x, y: sy + 1.0, z: ip.z, kind: 'loot', loot: 'idol', label: 'take the golden idol', locked: () => doorState.open < 1, draw: (q) => P.idol(q, ip.x, sy + 1.0, ip.z, ry) },
      { id: 'note-6', x: np.x, y: sy, z: np.z, kind: 'note', note: 5, label: 'read the note in the bottle', locked: () => doorState.open < 1, draw: (q) => P.bottle(q, np.x, sy, np.z, ry + 1) },
      { id: 'temple-door', x: dpo.x, y: sy + 1.4, z: dpo.z, kind: 'door', reach: 3.2, label: () => (tabletsFound().length >= 3 ? 'press the three tablets into the door' : `the door is sealed: ${tabletsFound().length} of 3 suns lit`),
        locked: () => doorState.open > 0 || doorState.opening, use: () => {
          if (tabletsFound().length < 3) return { msg: 'Three suns are carved into the stone door. Find the tablets that match them.' };
          doorState.opening = true; return { msg: 'The tablets fit. Somewhere inside, stone grinds on stone.', keep: true };
        } },
    ];
    const tick = (dt) => {
      if (doorState.opening && doorState.open < 1) { doorState.open = Math.min(1, doorState.open + dt / 4); placeDoor(); if (doorState.open >= 1) { doorState.opening = false; env.markFound('temple-door'); env.toast('The temple door is open'); } }
    };
    return { group, solid, lightAt, pickups, tris: b.tris + db.tris + 10, tick, ticks: [glyphs], refresh: lit, get sunGlow() { return sunGlow; } };
  };
  return def;
}

function divingBell(S, env) {
  const def = { id: 'bell', name: 'Diving bell', kind: 'relic', x: S.x, z: S.z, y: S.gy, R: 6, yMin: S.gy - 1, yMax: 1, findR: 14, listed: true, bx0: S.x - 4, bx1: S.x + 4, bz0: S.z - 4, bz1: S.z + 4 };
  def.build = function* (ctx) {
    const b = new P.Batch(), ry = S.ry;
    const k = P.divingBell(b, S.x, S.gy, S.z, ry);
    // the line up to the buoy, slack in two segments
    const top = k.yb + 2.6, mx = S.x + 1.5, mz = S.z + 0.8;
    for (const [ax, ay, az, bx, by, bz] of [[S.x, top, S.z, mx, top * 0.5, mz], [mx, top * 0.5, mz, S.x + 0.6, -0.2, S.z + 0.3]]) {
      const L = Math.hypot(bx - ax, by - ay, bz - az);
      b.add(P.cylG(), (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, { ry: Math.atan2(bx - ax, bz - az), rx: Math.atan2(Math.hypot(bx - ax, bz - az), by - ay), order: 'YXZ', sx: 0.07, sy: L, sz: 0.07, color: '#5b4a3a' });
    }
    if (ctx.clock.over()) yield;
    const inside = (x, y, z) => Math.hypot(x - S.x, z - S.z) < 1.15 && y > k.yb && y < k.top + 0.1;
    const lightAt = (x, y, z) => (inside(x, y, z) ? 0.5 : 1);
    const group = new THREE.Group(); group.add(b.mesh(lightAt));
    // the air inside: a mirror-flat water surface under the dome
    const surf = new THREE.Mesh(new THREE.CircleGeometry(1.14, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#bfe8f2', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
    surf.position.set(S.x, k.air, S.z); surf.renderOrder = 3; group.add(surf);
    const bubbles = P.glowPoints([S.x, k.air + 0.05, S.z], '#dff8ff', 2.0, 0.6); group.add(bubbles);
    // buoy
    const bb = new P.Batch();
    bb.add(P.sphG(), 0, 0.1, 0, { sx: 0.9, sy: 0.75, sz: 0.9, color: '#e0622f' });
    bb.add(P.cylG(), 0, 0.9, 0, { sx: 0.06, sy: 1.4, sz: 0.06, color: '#3a3a3a' });
    bb.add(P.boxG(), 0.22, 1.4, 0, { sx: 0.4, sy: 0.28, sz: 0.03, color: '#f2efe6' });
    const buoy = bb.mesh(); buoy.matrixAutoUpdate = true; group.add(buoy);
    const solid = (x, y, z) => {
      const r = Math.hypot(x - S.x, z - S.z), h = y - k.yb, rOut = 1.32 - 0.25 * Math.max(0, h) / 2.3 - 0.35 * sstep(1.6, 2.45, h);
      const outer = Math.max(r - rOut, -h, h - 2.48), inner = Math.max(r - (rOut - 0.16), -0.5 - h, h - 2.3);
      return Math.max(outer, -inner);
    };
    const air = [(p) => Math.hypot(p.x - S.x, p.z - S.z) < 1.05 && p.y > k.air - 0.35 && p.y < k.top];
    const pickups = [{ id: 'note-4', x: S.x + 0.3, y: k.top - 0.55, z: S.z, kind: 'note', note: 3, label: 'take the logbook page', reach: 2.0, draw: (q) => P.bottle(q, S.x + 0.3, k.top - 0.75, S.z, 1.1) }];
    const tick = (dt, t) => { buoy.position.set(S.x + 0.6, env.ocean ? env.ocean.heightAt(S.x + 0.6, S.z + 0.3, t) - 0.15 : -0.15, S.z + 0.3); buoy.rotation.z = 0.12 * Math.sin(t * 0.9); };
    return { group, solid, lightAt, pickups, air, tris: b.tris + bb.tris + 20, tick, ticks: [bubbles] };
  };
  return def;
}

function seaCave(S, env) {
  const d = dir(S.bearing), sd = { x: d.z, z: -d.x }, topY = 15;
  const sr = (y) => 13.2 - 0.07 * (y - S.gy);
  const ch = { x: S.x - d.x * 0.5, y: 0.6, z: S.z - d.z * 0.5 };
  const mouth = { x: S.x + d.x * 17, y: S.gy + 4.5, z: S.z + d.z * 17 }, inner = { x: S.x + d.x * 3.5, y: -3.4, z: S.z + d.z * 3.5 };
  const sky0 = { x: S.x - d.x * 1.5 + sd.x * 1.6, y: 4.5, z: S.z - d.z * 1.5 + sd.z * 1.6 }, sky1 = { x: sky0.x - d.x * 1.2, y: topY + 4, z: sky0.z - d.z * 1.2 };
  const ledge = { x: S.x - d.x * 5.6, z: S.z - d.z * 5.6 };
  const def = { id: 'seacave', name: 'Gull Grotto', kind: 'cave', x: S.x, z: S.z, y: 0, R: 20, yMin: S.gy - 2, yMax: topY + 5, findR: 9, listed: true,
    bx0: S.x - 19, bx1: S.x + 19, bz0: S.z - 19, bz1: S.z + 19, inWater: true };
  def.build = function* (ctx) {
    const solid = (x, y, z) => {
      const r = Math.hypot(x - S.x, z - S.z), n = 1.6 * fbm3(x * 0.12, y * 0.1, z * 0.12);
      const top = topY + 2.5 * noise3(x * 0.08, 3.3, z * 0.08);
      const stack = -smin(-(r - sr(y) - n), top - y, 3);   // smooth max: a rounded top edge
      let v = sdEllipsoid(x, y, z, ch.x, ch.y, ch.z, 7.4, 6.0, 7.0) + 0.7 * noise3(x * 0.3, y * 0.3, z * 0.3);
      v = Math.max(v, -5.3 - y);
      v = smin(v, sdCapsule(x, y, z, mouth.x, mouth.y, mouth.z, inner.x, inner.y, inner.z, 2.15 + 0.35 * noise3(x * 0.4, y * 0.4, z * 0.4)), 1.6);
      v = smin(v, sdCapsule(x, y, z, sky0.x, sky0.y, sky0.z, sky1.x, sky1.y, sky1.z, 1.3), 1.0);
      let rock = ssub(stack, v, 1.2);
      rock = smin(rock, sdBox(x, y, z, ledge.x, -0.2, ledge.z, 2.3, 0.55, 1.5, S.bearing), 0.8);   // a shelf just above the water
      return rock;
    };
    const color = (x, y, z, nx, ny, nz, L, out) => {
      const n = noise3(x * 0.3, y * 0.3, z * 0.3);
      if (y > 11 && ny > 0.6) setMix(out, '#7cae5c', '#93b86a', n + 0.5);            // turf on top, gull country
      else if (y > 1.2) setMix(out, '#e6e1d2', '#c9c3b2', n + 0.5);                  // white chalk
      else if (y > -0.9) setMix(out, '#3f5a3c', '#2f4a34', n + 0.5);                 // weed at the waterline
      else setMix(out, '#9a9b90', '#6f746f', n + 0.5 + sstep(-2, -9, y) * 0.5);       // barnacles and wet rock below
      if (L < 0.7 && y > -0.9) setMix(out, '#b4ad99', '#8d8878', n + 0.5);          // inside: damp chalk
    };
    const res = yield* meshSDF({ sdf: solid, x0: S.x - 19, y0: S.gy - 1.5, z0: S.z - 19, x1: S.x + 19, y1: topY + 5, z1: S.z + 19, h: 0.9, color, clock: ctx.clock, decay: 0.87 });
    const group = new THREE.Group(); group.add(rockMeshFrom(res));
    const b = new P.Batch(), rng = mulberry(55);
    for (let k = 0; k < 6; k++) { const a = rng() * TAU, r = 15 + rng() * 5, x = S.x + Math.sin(a) * r, z = S.z + Math.cos(a) * r; P.rocks(b, x, env.world.groundAt(x, z) - 0.2, z, 1.5 + rng() * 2, rng, '#8c8b80'); }
    group.add(yield* b.meshGen(res.lightAt, ctx.clock));
    const shaft = P.lightShaft(mix(sky0.x, sky1.x, 0.5), topY + 1, mix(sky0.z, sky1.z, 0.5), -4.8, 1.0, 2.6, '#fff4d6', 0.42);
    group.add(shaft);
    const ly = floorBelow(solid, ledge.x, 3, ledge.z, 0.35);
    const lt = { x: ledge.x + sd.x * 0.9, z: ledge.z + sd.z * 0.9 }, lc = { x: ledge.x - sd.x * 0.9, z: ledge.z - sd.z * 0.9 };
    const pickups = [
      { id: 'tablet-1', ...lt, y: ly, kind: 'tablet', n: 1, label: 'take the stone tablet', draw: (q) => P.tablet(q, lt.x, ly, lt.z, S.bearing + 0.3, 1) },
      { id: 'sc-chest', ...lc, y: ly, kind: 'chest', amount: 150, loot: 'ring', label: 'open the chest', draw: (q) => P.chest(q, lc.x, ly, lc.z, S.bearing + Math.PI, 0.9) },
    ];
    return { group, solid, lightAt: res.lightAt, pickups, tris: res.tris + b.tris, ticks: [shaft] };
  };
  def.boatGround = (x, z) => (Math.hypot(x - S.x, z - S.z) < sr(0) + 1.5 ? 2 : null);
  return def;
}

function glowCave(S, env) {
  const d = dir(S.bearing), sd = { x: d.z, z: -d.x }, gy = S.gy;
  const A = { x: S.x + d.x * 1, y: gy + 5, z: S.z + d.z * 1 };
  const mouth = { x: S.x + d.x * 15, y: gy + 2.4, z: S.z + d.z * 15 }, mIn = { x: S.x + d.x * 5, y: gy + 3.4, z: S.z + d.z * 5 };
  const p0 = { x: S.x - d.x * 3.5, y: gy + 4.2, z: S.z - d.z * 3.5 }, p1 = { x: S.x - d.x * 7.5 + sd.x * 2, y: gy + 4.6, z: S.z - d.z * 7.5 + sd.z * 2 };
  const Bc = { x: S.x - d.x * 10 + sd.x * 2.8, y: gy + 5.4, z: S.z - d.z * 10 + sd.z * 2.8 };
  const def = { id: 'glowcave', name: 'Glow cave', kind: 'cave', x: S.x, z: S.z, y: gy, R: 21, yMin: gy - 2, yMax: gy + 16, findR: 12, listed: true,
    bx0: S.x - 20, bx1: S.x + 20, bz0: S.z - 20, bz1: S.z + 20 };
  def.build = function* (ctx) {
    const solid = (x, y, z) => {
      let m = sdEllipsoid(x, y, z, S.x, gy + 2.5, S.z, 13.5, 9.5, 12);
      m = smin(m, sdEllipsoid(x, y, z, S.x - d.x * 8.5 + sd.x * 3, gy + 3, S.z - d.z * 8.5 + sd.z * 3, 9.5, 9, 9.5), 4);
      m = smin(m, sdEllipsoid(x, y, z, S.x + sd.x * 7, gy + 1, S.z + sd.z * 7, 6, 5, 6), 3);
      m += 1.4 * fbm3(x * 0.13, y * 0.13, z * 0.13);
      let v = sdEllipsoid(x, y, z, A.x, A.y, A.z, 8, 4.5, 7);
      v = smin(v, sdCapsule(x, y, z, mouth.x, mouth.y, mouth.z, mIn.x, mIn.y, mIn.z, 1.8), 1.4);
      v = smin(v, sdCapsule(x, y, z, p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, 1.35), 1.2);
      v = smin(v, sdSphere(x, y, z, Bc.x, Bc.y, Bc.z, 4.5), 1.2);
      v = Math.max(v + 0.5 * noise3(x * 0.5, y * 0.5, z * 0.5), gy + 1.4 - y);
      return ssub(m, v, 1.0);
    };
    const color = (x, y, z, nx, ny, nz, L, out) => {
      const n = noise3(x * 0.35, y * 0.35, z * 0.35);
      if (L > 0.6 && ny > 0.35) setMix(out, '#4f6b3f', '#6a7d4a', n + 0.5);      // algae on the outside
      else setMix(out, '#5a6266', '#3d454a', n + 0.5);
      if (L < 0.4) setMix(out, '#2f5a5e', '#24404a', n + 0.5);   // inside: teal, as if lit by the glow
    };
    // glowing patches on the rock deep inside: they add their own colour back, so they shine without a light
    const glow = (x, y, z, L) => (L > 0.5 ? 0 : Math.min(0.55, Math.max(0, noise3(x * 0.45 + 7, y * 0.45, z * 0.45) * 1.6 - 0.2)) * (1 - L * 2));
    const res = yield* meshSDF({ sdf: solid, x0: S.x - 20, y0: gy - 1.5, z0: S.z - 20, x1: S.x + 20, y1: gy + 15, z1: S.z + 20, h: 0.8, color, clock: ctx.clock, decay: 0.8, minLight: 0.22, glow });
    const group = new THREE.Group(); group.add(rockMeshFrom(res));
    // bioluminescence: specks on the dark rock deep inside, and glow-worm threads hanging from the ceilings
    const rng = mulberry(17), pts = [], P3 = res.geometry.attributes.position, N3 = res.geometry.attributes.normal;
    for (let i = 0; i < P3.count; i++) {
      const x = P3.getX(i), y = P3.getY(i), z = P3.getZ(i);
      if ((i & 511) === 511 && ctx.clock.over()) yield;
      if (rng() > 0.22 || res.lightAt(x + N3.getX(i) * 0.5, y + N3.getY(i) * 0.5, z + N3.getZ(i) * 0.5) > 0.45) continue;
      const j = 0.06 + rng() * 0.12;
      pts.push(x + N3.getX(i) * j + (rng() - 0.5) * 0.5, y + N3.getY(i) * j + (rng() - 0.5) * 0.5, z + N3.getZ(i) * j + (rng() - 0.5) * 0.5);
    }
    const threads = [];
    for (const c of [A, Bc]) for (let k = 0; k < 26; k++) {
      const x = c.x + (rng() - 0.5) * 7, z = c.z + (rng() - 0.5) * 6;
      let y = c.y; for (let s = 0; s < 30 && solid(x, y, z) > 0; s++) y += 0.25;
      if (solid(x, c.y, z) < 0.3 || y - c.y > 6) continue;
      const L = 0.6 + rng() * 1.6;
      for (let s = 0; s < 6; s++) threads.push(x, y - 0.15 - s * L / 6, z);
    }
    const specks = P.glowPoints(pts, '#62ffd8', 0.16, 1), worms = P.glowPoints(threads, '#9ae8ff', 0.12, 0.6);
    group.add(specks, worms);
    const b = new P.Batch();
    const bf = floorBelow(solid, Bc.x, Bc.y, Bc.z, Bc.y - 3), af = floorBelow(solid, A.x + sd.x * 2, A.y, A.z + sd.z * 2, A.y - 3);
    P.clam(b, Bc.x - sd.x * 0.9, bf, Bc.z - sd.z * 0.9, S.bearing, 0.9, rng, 0.8);
    group.add(yield* b.meshGen(res.lightAt, ctx.clock));
    const pickups = [
      { id: 'gc-pearl', x: Bc.x - sd.x * 0.9, y: bf + 0.6, z: Bc.z - sd.z * 0.9, kind: 'loot', loot: 'blackpearl', label: 'take the black pearl', draw: (q) => q.add(P.sphG(), Bc.x - sd.x * 0.9, bf + 0.64, Bc.z - sd.z * 0.9, { sx: 0.11, sy: 0.11, sz: 0.11, color: '#2b2d3a', jitter: 0 }) },
      { id: 'gc-coins', x: A.x + sd.x * 2, y: af, z: A.z + sd.z * 2, kind: 'money', amount: 60, label: 'pick up the coins', draw: (q) => P.coins(q, A.x + sd.x * 2, af, A.z + sd.z * 2, 10, 0.35, mulberry(9)) },
    ];
    return { group, solid, lightAt: res.lightAt, pickups, tris: res.tris + b.tris, ticks: [specks, worms], glow: pts.length / 3 + threads.length / 3 };
  };
  return def;
}

// ---- small sites built from props only
function propSite(id, name, kind, S, R, findR, buildFn, listed = true) {
  const def = { id, name, kind, x: S.x, z: S.z, y: S.gy, R, yMin: S.gy - 2, yMax: S.gy + 6, findR, listed, bx0: S.x - R, bx1: S.x + R, bz0: S.z - R, bz1: S.z + R };
  def.build = function* (ctx) {
    const b = new P.Batch(), caps = [], spheres = [], boxes = [];
    const made = buildFn(b, caps, spheres, boxes, ctx), out = (made && made.next ? yield* made : made) || {};   // (a site of many pieces builds them in steps)
    if (ctx.clock.over()) yield;
    const group = new THREE.Group(); if (b.tris) group.add(b.mesh());   // the scattered finds have no props of their own
    const solid = (caps.length || spheres.length || boxes.length) ? (x, y, z) => {
      let d = 1e9;
      for (const c of caps) d = Math.min(d, sdCapsule(x, y, z, c.ax, c.ay, c.az, c.bx, c.by, c.bz, c.r));
      for (const s of spheres) d = Math.min(d, sdSphere(x, y, z, s.x, s.y, s.z, s.r));
      for (const q of boxes) d = Math.min(d, sdBox(x, y, z, q.x, q.y, q.z, q.hx, q.hy, q.hz, q.ry));
      return d;
    } : null;
    return { group, solid, lightAt: null, pickups: out.pickups || [], tris: b.tris };
  };
  return def;
}

// ---------------------------------------------------------------------------------------------------------------------
// The module
// ---------------------------------------------------------------------------------------------------------------------
const LOAD_PAD = 240, UNLOAD_PAD = 380, REACH = 2.4;

export function createDiscoveries({ scene, world, state, player = null, ocean = null, camera = null, market = null } = {}) {
  const G = (x, z) => world.groundAt(x, z);
  const root = new THREE.Group(); root.name = 'discoveries'; scene.add(root);
  const findFns = [], itemFns = [];
  const foundMap = () => { if (!state.g.found || typeof state.g.found !== 'object') state.g.found = {}; return state.g.found; };
  const found = (id) => !!foundMap()[id];
  const tabletsFound = () => [1, 2, 3].filter((n) => found('tablet-' + n));
  const ui = makeUI();
  const env = { world, ocean, found, markFound, toast: (t, s, warn) => ui.toast(t, s, warn) };

  function markFound(id) { foundMap()[id] = state.g.day || 1; state.save(); }

  // ---- siting (non-carved places from the live seabed)
  const mG = (b, cx, cz, from, to, test, step = 3) => march(G, cx, cz, b, from, to, test, step);
  const defs = [];
  // carved places need withDiscoveries(kinds) in front of createWorld
  if (SITES.bluehole) defs.push(blueHole(SITES.bluehole, env));
  else console.info('Discoveries: the blue hole needs withDiscoveries(kinds) before createWorld; skipped.');
  if (SITES.lavatube) defs.push(lavaTube(SITES.lavatube, env));
  // the temple: on its carved terrace, or (not carved) where the flank is about 23 m deep
  let T = SITES.temple;
  if (!T) { const I = ISL.volcano, c = mG(2.75, I.x, I.z, 60, 1200, (h) => h < TM.Y + 1) || { x: I.x, z: I.z + 400 }; T = { x: c.x, z: c.z, y: G(c.x, c.z), ry: 2.75, bearing: 2.75 }; }
  defs.push(temple(T, env, tabletsFound));
  // the diving bell: the treasure hunters' air station on the temple terrace, with a buoy above it
  {
    const c = { x: T.x + 16 * Math.cos(T.ry) - 9 * Math.sin(T.ry), z: T.z - 16 * Math.sin(T.ry) - 9 * Math.cos(T.ry) };
    defs.push(divingBell({ x: c.x, z: c.z, gy: G(c.x, c.z), ry: 0.6 }, env));
  }
  // Gull Grotto: a hollow sea stack off Gullhaven, beside the harbour mouth
  {
    const I = ISL.cliffs, bay = Math.atan2(-I.x, -I.z), b = bay + 0.75;
    let c = mG(b, I.x, I.z, 100, 1500, (h) => h < -10.5) || { x: I.x + Math.sin(b) * 520, z: I.z + Math.cos(b) * 520 };
    c = { x: c.x + Math.sin(b) * 14, z: c.z + Math.cos(b) * 14 };
    defs.push(seaCave({ x: c.x, z: c.z, gy: Math.min(-8, G(c.x, c.z)), bearing: b + 0.4 }, env));
  }
  // Glow cave: a rock mound in Stillwater's kelp forest
  {
    const I = ISL.kelprock, b = 3.9, c = mG(b, I.x, I.z, 90, 600, (h) => h < -17) || { x: I.x + Math.sin(b) * 200, z: I.z + Math.cos(b) * 200 };
    defs.push(glowCave({ x: c.x, z: c.z, gy: G(c.x, c.z), bearing: b + 0.5 }, env));
  }
  // The coral plane off Lantern Cays
  {
    const I = ISL.cays, b = 0.3 + Math.PI / 2, c = mG(b, I.x, I.z, 40, 900, (h) => h < -13) || { x: I.x, z: I.z + 300 };
    const gy = G(c.x, c.z), ry = 2.2;
    defs.push(propSite('plane', 'Coral plane', 'wreck', { x: c.x, z: c.z, gy }, 14, 14, (b2, caps, sph, boxes) => {
      const rng = mulberry(404);
      P.seaplane(b2, c.x, gy - 0.35, c.z, ry, rng);
      const fx = Math.sin(ry), fz = Math.cos(ry), sx = Math.cos(ry), sz = -Math.sin(ry);
      const at = (f, s, h) => ({ x: c.x + fx * f + sx * s, y: gy - 0.35 + h, z: c.z + fz * f + sz * s });
      const a = at(-5.4, 0, 1.95), e = at(4.2, 0, 1.6); caps.push({ ax: a.x, ay: a.y, az: a.z, bx: e.x, by: e.y, bz: e.z, r: 0.75 });
      const w = at(0.6, 0, 2.55); boxes.push({ x: w.x, y: w.y, z: w.z, hx: 5.75, hy: 0.2, hz: 0.95, ry });
      const f1 = at(-1.9, -1.7, 0.45), f2 = at(2.7, -1.7, 0.45); caps.push({ ax: f1.x, ay: f1.y, az: f1.z, bx: f2.x, by: f2.y, bz: f2.z, r: 0.35 });
      const cp = at(0.9, 0.6, 2.72), cn = at(-1.5, 2.6, 0);
      const cnY = G(cn.x, cn.z);
      return { pickups: [
        { id: 'pl-compass', ...cp, kind: 'loot', loot: 'compass', label: 'take the brass compass', draw: (q) => P.compassProp(q, cp.x, cp.y, cp.z, ry) },
        { id: 'pl-coins', x: cn.x, y: cnY, z: cn.z, kind: 'money', amount: 45, label: 'pick up the pilot\'s coins', draw: (q) => P.coins(q, cn.x, cnY, cn.z, 9, 0.3, mulberry(12)) },
      ] };
    }));
  }
  // Anchor field: where old ships rode out storms at the mouth of Gullhaven's harbour
  {
    const I = ISL.cliffs, bay = Math.atan2(-I.x, -I.z), c = mG(bay, I.x, I.z, 100, 1500, (h) => h < -15) || { x: I.x + Math.sin(bay) * 550, z: I.z + Math.cos(bay) * 550 };
    defs.push(propSite('anchors', 'Anchor field', 'wreck', { x: c.x, z: c.z, gy: G(c.x, c.z) }, 30, 22, function* (b2, _caps, _sph, _boxes, ctx) {
      const rng = mulberry(606); const spots = [];
      // (lost a century ago: the iron is grown over and dusted with sand, so from the boat the field hardly shows through the
      //  water; it was near-black rust, and 15 m down it read from the helm as dark arrows and a dotted line on the sea)
      const CRUST = ['#8c8a72', '#99967c'], CHAIN = '#86846f';
      for (let k = 0; k < 11; k++) {
        const a = rng() * TAU, r = 3 + rng() * 22, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r, gy = G(x, z);
        P.anchor(b2, x, gy - 0.12, z, rng() * TAU, 0.8 + rng() * 0.9, k % 4 === 3 ? 'stone' : 'iron', (rng() - 0.5) * 0.6, CRUST);
        if (rng() < 0.5) P.coral(b2, x + 0.6, gy - 0.1, z, 0.5, rng);
        spots.push({ x, z, gy }); if (ctx.clock.over()) yield;
      }
      for (let k = 0; k + 1 < spots.length; k += 3) { if (ctx.clock.over()) yield; P.chain(b2, spots[k].x, spots[k].gy + 0.12, spots[k].z, mix(spots[k].x, spots[k + 1].x, 0.6), mix(spots[k].gy, spots[k + 1].gy, 0.6) + 0.12, mix(spots[k].z, spots[k + 1].z, 0.6), 0.5, CHAIN); }
      for (let k = 0; k < 5; k++) { const a = rng() * TAU, r = rng() * 20, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r; P.amphora(b2, x, G(x, z) - 0.1, z, rng() * 6, true, 0.8, '#94603f'); }
      const am = { x: c.x + 4, z: c.z - 6 }, amY = G(am.x, am.z), cn = { x: c.x - 7, z: c.z + 3 }, cnY = G(cn.x, cn.z);
      return { pickups: [
        { id: 'af-amphora', ...am, y: amY, kind: 'loot', loot: 'amphora', label: 'take the amphora', draw: (q) => P.amphora(q, am.x, amY, am.z, 1.2, false, 0.95) },
        { id: 'af-coins', ...cn, y: cnY, kind: 'money', amount: 40, label: 'pick up the coins', draw: (q) => P.coins(q, cn.x, cnY, cn.z, 10, 0.4, mulberry(13)) },
      ] };
    }));
  }
  // Giant clam garden on Palm Ring's outer reef
  {
    const I = ISL.atoll, b = 4.4, c = mG(b, I.x, I.z, 200, 700, (h) => h < -11) || { x: I.x + Math.sin(b) * 330, z: I.z + Math.cos(b) * 330 };
    defs.push(propSite('clams', 'Giant clam garden', 'reef', { x: c.x, z: c.z, gy: G(c.x, c.z) }, 20, 16, function* (b2, caps, sph, _boxes, ctx) {
      const rng = mulberry(808);
      for (let k = 0; k < 18; k++) {
        const a = rng() * TAU, r = 2.5 + rng() * 15, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r, gy = G(x, z), s = 0.7 + rng() * 0.9;
        P.clam(b2, x, gy - 0.08, z, rng() * TAU, s, rng, 0.3 + rng() * 0.5);
        if (s > 0.9) sph.push({ x, y: gy + 0.15 * s, z, r: 0.42 * s });
        if (rng() < 0.6) P.coral(b2, x + 1, gy - 0.1, z - 0.6, 0.7, rng);
        if (ctx.clock.over()) yield;
      }
      const gy = G(c.x, c.z);
      P.clam(b2, c.x, gy - 0.1, c.z, 0.5, 1.7, rng, 0.9); sph.push({ x: c.x, y: gy + 0.45, z: c.z, r: 0.85 });
      return { pickups: [{ id: 'cl-pearl', x: c.x, y: gy + 1.0, z: c.z, kind: 'loot', loot: 'giantpearl', label: 'take the giant pearl', draw: (q) => q.add(P.sphG(), c.x, gy + 1.04, c.z, { sx: 0.2, sy: 0.2, sz: 0.2, color: '#f4efe6', jitter: 0 }) }] };
    }));
  }
  // Pearl bed: oysters under the mangrove roots of Tangle Isles
  {
    const I = ISL.mangrove, b = 3.5, c = mG(b, I.x, I.z, 100, 700, (h, d) => h < -1.8 && h > -4.5 && d > 150) || { x: I.x + Math.sin(b) * 300, z: I.z + Math.cos(b) * 300 };
    defs.push(propSite('pearls', 'Pearl bed', 'reef', { x: c.x, z: c.z, gy: G(c.x, c.z) }, 10, 7, (b2) => {
      const rng = mulberry(909);
      for (let k = 0; k < 28; k++) { const a = rng() * TAU, r = rng() * 6, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r; P.oyster(b2, x, G(x, z) - 0.03, z, rng() * TAU, 0.8 + rng() * 0.6); }
      for (let k = 0; k < 7; k++) {   // arching roots over the bed: you have to look under them
        const a = k / 7 * TAU + rng(), x = c.x + Math.sin(a) * 4.5, z = c.z + Math.cos(a) * 4.5, gy = G(x, z);
        for (let s = 0; s < 5; s++) { const u = s / 4, y = gy + Math.sin(u * Math.PI) * 1.6, px = x + Math.sin(a) * (u - 0.5) * 3, pz = z + Math.cos(a) * (u - 0.5) * 3;
          b2.add(P.cylG(), px, y, pz, { ry: a, rx: Math.PI / 2 + (0.5 - u) * 1.8, order: 'YXZ', sx: 0.16, sy: 0.9, sz: 0.16, color: '#5c4433' }); }
      }
      const pk = [];
      [['pb-pearl-1', 'pearl', 1.2, 0.8], ['pb-pearl-2', 'pearl', -2.1, 1.6], ['pb-black', 'blackpearl', 0.6, -2.4]].forEach(([id, loot, ox, oz]) => {
        const x = c.x + ox, z = c.z + oz, y = G(x, z);
        P.pearlShell(b2, x, y, z, ox, loot === 'blackpearl' ? '#2b2d3a' : '#f3eee6');
        pk.push({ id, x, y, z, kind: 'loot', loot, label: loot === 'blackpearl' ? 'take the black pearl' : 'take the pearl', draw: (q) => q.add(P.sphG(), x, y + 0.08, z, { sx: 0.1, sy: 0.1, sz: 0.1, color: loot === 'blackpearl' ? '#2b2d3a' : '#f3eee6', jitter: 0 }) });
      });
      return { pickups: pk };
    }));
  }
  // Scattered finds: bottles with the captain's notes, coins, amphorae. Not listed as places.
  const cache = (id, kind, cx, cz, b, from, to, test, extra = {}) => {
    const c = mG(b, cx, cz, from, to, test, 2) || { x: cx + Math.sin(b) * from, z: cz + Math.cos(b) * from };
    defs.push(propSite('find-' + id, '', 'find', { x: c.x, z: c.z, gy: G(c.x, c.z) }, 4, 0, () => {
      const y = G(c.x, c.z);
      const pk = { id, x: c.x, y, z: c.z, ...extra };
      if (kind === 'note') Object.assign(pk, { kind: 'note', label: 'pick up the bottle', draw: (q) => P.bottle(q, c.x, y, c.z, b) });
      else if (kind === 'coins') Object.assign(pk, { kind: 'money', label: 'pick up the coins', draw: (q) => P.coins(q, c.x, y, c.z, 8, 0.3, mulberry(id.length * 7)) });
      else Object.assign(pk, { kind: 'loot', loot: 'amphora', label: 'take the amphora', draw: (q) => P.amphora(q, c.x, y, c.z, b, true, 0.9) });
      return { pickups: [pk] };
    }, false));
  };
  const H0 = ISL.home, beach = (h) => h < 0.75 && h > 0.15;
  cache('note-1', 'note', H0.x, H0.z, 4.1, 20, 400, beach, { note: 0 });
  cache('note-2', 'note', ISL.cliffs.x, ISL.cliffs.z, Math.atan2(1600, 3300) - 0.3, 150, 1500, (h) => h < -8, { note: 1 });
  cache('note-3', 'note', ISL.atoll.x, ISL.atoll.z, 4.0, 230, 800, (h) => h < -9, { note: 2 });
  cache('note-5', 'note', ISL.cays.x, ISL.cays.z, 0.3 + Math.PI, 10, 600, beach, { note: 4 });
  cache('coins-home', 'coins', 0, 0, 2.6, 60, 500, (h) => h < -7, { amount: 15 });
  cache('coins-tangle', 'coins', ISL.mangrove.x, ISL.mangrove.z, 0.9, 120, 800, (h) => h < -3, { amount: 20 });
  cache('coins-whale', 'coins', ISL.whalebone.x, ISL.whalebone.z, 3.0, 150, 900, (h) => h < -12, { amount: 35 });
  cache('coins-kelp', 'coins', ISL.kelprock.x, ISL.kelprock.z, 1.2, 90, 700, (h) => h < -14, { amount: 25 });
  cache('coins-wreck', 'coins', 3100, -3200, 0.5, 20, 400, (h) => h < -18, { amount: 30 });
  cache('coins-cays', 'coins', ISL.cays.x, ISL.cays.z, 4.9, 60, 700, (h) => h < -5, { amount: 20 });
  cache('amph-wreck-1', 'amphora', 3100, -3200, 2.2, 60, 500, (h) => h < -18);
  cache('amph-wreck-2', 'amphora', 3100, -3200, 4.0, 120, 600, (h) => h < -18);
  cache('amph-gull', 'amphora', ISL.cliffs.x, ISL.cliffs.z, Math.atan2(1600, 3300) + 0.25, 150, 1500, (h) => h < -12);
  cache('amph-ember', 'amphora', ISL.volcano.x, ISL.volcano.z, 2.3, 100, 1200, (h) => h < -14);

  // ---- runtime records
  const recs = defs.map((d) => ({ d, state: 'far', gen: null, res: null, pickMeshes: new Map(), glints: null }));
  const places = recs.filter((r) => r.d.listed).map((r) => ({ id: r.d.id, name: r.d.name, x: r.d.x, z: r.d.z, kind: r.d.kind, get found() { return found('place:' + r.d.id); } }));
  const notes = NOTES.map((n, i) => ({ id: n.id, n: i + 1, title: n.title, text: n.text, get found() { return found(n.id); } }));
  const clock = { t0: 0, ms: 5, over() { return performance.now() - this.t0 > this.ms; } };
  const stats = { live: 0, building: null, buildMs: 0, maxStepMs: 0, tris: {}, glow: 0 };
  let building = null;

  function startBuild(r) {
    r.state = 'building'; r.gen = r.d.build({ clock }); r.t0 = performance.now(); r.ms = 0; building = r;
  }
  function finishBuild(r, res) {
    r.res = res; r.state = 'live'; r.gen = null; building = null;
    root.add(res.group);
    for (const p of res.pickups) if (!found(p.id)) addPickupMesh(r, p);
    refreshGlints(r);
    stats.tris[r.d.id] = res.tris; stats.live++;
  }
  function addPickupMesh(r, p) {
    if (!p.draw) return;
    const b = new P.Batch(); p.draw(b);
    const m = b.mesh(r.res.lightAt); r.res.group.add(m); r.pickMeshes.set(p.id, m);
  }
  function refreshGlints(r) {
    if (r.glints) { r.res.group.remove(r.glints); r.glints.geometry.dispose(); r.glints.material.dispose(); r.glints = null; }
    const pts = [];
    for (const p of r.res.pickups) if (!found(p.id) && p.kind !== 'door' && !(p.locked && p.locked())) pts.push(p.x, p.y + 0.35, p.z);
    if (pts.length) { r.glints = P.glowPoints(pts, '#fff2c4', 0.35, 1); r.res.group.add(r.glints); }
  }
  function dispose(r) {
    if (r.state === 'building') { r.gen = null; building = null; r.state = 'far'; return; }
    if (r.state !== 'live') return;
    root.remove(r.res.group);
    r.res.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material !== rockMaterial()) o.material.dispose();   // the glyph texture is shared and kept
    });
    r.res = null; r.glints = null; r.pickMeshes.clear(); r.state = 'far'; stats.live--;
  }

  // ---- collisions, air, light
  const inBox = (r, x, y, z, pad) => {
    const d = r.d;
    if (d.bx0 != null) { if (x < d.bx0 - pad || x > d.bx1 + pad || z < d.bz0 - pad || z > d.bz1 + pad) return false; }
    else if (Math.abs(x - d.x) > d.R + pad || Math.abs(z - d.z) > d.R + pad) return false;
    return y > d.yMin - pad && y < d.yMax + pad;
  };
  function collide(p, rad) {
    let moved = false;
    for (const r of recs) if (r.state === 'live' && r.res.solid && inBox(r, p.x, p.y, p.z, rad + 1)) { if (pushOut(r.res.solid, p, rad)) moved = true; }
    return moved;
  }
  function solidAt(x, y, z) {
    for (const r of recs) if (r.state === 'live' && r.res.solid && inBox(r, x, y, z, 0.5)) { if (r.res.solid(x, y, z) < 0.3) return true; }
    return false;
  }
  function airAt(p) {
    for (const r of recs) if (r.state === 'live' && r.res.air && inBox(r, p.x, p.y, p.z, 1)) for (const f of r.res.air) if (f(p)) return true;
    return false;
  }
  function lightAtPoint(p) {
    for (const r of recs) if (r.state === 'live' && r.res.lightAt && inBox(r, p.x, p.y, p.z, 0)) return r.res.lightAt(p.x, p.y, p.z);
    return 1;
  }
  function boatGround(x, z) {
    for (const r of recs) if (r.d.boatGround) { const g = r.d.boatGround(x, z); if (g != null) return g; }
    return null;
  }
  function breathSeconds() {
    const u = state.g.upgrades || {};
    return state.stat('breathSeconds') * GEAR.lungs.mult[Math.min(3, u.lungs || 0)] + (u.tank ? GEAR.tank.extra : 0);
  }

  // ---- pickups and interaction
  let near = null;
  function nearestPickup(pos) {
    let best = null, bd = Infinity;
    for (const r of recs) {
      if (r.state !== 'live' || !r.res.pickups.length) continue;
      if (Math.abs(pos.x - r.d.x) > r.d.R + 5 || Math.abs(pos.z - r.d.z) > r.d.R + 5) continue;
      for (const p of r.res.pickups) {
        if (found(p.id) || (p.locked && p.locked())) continue;
        const d = Math.hypot(pos.x - p.x, (pos.y - p.y) * 0.8, pos.z - p.z);
        if (d < (p.reach || REACH) && d < bd) { bd = d; best = { r, p }; }
      }
    }
    return best;
  }
  const labelOf = (p) => (typeof p.label === 'function' ? p.label() : p.label);
  function take(n) {
    const { r, p } = n, day = state.g.day || 1;
    if (p.kind === 'door') { const res = p.use(); ui.toast(res.msg); return; }
    if (p.kind === 'loot' || p.kind === 'chest') {
      const L = LOOT[p.loot];
      if (state.bagFull && state.bagFull()) { ui.toast('Your bag is full', `Sell or drop something to make room for the ${L.name.toLowerCase()}.`, true); return; }
      const item = { speciesId: 'loot-' + p.loot, name: L.name, length: L.length, weight: L.weight, loot: p.loot };
      const where = state.addLoot ? state.addLoot(item) : fallbackAddLoot(item);
      if (!where) { ui.toast('Your bag is full', `Sell or drop something to make room for the ${L.name.toLowerCase()}.`, true); return; }
      if (p.kind === 'chest') { state.addMoney(p.amount); ui.toast(`The chest held ${p.amount} coins and a ${L.name.toLowerCase()}`, 'The coins are in your purse; the rest is in your bag.'); }
      else ui.toast(`Found: ${L.name}`, 'It is in your bag. The market buys treasure.');
    } else if (p.kind === 'money') { state.addMoney(p.amount); ui.toast(`Found ${p.amount} old coins`, 'They are in your purse.'); }
    else if (p.kind === 'tablet') {
      foundMap()[p.id] = day;
      const n = tabletsFound().length;
      ui.toast(`Stone tablet, ${n} of 3`, n >= 3 ? 'All three suns. The temple door off Emberpeak should open now.' : 'Three suns are carved on it; one is cut deep.');
      if (r.res.refresh) r.res.refresh();
      for (const o of recs) if (o.state === 'live' && o.res.refresh) o.res.refresh();
    } else if (p.kind === 'note') { const N = NOTES[p.note]; ui.note(N.title, N.text); }
    foundMap()[p.id] = day;
    const m = r.pickMeshes.get(p.id); if (m) { r.res.group.remove(m); m.geometry.dispose(); r.pickMeshes.delete(p.id); }
    refreshGlints(r);
    for (const fn of itemFns) { try { fn({ id: p.id, kind: p.kind, loot: p.loot ?? null, note: p.note != null ? NOTES[p.note].id : null, place: r.d.listed ? r.d.id : null }); } catch (e) { console.error(e); } }
    state.emit && state.emit('change');
    state.save();
  }
  function fallbackAddLoot(item) {   // state.js without addLoot: push it ourselves
    if (state.g.bag.length >= state.stat('bagSlots')) return null;
    const id = 1 + Math.max(0, ...state.g.bag.map((f) => f.id), ...state.g.hold.map((f) => f.id));
    state.g.bag.push({ id, ...item, method: 'found', caughtDay: 1e9, caughtTime: 0 }); state.emit('change'); return 'bag';
  }

  // player hooks (player.js reads them; crew.js may also set onInteract / onNear, so ours wrap whatever is set)
  if (player) {
    player.collide = (p, r) => collide(p, r);
    player.airAt = (p) => airAt(p);
    player.breathSeconds = breathSeconds;
    let otherI = player.onInteract || null, otherN = player.onNear || null;
    const mineI = (t) => {
      const m = player.mode;
      if (m !== 'helm' && m !== 'crew' && near) { take(near); near = nearestPickup(player.position); return true; }
      return otherI ? otherI(t) : false;
    };
    const mineN = () => {
      if (otherN) otherN();
      const m = player.mode;
      if (m !== 'helm' && m !== 'crew' && near && !player.near?.boat && !player.near?.dock) player.prompt = 'E ' + labelOf(near.p);
    };
    const homeI = homeLayer(mineI, () => otherI), homeN = homeLayer(mineN, () => otherN);   // Phase 11 (2.2): away from home the layers under ours answer
    Object.defineProperty(player, 'onInteract', { configurable: true, get: () => homeI, set: (f) => { otherI = f; } });
    Object.defineProperty(player, 'onNear', { configurable: true, get: () => homeN, set: (f) => { otherN = f; } });
  }

  // ---- market tab: dive gear
  if (market && market.addTab) market.addTab({ id: 'dive', label: 'Dive gear', render: renderGear, act: actGear });
  function lvl(k) { return k === 'fins' ? state.upgradeLevel('fins') : ((state.g.upgrades || {})[k] || 0); }
  function renderGear() {
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let h = `<p class="twm-hint top">Breath now: <b>${Math.round(player && player.breathSeconds ? player.breathSeconds() : breathSeconds())} seconds</b> underwater. Deep places need more: the blue hole at Palm Ring goes down past 50 m.</p><div class="twm-rows">`;
    const row = (k, name, levels, price, what, extraLine = '') => {
      const lv = lvl(k), next = lv + 1 < levels.length ? lv + 1 : null, can = next != null && state.g.money >= price[next];
      const needs = k !== 'fins' && GEAR[k].needs, blocked = next != null && needs && Object.entries(needs).some(([nk, nv]) => lvl(nk) < nv);
      const nmsg = blocked ? `Needs ${GEAR.lungs.levels[needs.lungs]} first.` : '';
      h += `<div class="twm-row">${toolPic(k === 'diveLight' ? 'divelight' : k) || toolPic('tank')}<div class="twm-name"><b>${esc(name)}</b> <small>${lv ? esc(levels[lv]) : 'not owned'}</small><span>${esc(what)}${extraLine}${next != null ? `<br>Next: ${esc(levels[next])}` : ''}${nmsg ? `<br>${esc(nmsg)}` : ''}</span></div>`
        + (next != null ? `<div class="twm-val${can && !blocked ? '' : ' dim'}">${price[next]}<small> coins</small></div><button class="${can && !blocked ? 'go' : ''}" data-act="gear" data-key="g-${k}" data-gear="${k}">Buy</button>` : '<div class="twm-val dim">Owned</div>') + '</div>';
    };
    const U = state.UPGRADES.fins;
    row('fins', U.name, U.levels, U.price, 'Swim faster, and a little more air.', `<br>Swim speed x${state.stat('swimSpeed').toFixed(2)}`);
    row('lungs', GEAR.lungs.name, GEAR.lungs.levels, GEAR.lungs.price, GEAR.lungs.what, `<br>Breath x${GEAR.lungs.mult[lvl('lungs')].toFixed(2)}`);
    row('diveLight', GEAR.diveLight.name, GEAR.diveLight.levels, GEAR.diveLight.price, GEAR.diveLight.what);
    row('tank', GEAR.tank.name, GEAR.tank.levels, GEAR.tank.price, GEAR.tank.what);
    for (const k of Object.keys(GEAR)) if (!['lungs', 'diveLight', 'tank'].includes(k)) row(k, GEAR[k].name, GEAR[k].levels, GEAR[k].price, GEAR[k].what);   // (Phase 7 gear: the deep gear dive.js adds)
    return h + '</div><p class="twm-hint">Treasure you find (pearls, relics, amphorae) sells on the Sell tab like fish, and it never spoils.</p>';
  }
  function actGear(a, d) {
    if (a !== 'gear') return undefined;
    const k = d.gear;
    if (k === 'fins') { const r = state.buyUpgrade('fins'); return r.ok ? { note: `Bought: ${state.UPGRADES.fins.levels[state.upgradeLevel('fins')]}.` } : { note: r.reason, bad: true }; }
    const Gd = GEAR[k]; if (!Gd) return undefined;
    const lv = lvl(k), next = lv + 1; if (next >= Gd.levels.length) return { note: 'You already have the best one.', bad: true };
    if (Gd.needs) for (const [nk, nv] of Object.entries(Gd.needs)) if (lvl(nk) < nv) return { note: `The ${Gd.name.toLowerCase()} needs ${GEAR[nk].levels[nv]} first: deep air is no use without the lungs to go with it.`, bad: true };
    const price = Gd.price[next];
    if (state.g.money < price) return { note: `Not enough money: it costs ${price} coins and you have ${state.g.money}.`, bad: true };
    state.g.money -= price; state.g.upgrades[k] = next;
    state.emit('money', state.g.money); state.emit('upgrade', k, next); state.emit('change'); state.save();
    return { note: `Bought: ${Gd.levels[next]}.` };
  }

  // a new game or a loaded save: rebuild what is near with the right pickups
  if (state.on) state.on('load', () => { for (const r of recs) dispose(r); near = null; });

  // ---- per frame
  let findT = 0, nearT = 0;
  const _pp = new THREE.Vector3();
  const api = {
    places, notes, stats, defs: recs, NOTES, LOOT, GEAR,
    darkness: 0,
    onFind(fn) { findFns.push(fn); return () => { const i = findFns.indexOf(fn); if (i >= 0) findFns.splice(i, 1); }; },
    onItem(fn) { itemFns.push(fn); return () => { const i = itemFns.indexOf(fn); if (i >= 0) itemFns.splice(i, 1); }; },
    collide, airAt, solidAt, boatGround, breathSeconds, tabletsFound,
    /** A place id (from `places`) or a pickup / note id: true once found. */
    isFound(id) { return found('place:' + id) || found(id); },
    get near() { return near ? { id: near.p.id, label: labelOf(near.p), x: near.p.x, y: near.p.y, z: near.p.z } : null; },
    /** Build every place within `radius` of (x, z) right now (tests and teleports). */
    buildNow(x, z, radius = 1e9) {
      for (const r of recs) {
        if (Math.hypot(r.d.x - x, r.d.z - z) > radius || r.state === 'live') continue;
        if (r.state !== 'building') startBuild(r);
        const saved = clock.ms; clock.ms = 1e9; clock.t0 = performance.now();
        let s; do { s = r.gen.next(); } while (!s.done);
        clock.ms = saved; finishBuild(r, s.value);
      }
    },
    update(dt, t, focus) {
      // stream
      for (const r of recs) {
        const d = Math.hypot(focus.x - r.d.x, focus.z - r.d.z);
        if (r.state === 'far' && !building && d < r.d.R + LOAD_PAD) startBuild(r);
        else if (r.state !== 'far' && d > r.d.R + UNLOAD_PAD) dispose(r);
      }
      if (building) {
        clock.t0 = performance.now();
        let s;
        try { s = building.gen.next(); }
        catch (e) { console.error(`Discoveries: building ${building.d.id} failed:`, e); building.state = 'failed'; building = null; s = null; }
        const ms = performance.now() - clock.t0; stats.maxStepMs = Math.max(stats.maxStepMs, ms);
        if (building) { building.ms += ms; if (s && s.done) { stats.buildMs = building.ms; finishBuild(building, s.value); } }
      }
      stats.building = building ? building.d.id : null;
      for (const r of recs) if (r.state === 'live') {
        if (r.res.tick) r.res.tick(dt, t);
        if (r.res.ticks) for (const o of r.res.ticks) o.userData.tick(t);
        if (r.glints) r.glints.userData.tick(t);
      }
      if (!player) return;
      const pos = player.position, m = player.mode, inWater = m === 'swim' || m === 'dive';
      // find places
      findT -= dt;
      if (findT <= 0) {
        findT = 0.25;
        for (const r of recs) {
          if (!r.d.listed || found('place:' + r.d.id) || r.state !== 'live') continue;
          if (!inWater && !(r.d.inWater === false)) continue;
          if (Math.hypot(pos.x - r.d.x, pos.z - r.d.z) > r.d.findR || pos.y > 0.5 && !r.d.inWater) continue;
          foundMap()['place:' + r.d.id] = state.g.day || 1; state.save();
          const rec = places.find((q) => q.id === r.d.id);
          ui.toast(`You found the ${r.d.name.replace(/^The /, '')}`, r.d.id === 'bluehole' ? 'It goes down a long way. You will need good lungs.' : '');
          for (const fn of findFns) { try { fn(rec); } catch (e) { console.error(e); } }
        }
      }
      // nearest pickup, prompt
      nearT -= dt;
      if (nearT <= 0) { nearT = 0.1; near = m === 'helm' || m === 'crew' ? null : nearestPickup(pos); }
      if (near && camera) { _pp.set(near.p.x, near.p.y + 0.7, near.p.z).project(camera); ui.prompt(_pp.z < 1 ? labelOf(near.p) : null, (_pp.x + 1) / 2 * innerWidth, (1 - _pp.y) / 2 * innerHeight); }
      else ui.prompt(null);
      api.darkness = 1 - lightAtPoint(pos);
    },
  };
  return api;
}

// ---------------------------------------------------------------------------------------------------------------------
// UI: a find toast, the floating "E take ..." prompt and the note card
// ---------------------------------------------------------------------------------------------------------------------
function makeUI() {
  const css = document.createElement('style');
  css.textContent = `
.poi-toast { position: fixed; left: 50%; top: calc(132px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -10px); background: rgba(8, 30, 46, 0.88);
  color: #eaf7ff; padding: 10px 16px; border-radius: 10px; font: 14px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; opacity: 0; transition: opacity .3s, transform .3s;
  pointer-events: none; text-align: center; max-width: calc(100vw - 64px); z-index: 21; }
.poi-toast.show { opacity: 1; transform: translate(-50%, 0); }
.poi-toast b { color: #ffd27a; font-weight: 600; } .poi-toast span { display: block; color: #a9cbe0; font-size: 12.5px; margin-top: 2px; }
.poi-toast.warn b { color: #ffb4a0; }
.poi-prompt { position: fixed; left: 0; top: 0; transform: translate(-50%, -100%); background: rgba(8, 30, 46, 0.8); color: #eaf7ff; padding: 4px 9px; border-radius: 7px;
  font: 12.5px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; pointer-events: none; white-space: nowrap; z-index: 6; display: none; }
.poi-prompt kbd { color: #ffd27a; font: inherit; font-weight: 600; margin-right: 4px; }
.poi-note { position: fixed; left: 50%; bottom: calc(92px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); width: min(460px, calc(100vw - 32px));
  background: #efe4c8; color: #3a2e1e; border-radius: 6px; padding: 16px 18px 12px; font: 15px/1.5 Georgia, "Times New Roman", serif; box-shadow: 0 8px 28px rgba(0,0,0,.4);
  z-index: 22; display: none; }
.poi-note h3 { margin: 0 0 6px; font: 600 13px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #7a5a2e; }
.poi-note p { margin: 0 0 8px; } .poi-note small { font: 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #7a6a52; }`;
  document.head.appendChild(css);
  const toast = document.createElement('div'); toast.className = 'poi-toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast);
  const prompt = document.createElement('div'); prompt.className = 'poi-prompt'; document.body.appendChild(prompt);
  const note = document.createElement('div'); note.className = 'poi-note'; note.setAttribute('role', 'dialog'); document.body.appendChild(note);
  let tt = 0, nt = 0, lastPrompt = '';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  note.addEventListener('pointerdown', (e) => { e.stopPropagation(); note.style.display = 'none'; });
  window.addEventListener('keydown', (e) => { if (note.style.display === 'block' && (e.code === 'Escape' || e.code === 'Enter')) { note.style.display = 'none'; if (e.code === 'Escape') e.stopImmediatePropagation(); } }, true);
  return {
    toast(title, sub = '', warn = false) {
      toast.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`; toast.classList.toggle('warn', !!warn); toast.classList.add('show');
      clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('show'), 3600);
    },
    note(title, text) {
      note.innerHTML = `<h3>${esc(title)}</h3><p>${esc(text)}</p><small>Click or press Esc to put it away. Your journal keeps a copy.</small>`; note.style.display = 'block';
      clearTimeout(nt); nt = setTimeout(() => { note.style.display = 'none'; }, 20000);
    },
    prompt(label, x, y) {
      if (!label) { if (lastPrompt) { prompt.style.display = 'none'; lastPrompt = ''; } return; }
      if (label !== lastPrompt) { prompt.innerHTML = `${kbd('E')}${esc(label)}`; lastPrompt = label; prompt.style.display = 'block'; }
      prompt.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`;
    },
    get noteOpen() { return note.style.display === 'block'; },
  };
}
