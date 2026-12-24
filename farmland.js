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
//                sow: a CROPS key that grows in a field nobody works (it is planted like a crop, but the field stays grazing for landlife.js),
//                ground: a GROUND key (default the crop's), tumble: 0..1 how much of the wall has fallen,
//                even: 0..1 how even the crop stands (default 0: it grows in patches), head: m of grassy headland inside a cropped plot (default 1.3) }],
//     buildings: [{ kind: a BUILD key, x, z, ry, look, ... }]    the front faces (sin ry, cos ry); look: 0 or 1 picks a byre's or a shed's look (else its place does)
//     props: [{ key: any shore.js prop key, x, z, ry, s, sy, c, r }]   r: a collider of r m
//     paths: [{ id, name, pts: [[x, z], ...], surface: trails.js SURF key }]   trodden footpaths (trails.js builds them)
//     yards: [{ x, z, r }]                     worn ground
//     wallVariety: true | false                a second wall model (3 more draw calls; default: when the plan's keys leave room for it)
//     joins: [[x, z, r]]                       places a path may end at that no other list holds (a viewpoint, a street's end); tests only
//   }
// How it is wired: flora.js calls landDress(K, trails) in its finishing hook, after the trails and before its plant layers: the island's
// own scatter is taken off the plots, the plots are built, and the returned test keeps the plant layers off them. The island's ground
// colour (its shape's color) ends with landPaint(LAND), so the near tiles, the far tiles and the chart show the same fields.
// Walls and buildings add colliders (K.boxes); a wall is left open wherever a trail or a path crosses it.
// Everything repeated is a shore.js prop (one instanced set per island, a light look-alike from 170 m); buildings go in the island's merged mesh.
// Wall ends, corners and posts go in the merged mesh too: piers and plumb posts, no draw call of their own.
import * as THREE from 'three';
import * as S from './shore.js';
import { leafBlob, frond, core, cluster } from './foliage.js';
import { TAU, mulberry, clamp, sm, fbm, N, segDist } from './islands/common.js';
import { shadowOnly } from './lod.js';
import { LAND_PATHS, distToTrail, TRAIL, smoothPath, soupSteps, drawNear } from './trails.js';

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
  sown: { key: 'crop-sown', row: 1.45, step: 2.5, ground: 'soil', size: [0.95, 1.05], jit: 0.05 },   // (for a field's `sow`) ridges with seedlings just through
  beans: { key: 'crop-beans', row: 1.8, step: 1.5, ground: 'soil', size: [0.85, 1.1] },
  bananas: { key: 'crop-banana', row: 4, step: 3.6, ground: 'green', size: [0.75, 1.2], r: 0.25, jit: 0.6 },
  orchard: { key: 'crop-fruit', row: 5.5, step: 5.5, ground: 'pasture', size: [0.8, 1.2], r: 0.25, jit: 0.35 },
  hay: { key: 'crop-stook', row: 6.5, step: 6.5, ground: 'stubble', size: [0.8, 1.15], r: 0.55, jit: 0.5 },
  meadow: { key: 'crop-meadow', row: 2.9, step: 2.8, ground: 'fallow', size: [0.75, 1.25], jit: 1.5 },   // (for a field's `sow`) uncut grass gone to seed, with wild flowers
};

// ───────────────────────── models ─────────────────────────
const quad = (b, p, q, r, s, col, sw) => { for (const v of [p, q, r, p, r, s]) { b.pos.push(v[0], v[1], v[2]); b.col.push(col.r, col.g, col.b); b.sway.push(sw ? sw(v) : 0); } };
const tri3 = (b, p, q, r, col, sw) => { for (const v of [p, q, r]) { b.pos.push(v[0], v[1], v[2]); b.col.push(col.r, col.g, col.b); b.sway.push(sw ? sw(v) : 0); } };
const tone = (rng, lo, hi, warm = 0) => { const v = lo + rng() * (hi - lo); return new THREE.Color().setRGB(v * (1 + warm), v, v * (1 - warm)); };
const LICHEN = C('#b9b06a'), MOSS = C('#6f8a4a'), TUFT = [C('#a9d472'), C('#bfe287'), C('#95c468')];
/** A box without its bottom, corners pushed about a little: a stone. m: matrix; k: how far (0..0.3). */
function stone(b, m, c, k = 0.12) {
  const rng = b.rng, P = []; for (let i = 0; i < 8; i++) { const v = new V3((i & 1 ? 0.5 : -0.5), (i & 2 ? 0.5 : -0.5), (i & 4 ? 0.5 : -0.5)); if (k) v.set(v.x * (1 - rng() * k), v.y * (1 - (i & 2 ? rng() * k : 0)), v.z * (1 - rng() * k)); v.applyMatrix4(m); P.push([v.x, v.y, v.z]); }
  const t = c.clone(); quad(b, P[2], P[6], P[7], P[3], t.multiplyScalar(1.04)); quad(b, P[4], P[5], P[7], P[6], c); quad(b, P[1], P[0], P[2], P[3], c); quad(b, P[5], P[1], P[3], P[7], c); quad(b, P[0], P[4], P[6], P[2], c);
}
/** Grass at a wall's foot: single leaning triangles seen from outside (the wall is behind them). x: the face, sd: which way it looks. */
const footGrass = (b, x, sd, L, n) => { const rng = b.rng; for (let i = 0; i < n; i++) { const z = (rng() * 2 - 1) * L, w = 0.05 + rng() * 0.05, h = 0.12 + rng() * 0.18, o = sd * (0.06 + rng() * 0.1), p = [x + o, -0.12, z - w * sd], q = [x + o, -0.12, z + w * sd], r = [x + o * 0.3, h, z + (rng() - 0.5) * 0.16]; tri3(b, q, p, r, TUFT[i % 3]); } };
/**
 * A dry-stone wall section WALL.seg m long along z: uneven courses of stones with dark set-back joints over a core, and a row of leaning
 * cope stones. The core runs 0.1 m past both ends, so where two sections meet at an angle or a change of slope there is stone, not a gap.
 * broken: the middle has fallen; the ends keep their height, and the stones lie at the foot.
 */
function wallGeo(seed, broken) {
  const b = new S.Builder(seed), rng = b.rng, L = WALL.seg / 2, Y = [0, 0.4, 0.73, 1], rows = 3, H = WALL.h * 0.86, foot = -0.5, snap = (q) => Y.reduce((a, y) => (Math.abs(y - q) < Math.abs(a - q) ? y : a), 1);   // (the big stones at the bottom, the small ones on top)
  const top = (z) => (broken ? H * clamp(0.3 + 0.8 * Math.pow(Math.abs(z) / L, 1.4), 0, 1) : H), batter = (y) => WALL.half - 0.06 - 0.1 * clamp(y / WALL.h, 0, 1), dark = tone(rng, 0.46, 0.5), tc = tone(rng, 0.6, 0.66), cuts = broken ? [-L - 0.1, -0.6, 0.55, L + 0.1] : [-L - 0.1, L + 0.1];
  const hs = cuts.slice(1).map((e, i) => (broken ? Math.max(Y[1], snap(top((cuts[i] + e) / 2) / H)) * H : H));
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], e = cuts[i + 1], h = hs[i], g = hs[i + 1], x0 = batter(foot) - 0.03, x1 = batter(h) - 0.03;
    quad(b, [x0, foot, e], [x0, foot, a], [x1, h, a], [x1, h, e], dark); quad(b, [-x0, foot, a], [-x0, foot, e], [-x1, h, e], [-x1, h, a], dark); const xt = x1 + 0.075; quad(b, [-xt, h, a], [-xt, h, e], [xt, h, e], [xt, h, a], tc);
    const xr = x1 + 0.035; if (g > h) quad(b, [-xr, h, e], [-xr, g, e], [xr, g, e], [xr, h, e], tc); else if (g < h) quad(b, [xr, g, e], [xr, h, e], [-xr, h, e], [-xr, g, e], tc);
    // (no end faces: a joint hides them and every free end has a pier, landPier)
    if (broken && i === 0) quad(b, [x0, foot, a], [-x0, foot, a], [-x1, h, a], [x1, h, a], dark); if (broken && i + 2 === cuts.length) quad(b, [-x0, foot, e], [x0, foot, e], [x1, h, e], [-x1, h, e], dark);   // (a fallen wall may stand on its own)
  }
  for (const sd of [-1, 1]) for (let j = 0; j < rows; j++) {
    const y0 = j ? H * Y[j] + 0.008 : foot, y1 = H * Y[j + 1] + (j === rows - 1 ? 0.012 : -0.008); let z = -L;
    while (z < L - 1e-3) {
      const w = (0.6 - 0.12 * j) * (0.75 + rng() * 0.75), z1 = L - z - w < 0.32 ? L : z + w, m = (z + z1) / 2, o = 0.01 + rng() * (j === rows - 1 ? 0.03 : 0.05), dy = j === rows - 1 ? 0 : (rng() - 0.5) * 0.03, c = tone(rng, 0.7, 1.02, 0.03); if (rng() < 0.12) c.lerp(LICHEN, 0.3); if (j === 0) c.multiplyScalar(0.9).lerp(MOSS, rng() * 0.22);
      if (!broken || cuts.every((q, i) => i + 1 >= cuts.length || cuts[i + 1] <= z || q >= z1 || y1 < hs[i] + 0.05)) { const x0 = sd * (batter(y0) + o), x1 = sd * (batter(y1) + o * 0.7), g = 0.011, A = [x0, y0, z + g], B = [x0, y0, z1 - g], D = [x1, y1 + dy, z + g], E = [x1, y1 + dy, z1 - g]; if (sd > 0) quad(b, B, A, D, E, c); else quad(b, A, B, E, D, c); }
      z = z1;
    }
  }
  if (broken) for (let i = 0; i < 3; i++) { const sd = i % 2 ? 1 : -1; stone(b, S.mat(sd * (0.42 + rng() * 0.3), 0.06, (i - 1) * 0.4 + (rng() - 0.5) * 0.3, (rng() - 0.5) * 0.4, rng() * 3, (rng() - 0.5) * 0.4, 0.3 + rng() * 0.16, 0.22, 0.24 + rng() * 0.12), tone(rng, 0.74, 1.0, 0.03)); }
  // the cope: broad flat stones laid along the wall end to end, a thumb past each face, their tops in one line (set on edge they looked like a row of toppling dominoes)
  for (const [z0, end] of broken ? [[-L, cuts[1] + 0.05], [cuts[2] - 0.05, L]] : [[-L, L]]) for (let z = z0; z < end - 1e-3;) {
    const w = 0.42 + rng() * 0.4, z1 = end - z - w < 0.36 ? end : z + w, m = (z + z1) / 2, t = 0.13 + rng() * 0.05;
    stone(b, S.mat((rng() - 0.5) * 0.05, H + 0.005 + t / 2, m, 0, (rng() - 0.5) * 0.05, (rng() - 0.5) * 0.03, 0.52 + rng() * 0.07, t, z1 - z - 0.012), tone(rng, 0.84, 1.06, 0.03), 0.09);
    z = z1;
  }
  for (const sd of [-1, 1]) footGrass(b, sd * (WALL.half - 0.02), sd, L, 4);
  return b.geometry();
}
const wallFar = (broken) => { const b = new S.Builder(3), L = WALL.seg / 2 + 0.06, h = broken ? 0.62 : 1.0, x = 0.29, lo = new THREE.Color().setRGB(0.76, 0.75, 0.71), hi = new THREE.Color().setRGB(0.92, 0.91, 0.88); quad(b, [x, -0.4, L], [x, -0.4, -L], [x * 0.7, h, -L], [x * 0.7, h, L], lo); quad(b, [-x, -0.4, -L], [-x, -0.4, L], [-x * 0.7, h, L], [-x * 0.7, h, -L], lo); quad(b, [-x * 0.7, h, -L], [-x * 0.7, h, L], [x * 0.7, h, L], [x * 0.7, h, -L], hi); quad(b, [-x, -0.4, L], [x, -0.4, L], [x * 0.7, h, L], [-x * 0.7, h, L], lo); quad(b, [x, -0.4, -L], [-x, -0.4, -L], [-x * 0.7, h, -L], [x * 0.7, h, -L], lo); return b.geometry(); };
const WD2 = C('#5f4b38'), WD = C('#6d5640'), WM = C('#8d7356'), WL = C('#a98f6e');
/** Three rails, RAIL.seg m along z. The posts are not in it: they stand plumb whatever the slope (landPost, in the island's merged mesh). */
function railGeo(lod) {
  const b = new S.Builder(41), rng = b.rng, L = RAIL.seg;
  if (lod) { S.box(b, 0, 0.69, 0, 0.06, 0.42, L, WM); return b.geometry(); }
  for (const [i, y] of [0.38, 0.68, 0.98].entries()) S.box(b, (i % 2 ? 0.05 : -0.05), y + (rng() - 0.5) * 0.05, 0, 0.055, 0.11, L * 1.05, i === 1 ? WL : WM, 0, (rng() - 0.5) * 0.045);
  return b.geometry();
}
/** A length of clipped hedge: one closed body whose ends are the same from piece to piece, so a row of them is one hedge, under a coat of leaf
 *  sprays that lap over the joints. (It was two dark lumps to a piece, each with a few cards: a row of gems.) lod: the same body, fewer and larger sprays. */
function hedgeGeo(lod) {
  const b = new S.Builder(43), rng = b.rng, hi = C('#acd765'), g = C('#56913f'), prof = [[0.42, -0.2], [0.5, 0.42], [0.37, 0.98], [0, 1.14], [-0.37, 0.98], [-0.5, 0.42], [-0.42, -0.2]], tc = new THREE.Color(), k01 = (y) => clamp((y + 0.1) / 1.4, 0, 1);
  const pos = [], put = (...v) => { for (const q of v) pos.push(...q); }, at = (k, z) => [...prof[k], z];
  for (let k = 0; k < 6; k++) put(at(k, -1), at(k + 1, -1), at(k + 1, 1), at(k, -1), at(k + 1, 1), at(k, 1));
  for (const s of [-1, 1]) for (let k = 1; k < 5; k++) (s < 0 ? put(at(k + 1, -1), at(k, -1), [0, 0.45, -1.16]) : put(at(k, 1), at(k + 1, 1), [0, 0.45, 1.16]));
  const body = new THREE.BufferGeometry(); body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const sway = (v) => Math.max(0, v.y) * 0.012;
  core(b, body, null, (v) => tc.copy(g).multiplyScalar(0.58 + 0.3 * k01(v.y)), { jitter: 0.12, sway });
  // the sprays: two rows up each face and one along the top, evenly spread, so leaves cover the body from end to end
  const N1 = lod ? 2 : 5, rows = lod ? [0.42, 1.57, 2.72] : [0.02, 0.72, 1.57, 2.42, 3.12], n = N1 * rows.length + (lod ? 0 : 4);
  cluster(b, { c: new V3(0, 0.46, 0), rx: 0.54, ry: 0.68, rz: 1, n, size: lod ? [1.15, 1.35] : [0.56, 0.78], cells: ['bushy', 'twig', 'bushy'], tilt: 0.75, sway, at: (i) => { if (i >= N1 * rows.length) return [i & 1 ? 0.35 : -0.35, i & 2 ? 0.3 : -0.25, i % 4 === 0 || i % 4 === 3 ? 1.06 : -1.06, i % 4 === 0 || i % 4 === 3 ? 6 : -6]; const r = i % rows.length, a = rows[r] + (rng() - 0.5) * 0.3, k = Math.floor(i / rows.length); return [Math.cos(a), Math.sin(a), ((k + 0.5 + (r & 1 ? 0.5 : 0) + (rng() - 0.5) * 0.5) / N1) * 2 - 1 - (r & 1 ? 0.25 / N1 * 2 : 0)]; },
    col: (p, t) => tc.copy(g).lerp(hi, clamp(k01(p.y) * 0.62 + t * 0.3 - 0.1, 0, 1)) });
  return b.geometry(true);
}
/** A five-bar gate leaf 2.7 m long along +z from its hinge at the origin (its posts, plumb, are landPost's). */
function gateGeo() {
  const b = new S.Builder(44), W = 2.6;
  for (const y of [0.26, 0.45, 0.66, 0.89, 1.13]) S.box(b, 0, y, W / 2 + 0.08, 0.045, 0.085, W, y > 1 ? WL : WM);
  for (const z of [0.14, W]) S.box(b, 0, 0.69, z, 0.07, 1.08, 0.1, WM);
  S.box(b, 0.035, 0.7, W / 2 + 0.05, 0.035, 0.08, W * 1.02, WL, 0, -0.33);
  for (const y of [0.45, 1.13]) S.box(b, -0.02, y, 0.16, 0.08, 0.06, 0.34, C('#4a4c50'));   // the strap hinges
  return b.geometry();
}
/** Stone steps over a wall: a through-stone each side and a hand post. Stands across the wall's line (z along the wall). */
function stileGeo() {
  const b = new S.Builder(45), rng = b.rng;
  for (const s of [-1, 1]) { stone(b, S.mat(s * 0.66, 0.1, 0, 0, 0, 0, 0.46, 0.54, 0.86), tone(rng, 0.84, 0.95, 0.03), 0.08); stone(b, S.mat(s * 0.3, 0.32, 0, 0, 0, 0, 0.4, 0.74, 0.84), tone(rng, 0.88, 1, 0.03), 0.06); footGrass(b, s * 0.88, s, 0.4, 3); }
  S.box(b, 0.05, 0.75, 0.5, 0.11, 1.6, 0.11, WD); return b.geometry();
}
const V = (x, y, z) => new V3(x, y, z);
/** A stalk: a three-sided open tube of 6 triangles from (x, y0, z), h m tall, leaning (lx, lz) m at the top. */
function stalk(b, x, y0, z, h, r, c, sw = 0.03, lx = 0, lz = 0, r1 = r * 0.7) {
  const a0 = b.rng() * TAU, p = (i, y, q) => { const a = a0 + i / 3 * TAU; return [x + Math.sin(a) * q + (y > y0 ? lx : 0), y, z + Math.cos(a) * q + (y > y0 ? lz : 0)]; }, f = (v) => Math.max(0, v[1]) * sw, t = c.clone();
  for (let i = 0; i < 3; i++) quad(b, p(i, y0, r), p(i + 1, y0, r), p(i + 1, y0 + h, r1), p(i, y0 + h, r1), t.copy(c).multiplyScalar(0.86 + 0.14 * i), f);
}
/** Long arching leaves from a point: n blades of length L rising to h then falling; two faces come from the sway material (double sided). */
function blades(b, x, y, z, n, L, w, rise, c0, c1, o = {}) {
  const rng = b.rng, tc = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + rng() * (o.wob ?? 0.9) + (o.a0 || 0), l = L * (0.75 + rng() * 0.4), sx = Math.sin(a), cz = Math.cos(a), c = [], sd = [], hw = [], k = o.seg || 3, tl = o.roll ? (rng() - 0.5) * o.roll : 0;
    for (let j = 0; j <= k; j++) { const s = j / k; c.push(V(x + sx * l * s * 0.85, y + rise * l * (1.7 * s - 1.55 * s * s), z + cz * l * s * 0.85)); sd.push(V(cz, tl, -sx)); hw.push(w * Math.sin(0.35 + s * 2.6)); }
    b.add(o.rib ? S.ribbonGeo(c, sd, hw, -0.35) : S.bladeGeo(c, sd, hw), null, (v) => S.lerpC(c0, c1, clamp((v.y - y) / (L * 0.6) + 0.3, 0, 1), tc), { jitter: 0.14, sway: (v) => Math.max(0, v.y) * (o.sw ?? 0.03) });
  }
}
/**
 * Broad leaves from a point, cut out of the leaf atlas (cell: a CELLS key drawn base to tip): n of length L, half width w, rising to about `up` of
 * their length and falling to `end` of it. col0 at the foot, col1 at the tip, each leaf its own shade. o: { seg, a0, wob, sw, d0: how far out they start, roll }.
 */
