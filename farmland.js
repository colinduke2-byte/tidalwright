// Tidewright farmland (the island head start, December 2026): worked land on the home islands: fields with dry-stone walls, hedges or
// rails, gates, crop rows, gardens, orchards, byres, sheds, wells and the footpaths that join them to the landings.
//
// One plan per island, pure data in world metres, in islands-extra/land-<id>.js:
//   LAND = {
//     stone: [hex, ...]                        the walls' stone (tints; the wall models are pale grey)
//     fields: [{ id, pts: [[x, z], ...],       the outline, in order (any winding, may be concave)
//                edge: 'wall' | 'hedge' | 'rail' | null, or one per side [side 0 is pts[0] to pts[1]]
//                gates: [{ e, t, w, kind }],   on side e at t (0..1), w m wide (default 3): 'bars' (a five-bar gate standing open), 'gap', 'stile'
//                crop: a CROPS key or null, rows: the rows' bearing (ry, radians), strips: m (bands of two tones, seen from the sea),
//                ground: a GROUND key (default the crop's), tumble: 0..1 how much of the wall has fallen }],
//     buildings: [{ kind: a BUILD key, x, z, ry, ... }]          the front faces (sin ry, cos ry)
//     props: [{ key: any shore.js prop key, x, z, ry, s, sy, c, r }]   r: a collider of r m
//     paths: [{ id, name, pts: [[x, z], ...], surface: trails.js SURF key }]   trodden footpaths (trails.js builds them)
//     yards: [{ x, z, r }]                     worn ground
//     joins: [[x, z, r]]                       places a path may end at that no other list holds (a viewpoint, a street's end); tests only
//   }
// How it is wired: flora.js calls landDress(K, trails) in its finishing hook, after the trails and before its plant layers: the island's
// own scatter is taken off the plots, the plots are built, and the returned test keeps the plant layers off them. The island's ground
// colour (its shape's color) ends with landPaint(LAND), so the near tiles, the far tiles and the chart show the same fields.
// Walls and buildings add colliders (K.boxes); a wall is left open wherever a trail or a path crosses it.
// Everything repeated is a shore.js prop (one instanced set per island, a light look-alike from 170 m); buildings go in the island's merged mesh.
import * as THREE from 'three';
import * as S from './shore.js';
import { leafBlob } from './foliage.js';
import { TAU, mulberry, clamp, sm, fbm, N, segDist } from './islands/common.js';
import { LAND_PATHS, distToTrail, TRAIL } from './trails.js';

const V3 = THREE.Vector3, C = S.C;
/** island id -> its plan (the islands-extra/land-*.js files call registerLand). */
export const LANDS = new Map();
export function registerLand(id, plan) { LANDS.set(id, plan); if (plan.paths?.length) LAND_PATHS.set(id, plan.paths); return plan; }

// ───────────────────────── numbers and colours ─────────────────────────
export const WALL = { seg: 2, h: 1.0, half: 0.32 }, RAIL = { seg: 2.4 }, HEDGE = { seg: 2 };
/** Field ground: the main colour, the second tone (strips and mottling), and how strongly it covers the island's own ground. */
export const GROUND = {
  pasture: ['#8fc062', '#7fb256', 0.75], hay: ['#cdc478', '#bdb468', 0.8], stubble: ['#d3bd7c', '#c0a866', 0.8], soil: ['#8a6a48', '#7a5b3d', 0.85],
  darksoil: ['#5b4836', '#4c3b2d', 0.85], green: ['#6fae4c', '#5f9c44', 0.8], cane: ['#a7bf5e', '#93ad52', 0.8], fallow: ['#a8a468', '#98955c', 0.6], sand: ['#d8c698', '#cbb684', 0.6],
};
/** Crops: key (prop), row spacing, spacing along the row, the ground under it, size. */
export const CROPS = {
  maize: { key: 'crop-maize', row: 1.5, step: 1.5, ground: 'soil', size: [0.8, 1.15] },
  cane: { key: 'crop-cane', row: 1.7, step: 1.6, ground: 'cane', size: [0.85, 1.2] },
  greens: { key: 'crop-greens', row: 1.2, step: 1.7, ground: 'soil', size: [0.8, 1.2] },
  yams: { key: 'crop-yams', row: 1.6, step: 1.8, ground: 'soil', size: [0.8, 1.15] },
  beans: { key: 'crop-beans', row: 1.8, step: 1.5, ground: 'soil', size: [0.85, 1.1] },
  bananas: { key: 'crop-banana', row: 4, step: 3.6, ground: 'green', size: [0.75, 1.2], r: 0.25, jit: 0.6 },
  orchard: { key: 'crop-fruit', row: 5.5, step: 5.5, ground: 'pasture', size: [0.8, 1.2], r: 0.25, jit: 0.35 },
  hay: { key: 'crop-stook', row: 6.5, step: 6.5, ground: 'stubble', size: [0.8, 1.15], r: 0.55, jit: 0.5 },
};

// ───────────────────────── models ─────────────────────────
const quad = (b, p, q, r, s, col, sw) => { for (const v of [p, q, r, p, r, s]) { b.pos.push(v[0], v[1], v[2]); b.col.push(col.r, col.g, col.b); b.sway.push(sw ? sw(v) : 0); } };
const tone = (rng, lo, hi, warm = 0) => { const v = lo + rng() * (hi - lo); return new THREE.Color().setRGB(v * (1 + warm), v, v * (1 - warm)); };
/** A dry-stone wall section WALL.seg m long along z: uneven courses of stones with set-back joints and a row of leaning cope stones. */
function wallGeo(seed, broken) {
  const b = new S.Builder(seed), rng = b.rng, L = WALL.seg / 2 + 0.04, rows = 3, H = WALL.h * (broken ? 0.55 : 0.82);
  for (const sd of [-1, 1]) for (let j = 0; j < rows; j++) {
    const y0 = -0.35 * (j === 0) + H * j / rows, y1 = H * (j + 1) / rows; let z = -L;
    const batter = (y) => sd * (WALL.half - 0.1 * clamp(y / WALL.h, 0, 1));
    while (z < L - 1e-3) {
      const w = Math.min(L - z, 0.32 + rng() * 0.36), z1 = L - z - w < 0.16 ? L : z + w, o = sd * rng() * 0.07, c = tone(rng, 0.7, 1.0, 0.03), x0 = batter(y0) + o, x1 = batter(y1) + o;
      const P = [[x0, y0, z], [x1, y1, z], [x1, y1, z1], [x0, y0, z1]]; if (sd > 0) quad(b, P[0], P[1], P[2], P[3], c); else quad(b, P[3], P[2], P[1], P[0], c);
      z = z1;
    }
  }
  const tx = WALL.half - 0.03, tc = tone(rng, 0.62, 0.7);
  quad(b, [-tx, H, -L], [-tx, H, L], [tx, H, L], [tx, H, -L], tc);
  for (const e of [-1, 1]) { const P = [[-tx, -0.35, e * L], [-tx, H, e * L], [tx, H, e * L], [tx, -0.35, e * L]]; if (e < 0) quad(b, P[0], P[1], P[2], P[3], tc); else quad(b, P[3], P[2], P[1], P[0], tc); }
  for (let z = -L + 0.14; z < L; z += 0.29 + rng() * 0.1) {
    if (rng() < (broken ? 0.75 : 0.08)) continue;
    b.add(S.unitBox, S.mat((rng() - 0.5) * 0.06, H + 0.09, z, 0.25 + rng() * 0.3, (rng() - 0.5) * 0.2, 0, 0.5 + rng() * 0.14, 0.3 + rng() * 0.1, 0.15 + rng() * 0.07), tone(rng, 0.78, 1.06, 0.03));
  }
  return b.geometry();
}
const wallFar = () => new S.Builder(3).add(S.unitBox, S.mat(0, 0.3, 0, 0, 0, 0, 0.58, 1.3, WALL.seg + 0.08), (v) => (v.y > 0.8 ? C('#d8d6d0') : C('#c2c0ba'))).geometry();
const WD = C('#6d5640'), WM = C('#8d7356'), WL = C('#a98f6e');
function railGeo(lod) {
  const b = new S.Builder(41), rng = b.rng, L = RAIL.seg;
  if (lod) { S.box(b, 0, 0.8, 0, 0.07, 0.3, L, WM); S.box(b, 0, 0.4, -L / 2, 0.14, 1.4, 0.14, WD); return b.geometry(); }
  S.box(b, 0, 0.42, -L / 2, 0.13, 1.45, 0.13, WD, 0.1);
  for (const y of [0.38, 0.68, 0.98]) S.box(b, (rng() - 0.5) * 0.05, y, 0, 0.055, 0.1, L * 1.03, rng() < 0.5 ? WM : WL, 0, (rng() - 0.5) * 0.04);
  return b.geometry();
}
function hedgeGeo(lod) {
  const b = new S.Builder(43), rng = b.rng, hi = C('#a9c878'), gs = [C('#4c7a42'), C('#5b8a4a'), C('#436e3e')];
  for (let i = 0; i < 2; i++) leafBlob(b, new V3((rng() - 0.5) * 0.15, 0.62 + rng() * 0.12, i - 0.5), 0.5, 0.72, 0.78, lod ? 5 : 15, gs[i], hi, { size: lod ? [0.9, 1.25] : [0.45, 0.75], cells: ['bushy', 'twig'], sway: (v) => Math.max(0, v.y) * 0.012, coreK: 0.72, belly: 0.2 });
  return b.geometry(true);
}
/** A five-bar gate 2.7 m wide along +z from its hinge post at the origin, on two posts' worth of timber (the posts are the wall ends). */
function gateGeo() {
  const b = new S.Builder(44), W = 2.6;
  S.box(b, 0, 0.55, 0, 0.16, 1.75, 0.16, WD);
  for (const y of [0.24, 0.45, 0.67, 0.9, 1.13]) S.box(b, 0, y, W / 2 + 0.08, 0.045, 0.085, W, y > 1 ? WL : WM);
  for (const z of [0.14, W]) S.box(b, 0, 0.68, z, 0.06, 1.05, 0.09, WM);
  S.box(b, 0.03, 0.68, W / 2 + 0.05, 0.035, 0.08, W * 1.02, WL, 0, -0.36);
  return b.geometry();
}
/** Stone steps over a wall: a through-stone each side and a hand post. Stands across the wall's line (z along the wall). */
function stileGeo() {
  const b = new S.Builder(45), g = tone(b.rng, 0.85, 0.95);
  for (const s of [-1, 1]) { S.box(b, s * 0.62, 0.12, 0, 0.42, 0.5, 0.8, g); S.box(b, s * 0.32, 0.32, 0, 0.36, 0.72, 0.8, g); }
  S.box(b, 0, 0.75, 0.5, 0.11, 1.5, 0.11, WD);
  return b.geometry();
}
const V = (x, y, z) => new V3(x, y, z);
/** Long arching leaves from a point: n blades of length L rising to h then falling; two faces come from the sway material (double sided). */
function blades(b, x, y, z, n, L, w, rise, c0, c1, o = {}) {
  const rng = b.rng, tc = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + rng() * 0.9 + (o.a0 || 0), l = L * (0.75 + rng() * 0.4), sx = Math.sin(a), cz = Math.cos(a), c = [], sd = [], hw = [], k = o.seg || 3;
    for (let j = 0; j <= k; j++) { const s = j / k; c.push(V(x + sx * l * s * 0.85, y + rise * l * (1.7 * s - 1.55 * s * s), z + cz * l * s * 0.85)); sd.push(V(cz, 0, -sx)); hw.push(w * Math.sin(0.35 + s * 2.6)); }
    b.add(S.bladeGeo(c, sd, hw), null, (v) => S.lerpC(c0, c1, clamp((v.y - y) / (L * 0.6) + 0.3, 0, 1), tc), { jitter: 0.14, sway: (v) => Math.max(0, v.y) * (o.sw ?? 0.03) });
  }
}
function maizeGeo(lod) {
  const b = new S.Builder(51), rng = b.rng, st = C('#7d9a48'), c0 = C('#4f8a38'), c1 = C('#9cc25a');
  for (const [x, z] of lod ? [[0, -0.35], [0.05, 0.4]] : [[0.1, -0.5], [-0.12, 0], [0.08, 0.5]]) {
    const h = 1.5 + rng() * 0.4;
    b.add(S.unitCyl5, S.mat(x, -0.1, z, 0, rng(), 0, lod ? 0.05 : 0.03, h, lod ? 0.05 : 0.03), st, { sway: (v) => v.y * 0.03 });
    if (lod) blades(b, x, h * 0.5, z, 3, 0.8, 0.12, 0.8, c0, c1, { seg: 2 }); else for (let k = 0; k < 3; k++) blades(b, x, h * (0.25 + k * 0.24), z, 2, 0.72, 0.05, 0.75, c0, c1, { a0: k * 1.3, seg: 2 });
    if (!lod) b.add(S.unitIco, S.mat(x, h + 0.06, z, 0, 0, 0, 0.05, 0.16, 0.05), C('#d8c070'), { sway: () => 0.05 });
  }
  return b.geometry(true);
}
function caneGeo(lod) {
  const b = new S.Builder(52), rng = b.rng, c0 = C('#6d8f3c'), c1 = C('#c2d47a'), n = lod ? 3 : 7;
  for (let i = 0; i < n; i++) {
    const x = (rng() - 0.5) * 0.7, z = (rng() - 0.5) * 1.3, h = 1.5 + rng() * 0.7;
    b.add(S.unitCyl5, S.mat(x, -0.1, z, (rng() - 0.5) * 0.14, 0, (rng() - 0.5) * 0.14, lod ? 0.07 : 0.03, h, lod ? 0.07 : 0.03), i % 2 ? C('#a39a55') : C('#8fa04e'), { sway: (v) => v.y * 0.03 });
    blades(b, x, h * 0.92, z, lod ? 3 : 3, 1.0, lod ? 0.13 : 0.05, 1.0, c0, c1, { a0: i, seg: lod ? 1 : 2, sw: 0.035 });
  }
  return b.geometry(true);
}
function greensGeo(lod) {
  const b = new S.Builder(53);
  for (const [i, z] of (lod ? [-0.45, 0.45] : [-0.6, -0.02, 0.58]).entries()) blades(b, (b.rng() - 0.5) * 0.12, 0.0, z, lod ? 3 : 7, lod ? 0.5 : 0.38, lod ? 0.2 : 0.12, 0.8, C(i % 2 ? '#3f8a44' : '#4d9450'), C('#b4dc8c'), { seg: lod ? 1 : 2, sw: 0.01 });
  return b.geometry(true);
}
function yamsGeo(lod) {   // hilled earth with vines over it
  const b = new S.Builder(54), g = S.blobGeo(lod ? 0 : 1, 0.12, 2.2, -0.2);
  b.add(g, S.mat(0, 0, 0, 0, 0, 0, 0.5, 0.3, 0.8), C('#8a6848'), { jitter: 0.12 }); g.dispose();
  blades(b, 0, 0.18, 0, lod ? 4 : 10, 0.6, lod ? 0.2 : 0.11, 0.35, C('#3f7a3c'), C('#8fbe60'), { seg: lod ? 1 : 2, sw: 0.01 });
  return b.geometry(true);
}
function beansGeo(lod) {   // three poles tied at the top, vines climbing them
  const b = new S.Builder(55), rng = b.rng;
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; b.add(S.unitCyl5, S.mat(Math.sin(a) * 0.4, -0.1, Math.cos(a) * 0.4, -Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2, 0.025, 2.15, 0.025), WM); }
  for (let k = 0; k < (lod ? 1 : 5); k++) blades(b, (rng() - 0.5) * 0.3, 0.3 + k * 0.34, (rng() - 0.5) * 0.3, lod ? 5 : 5, lod ? 0.9 : 0.36, lod ? 0.3 : 0.1, lod ? 1.1 : 0.5, C('#478a40'), C('#a6cf70'), { seg: 1, sw: 0.012, a0: k });
  return b.geometry(true);
}
function bananaGeo(lod) {
  const b = new S.Builder(56), rng = b.rng, tr = C('#9aa05a'), t2 = C('#7c7440');
  for (const [x, z, h] of lod ? [[0, 0, 2.3]] : [[0, 0, 2.4], [0.55, 0.35, 1.4]]) {
    b.add(S.tubeGeo([V(x, -0.2, z), V(x + 0.05, h * 0.55, z), V(x + 0.02, h, z)], [0.17, 0.13, 0.08], lod ? 4 : 6, false), null, (v) => (v.y < h * 0.4 ? t2 : tr), { jitter: 0.1 });
    blades(b, x, h - 0.1, z, lod ? 5 : 7, h * 0.85, lod ? 0.3 : 0.27, 1.05, C('#4c9440'), C('#a8d468'), { seg: lod ? 2 : 4, sw: 0.02 });
  }
  if (!lod) for (let k = 0; k < 4; k++) b.add(S.unitIco, S.mat(0.3, 1.85 - k * 0.12, 0.05, 0, k, 0, 0.13 - k * 0.012, 0.1, 0.13 - k * 0.012), k < 3 ? C('#b9c04a') : C('#7a3a52'));
  void rng; return b.geometry(true);
}
function fruitGeo(lod) {   // a small round orchard tree (lime, soursop): a short trunk and a clipped crown with fruit
  const b = new S.Builder(57), rng = b.rng, hi = C('#b9d982'), g = [C('#3f7f42'), C('#4d8f4a')];
  b.add(S.tubeGeo([V(0, -0.2, 0), V(0.08, 0.8, 0.03), V(0, 1.5, 0)], [0.14, 0.11, 0.07], lod ? 4 : 5, false), null, C('#7a6a54'));
  for (const [i, [x, y, z, r]] of [[0, 2.15, 0, 1.15], [0.55, 1.85, 0.4, 0.75], [-0.5, 1.8, -0.35, 0.8]].entries()) {
    if (lod && i > 1) break;
    leafBlob(b, V(x, y, z), r, r * 0.85, r, lod ? 8 : 15, g[i % 2], hi, { size: lod ? [r * 0.95, r * 1.35] : [r * 0.5, r * 0.85], cells: ['bushy', 'glossy'], sway: (v) => Math.max(0, v.y - 1) * 0.015, coreK: 0.7 });
  }
  if (!lod) for (let k = 0; k < 9; k++) { const a = rng() * TAU, e = rng() * 1.2 - 0.4; b.add(S.unitIco, S.mat(Math.sin(a) * Math.cos(e) * 1.12, 2.05 + Math.sin(e) * 0.9, Math.cos(a) * Math.cos(e) * 1.12, 0, 0, 0, 0.075), C('#e6c23c'), { sway: () => 0.02 }); }
  return b.geometry(true);
}
function stookGeo(lod) {   // a hay cock: a rounded cone of hay on a pole
  const b = new S.Builder(58), tc = new THREE.Color(), n = lod ? 6 : 9, rows = [[0, 0.95], [0.55, 0.98], [1.15, 0.7], [1.65, 0.3], [1.85, 0.02]];
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) {
    const p = (k, q) => { const a = (k / n) * TAU, w = 1 + 0.07 * Math.sin(k * 2.7 + q); return [Math.sin(a) * rows[q][1] * w, rows[q][0] - (q === 0 ? 0.15 : 0), Math.cos(a) * rows[q][1] * w]; };
    quad(b, p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), tc.copy(C('#d9c070')).multiplyScalar(0.78 + 0.1 * j + b.rng() * 0.16));
  }
  if (!lod) S.box(b, 0, 1.95, 0, 0.05, 0.5, 0.05, WD);
  return b.geometry();
}
function woodpileGeo() {
  const b = new S.Builder(59), rng = b.rng;
  for (const s of [-1, 1]) S.box(b, s * 0.95, 0.5, 0, 0.09, 1.2, 0.09, WD);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 6 - (j === 3 ? 2 : 0); i++) b.add(S.unitCyl5, S.mat(-0.76 + i * 0.3 + (j % 2) * 0.08, 0.13 + j * 0.24, -0.45, Math.PI / 2, 0, 0, 0.14, 0.9, 0.14), (v) => (Math.abs(v.z) > 0.43 ? C('#d8b888') : rng() < 0.5 ? WM : WD));
  return b.geometry();
}
function troughGeo() {
  const b = new S.Builder(60), g = C('#a8a49a'), g2 = C('#8f8b82');
  S.box(b, 0, 0.12, 0, 0.7, 0.5, 1.7, g2); for (const s of [-1, 1]) { S.box(b, s * 0.31, 0.42, 0, 0.09, 0.16, 1.7, g); S.box(b, 0, 0.42, s * 0.8, 0.6, 0.16, 0.1, g); }
  S.box(b, 0, 0.39, 0, 0.56, 0.02, 1.52, C('#4f8f96'));
  return b.geometry();
}
function skepGeo() {   // a straw bee skep on a stone stand
  const b = new S.Builder(61); S.box(b, 0, 0.2, 0, 0.62, 0.7, 0.55, C('#a8a498')); S.box(b, 0, 0.57, 0, 0.75, 0.06, 0.68, WM);
  for (let i = 0; i < 4; i++) S.cyl(b, 0, 0.6 + i * 0.11, 0, [0.27, 0.27, 0.21, 0.11][i], 0.115, i % 2 ? C('#d8b868') : C('#c8a658'));
  S.box(b, 0, 0.64, 0.265, 0.09, 0.06, 0.03, C('#3a2c20'));
  return b.geometry();
}
function barrowGeo() {
  const b = new S.Builder(62);
  S.box(b, 0, 0.5, 0, 0.62, 0.08, 0.9, WM); for (const s of [-1, 1]) { S.box(b, s * 0.33, 0.66, 0, 0.05, 0.28, 0.95, WL, 0, 0, s * -0.2); S.box(b, s * 0.26, 0.42, -0.35, 0.06, 0.06, 2.0, WD, 0, -0.12); S.box(b, s * 0.26, 0.2, -0.45, 0.06, 0.5, 0.06, WD); }
  b.add(S.unitCyl, S.mat(-0.05, 0.24, 0.78, 0, 0, -Math.PI / 2, 0.25, 0.1, 0.25), WD); return b.geometry();
}
function creelsGeo() {   // a stack of wicker pots
  const b = new S.Builder(63), w = [C('#a88a5c'), C('#8f7450'), C('#b89a6a')];
  for (const [i, [x, y, z, r]] of [[0, 0, -0.45, 0.1], [0.05, 0, 0.42, -0.2], [0.02, 0.46, 0, 0.4]].entries()) { S.box(b, x, y + 0.04, z, 0.62, 0.08, 0.78, WD, r); b.add(new THREE.CylinderGeometry(0.3, 0.33, 0.74, 7, 1, false, 0, TAU), S.mat(x, y + 0.24, z, Math.PI / 2, r, 0, 1, 1, 0.72), w[i], { jitter: 0.25 }); }
  return b.geometry();
}
function scarecrowGeo() {
  const b = new S.Builder(64); S.box(b, 0, 0.85, 0, 0.07, 2.0, 0.07, WD); S.box(b, 0, 1.35, 0, 1.4, 0.06, 0.06, WM);
  S.box(b, 0, 1.12, 0, 0.42, 0.62, 0.2, C('#8a5a48')); for (const s of [-1, 1]) S.box(b, s * 0.42, 1.3, 0, 0.5, 0.16, 0.15, C('#8a5a48'), 0, 0, s * -0.12);
  b.add(S.unitIco, S.mat(0, 1.68, 0, 0, 0, 0, 0.16), C('#d8c08a')); S.cyl(b, 0, 1.76, 0, 0.32, 0.03, C('#c8a658')); S.cyl(b, 0, 1.78, 0, 0.16, 0.16, C('#c8a658'));
  return b.geometry();
}
const PROPS = {   // key: [make, material, casts, far look-alike, kind, farD]
  'field-wall': [() => wallGeo(31, false), 'solid', true, wallFar, 'none'], 'field-wallb': [() => wallGeo(37, true), 'solid', true, () => new S.Builder(3).add(S.unitBox, S.mat(0, 0.12, 0, 0, 0, 0, 0.58, 0.85, WALL.seg + 0.08), C('#c2c0ba')).geometry(), 'none'],
  'field-rail': [() => railGeo(false), 'solid', true, () => railGeo(true), 'none', 700], 'field-hedge': [() => hedgeGeo(false), 'leaf', true, () => hedgeGeo(true), 'none'],
  'field-gate': [gateGeo, 'solid', true, null, 'none'], 'field-stile': [stileGeo, 'solid', true, null, 'none'],
  'crop-maize': [() => maizeGeo(false), 'sway', false, () => maizeGeo(true), 'cover', 450], 'crop-cane': [() => caneGeo(false), 'sway', false, () => caneGeo(true), 'cover', 600],
  'crop-greens': [() => greensGeo(false), 'sway', false, () => greensGeo(true), 'cover', 320], 'crop-yams': [() => yamsGeo(false), 'sway', false, () => yamsGeo(true), 'cover', 320],
  'crop-beans': [() => beansGeo(false), 'sway', false, () => beansGeo(true), 'cover', 400],
  'crop-banana': [() => bananaGeo(false), 'sway', true, () => bananaGeo(true), 'tree'], 'crop-fruit': [() => fruitGeo(false), 'leaf', true, () => fruitGeo(true), 'tree'],
  'crop-stook': [() => stookGeo(false), 'solid', true, () => stookGeo(true), 'tree'],
  woodpile: [woodpileGeo, 'solid', true, null, 'bush'], trough: [troughGeo, 'solid', true, null, 'bush'], skep: [skepGeo, 'solid', true, null, 'tree'], barrow: [barrowGeo, 'solid', true, null, 'bush'],
  creels: [creelsGeo, 'solid', true, null, 'bush'], scarecrow: [scarecrowGeo, 'solid', true, null, 'tree'],
};
export const LAND_PROPS = PROPS;
for (const [k, [make, m, cast, lod, kind, farD]] of Object.entries(PROPS)) S.addProp(k, make, m, cast, lod, kind, farD);