function broad(b, x, y, z, n, L, w, up, end, cell, col0, col1, o = {}) {
  const rng = b.rng, tc = new THREE.Color(), k = o.seg || 3;
  for (let i = 0; i < n; i++) {
    const a = (o.a0 || 0) + i / n * TAU + (rng() - 0.5) * (o.wob ?? 0.5), l = L * (0.8 + rng() * 0.35), dx = Math.sin(a), dz = Math.cos(a), u = up * (0.8 + rng() * 0.4), q = 4 * u - end, r = end - q, sh = 0.86 + rng() * 0.26, tl = (rng() - 0.5) * (o.roll ?? 0.5), cen = [], hw = [], d0 = o.d0 || 0;
    for (let j = 0; j <= k; j++) { const t = j / k; cen.push(V(x + dx * (d0 + l * t * 0.88), y + l * (q * t + r * t * t), z + dz * (d0 + l * t * 0.88))); hw.push(w * (j ? 1 : 0.8)); }
    frond(b, { cen, side: [V(dz, tl, -dx)], hw, cell, col: (v, t) => S.lerpC(col0, col1, t * 0.9, tc).multiplyScalar(sh), sway: (v) => Math.max(0, v.y) * (o.sw ?? 0.02) });
  }
}
/** A vine's leaves on a round body: n small sprays (two triangles each, the drawn leaves of a leaf cell) at at(i) -> [centre, outward normal], size s. */
function leaves(b, n, at, s, c0, c1, cell, sw = 0.012) {
  const rng = b.rng, U = new V3(), W = new V3(), tc = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const [p, nm] = at(i); U.crossVectors(Math.abs(nm.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0), nm).normalize(); W.crossVectors(nm, U); const a = rng() * TAU, l = s * (0.8 + rng() * 0.5), d = U.clone().multiplyScalar(Math.sin(a)).addScaledVector(W, Math.cos(a)), e = U.clone().multiplyScalar(Math.cos(a)).addScaledVector(W, -Math.sin(a)), c = S.lerpC(c0, c1, rng(), tc).clone(), hi = c.clone().multiplyScalar(1.12);
    frond(b, { cen: [p.clone().addScaledVector(d, -l * 0.6), p.clone().addScaledVector(d, l * 0.6).addScaledVector(nm, l * 0.25)], side: [e], hw: [l * 0.6, l * 0.6], cell, swap: cell === 'notch', col: (v, t) => (t > 0.5 ? hi : c), sway: (v) => Math.max(0, v.y) * sw });
  }
}
/** A plant seen from far off: two crossed kites, wide at share k of the height. */
const kite = (b, x, z, h, w, c0, c1, k = 0.62, y0 = -0.1, a = 0) => { for (const q of [a, a + Math.PI / 2]) { const sx = Math.sin(q) * w, sz = Math.cos(q) * w, f = (v) => Math.max(0, v[1]) * 0.03; tri3(b, [x, y0, z], [x + sx, h * k, z + sz], [x - sx, h * k, z - sz], c0, f); tri3(b, [x - sx, h * k, z - sz], [x + sx, h * k, z + sz], [x, h, z], c1, f); } };
/** A patch of old meadow some two metres across: thin blades, stems gone to seed that nod down wind, ox-eye daisies, knapweed and a spike or two of
 *  red sorrel. Far off: a few wide blades and three specks of flower. */