// ───────────────────────── buildings (merged into the island's props mesh) ─────────────────────────
/** A local frame at (x, y, z) turned by ry: box(lx, ly, lz, sx, sy, sz, colour, rx, ry, rz), quad(a, b, c, d, colour), at(lx, lz) -> [x, z]. +z is the front. */
export function frameAt(b, x, y, z, ry = 0) {
  const M = S.mat(x, y, z, 0, ry, 0), v = new V3(), w = (p) => { v.set(p[0], p[1], p[2]).applyMatrix4(M); return [v.x, v.y, v.z]; };
  return {
    M, b, box: (lx, ly, lz, sx, sy, sz, c, rx = 0, r = 0, rz = 0) => b.add(S.unitBox, M.clone().multiply(S.mat(lx, ly, lz, rx, r, rz, sx, sy, sz)), c, { jitter: 0.06 }),
    add: (geo, m, c, o) => b.add(geo, M.clone().multiply(m), c, o), quad: (p, q, r, s, c) => quad(b, w(p), w(q), w(r), w(s), c), at: (lx, lz) => { const p = w([lx, 0, lz]); return [p[0], p[2]]; },
  };
}
/** Rubble stone walls round a w by d rectangle, y0 to y1, stone by stone in colour; pal: [colour, ...]. */
export function stoneWalls(F, w, d, y0, y1, pal, rng, sides = 'nsew') {
  const face = (ax, az, bx, bz) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.round(L / 0.62)), m = Math.max(2, Math.round((y1 - y0) / 0.42));
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const o = (j % 2) * 0.5, t0 = clamp((i - o) / n, 0, 1), t1 = i === n - 1 ? 1 : clamp((i + 1 - o) / n, 0, 1), ya = y0 + (y1 - y0) * j / m, yb = y0 + (y1 - y0) * (j + 1) / m, c = pal[(rng() * pal.length) | 0].clone().multiplyScalar(0.86 + rng() * 0.2);
      F.quad([ax + (bx - ax) * t0, ya, az + (bz - az) * t0], [ax + (bx - ax) * t1, ya, az + (bz - az) * t1], [ax + (bx - ax) * t1, yb, az + (bz - az) * t1], [ax + (bx - ax) * t0, yb, az + (bz - az) * t0], c);
    }
  };
  const x = w / 2, z = d / 2;
  if (sides.includes('s')) face(-x, z, x, z); if (sides.includes('n')) face(x, -z, -x, -z); if (sides.includes('e')) face(x, z, x, -z); if (sides.includes('w')) face(-x, -z, -x, z);
}
/** A gable roof, ridge along x: two pitched layers of courses, gable ends filled with colour g. */
export function gableRoof(F, w, d, y, rise, col, g, over = 0.3, courses = 4) {
  const hw = w / 2 + over, hz = d / 2 + over, k = rise / (d / 2), yE = y - over * k, yR = y + rise, tc = new THREE.Color();
  for (const s of [-1, 1]) for (let i = 0; i < courses; i++) {
    const t0 = i / courses, t1 = (i + 1) / courses, za = s * hz * (1 - t0), zb = s * hz * (1 - t1), ya = yE + (yR - yE) * t0 + 0.12, yb = yE + (yR - yE) * t1 + 0.08, c = tc.copy(col).multiplyScalar(0.88 + 0.07 * i + 0.05 * F.b.rng()).clone();
    if (s > 0) { F.quad([-hw, ya, za], [hw, ya, za], [hw, yb, zb], [-hw, yb, zb], c); F.quad([-hw, ya - 0.1, za], [hw, ya - 0.1, za], [hw, ya, za], [-hw, ya, za], c); }
    else { F.quad([hw, ya, za], [-hw, ya, za], [-hw, yb, zb], [hw, yb, zb], c); F.quad([hw, ya - 0.1, za], [-hw, ya - 0.1, za], [-hw, ya, za], [hw, ya, za], c); }
  }
  const un = tc.copy(col).multiplyScalar(0.55).clone();   // the underside, seen from below the eaves
  F.quad([hw, yE, hz], [-hw, yE, hz], [-hw, yR, 0], [hw, yR, 0], un); F.quad([-hw, yE, -hz], [hw, yE, -hz], [hw, yR, 0], [-hw, yR, 0], un);
  if (g) for (const s of [-1, 1]) { const x = s * w / 2, a = [x, y, s * d / 2], c = [x, y, -s * d / 2], r = [x, y + rise, 0]; F.quad(a, c, r, r, g); }
  F.box(0, yR + 0.1, 0, w + over * 2 + 0.05, 0.1, 0.24, un);
}
export function plankDoor(F, x, y, z, w, h, c = WM, face = 1) {
  F.box(x, y + h / 2, z, w + 0.22, h + 0.12, 0.1, WD); const n = Math.max(3, Math.round(w / 0.24));
  for (let i = 0; i < n; i++) F.box(x - w / 2 + (i + 0.5) * w / n, y + h / 2 - 0.03, z + 0.05 * face, w / n - 0.02, h - 0.04, 0.06, c.clone().multiplyScalar(0.9 + 0.18 * ((i * 7) % 3) / 2));
  for (const q of [0.22, 0.78]) F.box(x, y + h * q, z + 0.09 * face, w, 0.1, 0.03, WD);
}
const DARK = C('#241d18'), THATCH = C('#b79a5c'), SHINGLE = C('#7a6654');
/** Every building: fn(F, spec, rng, pal) draws it with its floor at y = 0 and its plinth to -1.4; size: [w, d] its footprint (m); solid: false for things you walk under. */
export const BUILD = {
  /** A stone byre with a timber door, a hay loft hatch and slit windows. */
  byre: { size: [7.2, 4.8], draw(F, s, rng, pal) {
    const [w, d] = s.size || BUILD.byre.size; stoneWalls(F, w, d, -1.4, 2.3, pal, rng); gableRoof(F, w, d, 2.3, 1.7, C(s.roof || '#7a6654'), pal[0].clone().multiplyScalar(0.92), 0.28, 5);
    plankDoor(F, -w * 0.18, 0, d / 2 + 0.03, 1.7, 2.0, C(s.door || '#6f7f6a')); for (const x of [w * 0.2, w * 0.38]) F.box(x, 1.45, d / 2 + 0.01, 0.22, 0.6, 0.06, DARK);
    for (const q of [-1, 1]) { F.box(q * (w / 2 + 0.02), 2.75, 0, 0.08, 0.9, 0.85, WD); F.box(q * (w / 2 + 0.05), 2.75, 0, 0.06, 0.8, 0.72, WM); }
    F.box(-w * 0.18, -0.08, d / 2 + 0.6, 2.1, 0.24, 1.1, pal[1]);
  } },
  /** A tarred or silvered plank shed with a lean of tools against it. */
  shed: { size: [3.8, 3.0], draw(F, s, rng, pal) {
    const [w, d] = s.size || BUILD.shed.size, c = C(s.wall || '#9a8468'), t = new THREE.Color(); F.box(0, -0.65, 0, w + 0.12, 1.4, d + 0.12, pal[0]);
    const n = Math.round(w / 0.42), m = Math.round(d / 0.42);
    for (const z of [-1, 1]) for (let i = 0; i < n; i++) F.box(-w / 2 + (i + 0.5) * w / n, 1.05, z * d / 2, w / n - 0.015, 2.1, 0.07, t.copy(c).multiplyScalar(0.84 + rng() * 0.26).clone());
    for (const x of [-1, 1]) for (let i = 0; i < m; i++) F.box(x * w / 2, 1.05, -d / 2 + (i + 0.5) * d / m, 0.07, 2.1, d / m - 0.015, t.copy(c).multiplyScalar(0.84 + rng() * 0.26).clone());
    gableRoof(F, w, d, 2.1, 0.95, C(s.roof || '#6b5a4c'), c.clone().multiplyScalar(0.85), 0.25, 3); plankDoor(F, 0.3, 0.03, d / 2 + 0.05, 1.0, 1.85, C(s.door || '#5f8a8a'));
    F.box(-w * 0.3, 1.35, d / 2 + 0.05, 0.6, 0.5, 0.06, C('#e8e2d2')); F.box(-w * 0.3, 1.35, d / 2 + 0.08, 0.48, 0.38, 0.04, C('#33444c'));
    F.box(-w / 2 - 0.16, 0.75, 0.3, 0.05, 1.7, 0.05, WL, 0, 0, -0.16); F.box(-w / 2 - 0.2, 0.7, 0.7, 0.05, 1.6, 0.05, WM, 0, 0, -0.2); F.box(-w / 2 - 0.35, 0.05, 0.7, 0.08, 0.28, 0.22, C('#6a6c70'), 0, 0, -0.2);
  } },
  /** An open-fronted field shelter on posts, its back to the wind, with hay in it. */
  shelter: { size: [5.0, 2.8], draw(F, s, rng, pal) {
    const [w, d] = s.size || BUILD.shelter.size, r = C(s.roof || '#8a7458'); stoneWalls(F, w, d, -1.4, 1.5, pal, rng, 'nw'); stoneWalls(F, w, d, -1.4, 1.5, pal, rng, 'e');
    for (const [a, b2, q] of [[-w / 2, -w / 2 + 0.35, 1], [w / 2 - 0.35, w / 2, 1]]) F.box((a + b2) / 2, 0.3, d / 2 - 0.1, 0.35, 3.4, 0.35, pal[q]);
    F.box(0, 0.05, -d / 2 + 0.17, w - 0.1, 2.9, 0.3, pal[0].clone().multiplyScalar(0.7)); for (const x of [-1, 1]) F.box(x * (w / 2 - 0.17), 0.05, -0.1, 0.3, 2.9, d - 0.3, pal[0].clone().multiplyScalar(0.72));
    F.box(0, 1.92, d / 2 - 0.1, w, 0.18, 0.2, WD); F.box(0, 1.98, 0, w + 0.5, 0.12, d + 0.7, r, 0.17); F.box(0, 2.06, 0, w + 0.4, 0.05, d + 0.55, r.clone().multiplyScalar(1.15), 0.17);
    F.box(-w * 0.2, 0.35, -d * 0.18, w * 0.42, 0.8, d * 0.45, C('#d2b868'), 0, 0.06); F.box(-0.2, 0, 0, w - 0.4, 0.06, d - 0.3, C('#a88f60'));
  } },
  /** A palm-thatched garden hut on posts with half walls of woven cane. */
  thatch: { size: [3.6, 3.0], solid: false, posts: true, draw(F, s) {
    const [w, d] = s.size || BUILD.thatch.size; for (const x of [-1, 1]) for (const z of [-1, 1]) F.box(x * (w / 2 - 0.1), 0.5, z * (d / 2 - 0.1), 0.14, 3.2, 0.14, WD);
    for (const x of [-1, 1]) F.box(x * (w / 2 - 0.1), 0.45, 0, 0.06, 0.85, d - 0.3, C('#c0a468')); F.box(0, 0.45, -d / 2 + 0.1, w - 0.3, 0.85, 0.06, C('#b89c60'));
    F.box(0, 0.42, -d / 2 + 0.5, w - 0.5, 0.08, 0.5, WL); for (const z of [-1, 1]) F.box(0, 2.05, z * (d / 2 - 0.1), w, 0.12, 0.12, WD); gableRoof(F, w, d, 2.05, 1.35, THATCH, null, 0.5, 4);
  } },
  /** Racks of split fish or herbs under a strip of roof: two trestles and three rails. */
  dryrack: { size: [4.4, 1.4], draw(F, s, rng) {
    const w = 4.4, c = [C('#e2d2b0'), C('#cdb488'), C('#b89a70')]; for (const x of [-1, 0, 1]) for (const z of [-1, 1]) F.box(x * (w / 2 - 0.15), 0.6, z * 0.42, 0.09, 2.6, 0.09, WD, z * -0.2);
    for (const [y, z] of [[1.1, 0.3], [1.1, -0.3], [1.65, 0]]) { F.box(0, y, z, w, 0.06, 0.06, WM); for (let i = 0; i < 11; i++) if (rng() < 0.85) F.box(-w / 2 + 0.35 + i * 0.37, y - 0.2, z, 0.17, 0.36, 0.035, c[(rng() * 3) | 0], 0, 0, (rng() - 0.5) * 0.2); }
  } },
  /** A round stone well with a windlass. */
  well: { size: [2.0, 2.0], draw(F, s, rng, pal) {
    for (let j = 0; j < 3; j++) for (let i = 0; i < 9; i++) { const a = (i + j * 0.5) / 9 * TAU; F.box(Math.sin(a) * 0.8, -0.35 + j * 0.36, Math.cos(a) * 0.8, 0.56, 0.36, 0.3, pal[(rng() * pal.length) | 0].clone().multiplyScalar(0.85 + rng() * 0.2), 0, a); }
    F.add(S.unitCyl, S.mat(0, 0.12, 0, 0, 0, 0, 0.68, 0.02, 0.68), C('#1d3038')); for (const x of [-1, 1]) F.box(x * 0.82, 1.0, 0, 0.12, 1.7, 0.12, WD); F.add(S.unitCyl, S.mat(0.95, 1.55, 0, 0, 0, Math.PI / 2, 0.09, 1.9, 0.09), WM);
    F.box(0, 1.2, 0, 0.03, 0.7, 0.03, C('#cdb88a')); F.add(S.unitCyl, S.mat(0, 0.72, 0, 0, 0, 0, 0.16, 0.26, 0.16), WL); gableRoof(F, 1.7, 1.2, 1.85, 0.5, SHINGLE, null, 0.2, 2);
  } },
  /** An old lime kiln: a squat round tower of stone with a dark draw arch. */
  kiln: { size: [4.2, 4.2], draw(F, s, rng, pal) {
    const n = 14; for (let j = 0; j < 7; j++) for (let i = 0; i < n; i++) { const a = (i + (j % 2) * 0.5) / n * TAU, y0 = -1.4 + j * 0.62, r = 2.1 - 0.05 * j; F.box(Math.sin(a) * (r - 0.2), y0 + 0.31, Math.cos(a) * (r - 0.2), 0.96, 0.64, 0.5, pal[(rng() * pal.length) | 0].clone().multiplyScalar(0.84 + rng() * 0.22 - (j > 5 ? 0.12 : 0)), 0, a); }
    F.box(0, 0.75, 1.95, 1.3, 1.5, 0.35, DARK); F.box(0, 1.62, 2.0, 1.8, 0.35, 0.45, pal[1]); F.add(S.unitCyl, S.mat(0, 2.7, 0, 0, 0, 0, 1.6, 0.06, 1.6), C('#3a342e'));
  } },
  /** A roofless old croft: two gables and broken walls. */
  ruin: { size: [6.4, 4.2], solid: false, draw(F, s, rng, pal) {
    const [w, d] = [6.4, 4.2], t = 0.5; const run = (x0, z0, x1, z1, hf) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 0.62), a = Math.atan2(x1 - x0, z1 - z0); for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, h = hf(u), m = Math.max(1, Math.round((h + 0.7) / 0.5)); for (let j = 0; j < m; j++) F.box(x0 + (x1 - x0) * u + (rng() - 0.5) * 0.05, -0.45 + j * 0.5, z0 + (z1 - z0) * u, t, 0.5, L / n, pal[(rng() * pal.length) | 0].clone().multiplyScalar(0.84 + rng() * 0.2), 0, a); } };
    run(-w / 2, -d / 2, -w / 2, d / 2, (u) => 2 + 1.5 * (1 - Math.abs(u - 0.5) * 2)); run(w / 2, -d / 2, w / 2, d / 2, (u) => 1.4 + 1.2 * (1 - Math.abs(u - 0.4) * 2)); run(-w / 2, -d / 2, w / 2, -d / 2, (u) => 1.7 - 0.9 * Math.sin(u * 3)); run(-w / 2, d / 2, -0.6, d / 2, (u) => 1.6 - u * 0.6); run(0.7, d / 2, w / 2, d / 2, (u) => 0.5 + u);
  }, boxes: [[-3.2, 0, 0.3, 2.3], [3.2, 0, 0.3, 2.3], [0, -2.1, 3.2, 0.3], [-1.9, 2.1, 1.3, 0.3], [1.95, 2.1, 1.25, 0.3]] },
};

// ───────────────────────── plan geometry ─────────────────────────
const _s = [0, 0];
export function inPoly(pts, x, z) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [ax, az] = pts[i], [bx, bz] = pts[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; } return c; }
export function edgeDist(pts, x, z) { let d = Infinity; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; d = Math.min(d, segDist(x, z, a[0], a[1], b[0], b[1], _s)); } return d; }
const boxOfPts = (pts, pad) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return [x0 - pad, x1 + pad, z0 - pad, z1 + pad]; };
const inBox = (B, x, z) => x >= B[0] && x <= B[1] && z >= B[2] && z <= B[3];
/** Is (x, z), with r m round it, on a plot, a building or a yard of the plan (not its paths: those are trails.js's)? */
export function inLand(plan, x, z, r = 0) {
  plan._fb ||= (plan.fields || []).map((f) => boxOfPts(f.pts, 6));
  for (let i = 0; i < plan._fb.length; i++) { const f = plan.fields[i]; if (inBox(plan._fb[i], x, z) && (inPoly(f.pts, x, z) || edgeDist(f.pts, x, z) < r + 0.7)) return true; }
  for (const b of plan.buildings || []) { const [w, d] = b.size || BUILD[b.kind].size, c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0), dx = x - b.x, dz = z - b.z; if (Math.abs(dx * c - dz * s) < w / 2 + r + 1 && Math.abs(dx * s + dz * c) < d / 2 + r + 1.6) return true; }
  for (const y of plan.yards || []) if ((x - y.x) ** 2 + (z - y.z) ** 2 < (y.r * 0.8 + r) ** 2) return true;
  for (const p of plan.props || []) if (p.r && (x - p.x) ** 2 + (z - p.z) ** 2 < (p.r + r + 0.5) ** 2) return true;
  return false;
}
/** The plan's ground colours over the island's own: (x, z, h, ny, out) -> out. Cheap away from the plots (a box test). */
export function landPaint(plan) {
  if (!plan) return (x, z, h, ny, out) => out;
  const F = (plan.fields || []).map((f) => { const g = GROUND[f.ground || CROPS[f.crop]?.ground || 'pasture'], a = f.rows ?? 0; return { f, box: boxOfPts(f.pts, 1), A: C(g[0]), B: C(g[1]), k: f.cover ?? g[2], ca: Math.cos(a), sa: Math.sin(a), strips: f.strips || 0 }; });
  const P = (plan.paths || []).map((p) => ({ p, box: boxOfPts(p.pts, 3), c: C({ sand: '#d9c89a', grit: '#ccc5b2', soil: '#5a4a3c', coral: '#e8dabb' }[p.surface || 'grit'] || '#ccc5b2') }));
  const all = [...F, ...P].map((q) => q.box); for (const y of plan.yards || []) all.push([y.x - y.r, y.x + y.r, y.z - y.r, y.z + y.r]); for (const b of plan.buildings || []) all.push([b.x - 6, b.x + 6, b.z - 6, b.z + 6]);
  if (!all.length) return (x, z, h, ny, out) => out;
  const B = [Math.min(...all.map((q) => q[0])), Math.max(...all.map((q) => q[1])), Math.min(...all.map((q) => q[2])), Math.max(...all.map((q) => q[3]))], tc = new THREE.Color(), WORN = C(plan.worn || '#a08a62');
  return (x, z, h, ny, out) => {
    if (!inBox(B, x, z) || h < 0.4) return out;
    for (const q of F) {
      if (!inBox(q.box, x, z) || !inPoly(q.f.pts, x, z)) continue;
      const e = edgeDist(q.f.pts, x, z), n = 0.5 + 0.5 * N(x * 0.06 + 3, z * 0.06 - 5); let t = n * 0.7;
      if (q.strips) { const u = x * q.ca - z * q.sa; t = ((Math.floor(u / q.strips) & 1) ? 0.85 : 0.1) + 0.15 * n; }
      tc.copy(q.A).lerp(q.B, clamp(t, 0, 1)); out.lerp(tc, q.k * sm(0.2, 1.6, e) * sm(0.6, 0.8, ny)); break;
    }
    let w = 0; for (const y of plan.yards || []) { const d = Math.hypot(x - y.x, z - y.z); if (d < y.r) w = Math.max(w, sm(y.r, y.r * 0.45, d + 1.2 * N(x * 0.4, z * 0.4)) * 0.75); }
    for (const b of plan.buildings || []) { const d = Math.hypot(x - b.x, z - b.z); if (d < 6) w = Math.max(w, sm(6, 3, d) * 0.6); }
    if (w > 0) out.lerp(WORN, w);
    for (const q of P) { if (!inBox(q.box, x, z)) continue; let d = 9; for (let i = 0; i + 1 < q.p.pts.length; i++) { const a = q.p.pts[i], b = q.p.pts[i + 1]; d = Math.min(d, segDist(x, z, a[0], a[1], b[0], b[1], _s)); } if (d < 1.8) out.lerp(q.c, 0.7 * sm(1.8, 0.5, d)); }
    return out;
  };
}