function meadowGeo(lod) {
  const b = new S.Builder(67), rng = b.rng, g0 = C('#7f8c48'), g1 = C('#c2bd70'), seed = C('#d8c48a'), white = C('#f6f1e2'), eye = C('#e8b23a'), knap = C('#a765ad'), sorrel = C('#b0573c'), stem = C('#8b9a52'), sw = (v) => Math.max(0, v[1]) * 0.09;
  const spot = (k, n) => { const a = k * 2.4 + rng() * 0.7, d = 1.15 * Math.sqrt((k + 0.5) / n); return [Math.sin(a) * d, Math.cos(a) * d]; };
  const blade = (x, z, h, w, lean, c0, c1) => { const t = rng() * TAU, sx = Math.sin(t) * w, sz = Math.cos(t) * w, a = 0.6 + (rng() - 0.5) * 1.6, lx = Math.sin(a) * lean * h, lz = Math.cos(a) * lean * h, m = [x + lx * 0.35, h * 0.6, z + lz * 0.35], top = [x + lx, h, z + lz], P = [x - sx, -0.12, z - sz], Q = [x + sx, -0.12, z + sz], f = (p, q, r2, cp, cq, cr) => { for (const [v, c] of [[p, cp], [q, cq], [r2, cr]]) { b.pos.push(v[0], v[1], v[2]); b.col.push(c.r, c.g, c.b); b.sway.push(sw(v)); } };
    const M = [m[0] + sx * 0.8, m[1], m[2] + sz * 0.8], N = [m[0] - sx * 0.8, m[1], m[2] - sz * 0.8], mid = c0.clone().lerp(c1, 0.55); f(P, Q, M, c0, c0, mid); f(P, M, N, c0, mid, mid); f(N, M, top, mid, mid, c1); return top; };
  if (lod) { for (let i = 0; i < 9; i++) { const [x, z] = spot(i, 9); blade(x, z, 0.5 + rng() * 0.3, 0.075, 0.3, g0, i % 3 ? g1 : seed); } for (let i = 0; i < 3; i++) { const [x, z] = spot(i * 2 + 1, 9), y = 0.55; tri3(b, [x - 0.08, y, z - 0.05], [x + 0.08, y, z - 0.05], [x, y + 0.05, z + 0.1], i ? white : knap, sw); } return b.geometry(true); }
  for (let i = 0; i < 7; i++) { const [x, z] = spot(i, 7); blade(x, z, 0.3 + rng() * 0.28, 0.014, 0.45, g0, g1); }
  for (let i = 0; i < 7; i++) { const [x, z] = spot(i + 0.4, 7), h = 0.55 + rng() * 0.32, [tx, ty, tz] = blade(x, z, h, 0.009, 0.25, stem, seed), a = rng() * TAU, w = 0.017, sx = Math.sin(a) * w, sz = Math.cos(a) * w, c = i % 4 === 1 ? sorrel : seed; tri3(b, [tx - sx, ty + 0.02, tz - sz], [tx - 0.02, ty - 0.13, tz], [tx + sx, ty + 0.02, tz + sz], c, sw); tri3(b, [tx - sx, ty + 0.02, tz - sz], [tx + sx, ty + 0.02, tz + sz], [tx + 0.05, ty + 0.1, tz + 0.04], c.clone().multiplyScalar(1.1), sw); }
  for (let i = 0; i < 6; i++) {
    const [x, z] = spot(i * 1.5 + 0.8, 9), h = 0.34 + rng() * 0.22, k = i % 3 === 2, r1 = k ? 0.045 : 0.062, a0 = rng() * TAU, tilt = 0.25 + rng() * 0.3, ta = rng() * TAU, hub = [x, h, z], at = (a, r2, up) => { const u = Math.sin(a) * r2, v = Math.cos(a) * r2; return [x + u, h + up + (u * Math.sin(ta) + v * Math.cos(ta)) * tilt, z + v]; };
    tri3(b, [x - 0.008, -0.1, z], [x + 0.008, -0.1, z], hub, stem, sw);
    for (let j = 0; j < 5; j++) { const a = a0 + j * TAU / 5; tri3(b, hub, at(a - 0.54, r1, k ? 0.035 : 0.012), at(a + 0.54, r1, k ? 0.03 : 0.006), (k ? knap : white).clone().multiplyScalar(0.88 + rng() * 0.16), sw); }
    tri3(b, at(0, 0.02, 0.016), at(2.1, 0.02, 0.016), at(4.2, 0.02, 0.016), k ? knap.clone().multiplyScalar(0.6) : eye, sw);
  }
  return b.geometry(true);
}
function maizeGeo(lod) {
  const b = new S.Builder(51), rng = b.rng, st = C('#7d9a48'), c0 = C('#4f8a38'), c1 = C('#9cc25a'), silk = C('#dcc878'), cob = C('#c9cf7a');
  for (const [i, [x, z]] of [[0.1, -0.5], [-0.12, 0], [0.08, 0.5]].entries()) {
    const h = 1.55 + rng() * 0.4;
    if (lod) { kite(b, x, z, h, 0.34, C('#5f9440'), C('#93b656'), 0.6, -0.1, i); tri3(b, [x - 0.07, h - 0.1, z], [x + 0.07, h - 0.1, z], [x, h + 0.22, z], silk); continue; }
    stalk(b, x, -0.35, z, h + 0.35, 0.033, st, 0.03, 0, 0, 0.012);
    const a = rng() * TAU; for (let k = 0; k < 7; k++) blades(b, x, h * (0.16 + k * 0.115), z, 1, 0.82 - Math.abs(k - 3) * 0.07, 0.06, 0.62 + k * 0.05, c0, c1, { a0: a + k * Math.PI, wob: 0.8, seg: k % 2 ? 3 : 2, roll: 0.5 });   // two ranks of leaves, turn about, as maize carries them
    for (let k = 0; k < 4; k++) { const q = a + k * 1.6, d = k ? 0.13 : 0.02, sx = Math.sin(q), cz = Math.cos(q); tri3(b, [x + cz * 0.03, h - 0.05, z - sx * 0.03], [x - cz * 0.03, h - 0.05, z + sx * 0.03], [x + sx * d, h + 0.32 - (k ? 0.08 : 0), z + cz * d], silk, () => 0.07); }
    b.add(new THREE.ConeGeometry(0.05, 0.3, 3, 1, true), S.mat(x + 0.07 * Math.sin(a + 1), h * 0.52, z + 0.07 * Math.cos(a + 1), Math.cos(a + 1) * 0.35, 0, -Math.sin(a + 1) * 0.35), cob, { sway: (v) => v.y * 0.03 });
  }
  return b.geometry(true);
}
function caneGeo(lod) {
  const b = new S.Builder(52), rng = b.rng, c0 = C('#6d8f3c'), c1 = C('#c2d47a'), st = [C('#a39a55'), C('#8fa04e'), C('#b3a562')];
  if (lod) { for (let i = 0; i < 3; i++) kite(b, (rng() - 0.5) * 0.3, i * 0.46 - 0.46, 2.35 + rng() * 0.3, 0.55, C('#a3aa5c'), C('#c6d47e'), 0.7, -0.1, i * 0.7); return b.geometry(true); }
  for (let i = 0; i < 8; i++) {
    const x = (rng() - 0.5) * 0.62, z = (i / 7 - 0.5) * 1.35, h = 1.5 + rng() * 0.75, lx = (rng() - 0.5) * 0.3, lz = (rng() - 0.5) * 0.3;
    stalk(b, x, -0.35, z, h + 0.35, 0.034, st[i % 3], 0.03, lx, lz, 0.028);
    blades(b, x + lx, h * 0.96, z + lz, 3, 1.05, 0.05, 1.05, c0, c1, { a0: i, seg: 2, sw: 0.035, roll: 0.6 }); blades(b, x + lx * 0.55, h * 0.55, z + lz * 0.55, 2, 0.95, 0.045, 0.75, C('#8a9a4c'), c0, { a0: i * 2.1, seg: 2, sw: 0.03, roll: 0.6 });
  }
  return b.geometry(true);
}
/** A length of ridged earth, two metres and a bit along z: a lit side and a shaded one, sunk at both feet. */
function ridge(b, L, w, h, c) { const d = c.clone().multiplyScalar(0.84), p = (x, y, z) => [x, y, z]; for (const s of [-1, 1]) { const a = p(s * w, -0.1, -L), e = p(s * w, -0.1, L), t = p(0, h, L), u = p(0, h * 0.86, -L); s > 0 ? quad(b, e, a, u, t, c) : quad(b, a, e, t, u, d); } }
const EARTH = C('#7e6b48');
/** A drill of seedlings just through on its ridge: what grows in a plot that has been dug and sown. */
function sownGeo(lod) {
  const b = new S.Builder(71), rng = b.rng, g = [C('#7fbf58'), C('#a2d26a'), C('#6cab4e')]; ridge(b, 1.32, 0.52, 0.18, EARTH);
  if (!lod) for (let i = 0; i < 7; i++) { const z = -1.14 + i * 0.38 + (rng() - 0.5) * 0.12, a = rng() * TAU, s = 0.13 + rng() * 0.09, sx = Math.sin(a) * s, sz = Math.cos(a) * s; for (const k of [-1, 1]) tri3(b, [-sz * 0.35 * k, 0.12, z + sx * 0.35 * k], [sz * 0.35 * k, 0.12, z - sx * 0.35 * k], [sx * k, 0.14 + s * 1.1, z + sz * k], g[(i + (k > 0)) % 3], (v) => Math.max(0, v[1] - 0.12) * 0.05); }
  return b.geometry(true);
}
function greensGeo(lod) {   // three plants to a length: a cabbage with its outer leaves laid open, chard with upright leaves, a looser head
  const b = new S.Builder(53), rng = b.rng, g = [C('#3f8f4e'), C('#4d8f3c'), C('#4c9c62')], hi = [C('#a5d68e'), C('#b9d872'), C('#b4e0a0')];
  ridge(b, 0.98, 0.5, 0.12, EARTH);
  for (const [i, z] of [-0.58, -0.02, 0.57].entries()) {
    const x = (rng() - 0.5) * 0.12, a0 = i * 1.3 + 0.4;
    if (lod) { broad(b, x, 0, z, 4, 0.36, 0.17, 0.34, 0.28, 'paddle', g[i], hi[i], { a0, seg: 1, wob: 0.2, sw: 0.01 }); continue; }
    if (i === 1) { broad(b, x, -0.02, z, 4, 0.4, 0.09, 0.62, 0.95, 'paddle', C('#7a3f4a'), hi[1], { a0, seg: 2, sw: 0.03 }); broad(b, x, -0.02, z, 4, 0.36, 0.1, 0.42, 0.36, 'paddle', g[1], hi[1], { a0: a0 + 0.7, seg: 2, sw: 0.02 }); continue; }
    broad(b, x, 0, z, 5, 0.37, 0.17, 0.3, 0.12, 'paddle', g[i], hi[i].clone().lerp(g[i], 0.25), { a0, seg: 2, wob: 0.3, sw: 0.01, roll: 0.7 }); broad(b, x, 0.02, z, 4, 0.25, 0.13, 0.62, 0.84, 'paddle', g[i], hi[i], { a0: a0 + 0.6, seg: 2, wob: 0.3, sw: 0.01, roll: 0.3 });
  }
  return b.geometry(true);
}
function yamsGeo(lod) {   // hilled earth with vines over it
  const b = new S.Builder(54), rng = b.rng, n = lod ? 5 : 8, e = [C('#6f5238'), C('#7d5e42')], R = [0.5, 0.34, 0], Y = [-0.22, 0.2, 0.3], p = (k, q) => { const a = k / n * TAU; return [Math.sin(a) * R[q] * (1 + 0.08 * Math.sin(k * 2.3)), Y[q], Math.cos(a) * R[q] * 1.6]; };
  for (let k = 0; k < n; k++) { quad(b, p(k, 0), p(k + 1, 0), p(k + 1, 1), p(k, 1), e[k & 1]); tri3(b, p(k, 1), p(k + 1, 1), p(0, 2), e[1]); }
  const dome = () => { const a = rng() * TAU, r = Math.sqrt(rng()) * 1.12, x = Math.sin(a) * r * 0.5, z = Math.cos(a) * r * 0.8, y = Math.max(0.02, 0.32 * (1 - r * r * 0.85)); return [V(x, y, z), V(x * 1.4, 0.8, z * 0.6).normalize()]; };
  leaves(b, lod ? 5 : 30, dome, lod ? 0.62 : 0.3, C('#4a8a44'), C('#9cc868'), 'glossy', 0.01);
  if (!lod) blades(b, 0, 0.24, 0, 5, 0.5, 0.05, 0.5, C('#4b8842'), C('#8fbe60'), { seg: 1, sw: 0.01 });
  return b.geometry(true);
}
function beansGeo(lod) {   // three poles tied at the top, vines climbing them
  const b = new S.Builder(55), rng = b.rng, c0 = C('#3f8a3c'), c1 = C('#a6cf70');
  const cone = (y) => 0.4 * (1 - y / 2.15) + 0.05;
  if (lod) { const n = 4; for (let i = 0; i < n; i++) { const p = (k, y) => { const a = k / n * TAU, r = cone(y) + 0.1; return [Math.sin(a) * r, y, Math.cos(a) * r]; }; tri3(b, p(i, 0.05), p(i + 1, 0.05), [0, 1.95, 0], i & 1 ? C('#66a24e') : C('#7fb35e'), (v) => v[1] * 0.012); } leaves(b, 5, (i) => { const y = 0.25 + i * 0.3, a = i * 2.4, r = cone(y) + 0.1; return [V(Math.sin(a) * r, y, Math.cos(a) * r), V(Math.sin(a), 0.3, Math.cos(a)).normalize()]; }, 0.5, c0, c1, 'notch'); stalk(b, 0, 1.7, 0, 0.45, 0.04, WM, 0); return b.geometry(true); }
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU, sx = Math.sin(a), cz = Math.cos(a); stalk(b, sx * 0.46, -0.3, cz * 0.46, 2.55, 0.024, i ? WM : WL, 0, -sx * 0.5, -cz * 0.5, 0.02); }
  leaves(b, 42, (i) => { const y = 0.1 + Math.pow(i / 42, 0.9) * 1.75, a = i * 2.05 + rng() * 0.5, r = cone(y) * (0.85 + rng() * 0.35) + 0.04; return [V(Math.sin(a) * r, y, Math.cos(a) * r), V(Math.sin(a), 0.25 + rng() * 0.4, Math.cos(a)).normalize()]; }, 0.29, c0, c1, 'notch');
  for (let k = 0; k < 7; k++) { const y = 0.5 + rng() * 1.1, a = rng() * TAU, r = cone(y) + 0.13, x = Math.sin(a) * r, z = Math.cos(a) * r; tri3(b, [x - 0.03, y, z], [x + 0.03, y, z], [x, y - (k & 1 ? 0.2 : 0.1), z], k & 1 ? C('#8fb84e') : C('#e0604c'), () => 0.01); }   // pods and scarlet flowers
  return b.geometry(true);
}
function bananaGeo(lod) {
  const b = new S.Builder(56), tr = C('#9aa05a'), t2 = C('#7c7440'), tc = new THREE.Color();
  for (const [i, [x, z, h]] of (lod ? [[0, 0, 2.3]] : [[0, 0, 2.4], [0.6, 0.4, 1.35]]).entries()) {
    b.add(S.tubeGeo([V(x, -0.35, z), V(x + 0.05, h * 0.55, z), V(x + 0.02, h, z)], [0.18, 0.13, 0.08], lod ? 4 : i ? 5 : 6, false), null, (v) => S.lerpC(t2, tr, v.y / h * 1.3, tc), { jitter: 0.12 });
    const c0 = C('#4a9640'), c1 = C('#a6d66a'), L = h * 0.88;   // the old leaves hang, the young ones arch, the newest stands up half unrolled; each is one long blade torn along its veins
    if (lod) { broad(b, x, h - 0.12, z, 5, L, 0.34, 0.27, 0.0, 'paddle', c0, c1, { seg: 2, sw: 0.02 }); continue; }
    broad(b, x, h - 0.16, z, i ? 3 : 4, L * 0.95, 0.26 + 0.05 * (1 - i), 0.12, -0.42, 'paddle', c0.clone().lerp(C('#b9a94c'), 0.12), c1.clone().lerp(C('#b9a94c'), 0.3), { seg: 4, a0: 0.5, sw: 0.02, roll: 0.9 });
    broad(b, x, h - 0.08, z, i ? 3 : 4, L, 0.28 + 0.05 * (1 - i), 0.32, 0.12, 'paddle', c0, c1, { seg: 4, a0: 1.2, sw: 0.02, roll: 0.6 });
    broad(b, x, h - 0.05, z, 1, L * 0.7, 0.12, 0.6, 0.98, 'paddle', c1, c1, { seg: 2, sw: 0.02 });
  }
  if (!lod) {   // the bunch hangs clear of the leaves on its bent stem, the bud under it
    stalk(b, 0.12, 1.45, 0.06, 0.85, 0.03, C('#8a9a50'), 0, 0.02, 0, 0.03);
    for (let k = 0; k < 3; k++) b.add(new THREE.ConeGeometry(0.17 - k * 0.025, 0.2, 5, 1, true), S.mat(0.24, 1.98 - k * 0.15, 0.08, Math.PI, k, 0), k & 1 ? C('#c9cc58') : C('#a9ba46'));
    b.add(new THREE.ConeGeometry(0.08, 0.24, 4, 1, true), S.mat(0.24, 1.42, 0.08, Math.PI, 0, 0), C('#7a3a52'));
  }
  return b.geometry(true);
}
const OCTA = new THREE.OctahedronGeometry(1, 0);
function fruitGeo(lod) {   // a small round orchard tree (lime, soursop): a short trunk and a clipped crown with fruit
  const b = new S.Builder(57), rng = b.rng, hi = C('#b9d982'), g = [C('#3f7f42'), C('#4d8f4a')];
  b.add(S.tubeGeo([V(0, -0.3, 0), V(0.08, 0.8, 0.03), V(0, 1.5, 0)], [0.16, 0.11, 0.07], lod ? 4 : 5, false), null, C('#7a6a54'), { jitter: 0.12 });
  for (const [i, [x, y, z, r]] of [[0, 2.15, 0, 1.15], [0.55, 1.85, 0.4, 0.75], [-0.5, 1.8, -0.35, 0.8]].entries()) {
    if (lod && i > 1) break;
    leafBlob(b, V(x, y, z), r, r * 0.85, r, lod ? 8 : 19, g[i % 2], hi, { size: lod ? [r * 0.95, r * 1.35] : [r * 0.45, r * 0.75], cells: ['bushy', 'glossy'], sway: (v) => Math.max(0, v.y - 1) * 0.015, coreK: 0.72 });
  }
  if (!lod) for (let k = 0; k < 11; k++) { const a = rng() * TAU, e = rng() * 1.2 - 0.4; b.add(OCTA, S.mat(Math.sin(a) * Math.cos(e) * 1.05, 2.05 + Math.sin(e) * 0.86, Math.cos(a) * Math.cos(e) * 1.05, 0, 0, 0, 0.085), k % 3 ? C('#e6c23c') : C('#c9cf52'), { sway: () => 0.02 }); }
  return b.geometry(true);
}
function stookGeo(lod) {   // a hay cock: a rounded cone of hay on a pole, its skirt uneven
  const b = new S.Builder(58), tc = new THREE.Color(), n = lod ? 6 : 9, rows = [[0, 0.95], [0.55, 0.98], [1.15, 0.7], [1.65, 0.3], [1.85, 0.02]];
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) {
    const p = (k, q) => { const a = ((k + q * 0.35) / n) * TAU, w = 1 + 0.09 * Math.sin((k % n) * 2.7 + q); return [Math.sin(a) * rows[q][1] * w, rows[q][0] - (q === 0 ? 0.3 : 0) + (q === 1 ? 0.07 * Math.sin((k % n) * 4.1) : 0), Math.cos(a) * rows[q][1] * w]; }, c = tc.copy(C('#d9c070')).multiplyScalar(0.78 + 0.09 * j + b.rng() * 0.18);
    if (j === rows.length - 2) tri3(b, p(i, j), p(i + 1, j), [0, 1.88, 0], c); else quad(b, p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), c);
  }
  if (!lod) S.box(b, 0, 1.98, 0, 0.05, 0.5, 0.05, WD);
  return b.geometry();
}
/** A log along z, n-sided, bark round it and pale cut ends. */
function log(b, x, y, z0, z1, r, bark, cut, n = 5) {
  const a0 = b.rng() * TAU, p = (k, z) => { const a = a0 + k / n * TAU; return [x + Math.sin(a) * r, y + Math.cos(a) * r, z]; }, t = bark.clone();
  for (let k = 0; k < n; k++) quad(b, p(k + 1, z0), p(k, z0), p(k, z1), p(k + 1, z1), t.copy(bark).multiplyScalar(0.88 + b.rng() * 0.24)); for (let k = 1; k + 1 < n; k++) { tri3(b, p(0, z1), p(k + 1, z1), p(k, z1), cut); tri3(b, p(0, z0), p(k, z0), p(k + 1, z0), cut); }
}
function woodpileGeo() {
  const b = new S.Builder(59), rng = b.rng, barks = [WD, WM, C('#7f6a50')], cuts = [C('#dcbf90'), C('#cfae7c'), C('#e4cba0')];
  for (const s of [-1, 1]) { S.box(b, s * 1.0, 0.4, 0.28, 0.08, 1.5, 0.08, WD); S.box(b, s * 1.0, 0.4, -0.28, 0.08, 1.4, 0.08, WD); }
  for (let j = 0; j < 4; j++) for (let i = 0; i < 6 - (j === 3 ? 3 : j % 2); i++) { const r = 0.12 + rng() * 0.045, q = (rng() - 0.5) * 0.12; log(b, -0.78 + i * 0.31 + (j % 2) * 0.155 + (j === 3 ? 0.3 : 0), 0.12 + j * 0.25, -0.45 + q, 0.45 + q, r, barks[(rng() * 3) | 0], cuts[(rng() * 3) | 0]); }
  return b.geometry();
}
function troughGeo() {   // hewn from one stone, on two bearers
  const b = new S.Builder(60), rng = b.rng, g = () => tone(rng, 0.42, 0.5, 0.04), w = 0.36, l = 0.86, h = 0.55;
  for (const z of [-0.5, 0.5]) S.box(b, 0, -0.02, z, 0.6, 0.36, 0.26, tone(rng, 0.34, 0.4, 0.04));
  for (const s of [-1, 1]) { const c = g(); S.box(b, s * (w - 0.05), 0.34, 0, 0.1, h - 0.16, l * 2, c); S.box(b, 0, 0.34, s * (l - 0.06), w * 2 - 0.2, h - 0.16, 0.12, g()); }
  S.box(b, 0, 0.2, 0, w * 2 - 0.12, 0.08, l * 2 - 0.1, g()); S.box(b, 0, 0.44, 0, w * 2 - 0.2, 0.015, l * 2 - 0.24, C('#4f8f96'));
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { const z = (rng() * 2 - 1) * 0.75, d = 0.08 + rng() * 0.16, x = s * (w + 0.004), q = 0.05 + rng() * 0.05; tri3(b, [x, 0.53, z - s * q], [x, 0.53, z + s * q], [x, 0.53 - d, z], MOSS); }   // green where it slops over
  for (const s of [-1, 1]) footGrass(b, s * 0.33, s, 0.7, 3);
  return b.geometry();
}
/** Bands of revolution: prof [[r, y, colour], ...], each band in its lower colour. */
function lathe(b, x, z, prof, n) { for (let j = 0; j + 1 < prof.length; j++) for (let i = 0; i < n; i++) { const p = (k, q) => { const a = k / n * TAU; return [x + Math.sin(a) * prof[q][0], prof[q][1], z + Math.cos(a) * prof[q][0]]; }; if (prof[j + 1][0] < 0.004) tri3(b, p(i, j), p(i + 1, j), [x, prof[j + 1][1], z], prof[j][2]); else quad(b, p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), prof[j][2]); } }
function skepGeo() {   // a straw bee skep, coil on coil, on a stone stand
  const b = new S.Builder(61), a = C('#dcbf74'), d = C('#a98a4a'), prof = [], R = [0.29, 0.3, 0.285, 0.25, 0.19, 0.1]; stone(b, S.mat(0, 0.18, 0, 0, 0, 0, 0.6, 0.72, 0.54), tone(b.rng, 0.42, 0.5, 0.04), 0.1); S.box(b, 0, 0.57, 0, 0.76, 0.06, 0.7, WM);
  R.forEach((r, i) => { const y = 0.6 + i * 0.095; prof.push([r, y, d], [r + 0.022, y + 0.035, a]); }); prof.push([0.03, 1.2, d], [0.0, 1.23, d]); lathe(b, 0, 0, prof, 8);
  S.box(b, 0, 0.63, 0.29, 0.1, 0.06, 0.04, C('#3a2c20')); footGrass(b, 0, 1, 0.2, 0); return b.geometry();
}
function barrowGeo() {   // a wooden wheelbarrow, its wheel in front (+z), with a load of cut grass
  const b = new S.Builder(62), rng = b.rng;
  for (const s of [-1, 1]) { S.box(b, s * 0.24, 0.4, 0.02, 0.055, 0.06, 1.95, WD, s * -0.06, 0.09); S.box(b, s * 0.27, 0.2, -0.42, 0.06, 0.5, 0.06, WD, 0, 0.12); S.box(b, s * 0.35, 0.62, 0, 0.04, 0.34, 0.86, WL, 0, 0, s * -0.28); }
  S.box(b, 0, 0.47, 0, 0.56, 0.05, 0.84, WM); S.box(b, 0, 0.63, 0.45, 0.68, 0.36, 0.04, WM, 0, 0.3); S.box(b, 0, 0.58, -0.43, 0.62, 0.24, 0.04, WM, 0, -0.15);
  b.add(S.unitCyl, S.mat(0.045, 0.22, 0.78, 0, 0, Math.PI / 2, 0.24, 0.09, 0.24), WM, { jitter: 0.25 }); S.box(b, 0, 0.22, 0.78, 0.5, 0.05, 0.05, WD);
  const g = S.blobGeo(0, 0.2, 5, -0.2); b.add(g, S.mat(0, 0.66, 0, 0, 0.5, 0, 0.34, 0.26, 0.42), C('#a8b25c'), { jitter: 0.3 }); g.dispose(); void rng; return b.geometry();
}
/** A creel: a half-round wicker pot on a slatted base, hoops standing proud, a net door with a dark mouth at each end. */
function creel(b, m, w) {
  const n = 5, nz = 6, R = 0.3, L = 0.76, v = new V3(), T = (p) => { v.set(p[0], p[1], p[2]).applyMatrix4(m); return [v.x, v.y, v.z]; }, P = (i, z, r = R) => { const a = -Math.PI / 2 + i / n * Math.PI; return T([Math.sin(a) * r, 0.07 + Math.cos(a) * r * 1.02, z]); }, dk = w.clone().multiplyScalar(0.62), tc = w.clone();
  for (let j = 0; j < nz; j++) for (let i = 0; i < n; i++) { const z0 = -L / 2 + L * j / nz, z1 = z0 + L / nz; quad(b, P(i, z1), P(i + 1, z1), P(i + 1, z0), P(i, z0), (i + j) & 1 ? dk : tc.copy(w).multiplyScalar(0.9 + b.rng() * 0.2)); }   // the weave
  for (const z of [-L / 2, 0, L / 2]) for (let i = 0; i < n; i++) { const z0 = z - 0.022, z1 = z + 0.022, r = R + 0.008; quad(b, P(i, z1, r), P(i + 1, z1, r), P(i + 1, z0, r), P(i, z0, r), WD); }   // hoops
  for (const s of [-1, 1]) {
    const z = s * (L / 2 + 0.005); for (let i = 0; i < n; i++) { const p = P(i, z), q = P(i + 1, z), c = T([0, 0.07, z]); if (s > 0) tri3(b, c, q, p, dk); else tri3(b, c, p, q, dk); }
    const e = (k) => { const a = k / 5 * TAU; return T([Math.sin(a) * 0.105, 0.2 + Math.cos(a) * 0.1, z + s * 0.012]); }; for (let k = 1; k < 4; k++) if (s > 0) tri3(b, e(0), e(k + 1), e(k), MOUTH); else tri3(b, e(0), e(k), e(k + 1), MOUTH);
  }
  for (const x of [-0.22, 0.22]) b.add(S.unitBox, m.clone().multiply(S.mat(x, 0.04, 0, 0, 0, 0, 0.09, 0.07, L + 0.06)), WM);
}
const MOUTH = C('#2b221a');
function creelsGeo() {   // a stack of wicker pots with a coil of line and a cork float
  const b = new S.Builder(63), w = [C('#b8965f'), C('#a5844f'), C('#c6a56e')];
  creel(b, S.mat(-0.36, 0, 0.04, 0, 0.1, 0), w[0]); creel(b, S.mat(0.34, 0, -0.02, 0, -0.12, 0), w[1]); creel(b, S.mat(-0.02, 0.36, 0.02, 0, 0.24, 0.04), w[2]);
  return b.geometry();
}
function scarecrowGeo() {
  const b = new S.Builder(64), rng = b.rng, coat = C('#7c5a4c'), c2 = C('#8d6a56'), straw = C('#d8bc70');
  S.box(b, 0, 0.85, 0, 0.07, 2.2, 0.07, WD); S.box(b, 0, 1.36, 0, 1.5, 0.05, 0.05, WM, 0, 0, 0.05);
  const p = (k, y, r, q) => { const a = k / 6 * TAU; return [Math.sin(a) * r, y + (q ? 0.05 * Math.sin(k * 3.1) : 0), Math.cos(a) * r * 0.6]; }; for (let k = 0; k < 6; k++) { quad(b, p(k, 0.7, 0.36, 1), p(k + 1, 0.7, 0.36, 1), p(k + 1, 1.42, 0.2), p(k, 1.42, 0.2), k & 1 ? coat : c2); tri3(b, p(k, 1.42, 0.2), p(k + 1, 1.42, 0.2), [0, 1.5, 0], c2); }
  for (const s of [-1, 1]) { S.box(b, s * 0.4, 1.33 + s * 0.02, 0, 0.5, 0.17, 0.16, s > 0 ? coat : c2, 0, 0, 0.05 + s * -0.1); for (let i = 0; i < 4; i++) { const y = 1.28 + i * 0.03 + s * 0.03, z = (i - 1.5) * 0.04, a = [s * 0.62, y - 0.02, z], c = [s * 0.62, y + 0.02, z], e = [s * (0.8 + rng() * 0.08), y - 0.08 + i * 0.05, z * 2]; tri3(b, a, c, e, straw); tri3(b, c, a, e, straw); } }
  S.box(b, 0.1, 0.98, 0.17, 0.14, 0.13, 0.02, C('#a98f5e'), 0, -0.2); b.add(S.unitIco, S.mat(0, 1.68, 0, 0, 0, 0, 0.16, 0.18, 0.16), C('#d8c08a'));
  lathe(b, 0, 0, [[0.36, 1.77, C('#c8a658')], [0.17, 1.8, C('#7a4a3a')], [0.165, 1.86, C('#c8a658')], [0.12, 1.98, C('#d2b064')], [0, 2.0, straw]], 7); lathe(b, 0, 0, [[0.1, 1.74, C('#8a7038')], [0.36, 1.77, straw]], 7);
  return b.geometry();
}
const PROPS = {   // key: [make, material, casts, far look-alike, kind, farD]
  'field-wall': [() => wallGeo(47, false), 'solid', true, () => wallFar(false), 'none'], 'field-wallb': [() => wallGeo(35, true), 'solid', true, () => wallFar(true), 'none'],
  'field-wallc': [() => wallGeo(63, false), 'solid', true, () => wallFar(false), 'none'],   // a second look for the same wall: landDress uses it where the island's plan is small enough to pay for it
  'field-rail': [() => railGeo(false), 'solid', true, () => railGeo(true), 'none', 700], 'field-hedge': [() => hedgeGeo(false), 'leaf', true, () => hedgeGeo(true), 'none'],
  'field-gate': [gateGeo, 'solid', true, null, 'none'], 'field-stile': [stileGeo, 'solid', true, null, 'none'],
  'crop-maize': [() => maizeGeo(false), 'sway', false, () => maizeGeo(true), 'cover', 450], 'crop-cane': [() => caneGeo(false), 'sway', false, () => caneGeo(true), 'cover', 600],
  'crop-greens': [() => greensGeo(false), 'leaf', false, () => greensGeo(true), 'cover', 320], 'crop-sown': [() => sownGeo(false), 'leaf', false, () => sownGeo(true), 'cover', 320], 'crop-yams': [() => yamsGeo(false), 'leaf', false, () => yamsGeo(true), 'cover', 320],
  'crop-beans': [() => beansGeo(false), 'leaf', false, () => beansGeo(true), 'cover', 400],
  'crop-banana': [() => bananaGeo(false), 'leaf', true, () => bananaGeo(true), 'tree'], 'crop-fruit': [() => fruitGeo(false), 'leaf', true, () => fruitGeo(true), 'tree'],
  'crop-meadow': [() => meadowGeo(false), 'sway', false, () => meadowGeo(true), 'cover', 420],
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
    M, b, ground: () => 0 /* the ground's height under (lx, lz) from the floor; landDress fills it in */, seed: Math.round(x * 3 + z * 7), stone: (lx, ly, lz, sx, sy, sz, c, k = 0.06, r = 0, rz = 0) => stone(b, M.clone().multiply(S.mat(lx, ly, lz, 0, r, rz, sx, sy, sz)), c, k),
    box: (lx, ly, lz, sx, sy, sz, c, rx = 0, r = 0, rz = 0) => b.add(S.unitBox, M.clone().multiply(S.mat(lx, ly, lz, rx, r, rz, sx, sy, sz)), c, { jitter: 0.06 }),
    add: (geo, m, c, o) => b.add(geo, M.clone().multiply(m), c, o), quad: (p, q, r, s, c) => quad(b, w(p), w(q), w(r), w(s), c), quad4: (p, q, r, s, cp, cq, cr, cs) => { for (const [v, c] of [[p, cp], [q, cq], [r, cr], [p, cp], [r, cr], [s, cs]]) { const e = w(v); b.pos.push(e[0], e[1], e[2]); b.col.push(c.r, c.g, c.b); b.sway.push(0); } },   /* a colour to each corner */ at: (lx, lz) => { const p = w([lx, 0, lz]); return [p[0], p[2]]; },
  };
}
const JOINT = C('#625a4e');
/**
 * A stone face from (ax, az) to (bx, bz) in the frame F, seen with a on the left: stones of uneven length set out over dark joints, damp and
 * mossy at the foot. y0 the foot, ya and yb the top at each end (a rake where they differ). o: { ch: course height, wide: stone length, tint }.
 */