// ───────────────────────── building the land ─────────────────────────
/** Take the island's own scatter (and the colliders of its trees and rocks) off the plots. */
function clearPlots(K, plan, paths) {
  const gone = [], hit = (x, z, r) => inLand(plan, x, z, r) || paths.some((T) => distToTrail(T, x, z) < TRAIL.hw + 0.4 + r);
  for (const [, l] of K.sc.items) {
    let n = 0; for (let i = 0; i < l.length; i += 13) { if (hit(l[i], l[i + 2], 0.25)) { gone.push(l[i], l[i + 2]); continue; } if (n !== i) for (let k = 0; k < 13; k++) l[n + k] = l[i + k]; n += 13; }
    l.length = n;
  }
  if (!gone.length) return;
  const keys = new Set(); for (let i = 0; i < gone.length; i += 2) keys.add(gone[i].toFixed(2) + ',' + gone[i + 1].toFixed(2));
  K.obstacles = K.obstacles.filter((o) => !keys.has(o.x.toFixed(2) + ',' + o.z.toFixed(2)));
}
/** One boundary line from a to b with openings; writes the sections and their colliders. */
function boundary(K, plan, kind, a, b, holes, rng, trails, tumble) {
  const H = K.H, L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1) return;
  const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, ry = Math.atan2(ux, uz), seg = kind === 'rail' ? RAIL.seg : WALL.seg, stone = plan.stone || ['#d8d4c8'];
  const open = (s) => holes.some((h) => s > h[0] && s < h[1]) || trails.some((T) => distToTrail(T, a[0] + ux * s, a[1] + uz * s) < TRAIL.hw + 0.55);
  // the stretches between openings, each filled with whole sections squeezed or stretched to fit
  const runs = []; let s0 = null; for (let s = 0; s <= L + 1e-6; s += 0.25) { const o = open(s); if (!o && s0 === null) s0 = s; if ((o || s + 0.25 > L) && s0 !== null) { const e = o ? s - 0.25 : L; if (e - s0 > 0.7) runs.push([s0, e]); s0 = null; } }
  for (const [r0, r1] of runs) {
    const n = Math.max(1, Math.round((r1 - r0) / seg)), len = (r1 - r0) / n; let from = r0;
    for (let i = 0; i < n; i++) {
      const s = r0 + (i + 0.5) * len, x = a[0] + ux * s, z = a[1] + uz * s, h0 = H(x - ux * len / 2, z - uz * len / 2) ?? 0, h1 = H(x + ux * len / 2, z + uz * len / 2) ?? 0, hm = H(x, z) ?? 0;
      const fell = kind === 'wall' && rng() < tumble, k = len / seg, y = Math.min((h0 + h1) / 2, hm) - (kind === 'rail' ? 0.02 : 0.06);
      const c = kind === 'wall' ? C(stone[(rng() * stone.length) | 0]).multiplyScalar(0.94 + rng() * 0.12) : new THREE.Color().setScalar(0.88 + rng() * 0.22);
      K.sc.add(kind === 'wall' ? (fell ? 'field-wallb' : 'field-wall') : kind === 'hedge' ? 'field-hedge' : 'field-rail', x, y, z, { ry: ry + (kind === 'hedge' && rng() < 0.5 ? Math.PI : 0), sz: k, sx: kind === 'hedge' ? 0.9 + rng() * 0.25 : 1, sy: kind === 'hedge' ? 0.85 + rng() * 0.3 : 0.95 + rng() * 0.12, tilt: (kind === 'hedge' ? 0 : -Math.atan2(h1 - h0, len)), c });
    }
    for (let s = from; s < r1 - 0.01; s += 12) { const e = Math.min(r1, s + 12), m = (s + e) / 2; K.boxes.push({ x: a[0] + ux * m, z: a[1] + uz * m, hw: kind === 'rail' ? 0.12 : WALL.half, hd: (e - s) / 2, rot: ry, land: true }); }
    if (kind === 'rail') K.sc.add('field-rail', a[0] + ux * r1, (H(a[0] + ux * r1, a[1] + uz * r1) ?? 0) - 0.02, a[1] + uz * r1, { ry, sz: 0.04 });   // the last post
  }
}
function* buildField(K, plan, f, trails, rng) {
  const H = K.H, n = f.pts.length, gates = f.gates || [];
  for (let e = 0; e < n; e++) {
    const a = f.pts[e], b = f.pts[(e + 1) % n], kind = Array.isArray(f.edge) ? f.edge[e] : f.edge, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, ry = Math.atan2(ux, uz);
    if (!kind) continue;
    const mine = gates.filter((g) => g.e === e), holes = mine.map((g) => { const w = (g.kind === 'stile' ? 1.1 : g.w || 3) / 2; return [g.t * L - w, g.t * L + w]; });
    boundary(K, plan, kind, a, b, holes, rng, trails, f.tumble ?? 0.04);
    for (const [i, g] of mine.entries()) {
      const s0 = holes[i][0], x = a[0] + ux * s0, z = a[1] + uz * s0;
      if (g.kind === 'stile') { const mx = a[0] + ux * g.t * L, mz = a[1] + uz * g.t * L; K.sc.add('field-stile', mx, H(mx, mz) ?? 0, mz, { ry, c: C((plan.stone || ['#d8d4c8'])[0]) }); }
      else if (g.kind !== 'gap') { const inward = inPoly(f.pts, x + uz * 1.5, z - ux * 1.5) ? 1 : -1, gr = ry + inward * (1.75 + rng() * 0.5); K.sc.add('field-gate', x, (H(x, z) ?? 0) - 0.02, z, { ry: gr }); K.boxes.push({ x: x + Math.sin(gr) * 1.35, z: z + Math.cos(gr) * 1.35, hw: 0.08, hd: 1.35, rot: gr, land: true }); }
    }
    if (K.pace.due()) { yield 'land'; K.pace.resume(); }
  }
  const cr = CROPS[f.crop]; if (!cr) return;
  const B = boxOfPts(f.pts, 0), a = f.rows ?? 0, dx = Math.sin(a), dz = Math.cos(a), cx = (B[0] + B[1]) / 2, cz = (B[2] + B[3]) / 2, R = Math.hypot(B[1] - B[0], B[3] - B[2]) / 2, row = f.row || cr.row, step = f.step || cr.step, jit = cr.jit ?? 0.12, margin = f.margin ?? (cr.r ? 2.2 : 1.6);
  for (let u = -R; u <= R; u += row) for (let v = -R; v <= R; v += step) {
    const uu = u + (rng() - 0.5) * jit, vv = v + (rng() - 0.5) * jit * 1.6, x = cx + dz * uu + dx * vv, z = cz - dx * uu + dz * vv;
    if (!inBox(B, x, z) || !inPoly(f.pts, x, z) || edgeDist(f.pts, x, z) < margin || rng() < (f.thin ?? 0.05)) continue;
    if (trails.some((T) => distToTrail(T, x, z) < TRAIL.hw + 0.7) || gates.some((g) => { const p = f.pts[g.e], q = f.pts[(g.e + 1) % n]; return Math.hypot(p[0] + (q[0] - p[0]) * g.t - x, p[1] + (q[1] - p[1]) * g.t - z) < 3.4; })) continue;
    if ((plan.buildings || []).some((b) => Math.hypot(b.x - x, b.z - z) < 4.5) || (plan.props || []).some((p) => Math.hypot(p.x - x, p.z - z) < 1.3)) continue;
    const s = cr.size[0] + rng() * (cr.size[1] - cr.size[0]), v0 = 0.88 + rng() * 0.24;
    if (K.sc.addOn(H, cr.key, x, z, { ry: cr.r ? rng() * TAU : a + (rng() < 0.5 ? Math.PI : 0) + (rng() - 0.5) * 0.2, s, c: new THREE.Color().setRGB(v0 * (0.95 + rng() * 0.12), v0, v0 * 0.95) }) !== null && cr.r) K.obstacles.push({ x, z, r: cr.r * s });
    if (K.pace.due()) { yield 'land'; K.pace.resume(); }
  }
}
/** Build the island's plan. Returns (x, z, r) -> true on its plots (flora.js keeps its layers off them), or null when the island has no plan. */
export function* landDress(K, trails) {
  const plan = LANDS.get(K.I.id); if (!plan) return null;
  const H = K.H, rng = mulberry((K.I.seed || 1) * 6151 + 19), foot = (trails || []).filter((T) => T.footpath), pal = (plan.stone || ['#d8d4c8', '#c8c2b4', '#e2ded2']).map((c) => C(c)); while (pal.length < 2) pal.push(pal[0]);
  clearPlots(K, plan, foot);
  if (K.pace.due()) { yield 'land'; K.pace.resume(); }
  for (const f of plan.fields || []) yield* buildField(K, plan, f, trails || [], rng);
  for (const s of plan.buildings || []) {
    const D = BUILD[s.kind]; if (!D) continue;
    const [w, d] = s.size || D.size, ry = s.ry || 0, c = Math.cos(ry), sn = Math.sin(ry); let hi = -Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) hi = Math.max(hi, H(s.x + i * w / 2 * c + j * d / 2 * sn, s.z - i * w / 2 * sn + j * d / 2 * c) ?? 0);
    const F = frameAt(K.builder, s.x, hi + (s.dy ?? 0.04), s.z, ry); D.draw(F, s, rng, pal);
    const put = (lx, lz, hw, hd) => { const [x, z] = F.at(lx, lz); K.boxes.push({ x, z, hw, hd, rot: ry, land: true }); };
    if (D.boxes) for (const q of D.boxes) put(...q); else if (D.solid !== false) put(0, 0, w / 2 + 0.06, d / 2 + 0.06); else if (D.posts) for (const x of [-1, 1]) for (const z of [-1, 1]) K.obstacles.push({ x: F.at(x * (w / 2 - 0.1), z * (d / 2 - 0.1))[0], z: F.at(x * (w / 2 - 0.1), z * (d / 2 - 0.1))[1], r: 0.12 });
    if (K.pace.due()) { yield 'land'; K.pace.resume(); }
  }
  for (const p of plan.props || []) { K.sc.addOn(H, p.key, p.x, p.z, { ry: p.ry || 0, s: p.s || 1, sy: p.sy || 1, c: p.c ? C(p.c) : undefined }); if (p.r) K.obstacles.push({ x: p.x, z: p.z, r: p.r }); }
  yield 'land';
  return (x, z, r) => inLand(plan, x, z, r);
}