export function stoneFace(F, ax, az, bx, bz, y0, ya, yb, pal, rng, o = {}) {
  const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, lo = -0.02, ch = o.ch ?? 0.4, wide = o.wide ?? 0.66, P = (s, y, q) => [ax + ux * s - uz * q, y, az + uz * s + ux * q], top = (s) => ya + (yb - ya) * s / L, hi = Math.max(ya, yb), e = 0.013;
  F.quad(P(0, y0, -0.02), P(L, y0, -0.02), P(L, Math.max(y0, yb), -0.02), P(0, Math.max(y0, ya), -0.02), o.joint || JOINT);
  for (let y = y0, j = 0; y < hi - 0.03; j++) {
    const h = y < -0.5 ? 0.6 : ch * (0.86 + 0.28 * rng()), y1 = hi - y - h < 0.16 ? hi : y + h; let s = -rng() * wide * 0.7;
    while (s < L - 0.01) {
      let s1 = s + wide * (y < -0.5 ? 1.7 : 0.62 + rng() * 0.8); if (L - s1 < 0.22) s1 = L; const a = Math.max(0, s), b = Math.min(L, s1), ta = Math.min(y1, top(a)), tb = Math.min(y1, top(b));
      if (Math.max(ta, tb) > y + 0.03 && b - a > 0.05) {
        const q = 0.004 + rng() * 0.028, c = pal[(rng() * pal.length) | 0].clone().multiplyScalar((0.84 + rng() * 0.2) * (1 - 0.2 * sm(0.6, -0.1, y))); if (y < 0.5) c.lerp(MOSS, 0.12 + rng() * 0.16); if (rng() < 0.07) c.lerp(LICHEN, 0.3);
        const a1 = a ? a + e : lo, b1 = b < L ? b - e : L - lo; F.quad(P(a1, y + e, q), P(b1, y + e, q), P(b1, Math.max(y + e, tb - e), q), P(a1, Math.max(y + e, ta - e), q), c);   // (at a corner the end stones lap the turn, so no light shows through it)
      }
      s = s1;
    }
    y = y1;
  }
}
/** Rubble stone walls round a w by d rectangle, y0 to y1, with dressed corner stones; pal: [colour, ...]; o.quoins: false leaves the corners plain. */
export function stoneWalls(F, w, d, y0, y1, pal, rng, sides = 'nsew', o = {}) {
  const x = w / 2, z = d / 2, f = (a, b, c, e) => stoneFace(F, a, b, c, e, y0, y1, y1, pal, rng, o);
  if (sides.includes('s')) f(-x, z, x, z); if (sides.includes('n')) f(x, -z, -x, -z); if (sides.includes('e')) f(x, z, x, -z); if (sides.includes('w')) f(-x, -z, -x, z);
  if (o.quoins === false) return;
  for (const [sx, sz, need] of [[1, 1, 'se'], [-1, 1, 'sw'], [1, -1, 'ne'], [-1, -1, 'nw']]) if (sides.includes(need[0]) && sides.includes(need[1])) for (let y = -1.0, i = 3 + ((sx + sz) >> 1); y < y1 - 0.12; i++) { const h = Math.min(0.42, y1 - y), l = i & 1; F.stone(sx * (x + 0.02 - (l ? 0.29 : 0.17)), y + h / 2, sz * (z + 0.02 - (l ? 0.17 : 0.29)), l ? 0.62 : 0.38, h - 0.02, l ? 0.38 : 0.62, pal[i % pal.length].clone().multiplyScalar(0.92 + rng() * 0.1), 0.03); y += h; }
}
/**
 * The leaf thatch of a gable roof (as Brightwater's, regions/coral/surfaces.js): courses of bundles laid up the slope, each course over the head of the one
 * below, every bundle its own length and shade, light at its frayed foot and dark where the next one covers it; a hanging fringe at the eaves, ragged
 * verges, and over the ridge a bound roll of leaf held down by crossed sticks.
 */
function thatchCoat(F, { hw, hz, yE, yR, th, nc, sag, un, col, rng }) {
  const up = Math.hypot(hz, yR - yE), rows = Math.max(4, Math.round(up / 0.42)), nb = Math.max(6, Math.round(2 * hw / 0.36)), ny = hz / up, nz = (yR - yE) / up, dk = col.clone().multiplyScalar(0.5), hi = col.clone().lerp(C('#f0dca4'), 0.35), lo = col.clone().lerp(C('#8f7040'), 0.5);
  for (const s of [-1, 1]) {
    const p = (x, t, l) => [x, yE + (yR - yE) * t + sag((x + hw) / (2 * hw) * nc) * Math.max(0, t) + l * ny, s * (hz * (1 - t) + l * nz)], F4 = (a, b, c, e, ca, cb, cc, ce) => (s > 0 ? F.quad4(a, b, c, e, ca, cb, cc, ce) : F.quad4(b, a, e, c, cb, ca, ce, cc));
    const sheet = (l, c) => { for (let i = 0; i < nc; i++) { const x0 = -hw + 2 * hw * i / nc, x1 = -hw + 2 * hw * (i + 1) / nc; F4(p(x1, 0, l), p(x0, 0, l), p(x0, 1, l), p(x1, 1, l), c, c, c, c); } }; sheet(0, un);
    for (let r = 0; r < rows; r++) for (let i = 0, off = r % 2 ? 0.5 : 0; i < nb + (r % 2); i++) {
      const a = Math.max(-hw - 0.03, -hw + 2 * hw * (i - off) / nb), b = Math.min(hw + 0.03, -hw + 2 * hw * (i + 1 - off) / nb), t0 = r / rows, t1 = Math.min(1, (r + 1.15) / rows), j = () => -(r ? 0.04 + rng() * 0.13 : 0.06 + rng() * 0.16) / up;
      const q = rng(), c = (q < 0.22 ? hi : q > 0.8 ? lo : col).clone().multiplyScalar(0.88 + rng() * 0.2), f = c.clone().multiplyScalar(1.06), h = c.clone().multiplyScalar(0.62), j0 = j(), j1 = j(), jm = Math.min(j0, j1) - (0.03 + rng() * 0.05) / up, m = (a + b) / 2, L0 = th + 0.07 - (r ? 0 : 0.03), L1 = th - 0.02;
      F4(p(a, t0 + j0, L0), p(m, t0 + jm, L0 + 0.015), p(m, t1, L1), p(a, t1, L1), f, c, h, h); F4(p(m, t0 + jm, L0 + 0.015), p(b, t0 + j1, L0), p(b, t1, L1), p(m, t1, L1), c, f, h, h);
      if (!r) F4(p(a, -0.02, 0), p(b, -0.02, 0), p(b, j1, L0), p(a, j0, L0), dk, dk, lo, lo);   // the thick cut edge under the fringe
    }
    for (const e of [-1, 1]) { const x = e * hw; for (let r = 0; r < rows; r++) { const a = p(x, r / rows, 0), b = p(x, (r + 1) / rows, 0), c = p(x + e * 0.02, (r + 1) / rows, th), d = p(x + e * 0.05, (r - 0.15) / rows, th + 0.06); if ((e > 0) === (s > 0)) F.quad4(a, b, c, d, dk, dk, lo, col); else F.quad4(b, a, d, c, dk, dk, col, lo); } }
  }
  const R = [[-0.34, -0.13], [-0.2, 0.09], [0, 0.15], [0.2, 0.09], [0.34, -0.13]], y = (x) => yR + th + sag((x + hw) / (2 * hw) * nc);
  for (let i = 0; i < nc; i++) { const x0 = -hw - 0.06 + (2 * hw + 0.12) * i / nc, x1 = -hw - 0.06 + (2 * hw + 0.12) * (i + 1) / nc, w = 0.92 + rng() * 0.2, c = lo.clone().multiplyScalar(0.82 + rng() * 0.2), d = c.clone().multiplyScalar(0.8), at = (x, k) => [x, y(x) + R[k][1], R[k][0] * w * (hz > 1.5 ? 1 : 0.8)];
    for (let k = 0; k < 4; k++) F.quad4(at(x0, k), at(x0, k + 1), at(x1, k + 1), at(x1, k), k ? c : d, k < 3 ? c : d, k < 3 ? c : d, k ? c : d);
    const m = (x0 + x1) / 2; F.box(m, y(m) + 0.17, 0, 0.045, 0.045, 0.66, WD, 0, i % 2 ? 0.45 : -0.45); }
}
/**
 * A gable roof, ridge along x: two pitched slopes laid in courses with a real thickness (fascia, verges and a soffit), eaves and ridge a little
 * out of true, each patch its own tone. g: the gable ends' colour, or the walls' palette for stone gables, or null for none (a roof on posts).
 * o: { thatch: a thick ragged coat, moss: 0..1 }.
 */
export function gableRoof(F, w, d, y, rise, col, g, over = 0.3, courses = 4, o = {}) {
  const rng = mulberry(((w * 97 + d * 31 + y * 7 + (F.seed || 0)) * 1009) | 0), hw = w / 2 + over, hz = d / 2 + over, k = rise / (d / 2), yE = y - over * k, yR = y + rise, th = o.thatch ? 0.22 : 0.1, lap = 0.05, rag = 0.05, nc = Math.max(2, Math.round(2 * hw / (o.thatch ? 0.75 : 1.2)));
  const un = col.clone().multiplyScalar(0.5), sag = (c) => -(o.sag ?? 0.022 * Math.min(4, w)) * Math.sin(Math.PI * c / nc), low = o.moss ?? 0.35;
  if (o.thatch) thatchCoat(F, { hw, hz, yE, yR, th, nc, sag, un, col, rng });
  else for (const s of [-1, 1]) {
    const dy = [], dz = []; for (let c = 0; c <= nc; c++) { dy.push((rng() - 0.5) * rag); dz.push((rng() - 0.35) * rag * 1.4); }
    const p = (c, t, lift) => [-hw + 2 * hw * c / nc, yE + (yR - yE) * t + sag(c) * t + lift + (t === 0 ? dy[c] : 0), s * (hz * (1 - t) + (t === 0 ? dz[c] : 0))], face = (a, b, c, e, q) => (s > 0 ? F.quad(a, b, c, e, q) : F.quad(b, a, e, c, q));
    for (let i = 0; i < courses; i++) {
      const t0 = i / courses, t1 = (i + 1) / courses;
      for (let c = 0; c < nc; c++) {
        const q = col.clone().multiplyScalar(0.84 + 0.05 * i + rng() * 0.2); if (rng() < low * (0.8 - t0)) q.lerp(MOSS, 0.2 + rng() * 0.25);
        face(p(c, t0, th + lap), p(c + 1, t0, th + lap), p(c + 1, t1, th), p(c, t1, th), q); face(p(c, t0, i ? th - 0.01 : 0), p(c + 1, t0, i ? th - 0.01 : 0), p(c + 1, t0, th + lap), p(c, t0, th + lap), q.clone().multiplyScalar(0.72));
      }
      for (const e of [0, nc]) { const a = p(e, t0, 0), b = p(e, t1, 0), c = p(e, t1, th), f = p(e, t0, th + lap), q = un; if ((e > 0) === (s > 0)) F.quad(a, b, c, f, q); else F.quad(b, a, f, c, q); }
    }
    for (let c = 0; c < nc; c++) face(p(c + 1, 0, 0), p(c, 0, 0), p(c, 1, 0), p(c + 1, 1, 0), un);
  }
  if (g) for (const s of [-1, 1]) {
    const x = s * w / 2, z = d / 2;
    if (Array.isArray(g)) { if (s > 0) { stoneFace(F, x, z, x, 0, y, y, yR, g, rng); stoneFace(F, x, 0, x, -z, y, yR, y, g, rng); } else { stoneFace(F, x, -z, x, 0, y, y, yR, g, rng); stoneFace(F, x, 0, x, z, y, yR, y, g, rng); } }
    else { const n = Math.max(2, Math.round(d / 0.5)); for (let i = 0; i < n; i++) { const z0 = -z + d * i / n, z1 = -z + d * (i + 1) / n, h = (q) => y + rise * (1 - Math.abs(q) / z), c = g.clone().multiplyScalar(0.88 + rng() * 0.2); if (s > 0) F.quad([x, y, z1], [x, y, z0], [x, h(z0), z0], [x, h(z1), z1], c); else F.quad([x, y, z0], [x, y, z1], [x, h(z1), z1], [x, h(z0), z0], c); } }   // upright boards, cut to the rake
  }
  if (!o.thatch) for (let c = 0; c < nc; c++) F.box(-hw + 2 * hw * (c + 0.5) / nc, yR + th + 0.03 + (sag(c) + sag(c + 1)) / 2, 0, 2 * hw / nc + 0.03, 0.1, 0.26, col.clone().multiplyScalar(0.66 + rng() * 0.14), 0, 0, Math.atan2(sag(c + 1) - sag(c), 2 * hw / nc));
}
/** A single-pitch roof over w by d, yb high at the back (-z) and yf at the front, with thickness and an uneven eave. */
export function monoRoof(F, w, d, yb, yf, col, over = 0.28, o = {}) {
  const rng = mulberry(((w * 53 + d * 17 + (F.seed || 0)) * 911) | 0), hw = w / 2 + over, hz = d / 2 + over, k = (yf - yb) / d, nc = Math.max(3, Math.round(2 * hw / 0.8)), nr = 3, th = 0.09, un = col.clone().multiplyScalar(0.52), jy = [], jz = []; for (let c = 0; c <= nc; c++) { jy.push((rng() - 0.5) * 0.05); jz.push((rng() - 0.3) * 0.09); }
  const p = (c, t, l) => { const z = hz - 2 * hz * t + (t === 0 ? jz[c] : t === 1 ? -jz[c] : 0); return [-hw + 2 * hw * c / nc, (yb + yf) / 2 + k * z + l + (t === 0 || t === 1 ? jy[c] : 0), z]; };
  for (let c = 0; c < nc; c++) {
    for (let r = 0; r < nr; r++) { const q = col.clone().multiplyScalar(0.86 + rng() * 0.24); if (rng() < 0.2) q.lerp(MOSS, 0.3); F.quad(p(c, r / nr, th), p(c + 1, r / nr, th), p(c + 1, (r + 1) / nr, th), p(c, (r + 1) / nr, th), q); }
    F.quad(p(c + 1, 0, 0), p(c, 0, 0), p(c, 1, 0), p(c + 1, 1, 0), un); F.quad(p(c, 0, 0), p(c + 1, 0, 0), p(c + 1, 0, th), p(c, 0, th), un); F.quad(p(c + 1, 1, 0), p(c, 1, 0), p(c, 1, th), p(c + 1, 1, th), un);
  }
  F.quad(p(nc, 0, 0), p(nc, 1, 0), p(nc, 1, th), p(nc, 0, th), un); F.quad(p(0, 1, 0), p(0, 0, 0), p(0, 0, th), p(0, 1, th), un);
  const a = Math.atan(k); for (let i = 0; i < 3; i++) { const x = (i - 1) * w * 0.4 + (rng() - 0.5) * 0.3; F.box(x, (yb + yf) / 2 + th + 0.04, 0, 0.09, 0.07, d + over * 1.4, WM, -a); if (o.stones !== false) for (const z of [-0.36, 0.32]) F.stone(x + 0.03, (yb + yf) / 2 + k * z * d + th + 0.14, z * d, 0.3, 0.17, 0.26, o.pal ? o.pal[i % o.pal.length].clone() : C('#a8a498'), 0.2); }   // battens and the stones that hold it down in a gale
}
export function plankDoor(F, x, y, z, w, h, c = WM, face = 1) {
  F.box(x, y + h / 2, z, w + 0.22, h + 0.12, 0.1, WD); const n = Math.max(3, Math.round(w / 0.24));
  for (let i = 0; i < n; i++) F.box(x - w / 2 + (i + 0.5) * w / n, y + h / 2 - 0.03, z + 0.05 * face, w / n - 0.02, h - 0.04, 0.06, c.clone().multiplyScalar(0.9 + 0.18 * ((i * 7) % 3) / 2));
  for (const q of [0.22, 0.78]) F.box(x, y + h * q, z + 0.09 * face, w, 0.1, 0.03, WD);
}
const DARK = C('#241d18'), THATCH = C('#b79a5c'), SHINGLE = C('#7a6654'), IRON = C('#4a4c50');
/** Which of n looks a building takes: spec.look if the plan names one (0, 1, ...), else by its place, so the same plan always gives the same one. */
const lookOf = (s, n) => (s.look !== undefined ? s.look % n : Math.floor(Math.abs(Math.sin((s.x || 0) * 12.99 + (s.z || 0) * 78.23)) * 4375.85) % n);
/** A deep dark opening with a stone lintel and jambs in a front wall at z. */
function stoneOpening(F, x, y, z, w, h, pal, lintel = true) { F.box(x, y + h / 2, z, w, h, 0.05, DARK); if (lintel) F.stone(x, y + h + 0.13, z + 0.02, w + 0.5, 0.28, 0.2, pal[0].clone().multiplyScalar(1.04), 0.03); }
/** Every building: fn(F, spec, rng, pal) draws it with its floor at y = 0 and its plinth to -1.4; size: [w, d] its footprint (m); solid: false for things you walk under. */
export const BUILD = {
  /** A stone byre: a timber door, slit windows and a loft hatch; its second look is a thatched cart byre with a wide open bay (a plan that names the roof's colour gets the first, unless it says look: 1). */
  byre: { size: [7.2, 4.8], draw(...a) { for (const _ of this.steps(...a)); }, *steps(F, s, rng, pal) {   // (steps: a part at a time)
    const [w, d] = s.size || BUILD.byre.size, look = s.roof && s.look === undefined ? 0 : lookOf(s, 2), f = d / 2, door = C(s.door || '#6f7f6a'); stoneWalls(F, w, d, -1.4, 2.3, pal, rng); yield;
    if (look === 0) {
      gableRoof(F, w, d, 2.3, 1.7, C(s.roof || '#7a6654'), pal, 0.3, 5); yield; const x = -w * 0.18;
      plankDoor(F, x, 0, f + 0.04, 1.7, 1.95, door); F.stone(x, 2.14, f + 0.05, 2.3, 0.26, 0.22, pal[0].clone().multiplyScalar(1.05), 0.03); for (const q of [0.45, 1.5]) F.box(x - 0.3, q, f + 0.16, 1.0, 0.07, 0.03, IRON);
      for (const q of [w * 0.2, w * 0.38]) { stoneOpening(F, q, 1.1, f + 0.02, 0.24, 0.66, pal, false); F.stone(q, 1.87, f + 0.04, 0.6, 0.18, 0.14, pal[1].clone(), 0.04); F.stone(q, 1.02, f + 0.05, 0.56, 0.12, 0.18, pal[1].clone(), 0.04); }
      stoneOpening(F, w * 0.1, 1.2, -f - 0.02, 0.24, 0.6, pal, false);
    } else {
      gableRoof(F, w, d, 2.3, 1.95, C(s.roof || '#b0935a'), pal, 0.42, 5, { thatch: true }); yield; const x = w * 0.12, W2 = 2.5;
      stoneOpening(F, x, 0, f + 0.02, W2, 2.05, pal, false); F.box(x, 2.13, f + 0.06, W2 + 0.7, 0.24, 0.26, WD); for (const q of [-1, 1]) F.stone(x + q * (W2 / 2 + 0.14), 1.0, f + 0.04, 0.32, 2.05, 0.2, pal[(q + 1) >> 1].clone().multiplyScalar(1.03), 0.04);
      const n = 5, W1 = W2 / 2, a = 2.0; for (const q of [-1, 1]) for (let i = 0; i < n; i++) { const r = (i + 0.5) * W1 / n, sx = x + q * W2 / 2, ox = q * Math.cos(a) * -r, oz = Math.sin(a) * r; F.box(sx + ox * (q > 0 ? 1 : 1), 0.98, f + 0.08 + oz, W1 / n - 0.015, 1.86, 0.06, door.clone().multiplyScalar(0.88 + rng() * 0.22), 0, Math.atan2(-oz, ox)); }   // both leaves folded back
      for (const [hx, r, q] of [[x - 0.45, 0.78, 0.62], [x + 0.35, 0.7, 0.4], [x + 0.85, 0.4, 0.22]]) { const g = S.blobGeo(0, 0.22, hx * 7 + q, -0.2); F.add(g, S.mat(hx, 0.1, f, 0, hx, 0, r, q, 0.3), C('#c0a65c'), { jitter: 0.45 }); g.dispose(); }   // hay spilling from the bay
      stoneOpening(F, -w * 0.32, 1.15, f + 0.02, 0.5, 0.55, pal); for (const q of [-0.12, 0.12]) F.box(-w * 0.32 + q, 1.42, f + 0.06, 0.04, 0.55, 0.04, WD); F.stone(-w / 2 - 0.2, 0.4, f - 0.7, 0.5, 2.4, 0.9, pal[0].clone().multiplyScalar(0.92), 0.14);
    }
    yield; for (const q of [-1, 1]) { F.box(q * (w / 2 + 0.03), 2.8, 0, 0.08, 0.92, 0.88, WD); F.box(q * (w / 2 + 0.06), 2.8, 0, 0.06, 0.8, 0.72, WM); F.box(q * (w / 2 + 0.3), 3.42, 0, 0.7, 0.1, 0.1, WD); }
    const dx = look ? w * 0.12 : -w * 0.18; for (let i = 0; i < 3; i++) F.stone(dx + (i - 1) * 0.72, -0.12, f + 0.5 + (i & 1) * 0.06, 0.7, 0.26, 0.86, pal[i % pal.length].clone().multiplyScalar(0.78), 0.08);
  } },
  /** A plank shed: upright boards under a gable, tools leaning on it; its second look is a tarred lapboard shed with a weighted single-pitch roof. */
  shed: { size: [3.8, 3.0], draw(F, s, rng, pal) {
    const [w, d] = s.size || BUILD.shed.size, look = lookOf(s, 2), c = C(s.wall || (look ? '#5f564c' : '#9a8468')), f = d / 2, t = (v = 0.84, r = 0.26) => c.clone().multiplyScalar(v + rng() * r); stoneWalls(F, w + 0.12, d + 0.12, -1.4, 0.08, pal, rng, 'nsew', { quoins: false }); F.box(0, 0.05, 0, w + 0.1, 0.06, d + 0.1, pal[0].clone().multiplyScalar(0.8));
    F.box(0, 1.05, 0, w - 0.02, 2.0, d - 0.02, c.clone().multiplyScalar(0.4));   // the dark inside, behind the gaps between the boards
    if (look === 0) {
      const n = Math.round(w / 0.42), m = Math.round(d / 0.42);
      for (const z of [-1, 1]) for (let i = 0; i < n; i++) F.box(-w / 2 + (i + 0.5) * w / n, 1.08 - rng() * 0.05, z * f, w / n - 0.015, 2.06, 0.07, t()); for (const x of [-1, 1]) for (let i = 0; i < m; i++) F.box(x * w / 2, 1.08 - rng() * 0.05, -f + (i + 0.5) * d / m, 0.07, 2.06, d / m - 0.015, t());
      for (const x of [-1, 1]) for (const z of [-1, 1]) F.box(x * (w / 2), 1.05, z * f, 0.13, 2.1, 0.13, c.clone().multiplyScalar(0.72));
      gableRoof(F, w, d, 2.1, 0.95, C(s.roof || '#6b5a4c'), c.clone().multiplyScalar(0.92), 0.27, 3); plankDoor(F, 0.3, 0.06, f + 0.06, 1.0, 1.82, C(s.door || '#5f8a8a'));
    } else {
      const yb = 1.95, yf = 2.35, rows = 7, wall = (ax, az, bx, bz, ha, hb) => { const ry = Math.atan2(-(bz - az), bx - ax), L = Math.hypot(bx - ax, bz - az); for (let j = 0; j < rows; j++) { const y = 0.08 + (j + 0.5) * 0.29; if (y > Math.max(ha, hb) + 0.02) break; F.box((ax + bx) / 2, y, (az + bz) / 2, L + 0.06, 0.31, 0.06, t(0.86, 0.24), 0.09, ry); } };
      wall(-w / 2, f, w / 2, f, yf, yf); wall(w / 2, -f, -w / 2, -f, yb, yb); wall(w / 2, f, w / 2, -f, yf, yb); wall(-w / 2, -f, -w / 2, f, yb, yf); F.box(0, yf - 0.1, f - 0.02, w, 0.3, 0.08, c.clone().multiplyScalar(0.8)); for (const q of [-1, 1]) for (const z of [-1, 1]) F.box(q * w / 2, 1.0 + (z > 0 ? 0.14 : -0.02), z * f, 0.15, 2.1 + (z > 0 ? 0.2 : 0), 0.15, C('#d8d2c0').multiplyScalar(0.9));
      for (const q of [-1, 1]) F.quad(...(q > 0 ? [[w / 2, 1.9, f], [w / 2, 1.9, -f], [w / 2, yb + 0.02, -f], [w / 2, yf + 0.02, f]] : [[-w / 2, 1.9, -f], [-w / 2, 1.9, f], [-w / 2, yf + 0.02, f], [-w / 2, yb + 0.02, -f]]), c.clone().multiplyScalar(0.85));
      monoRoof(F, w, d, yb, yf, C(s.roof || '#7d7468'), 0.24, { pal }); plankDoor(F, 0.75, 0.06, f + 0.08, 0.72, 1.8, C(s.door || '#a4583e')); plankDoor(F, 0.02, 0.06, f + 0.08, 0.72, 1.8, C(s.door || '#a4583e'));
    }
    const wx = -w * 0.3; F.box(wx, 1.35, f + 0.06, 0.6, 0.5, 0.06, C('#e8e2d2')); F.box(wx, 1.35, f + 0.085, 0.48, 0.38, 0.04, C('#33444c')); F.box(wx, 1.35, f + 0.11, 0.04, 0.4, 0.03, C('#e8e2d2')); F.box(wx, 1.07, f + 0.12, 0.72, 0.05, 0.16, C('#d8d2c0'));
    F.box(-w / 2 - 0.16, 0.75, 0.3, 0.05, 1.7, 0.05, WL, 0, 0, -0.16); F.box(-w / 2 - 0.2, 0.7, 0.7, 0.05, 1.6, 0.05, WM, 0, 0, -0.2); F.box(-w / 2 - 0.35, 0.05, 0.7, 0.08, 0.28, 0.22, C('#6a6c70'), 0, 0, -0.2); F.stone(0.35, -0.1, f + 0.42, 1.3, 0.24, 0.6, pal[1].clone().multiplyScalar(0.78), 0.08);
  } },
  /** An open-fronted field shelter: three stone walls, its back to the wind, a weighted roof rising to the open side, and hay in it. */
  shelter: { size: [5.0, 2.8], draw(F, s, rng, pal) {
    const [w, d] = s.size || BUILD.shelter.size, x = w / 2, z = d / 2, t = 0.38, yb = 1.7, yf = 2.2, h = (q) => yb + (yf - yb) * (q + z) / d, inn = pal.map((c) => c.clone().multiplyScalar(0.72));
    stoneFace(F, x, -z, -x, -z, -1.4, yb, yb, pal, rng); stoneFace(F, x, z, x, -z, -1.4, yf, yb, pal, rng); stoneFace(F, -x, -z, -x, z, -1.4, yb, yf, pal, rng);
    stoneFace(F, -x + t, -z + t, x - t, -z + t, -0.1, h(-z + t), h(-z + t), inn, rng); stoneFace(F, -x + t, z, -x + t, -z + t, -0.1, yf, h(-z + t), inn, rng); stoneFace(F, x - t, -z + t, x - t, z, -0.1, h(-z + t), yf, inn, rng);
    for (const q of [-1, 1]) for (let y = -1.2, i = 0; y < yf - 0.1; i++) { const k = Math.min(0.46, yf - y); F.stone(q * (x - (i & 1 ? 0.24 : 0.2)), y + k / 2, z - 0.16, i & 1 ? 0.52 : 0.44, k - 0.02, 0.4, pal[i % pal.length].clone().multiplyScalar(0.96 + rng() * 0.08), 0.03); y += k; }
    F.box(0, 0.8, z - 0.14, 0.17, 2.75, 0.17, WD); F.box(0, yf - 0.1, z - 0.14, w - 0.6, 0.18, 0.2, WD); for (let i = 0; i < 5; i++) F.box(-x + w * (i + 0.5) / 5, (yb + yf) / 2 - 0.05, 0, 0.09, 0.11, d + 0.36, WM, -Math.atan((yf - yb) / d));
    monoRoof(F, w, d, yb + 0.03, yf + 0.03, C(s.roof || '#8a7458'), 0.26, { pal }); F.box(0, 0.0, 0.05, w - t * 2, 0.06, d - t, C('#a88f60'));
    const hay = C('#d2b868'); for (const [hx, hz, r, q] of [[-w * 0.27, -d * 0.12, 0.72, 0.62], [-w * 0.1, -d * 0.2, 0.62, 0.45], [-w * 0.2, -d * 0.16, 0.45, 0.95]]) { const g = S.blobGeo(0, 0.18, hx * 3 + q, -0.3); F.add(g, S.mat(hx, 0.18 + q * 0.4, hz, 0, hx * 5, 0, r, q, r * 0.85), hay, { jitter: 0.28 }); g.dispose(); }
    F.box(w * 0.26, 0.42, -d * 0.2, 1.3, 0.08, 0.5, WM); for (const q of [-1, 1]) { F.box(w * 0.26 + q * 0.55, 0.2, -d * 0.2, 0.08, 0.45, 0.4, WD); F.box(w * 0.26, 0.52, -d * 0.2 + q * 0.24, 1.3, 0.16, 0.04, WL); }   // a manger
  } },
  /** A palm-thatched garden hut on posts with half walls of woven cane. */
  thatch: { size: [3.6, 3.0], solid: false, posts: true, draw(F, s, rng) {
    const [w, d] = s.size || BUILD.thatch.size, x = w / 2 - 0.1, z = d / 2 - 0.1, cane = [C('#c0a468'), C('#a98c52'), C('#cdb47a')]; for (const a of [-1, 1]) for (const b of [-1, 1]) { F.box(a * x, 0.5, b * z, 0.14, 3.2, 0.14, WD, 0, 0.2 * a * b); F.box(a * (x - 0.28), 1.82, b * z, 0.06, 0.75, 0.06, WM, 0, 0, a * 0.85); }
    const weave = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az), n = Math.round(L / 0.3), ry = Math.atan2(-(bz - az), bx - ax); for (let j = 0; j < 4; j++) for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, o = (i + j) & 1, q = L / n / 2 + 0.005, y0 = 0.02 + j * 0.22, y1 = y0 + 0.22, ex = (bx - ax) / L, ez = (bz - az) / L, mx = ax + (bx - ax) * u, mz = az + (bz - az) * u, c = cane[(o + (rng() < 0.2 ? 2 : 0)) % 3], k = 0.03, W = (e, y, r) => [mx + ex * e - ez * r, y, mz + ez * e + ex * r]; F.quad(W(-q, y0, k), W(q, y0, k), W(q, y1, k), W(-q, y1, k), c); F.quad(W(q, y0, -k), W(-q, y0, -k), W(-q, y1, -k), W(q, y1, -k), c); } F.box((ax + bx) / 2, 0.93, (az + bz) / 2, L, 0.07, 0.1, WM, 0, ry); };
    weave(-x, z - 0.1, -x, -z); weave(x, -z, x, z - 0.1); weave(x, -z, -x, -z);
    F.box(0, 0.42, -z + 0.42, w - 0.5, 0.07, 0.5, WL); for (const q of [-1, 0, 1]) F.box(q * w * 0.36, 0.2, -z + 0.42, 0.08, 0.45, 0.4, WD); for (const b of [-1, 1]) F.box(0, 2.05, b * z, w + 0.2, 0.12, 0.12, WD); for (const a of [-1, 1]) F.box(a * x, 2.12, 0, 0.12, 0.12, d + 0.1, WD);
    gableRoof(F, w, d, 2.1, 1.35, C(s.roof || '#b79a5c'), null, 0.5, 4, { thatch: true });
    const g = S.blobGeo(0, 0.15, 3, -0.4); for (const [px, pz, r, c] of [[x - 0.45, -z + 0.45, 0.2, '#a8623e'], [x - 0.85, -z + 0.4, 0.16, '#b8794a']]) F.add(g, S.mat(px, 0.45 + r * 0.8, pz, 0, px, 0, r, r * 1.05, r), C(c), { jitter: 0.1 }); g.dispose();   // two clay pots on the bench
  } },
  /** Racks of split fish or herbs: three trestles and three rails. */
  dryrack: { size: [4.4, 1.4], draw(F, s, rng) {
    const w = 4.4, c = [C('#e2d2b0'), C('#cdb488'), C('#b89a70')]; for (const x of [-1, 0, 1]) { for (const z of [-1, 1]) F.box(x * (w / 2 - 0.15), 0.6, z * 0.42, 0.09, 2.6, 0.09, WD, z * -0.2); F.box(x * (w / 2 - 0.15), 0.62, 0, 0.06, 0.06, 0.9, WM); }
    for (const [y, z] of [[1.1, 0.34], [1.1, -0.34], [1.68, 0.14], [1.68, -0.14]]) { F.box(0, y, z, w, 0.055, 0.055, WM, 0, 0, (rng() - 0.5) * 0.015); for (let i = 0; i < 12; i++) if (rng() < 0.85) { const x = -w / 2 + 0.3 + i * 0.35, q = c[(rng() * 3) | 0], l = 0.38 + rng() * 0.12, a = 0.09, b = (rng() - 0.5) * 0.05, k = (p) => [x + p[0], y - 0.02 - p[1] * l, z + 0.035 + p[2]]; const P = [[-0.03, 0, 0], [0.03, 0, 0], [a, 0.62, b], [0, 1, 0], [-a, 0.62, b]]; F.quad(k(P[0]), k(P[4]), k(P[2]), k(P[1]), q); F.quad(k(P[4]), k(P[3]), k(P[3]), k(P[2]), q); F.quad(k(P[1]), k(P[2]), k(P[4]), k(P[0]), q.clone().multiplyScalar(0.85)); F.quad(k(P[2]), k(P[3]), k(P[3]), k(P[4]), q.clone().multiplyScalar(0.85)); } }
  } },
  /** A round stone well with a windlass, a crank and a shingled hood. */
  well: { size: [2.0, 2.0], draw(F, s, rng, pal) {
    for (let j = 0; j < 3; j++) for (let i = 0; i < 9; i++) { const a = (i + j * 0.5) / 9 * TAU; F.stone(Math.sin(a) * 0.8, -0.36 + j * 0.36, Math.cos(a) * 0.8, 0.6, 0.37, 0.32, pal[(rng() * pal.length) | 0].clone().multiplyScalar(0.82 + rng() * 0.2 - (j ? 0 : 0.08)), 0.06, a); }
    for (let i = 0; i < 8; i++) { const a = (i + 0.3) / 8 * TAU; F.stone(Math.sin(a) * 0.8, 0.6, Math.cos(a) * 0.8, 0.68, 0.11, 0.42, pal[i % pal.length].clone().multiplyScalar(1.02), 0.05, a); }
    F.add(S.unitCyl, S.mat(0, 0.12, 0, 0, 0, 0, 0.68, 0.02, 0.68), C('#1d3038')); for (const x of [-1, 1]) F.box(x * 0.86, 1.0, 0, 0.13, 1.75, 0.13, WD); F.add(S.unitCyl, S.mat(0.98, 1.5, 0, 0, 0, Math.PI / 2, 0.09, 1.96, 0.09), WM); F.box(0.99, 1.4, 0, 0.05, 0.3, 0.05, IRON); F.box(1.12, 1.27, 0, 0.26, 0.045, 0.045, WL);
    F.add(S.unitCyl, S.mat(0.2, 1.5, 0, 0, 0, Math.PI / 2, 0.125, 0.4, 0.125), C('#cdb88a')); F.box(0, 1.2, 0.1, 0.03, 0.62, 0.03, C('#cdb88a')); F.add(S.unitCyl, S.mat(0, 0.74, 0.1, 0, 0, 0, 0.15, 0.24, 0.15), WL); F.add(S.unitCyl, S.mat(0, 0.9, 0.1, 0, 0, 0, 0.16, 0.04, 0.16), IRON); gableRoof(F, 1.8, 1.2, 1.86, 0.52, C(s.roof || '#7a6654'), C('#8a7458'), 0.22, 3);
  } },
  /** An old lime kiln: a squat battered tower of stone, a stoked arch in front and a charging mouth black with soot on top. */
  kiln: { size: [4.2, 4.2], draw(F, s, rng, pal) {
    const n = 13, R = (y) => 2.12 - 0.11 * (y + 0.4), ys = [-1.4, -0.7, -0.15, 0.3, 0.74, 1.17, 1.6, 2.02, 2.42, 2.78], dark = C('#3f3a33');
    for (let i = 0; i < n * 2; i++) { const p = (k, y) => { const a = k / n * Math.PI, r = R(y) - 0.02; return [Math.sin(a) * r, y, Math.cos(a) * r]; }; F.quad(p(i, -1.4), p(i + 1, -1.4), p(i + 1, 2.8), p(i, 2.8), JOINT); }   // the dark core behind the joints
    for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i < n; i++) {
      const w = TAU / n, a0 = (i + (j % 2) * 0.5) * w, a1 = a0 + w, y0 = ys[j], y1 = ys[j + 1], p = (a, y, o) => [Math.sin(a) * (R(y) + o), y, Math.cos(a) * (R(y) + o)], soot = sm(1.7, 2.7, y1) * 0.4, o = 0.005 + rng() * 0.035, e = 0.006; let c = pal[(rng() * pal.length) | 0].clone().multiplyScalar(0.82 + rng() * 0.22); if (y0 < 0.4) c.lerp(MOSS, 0.1 + rng() * 0.2); c.lerp(dark, soot);
      for (const [u, v] of [[a0 + e, a0 + w / 2], [a0 + w / 2, a1 - e]]) F.quad(p(u, y0 + 0.015, o), p(v, y0 + 0.015, o), p(v, y1 - 0.015, o), p(u, y1 - 0.015, o), c);
    }
    for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * TAU; F.stone(Math.sin(a) * 1.55, 2.82, Math.cos(a) * 1.55, 0.86, 0.24, 0.6, pal[i % pal.length].clone().multiplyScalar(0.86).lerp(dark, 0.3 + rng() * 0.3), 0.12, a); }
    F.add(S.unitCyl, S.mat(0, 2.68, 0, 0, 0, 0, 1.45, 0.06, 1.45), C('#2b2622'));
    const z = 1.98; F.box(0, 0.5, z, 1.16, 1.3, 0.5, DARK); for (let i = 0; i < 3; i++) F.box(0, 1.2 + i * 0.13, z, 1.06 - i * 0.24, 0.16, 0.5, DARK);   // the draw arch, its stones in a half ring
    for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * Math.PI; F.stone(Math.sin(a) * 0.74, 1.02 + Math.cos(a) * 0.68, z + 0.12, 0.34, 0.36, 0.46, pal[i % pal.length].clone().multiplyScalar(1.02), 0.05, 0, -a); } for (const q of [-1, 1]) for (let j = 0; j < 3; j++) F.stone(q * 0.76, -0.2 + j * 0.42, z + 0.12, 0.36, 0.4, 0.46, pal[(j + 1) % pal.length].clone().multiplyScalar(0.96), 0.05);
    const g = S.blobGeo(0, 0.25, 9, -0.2); F.add(g, S.mat(0.15, 0.02, z + 0.55, 0, 0, 0, 0.55, 0.28, 0.42), C('#e4e0d4'), { jitter: 0.15 }); g.dispose();   // burnt lime raked out
  } },
  /** A roofless old croft: two gables, broken walls, a doorway and a fallen beam, the stone going back to the ground. */
  ruin: { size: [6.4, 4.2], solid: false, draw(F, s, rng, pal) {
    const [w, d] = [6.4, 4.2], t = 0.5, ch = 0.4;
    const run = (x0, z0, x1, z1, hf, skip) => {   // a double-faced wall whose top follows hf(u), stone by stone
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 0.6), ux = (x1 - x0) / L, uz = (z1 - z0) / L, P = (r, y, q) => [x0 + ux * r - uz * q, y, z0 + uz * r + ux * q], mid = (i, j) => (i + 0.5 + (j & 1) * 0.5) / n, has = (i, j) => { const u = mid(i, j); return i >= -(j & 1) && u > -0.01 && i < n && j * ch - 0.6 < hf(clamp(u, 0, 1)) && !(skip && skip(u, j * ch - 0.6)); };
      for (let j = 0; j < 12; j++) for (let i = -1; i < n; i++) if (has(i, j)) {
        const a = clamp((i + (j & 1) * 0.5) / n, 0, 1) * L, b = clamp((i + 1 + (j & 1) * 0.5) / n, 0, 1) * L; if (b - a < 0.02) continue; const y0 = -1.0 + j * ch, n0 = has(i, j + 1), n1 = has(i + (j & 1 ? 1 : -1), j + 1), y1 = y0 + ch + (n0 || n1 ? 0 : (rng() - 0.6) * 0.14), h = t / 2, e = 0.012, up = !(n0 && n1), c = pal[(rng() * pal.length) | 0].clone().multiplyScalar(0.8 + rng() * 0.22), g = c.clone(); if (up) g.lerp(MOSS, 0.25 + rng() * 0.4); if (y0 < 0.3) c.lerp(MOSS, 0.1 + rng() * 0.22);
        for (const q of [1, -1]) { const r = h + rng() * 0.035, A = P(a, y0, q * h), B = P(b, y0, q * h), D = P(b, y1, q * h), E = P(a, y1, q * h), A2 = P(a + e, y0 + e, q * (r + 0.004)), B2 = P(b - e, y0 + e, q * (r + 0.004)), D2 = P(b - e, y1 - e, q * (r + 0.004)), E2 = P(a + e, y1 - e, q * (r + 0.004)); if (q > 0) { F.quad(A, B, D, E, JOINT); F.quad(A2, B2, D2, E2, c); } else F.quad(B, A, E, D, g); }
        if (up) F.quad(P(a, y1, h + 0.036), P(b, y1, h + 0.036), P(b, y1, -h), P(a, y1, -h), g); if (!has(i + 1, j)) F.quad(P(b, y0, h), P(b, y0, -h), P(b, y1, -h), P(b, y1, h), c); if (!has(i - 1, j)) F.quad(P(a, y0, -h), P(a, y0, h), P(a, y1, h), P(a, y1, -h), c);
      }
    };
    const x = w / 2, z = d / 2; run(-x, -z - 0.25, -x, z + 0.25, (u) => 1.9 + 1.5 * (1 - Math.abs(u - 0.5) * 2), (u, y) => Math.abs(u - 0.5) < 0.1 && y > 0.7 && y < 1.5); run(x, z + 0.25, x, -z - 0.25, (u) => 1.2 + 1.3 * (1 - Math.abs(u - 0.62) * 2));
    run(x - 0.25, -z, -x + 0.25, -z, (u) => 1.6 - 1.0 * Math.sin(u * 3)); run(-x + 0.25, z, -0.6, z, (u) => 1.2 + u * 0.5); run(0.7, z, x - 0.25, z, (u) => 1.7 - Math.sin(u * 3) * 0.95);
    F.stone(0.05, 1.52, z, 2.0, 0.26, 0.5, pal[0].clone().multiplyScalar(1.02), 0.04); F.box(0.9, 0.6 + F.ground(0.9, -0.35) * 0.5, -0.35, 0.17, 0.17, 3.9, WD2, 0.3, 0.5); F.stone(0.05, 0, z + 0.05, 1.2, 0.2, 0.7, pal[1].clone().multiplyScalar(0.9), 0.08);   // the lintel still holds; a roof beam lies across the floor
    for (let i = 0; i < 11; i++) { const a = rng() * TAU, r = i < 6 ? 0.9 + rng() * 0.8 : 1; const px = i < 6 ? Math.sin(a) * r * 1.4 : (rng() < 0.5 ? -1 : 1) * (x + 0.45 + rng() * 0.3), pz = i < 6 ? Math.cos(a) * r * 0.7 - 0.5 : (rng() - 0.5) * d; F.stone(px, F.ground(px, pz) + 0.06, pz, 0.34 + rng() * 0.25, 0.3, 0.3 + rng() * 0.2, pal[i % pal.length].clone().multiplyScalar(0.82).lerp(MOSS, rng() * 0.35), 0.2, rng() * 3); }
  }, boxes: [[-3.2, 0, 0.3, 2.3], [3.2, 0, 0.3, 2.3], [0, -2.1, 3.2, 0.3], [-1.9, 2.1, 1.3, 0.3], [1.95, 2.1, 1.25, 0.3]] },
};

// ───────────────────────── plan geometry ─────────────────────────
const _s = [0, 0];
export function inPoly(pts, x, z) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const p = pts[i], q = pts[j], ax = p[0], az = p[1], bx = q[0], bz = q[1]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; } return c; }
export function edgeDist(pts, x, z) { let d = Infinity; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; d = Math.min(d, segDist(x, z, a[0], a[1], b[0], b[1], _s)); } return d; }
const boxOfPts = (pts, pad) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return [x0 - pad, x1 + pad, z0 - pad, z1 + pad]; };
const inBox = (B, x, z) => x >= B[0] && x <= B[1] && z >= B[2] && z <= B[3];
/** Is (x, z), with r m round it, on a plot, a building or a yard of the plan (not its paths: those are trails.js's)? */
export function inLand(plan, x, z, r = 0) {
  plan._fb ||= (plan.fields || []).map((f) => boxOfPts(f.pts, 6));
  for (let i = 0; i < plan._fb.length; i++) { const f = plan.fields[i]; if (inBox(plan._fb[i], x, z) && (inPoly(f.pts, x, z) || edgeDist(f.pts, x, z) < r + 0.7)) return true; }
  // (the buildings, yards and props as rows of plain numbers: asked for every plant of an island, their records of many shapes made a garbage object of each number read)
  const B = (plan._bn ||= Float64Array.from((plan.buildings || []).flatMap((b) => { const [w, d] = b.size || BUILD[b.kind].size; return [b.x, b.z, Math.cos(b.ry || 0), Math.sin(b.ry || 0), w / 2, d / 2]; })));
  for (let i = 0; i < B.length; i += 6) { const dx = x - B[i], dz = z - B[i + 1], c = B[i + 2], s = B[i + 3]; if (Math.abs(dx * c - dz * s) < B[i + 4] + r + 1 && Math.abs(dx * s + dz * c) < B[i + 5] + r + 1.6) return true; }
  const Y = (plan._yn ||= Float64Array.from((plan.yards || []).flatMap((y) => [y.x, y.z, y.r * 0.8]))), Q = (plan._pn ||= Float64Array.from((plan.props || []).flatMap((p) => (p.r ? [p.x, p.z, p.r] : []))));
  for (let i = 0; i < Y.length; i += 3) if ((x - Y[i]) ** 2 + (z - Y[i + 1]) ** 2 < (Y[i + 2] + r) ** 2) return true;
  for (let i = 0; i < Q.length; i += 3) if ((x - Q[i]) ** 2 + (z - Q[i + 1]) ** 2 < (Q[i + 2] + r + 0.5) ** 2) return true;
  return false;
}
/** Squared distance from (x, z) to the nearest of a flat list of segments [ax, az, dx, dz, 1 / length squared, ...]. */
function nearSeg2(E, x, z) { let best = 1e9; for (let k = 0; k < E.length; k += 5) { const px = x - E[k], pz = z - E[k + 1], dx = E[k + 2], dz = E[k + 3]; let t = (px * dx + pz * dz) * E[k + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px - dx * t, ez = pz - dz * t, d = ex * ex + ez * ez; if (d < best) best = d; } return best; }
/**
 * The plan's ground colours over the island's own: (x, z, h, ny, out) -> out. It runs for every terrain vertex, so the plan is sorted into
 * GRID m squares (each made the first time a point falls in it) that hold only what can touch them; away from the plots it is a box test.
 * A cropped plot keeps a grassy headland inside its boundary, and the ground is worn bare in gateways.
 */
export function landPaint(plan) {
  if (!plan) return (x, z, h, ny, out) => out;
  const GRID = 6, HD = GRID * Math.SQRT1_2, GRASS = C(GROUND.pasture[1]);
  const F = (plan.fields || []).map((f) => {
    const gk = f.ground || CROPS[f.crop]?.ground || 'pasture', g = GROUND[gk], a = f.rows ?? 0; let area = 0, per = 0; f.pts.forEach((p, i) => { const q = f.pts[(i + 1) % f.pts.length]; area += p[0] * q[1] - q[0] * p[1]; per += Math.hypot(q[0] - p[0], q[1] - p[1]); });
    const soil = /soil|cane/.test(gk) && f.crop; return { f, box: boxOfPts(f.pts, 1), A: C(g[0]), B: C(g[1]), k: f.cover ?? g[2], ca: Math.cos(a), sa: Math.sin(a), strips: f.strips || 0, head: soil ? Math.min(f.head ?? 1.3, Math.abs(area) / per * 0.3) : 0 };   // head: the headland's width (m), less in a small garden
  });
  const paths = (plan.paths || []).map((p) => ({ p: { pts: p.pts.length > 1 ? smoothPath(p.pts, TRAIL.sample, 4).filter((q, i, l) => i % 2 === 0 || i === l.length - 1) : p.pts }, c: C({ sand: '#d9c89a', grit: '#ccc5b2', soil: '#5a4a3c', coral: '#e8dabb' }[p.surface || 'grit'] || '#ccc5b2') }));   // along the same smoothed line as the trodden band trails.js lays
  const gates = []; for (const f of plan.fields || []) for (const g of f.gates || []) { const a = f.pts[g.e], b = f.pts[(g.e + 1) % f.pts.length]; if (!a || !b) continue; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, s = g.kind === 'stile' ? 0.5 : 1; gates.push({ x: a[0] + (b[0] - a[0]) * g.t, z: a[1] + (b[1] - a[1]) * g.t, ux: (b[0] - a[0]) / L, uz: (b[1] - a[1]) / L, a: 1 / ((g.w || 3) * 0.62 * s), c: 1 / (3.6 * s) }); }
  const all = [...F.map((q) => q.box), ...paths.map((q) => boxOfPts(q.p.pts, 3)), ...gates.map((g) => [g.x - 4, g.x + 4, g.z - 4, g.z + 4])]; for (const y of plan.yards || []) all.push([y.x - y.r, y.x + y.r, y.z - y.r, y.z + y.r]); for (const b of plan.buildings || []) all.push([b.x - 6, b.x + 6, b.z - 6, b.z + 6]);
  if (!all.length) return (x, z, h, ny, out) => out;
  const X0 = Math.min(...all.map((q) => q[0])), X1 = Math.max(...all.map((q) => q[1])), Z0 = Math.min(...all.map((q) => q[2])), Z1 = Math.max(...all.map((q) => q[3])), nx = Math.ceil((X1 - X0) / GRID) + 1, cells = new Array(nx * (Math.ceil((Z1 - Z0) / GRID) + 1)), WORN = C(plan.worn || '#a08a62');
  const segOf = (a, b) => [a[0], a[1], b[0] - a[0], b[1] - a[1], 1 / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1)];
  const make = (i, j) => {   // what a square can see: plots (with the boundary segments near it), worn ground and stretches of path
    const cx = X0 + (i + 0.5) * GRID, cz = Z0 + (j + 0.5) * GRID, near = (a, b, r) => { const m = HD + r + 0.001, ax = a[0], az = a[1], bx = b[0], bz = b[1]; if ((ax - cx > m && bx - cx > m) || (cx - ax > m && cx - bx > m) || (az - cz > m && bz - cz > m) || (cz - az > m && cz - bz > m)) return false; return segDist(cx, cz, ax, az, bx, bz, _s) < HD + r; }, c = { f: [], y: [], b: [], g: [], p: [] };
    for (const q of F) { const X = q.box; if (!(cx >= X[0] - HD && cx <= X[1] + HD && cz >= X[2] - HD && cz <= X[3] + HD)) continue; const E = [], V = q.f.pts; for (let k = 0; k < V.length; k++) { const a = V[k], b = V[(k + 1) % V.length]; if (near(a, b, 3)) E.push(...segOf(a, b)); } if (E.length || inPoly(q.f.pts, cx, cz)) c.f.push(q, E.length ? Float64Array.from(E) : null); }
    for (const y of plan.yards || []) if (Math.hypot(cx - y.x, cz - y.z) < y.r + HD) c.y.push(y); for (const b of plan.buildings || []) if (Math.abs(cx - b.x) < 12 && Math.hypot(cx - b.x, cz - b.z) < 6 + HD) c.b.push(b); for (const g of gates) if (Math.hypot(cx - g.x, cz - g.z) < 4 + HD) c.g.push(g);
    for (const q of paths) { const S2 = []; for (let k = 0; k + 1 < q.p.pts.length; k++) if (near(q.p.pts[k], q.p.pts[k + 1], 1.8)) S2.push(...segOf(q.p.pts[k], q.p.pts[k + 1])); if (S2.length) c.p.push(q.c, Float64Array.from(S2)); }
    return c.f.length || c.y.length || c.b.length || c.g.length || c.p.length ? c : null;
  };
  return (x, z, h, ny, out) => {
    if (x < X0 || x > X1 || z < Z0 || z > Z1 || h < 0.4) return out;
    const ci = ((x - X0) / GRID) | 0, cj = ((z - Z0) / GRID) | 0, id = cj * nx + ci; let c = cells[id]; if (c === undefined) c = cells[id] = make(ci, cj); if (c === null) return out;
    for (let i = 0; i < c.f.length; i += 2) {
      const q = c.f[i], E = c.f[i + 1]; if (E && !inPoly(q.f.pts, x, z)) continue;
      const e2 = E ? nearSeg2(E, x, z) : 81, e = e2 < 9 ? Math.sqrt(e2) : 9;
      const n = 0.5 + 0.5 * N(x * 0.06 + 3, z * 0.06 - 5), lie = ny > 0.8 ? 1 : sm(0.6, 0.8, ny); let t = n * 0.7, w = q.k * lie;
      if (q.strips) { const u = x * q.ca - z * q.sa; t = ((Math.floor(u / q.strips) & 1) ? 0.85 : 0.1) + 0.15 * n; }
      if (e < 3) { if (q.head) { const s = sm(q.head - 0.45, q.head + 0.45, e + 0.45 * N(x * 0.45, z * 0.45 + 7)); out.lerp(GRASS, 0.6 * lie * sm(0.1, 0.9, e) * (1 - s)); w *= s; } else w *= sm(0.2, 1.6, e); }
      if (t < 0) t = 0; else if (t > 1) t = 1; const A = q.A, B = q.B; out.r += (A.r + (B.r - A.r) * t - out.r) * w; out.g += (A.g + (B.g - A.g) * t - out.g) * w; out.b += (A.b + (B.b - A.b) * t - out.b) * w; break;
    }
    let w = 0; for (const y of c.y) { const d = Math.hypot(x - y.x, z - y.z); if (d < y.r) w = Math.max(w, sm(y.r, y.r * 0.45, d + 1.2 * N(x * 0.4, z * 0.4)) * 0.75); }
    for (const b of c.b) { const d = Math.hypot(x - b.x, z - b.z); if (d < 6) w = Math.max(w, sm(6, 3, d) * 0.6); }
    for (const g of c.g) { const dx = x - g.x, dz = z - g.z, u = (dx * g.ux + dz * g.uz) * g.a, v = (dz * g.ux - dx * g.uz) * g.c, d = Math.sqrt(u * u + v * v); if (d < 1) w = Math.max(w, sm(1, 0.35, d) * 0.72); }
    if (w > 0) out.lerp(WORN, w);
    for (let i = 0; i < c.p.length; i += 2) { const d2 = nearSeg2(c.p[i + 1], x, z); if (d2 < 3.24) out.lerp(c.p[i], 0.62 * sm(1.7, 0.45, Math.sqrt(d2))); }
    return out;
  };
}

// ───────────────────────── building the land ─────────────────────────
/** Take the island's own scatter (and the colliders of its trees and rocks) off the plots. */
function* clearPlots(K, plan, paths) {
  // a boulder beside a path or a gate whose collider reaches over the tread goes too
  const gates = (plan.fields || []).flatMap((f) => (f.gates || []).map((g) => { const a = f.pts[g.e], b = f.pts[(g.e + 1) % f.pts.length]; return [a[0] + (b[0] - a[0]) * g.t, a[1] + (b[1] - a[1]) * g.t]; }));
  const over = K.obstacles.filter((o) => o.r > 0.6 && (paths.some((T) => o.x > T.x0 - o.r - 1 && o.x < T.x1 + o.r + 1 && o.z > T.z0 - o.r - 1 && o.z < T.z1 + o.r + 1 && T.pts.some((p) => Math.hypot(p[0] - o.x, p[1] - o.z) < o.r + 0.6)) || gates.some((g) => Math.hypot(g[0] - o.x, g[1] - o.z) < o.r + 2.8)));
  const gone = [], R = TRAIL.hw + 0.7, onPath = (T, x, z) => x > T.x0 - 2 && x < T.x1 + 2 && z > T.z0 - 2 && z < T.z1 + 2 && distToTrail(T, x, z) < R, hit = (x, z, r) => inLand(plan, x, z, r) || paths.some((T) => onPath(T, x, z)) || over.some((o) => Math.abs(o.x - x) < 0.006 && Math.abs(o.z - z) < 0.006);
  for (const [, l] of K.sc.items) {
    let n = 0; for (let i = 0; i < l.length; i += 13) { if (i % 416 === 0 && K.pace.due()) { yield 'land'; K.pace.resume(); } if (hit(l[i], l[i + 2], 0.25)) { gone.push(l[i], l[i + 2]); continue; } if (n !== i) for (let k = 0; k < 13; k++) l[n + k] = l[i + k]; n += 13; }
    l.length = n;
  }
  if (over.length) { const S1 = new Set(over); K.obstacles = K.obstacles.filter((o) => !S1.has(o)); }
  if (!gone.length) return;
  const keys = new Set(); for (let i = 0; i < gone.length; i += 2) keys.add(gone[i].toFixed(2) + ',' + gone[i + 1].toFixed(2));
  K.obstacles = K.obstacles.filter((o) => !keys.has(o.x.toFixed(2) + ',' + o.z.toFixed(2)));
}
/** A plumb timber post at (x, z), its top h m over the ground, in the island's merged mesh (rails, gates: a post never leans with the slope). */
function landPost(K, x, z, ry, h = 1.15, w = 0.13) { const y = K.H(x, z) ?? 0, v = K.landRng(); S.box(K.builder, x, y + h / 2 - 0.25, z, w, h + 0.5, w, v < 0.5 ? WD : v < 0.8 ? WD2 : WM, ry); }
/** A pier of big stones where a wall ends or turns a corner: it covers the ends of the sections, so walls meet without a gap at any angle. */
function landPier(K, x, z, ry, pal, tall = 0) {
  const b = K.builder, H = K.H, rng = K.landRng; let y = Math.min(H(x, z) ?? 0, H(x + 0.4, z) ?? 0, H(x - 0.4, z) ?? 0, H(x, z + 0.4) ?? 0, H(x, z - 0.4) ?? 0) - 0.25; const top = (H(x, z) ?? 0) + WALL.h * 0.86 + tall, n = 2, h = (top - y) / n;
  for (let i = 0; i < n; i++) { const w = 0.76 - i * 0.03; pierStone(b, x, y + (i + 0.5) * h, z, w + (i & 1) * 0.06, h, w - (i & 1) * 0.04 + 0.03, ry + (rng() - 0.5) * 0.07, pal[(rng() * pal.length) | 0].clone().multiplyScalar(0.78 + rng() * 0.16)); }
  pierStone(b, x, top + 0.07, z, 0.84, 0.17, 0.82, ry + (rng() - 0.5) * 0.14, pal[(rng() * pal.length) | 0].clone().multiplyScalar(0.94), 0.08);
}
function pierStone(b, x, y, z, sx, sy, sz, ry, c, k = 0.06) { stone(b, S.mat(x, y, z, 0, ry, 0, sx, sy + 0.01, sz), c, k); }
/**
 * One boundary line from a to b with openings; writes the sections and their colliders. Sections share the ground's height at each joint and
 * are stretched to the slope's length, so tops and ends meet from one to the next on any hillside.
 */
function boundary(K, plan, kind, a, b, holes, rng, trails, tumble) {
  const H = K.H, L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1) return;
  const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, ry = Math.atan2(ux, uz), seg = kind === 'rail' ? RAIL.seg : WALL.seg, stone = plan.stone || ['#d8d4c8'], near = trails.filter((T) => Math.max(a[0], b[0]) > T.x0 - 2 && Math.min(a[0], b[0]) < T.x1 + 2 && Math.max(a[1], b[1]) > T.z0 - 2 && Math.min(a[1], b[1]) < T.z1 + 2), at = (s) => [a[0] + ux * s, a[1] + uz * s], ruin = kind === 'wall' ? clamp((tumble - 0.12) * 1.5, 0, 1) : 0, fall = Math.min(tumble, 0.3), low = (s) => (ruin ? 0.5 * ruin * patch(K, at(s), 11) : 0), hAt = (s) => (H(a[0] + ux * s, a[1] + uz * s) ?? 0) - low(s);   // low: an old wall has sunk and lost its top in long dips, not tooth by tooth
  const open = (s) => holes.some((h) => s > h[0] && s < h[1]) || near.some((T) => distToTrail(T, a[0] + ux * s, a[1] + uz * s) < TRAIL.hw + 0.55);
  // the stretches between openings, each filled with whole sections squeezed or stretched to fit
  const runs = []; let s0 = null; for (let s = 0; s <= L + 1e-6; s += 0.25) { const o = open(s); if (!o && s0 === null) s0 = s; if ((o || s + 0.25 > L) && s0 !== null) { const e = o ? s - 0.25 : L; if (e - s0 > 0.7) runs.push([s0, e]); s0 = null; } }
  const dip = kind === 'rail' ? 0.02 : 0.06;
  for (const [r0, r1] of runs) {
    const n = Math.max(1, Math.round((r1 - r0) / seg)), len = (r1 - r0) / n, bed = patch(K, at((r0 + r1) / 2), 3);
    for (let i = 0; i < n; i++) {
      const s = r0 + (i + 0.5) * len, [x, z] = at(s), h0 = hAt(s - len / 2), h1 = hAt(s + len / 2), hm = hAt(s);
      const fell = kind === 'wall' && rng() < fall && i > 0 && i < n - 1, k = Math.hypot(len, h1 - h0) / seg, y = (h0 + h1) / 2 - dip - Math.max(0, (h0 + h1) / 2 - hm - 0.25), flip = rng() < 0.5;
      const c = kind === 'wall' ? C(stone[((bed + i * 0.13 + rng() * 0.5) * stone.length | 0) % stone.length]).multiplyScalar(0.92 + rng() * 0.13) : new THREE.Color().setScalar(0.88 + rng() * 0.22);
      if (kind === 'wall') c.lerp(STAIN, 0.16 * patch(K, [x, z], 7));   // weathered and lichened in stretches, not stone by stone
      const key = kind === 'wall' ? (fell ? 'field-wallb' : K.landWallC && rng() < 0.4 ? 'field-wallc' : 'field-wall') : kind === 'hedge' ? 'field-hedge' : 'field-rail', tilt = -Math.atan2(h1 - h0, len);
      K.sc.add(key, x, y, z, { ry: ry + (flip ? Math.PI : 0), sz: k, sx: kind === 'hedge' ? 0.9 + rng() * 0.25 : 1, sy: kind === 'hedge' ? 0.85 + rng() * 0.3 : kind === 'wall' ? 0.98 + rng() * 0.04 : 1, tilt: flip ? -tilt : tilt, c });
      if (kind === 'rail') { const q = at(s - len / 2); if (postAt(K, q)) landPost(K, q[0], q[1], ry); }
    }
    for (let s = r0; s < r1 - 0.01; s += 12) { const e = Math.min(r1, s + 12), [x, z] = at((s + e) / 2); K.boxes.push({ x, z, hw: kind === 'rail' ? 0.12 : WALL.half, hd: (e - s) / 2, rot: ry, land: true, top: Math.max(H(...at(s)) ?? 0, H(...at(e)) ?? 0) + 1.1 }); }   // top: the camera sees over it
    if (kind === 'rail') { const q = at(r1); if (postAt(K, q)) landPost(K, q[0], q[1], ry); }
    if (kind === 'wall') for (const [s, end] of [[r0 + 0.2, r0 > 0.3], [r1 - 0.2, r1 < L - 0.3]]) if (end) { const q = at(s); if (postAt(K, q)) landPier(K, q[0], q[1], ry, K.landPal, -low(s)); }
  }
}
const STAIN = C('#a9a06c');
/** A smooth 0..1 value of the place, f waves per 100 m: patches of growth, weather and stone that hold together over a few metres. */
const patch = (K, p, f) => clamp(0.5 + 0.8 * fbm(p[0] * f * 0.01 + 11.3, p[1] * f * 0.01 - 4.1, 2), 0, 1);
/** True the first time a post, pier or corner is asked for within about 0.4 m of a spot (neighbouring plots share their corners). */
function postAt(K, q, tag = '') { const X = Math.round(q[0] * 2.5), Z = Math.round(q[1] * 2.5); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (K.landPosts.has(tag + (X + i) + ',' + (Z + j))) return false; K.landPosts.add(tag + X + ',' + Z); return true; }
/** The farm's small things that are set down on the ground, not dug in: how far each leans with the slope (0 plumb, 1 flat on it). */
const LIE = { barrow: 1, creels: 1, woodpile: 0.9, trough: 0.6, skep: 0, scarecrow: 0 };
/** Lay a prop on the ground at its middle, leaning share k of the slope both ways. */
function layOn(K, key, x, z, o, k) {
  const H = K.H, c = Math.cos(o.ry), sn = Math.sin(o.ry), e = 0.6, h = H(x, z) ?? 0, g = (ax, az) => Math.atan(((H(x + ax * e, z + az * e) ?? h) - (H(x - ax * e, z - az * e) ?? h)) / (2 * e)) * k;
  K.sc.add(key, x, h + 0.015, z, { ...o, tilt: -g(sn, c), tz: g(c, -sn) });
}
function* buildField(K, plan, f, trails, rng) {
  const H = K.H, n = f.pts.length, gates = f.gates || [], leafs = [], kindOf = (e) => (Array.isArray(f.edge) ? f.edge[e] : f.edge);
  for (let e = 0; e < n; e++) {
    const a = f.pts[e], b = f.pts[(e + 1) % n], kind = kindOf(e), L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, ry = Math.atan2(ux, uz);
    const mine = gates.filter((g) => g.e === e), holes = mine.map((g) => { const w = (g.kind === 'stile' ? 1.1 : g.w || 3) / 2; return [g.t * L - w, g.t * L + w]; });
    if (!kind) continue;
    const ends = [a, b].map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).sort().join('|'); if (K.landPosts.has(ends)) continue; K.landPosts.add(ends);   // two plots that both list the side they share: one wall
    boundary(K, plan, kind, a, b, holes, rng, trails, f.tumble ?? 0.04);
    for (const [i, g] of mine.entries()) {
      const s0 = holes[i][0] + (g.kind === 'stile' ? 0 : 0.2), x = a[0] + ux * s0, z = a[1] + uz * s0;
      if (g.kind === 'stile') { const mx = a[0] + ux * g.t * L, mz = a[1] + uz * g.t * L; K.sc.add('field-stile', mx, H(mx, mz) ?? 0, mz, { ry, c: C((plan.stone || ['#d8d4c8'])[0]) }); }
      else if (g.kind !== 'gap') {   // the leaf stands open into the plot, at the angle (95 to 130 degrees from shut) where the ground lets it swing, and follows the ground's fall
        const inward = inPoly(f.pts, x + uz * 1.5, z - ux * 1.5) ? 1 : -1, h0 = H(x, z) ?? 0; let gr = 0, best = Infinity, rise = 0;
        for (let q = 1.66; q < 2.3; q += 0.15) { const r = ry + inward * q, d = (H(x + Math.sin(r) * 2.6, z + Math.cos(r) * 2.6) ?? 0) - h0, m = (H(x + Math.sin(r) * 1.4, z + Math.cos(r) * 1.4) ?? 0) - h0, w = Math.abs(d) + 2 * Math.max(0, m - d / 2) + rng() * 0.12; if (w < best) { best = w; gr = r; rise = d; } }
        K.sc.add('field-gate', x, h0 - 0.02, z, { ry: gr, tilt: -clamp(Math.atan2(rise, 2.6), -0.32, 0.32) }); const tip = [x + Math.sin(gr) * 2.7, z + Math.cos(gr) * 2.7]; leafs.push([x, z, ...tip]);
        landPost(K, x - ux * 0.06, z - uz * 0.06, ry, 1.42, 0.17); landPost(K, a[0] + ux * (holes[i][1] - 0.17), a[1] + uz * (holes[i][1] - 0.17), ry, 1.3, 0.15);
        K.boxes.push({ x: x + Math.sin(gr) * 1.35, z: z + Math.cos(gr) * 1.35, hw: 0.08, hd: 1.35, rot: gr, land: true });
      }
    }
    if (K.pace.due()) { yield 'land'; K.pace.resume(); }
  }
  for (let e = 0; e < n; e++) {   // the corners: a pier, a bush or a post
    const p = f.pts[e], ks = [kindOf(e), kindOf((e + n - 1) % n)].filter(Boolean); if (!ks.length || trails.some((T) => distToTrail(T, p[0], p[1]) < TRAIL.hw + 0.8)) continue;
    const q = f.pts[(e + 1) % n], ry = Math.atan2(q[0] - p[0], q[1] - p[1]); if (gates.some((g) => { const u = f.pts[g.e], v = f.pts[(g.e + 1) % n]; return Math.hypot(u[0] + (v[0] - u[0]) * g.t - p[0], u[1] + (v[1] - u[1]) * g.t - p[1]) < 1.4; })) continue;
    if (ks.includes('wall')) {
      const o = f.pts[(e + n - 1) % n], bend = Math.abs(Math.atan2(Math.sin(ry - Math.atan2(p[0] - o[0], p[1] - o[1])), Math.cos(ry - Math.atan2(p[0] - o[0], p[1] - o[1])))), tb = clamp(((f.tumble ?? 0.04) - 0.12) * 1.5, 0, 1); if (ks.length === 2 && ks[0] === ks[1] && bend < 0.4) continue;   // a gentle bend needs no pier: the sections' cores lap it
      if (postAt(K, p)) landPier(K, p[0], p[1], ry, K.landPal, -0.5 * tb * patch(K, p, 11));
    } else if (ks.includes('hedge')) { if (postAt(K, p, 'h')) K.sc.add('field-hedge', p[0], (H(p[0], p[1]) ?? 0) - 0.1, p[1], { ry: ry + 0.8, sz: 0.55, sx: 1.05, sy: 1.02, c: new THREE.Color().setScalar(0.95 + rng() * 0.1) }); } else if (postAt(K, p)) landPost(K, p[0], p[1], ry, 1.22, 0.15);
  }
  const cr = CROPS[f.crop || f.sow]; if (!cr) return;
  const B = boxOfPts(f.pts, 0), a = f.rows ?? 0, dx = Math.sin(a), dz = Math.cos(a), cx = (B[0] + B[1]) / 2, cz = (B[2] + B[3]) / 2, R = Math.hypot(B[1] - B[0], B[3] - B[2]) / 2, row = f.row || cr.row, step = f.step || cr.step, jit = cr.jit ?? 0.12, margin = f.margin ?? (cr.r ? 2.2 : 1.6), even = f.even ?? 0, low = f.crop === 'greens' || f.crop === 'yams' || f.sow === 'sown', half = cr.r ? 0.3 : 0.7;
  const mids = gates.map((g) => { const p = f.pts[g.e], q = f.pts[(g.e + 1) % n]; return [p[0] + (q[0] - p[0]) * g.t, p[1] + (q[1] - p[1]) * g.t]; }), near = trails.filter((T) => T.x1 > B[0] - 2 && T.x0 < B[1] + 2 && T.z1 > B[2] - 2 && T.z0 < B[3] + 2), blds = (plan.buildings || []).filter((b) => b.x > B[0] - 6 && b.x < B[1] + 6 && b.z > B[2] - 6 && b.z < B[3] + 6), prs = (plan.props || []).filter((b) => b.x > B[0] - 2 && b.x < B[1] + 2 && b.z > B[2] - 2 && b.z < B[3] + 2);
  for (let u = -R; u <= R; u += row) for (let v = -R; v <= R; v += step) {
    const uu = u + (rng() - 0.5) * jit, vv = v + (rng() - 0.5) * jit * 1.6, x = cx + dz * uu + dx * vv, z = cz - dx * uu + dz * vv;
    if (!inBox(B, x, z) || !inPoly(f.pts, x, z) || edgeDist(f.pts, x, z) < margin || rng() < (f.thin ?? 0.05)) continue;
    const g = (1 - even) * fbm(x * 0.075 + 5.1, z * 0.075 + 2.7, 2);   // the soil's own patches: taller here, thin and yellow there, bare in the worst of it (field.even: 0..1 evens it out)
    if (!cr.r && g < -0.3 && rng() < (-0.3 - g) * 4) continue;
    if (near.some((T) => distToTrail(T, x, z) < TRAIL.hw + 0.7) || mids.some((m) => Math.hypot(m[0] - x, m[1] - z) < 3.4) || leafs.some((l) => segDist(x, z, l[0], l[1], l[2], l[3], _s) < half + 0.75)) continue;
    if (blds.some((b) => Math.hypot(b.x - x, b.z - z) < 4.5) || prs.some((p) => Math.hypot(p.x - x, p.z - z) < 1.3)) continue;
    const s = (cr.size[0] + rng() * (cr.size[1] - cr.size[0])) * (1 + 0.28 * clamp(g, -0.8, 0.6)), v0 = 0.88 + rng() * 0.24, dry = clamp(-g * 0.5, 0, 0.25);
    const o = { ry: cr.r ? rng() * TAU : a + (rng() < 0.5 ? Math.PI : 0) + (rng() - 0.5) * 0.2, s, c: new THREE.Color().setRGB(v0 * (0.95 + rng() * 0.12) * (1 + dry), v0, v0 * 0.95 * (1 - dry)) }
    if (low) layOn(K, cr.key, x, z, o, 1);   // low rows lie in the plane of the slope; tall crops stand plumb, on roots that reach down to it
    else if (K.sc.addOn(H, cr.key, x, z, o) !== null && cr.r) K.obstacles.push({ x, z, r: cr.r * s });
    if (K.pace.due()) { yield 'land'; K.pace.resume(); }
  }
}
/** Draw calls the plan's own props may need (near set, shadow set and look-alike of each key), to tell whether a second wall model fits. */
function planCalls(plan) {
  const keys = new Set((plan.props || []).map((p) => p.key)); for (const f of plan.fields || []) { for (const k of Array.isArray(f.edge) ? f.edge : [f.edge]) if (k) keys.add('field-' + k); if (CROPS[f.crop || f.sow]) keys.add(CROPS[f.crop || f.sow].key); for (const g of f.gates || []) if (g.kind !== 'gap') keys.add(g.kind === 'stile' ? 'field-stile' : 'field-gate'); }
  if (keys.has('field-wall')) keys.add('field-wallb'); let n = 2; for (const k of keys) { const d = PROPS[k]; n += d ? 1 + (d[2] ? 1 : 0) + (d[3] ? 1 : 0) : 2; } return n;
}
/** Build the island's plan. Returns (x, z, r) -> true on its plots (flora.js keeps its layers off them), or null when the island has no plan. */
export function* landDress(K, trails) {
  const plan = LANDS.get(K.I.id); if (!plan) return null;
  const H = K.H, rng = mulberry((K.I.seed || 1) * 6151 + 19), foot = (trails || []).filter((T) => T.footpath), pal = (plan.stone || ['#d8d4c8', '#c8c2b4', '#e2ded2']).map((c) => C(c)); while (pal.length < 2) pal.push(pal[0]);
  K.landRng = mulberry((K.I.seed || 1) * 733 + 5); K.landPal = pal; K.landPosts = new Set(); K.landWallC = plan.wallVariety ?? planCalls(plan) <= 28;
  yield* clearPlots(K, plan, foot);
  if (K.pace.due()) { yield 'land'; K.pace.resume(); }
  const b = K.builder, n0 = b.pos.length;
  for (const f of plan.fields || []) yield* buildField(K, plan, f, trails || [], rng);
  for (const s of plan.buildings || []) {
    const D = BUILD[s.kind]; if (!D) continue;
    const [w, d] = s.size || D.size, ry = s.ry || 0, c = Math.cos(ry), sn = Math.sin(ry); let hi = -Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) hi = Math.max(hi, H(s.x + i * w / 2 * c + j * d / 2 * sn, s.z - i * w / 2 * sn + j * d / 2 * c) ?? 0);
    const F = frameAt(K.builder, s.x, hi + (s.dy ?? 0.04), s.z, ry), y0 = hi + (s.dy ?? 0.04); F.ground = (lx, lz) => { const [x, z] = F.at(lx, lz); return (H(x, z) ?? y0) - y0; }; if (D.steps) { for (const _ of D.steps(F, s, rng, pal)) if (K.pace.due()) { yield 'land'; K.pace.resume(); } } else D.draw(F, s, rng, pal);
    const put = (lx, lz, hw, hd) => { const [x, z] = F.at(lx, lz); K.boxes.push({ x, z, hw, hd, rot: ry, land: true }); };
    if (D.boxes) for (const q of D.boxes) put(...q); else if (D.solid !== false) put(0, 0, w / 2 + 0.06, d / 2 + 0.06); else if (D.posts) for (const x of [-1, 1]) for (const z of [-1, 1]) K.obstacles.push({ x: F.at(x * (w / 2 - 0.1), z * (d / 2 - 0.1))[0], z: F.at(x * (w / 2 - 0.1), z * (d / 2 - 0.1))[1], r: 0.12 });
    if (K.pace.due()) { yield 'land'; K.pace.resume(); }
  }
  // the walls' piers, the posts and the buildings are a mesh of their own: in the island's merged mesh, which casts as a whole, every one was
  // drawn again in the sun's shadow box wherever it stood. A stand-in casts for those near the focus (the box reaches 90 m; a low sun lays it longer).
  if (b.pos.length > n0) {
    yield 'land'; K.pace.resume(); const g = yield* soupSteps(b.pos.splice(n0), b.col.splice(n0)); yield 'land'; K.pace.resume(); const m = new THREE.Mesh(g, S.mats().solid), h = shadowOnly(new THREE.BufferGeometry().setAttribute('position', g.attributes.position), S.mats().solid); b.sway.length = n0 / 3; b.lf.length = Math.min(b.lf.length, n0); b.nrm.length = Math.min(b.nrm.length, n0);
    m.name = 'isle-land'; h.name = 'shadow-isle-land'; m.receiveShadow = true; m.matrixAutoUpdate = false; h.count = 0; K.group.add(m, h); yield 'land'; K.pace.resume(); drawNear(K, h, 150); yield 'land'; K.pace.resume();   // (count: set with its first packing)
  }
  for (const p of plan.props || []) {
    const o = { ry: p.ry || 0, s: p.s || 1, sy: p.sy || 1, c: p.c ? C(p.c) : undefined }, lie = LIE[p.key];
    if (lie === undefined) K.sc.addOn(H, p.key, p.x, p.z, o); else layOn(K, p.key, p.x, p.z, o, lie); if (p.r) K.obstacles.push({ x: p.x, z: p.z, r: p.r }); }
  // the plant layers test their own spot, but the undergrowth they strew round a tree outside a wall can land inside it: refuse it here
  const sc = K.sc, addOn = sc.addOn; sc.addOn = function (H2, key, x, z, o) { return inLand(plan, x, z, 0) ? null : addOn.call(this, H2, key, x, z, o); };
  yield 'land';
  return (x, z, r) => inLand(plan, x, z, r);
}
