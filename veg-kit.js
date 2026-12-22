// Tidewright vegetation kit: how plants are spread and varied. Pure maths and colours (no scene objects), so islands can use it while they
// plan a build. shore.js scatterLand uses the same pieces by default; call them directly for finer control.
//
//   clumpField(x, z, seed, scale)      0..1 smooth patchiness: high inside a grove or thicket, low in a clearing. scale = metres per patch.
//   poissonCluster(rng, box, o)        (o.seeds: known good spots to start from)  centres of groves: a Poisson-disc scatter (no two closer than o.minDist), then o.kids points round each
//                                      centre with a Gaussian spread (o.spread m). Returns [{ x, z, w }] (w: 0..1 weight of the grove).
//   seaBias(I, H, x, z)                0..1: how much a spot reads from the sea (low, near the island's rim and facing outward). Multiply a
//                                      density by (0.45 + 0.9 * seaBias) to thicken the shore and thin the middle; the camera mostly sees the first
//                                      few hundred metres of a coast, and the foliage LOD (foliage.js) and shadowNear keep the cost flat.
//   treeVariation(rng, o)              { s, sx, sy, sz, tilt, tz, c } for one tree or bush: size from a skewed range (many small, a few big),
//                                      a little lean, a little squash, and its own tint. o: { min, max, skew, lean, tint }.
//   palmSize(rng, kind)                scale for palm0..palm3 so heights are real: young palms 4 to 7 m, mature 9 to 14 m, old tall 14 to 19 m.
//   tint(rng, spread, warm)            Color near white, for instance colours: brightness 1 +- spread, a warm (yellow) to cool (blue-green) shift.
//   UNDER                              which ground cover grows under which tree ({ key, n, r }): shore.js scatterLand adds it where a tree is placed.
import * as THREE from 'three';
import { TAU, fbm, sm, clamp } from './islands/common.js';

export const clumpField = (x, z, seed = 0, scale = 40) => clamp(0.5 + 0.9 * fbm(x / scale + seed * 7.3, z / scale - seed * 3.1, 3), 0, 1);

export function poissonCluster(rng, box, o = {}) {
  const minDist = o.minDist ?? 60, spread = o.spread ?? 14, kids = o.kids ?? 8, tries = o.tries ?? 40, max = o.max ?? 200, accept = o.accept ?? (() => true);
  const cell = minDist / Math.SQRT2, nx = Math.ceil((box.x1 - box.x0) / cell) + 1, nz = Math.ceil((box.z1 - box.z0) / cell) + 1, grid = new Int32Array(nx * nz).fill(-1);
  const P = [], act = [];
  const cellOf = (x, z) => [Math.floor((x - box.x0) / cell), Math.floor((z - box.z0) / cell)];
  const ok = (x, z) => {
    if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1 || !accept(x, z)) return false;
    const [ci, cj] = cellOf(x, z);
    for (let i = Math.max(0, ci - 2); i <= Math.min(nx - 1, ci + 2); i++) for (let j = Math.max(0, cj - 2); j <= Math.min(nz - 1, cj + 2); j++) { const k = grid[j * nx + i]; if (k >= 0 && (P[k].x - x) ** 2 + (P[k].z - z) ** 2 < minDist * minDist) return false; }
    return true;
  };
  const put = (x, z) => { const [ci, cj] = cellOf(x, z); grid[cj * nx + ci] = P.length; P.push({ x, z, w: 0.4 + 0.6 * rng() }); act.push(P.length - 1); };
  for (const q of o.seeds ?? []) if (ok(q.x, q.z)) put(q.x, q.z);   // known good spots (a thin island's shore), when the box is mostly sea
  for (let t = 0; t < 30 && !P.length; t++) { const x = box.x0 + rng() * (box.x1 - box.x0), z = box.z0 + rng() * (box.z1 - box.z0); if (ok(x, z)) put(x, z); }
  while (act.length && P.length < max) {
    const ai = (rng() * act.length) | 0, p = P[act[ai]]; let found = false;
    for (let t = 0; t < tries; t++) { const a = rng() * TAU, d = minDist * (1 + rng()), x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d; if (ok(x, z)) { put(x, z); found = true; break; } }
    if (!found) act.splice(ai, 1);
  }
  const out = [];
  for (const c of P) {
    out.push({ x: c.x, z: c.z, w: c.w });
    const n = Math.round(kids * (0.5 + c.w));
    for (let i = 0; i < n; i++) { const g = Math.sqrt(-2 * Math.log(1 - rng() * 0.999)) * spread * 0.5, a = rng() * TAU, x = c.x + Math.sin(a) * g, z = c.z + Math.cos(a) * g; if (accept(x, z) && x > box.x0 && x < box.x1 && z > box.z0 && z < box.z1) out.push({ x, z, w: c.w * (1 - clamp(g / (spread * 1.5), 0, 0.8)) }); }
  }
  return out;
}

/** 0..1: how much (x, z) is seen from the sea. I: { x, z, r }, H: ground height. */
export function seaBias(I, H, x, z) {
  const dx = x - I.x, dz = z - I.z, d = Math.hypot(dx, dz) || 1, h = H(x, z) ?? 0;
  const rim = sm(0.3, 0.95, d / I.r);                                   // the outer ring of the island
  const low = 1 - sm(6, 40, h);                                         // low ground shows against the water, high ground against the sky
  const e = 3, gx = ((H(x + e, z) ?? h) - (H(x - e, z) ?? h)) / (2 * e), gz = ((H(x, z + e) ?? h) - (H(x, z - e) ?? h)) / (2 * e);
  const face = clamp(0.5 - 0.6 * (gx * dx + gz * dz) / d, 0, 1);       // downhill points outward: the slope faces the sea
  return clamp(0.5 * rim + 0.25 * low + 0.25 * face, 0, 1);
}

/** Instance colour near white: brightness 1 +- spread, warm (r up, b down) or cool by +- warm. */
export function tint(rng, spread = 0.14, warm = 0.1, out = new THREE.Color()) {
  const b = 1 + (rng() - 0.5) * 2 * spread, w = (rng() - 0.5) * 2 * warm;
  return out.setRGB(b * (1 + w), b * (1 + w * 0.15), b * (1 - w * 1.2));
}

/** One plant's variation: o.min..o.max size (skew > 1: more small ones), o.lean (rad), o.tint [spread, warm]. */
export function treeVariation(rng, o = {}) {
  const lo = o.min ?? 0.8, hi = o.max ?? 1.4, k = lo + Math.pow(rng(), o.skew ?? 1.6) * (hi - lo), lean = o.lean ?? 0.07;
  const sq = 1 + (rng() - 0.5) * 0.24;
  return { s: k, sx: sq, sz: 1 / sq, sy: 1 + (rng() - 0.5) * 0.2, tilt: (rng() - 0.5) * 2 * lean, tz: (rng() - 0.5) * 2 * lean, c: tint(rng, o.tint?.[0] ?? 0.14, o.tint?.[1] ?? 0.1) };
}

/** Scale for a palm key so its height is real (palm0..palm3 stand about 8.5, 11, 6 and 13 m at scale 1). */
export function palmSize(rng, key = 'palm0') {
  const r = rng(), base = { palm0: [0.85, 1.25], palm1: [0.85, 1.35], palm2: [0.8, 1.2], palm3: [0.8, 1.4] }[key] ?? [0.9, 1.3];
  return base[0] + Math.pow(r, 1.3) * (base[1] - base[0]);
}

/** Ground cover under a tree: which key, how many (n [min, max]) within which radii (m, scaled by the tree's size). */
export const UNDER = {
  palm0: { key: 'undergrowthA', n: [2, 4], r: [1.2, 4.2], minH: 1.0 }, palm1: { key: 'undergrowthA', n: [2, 4], r: [1.4, 4.6], minH: 1.0 },
  palm2: { key: 'undergrowthA', n: [1, 3], r: [1.0, 3.4], minH: 1.0 }, palm3: { key: 'undergrowthA', n: [2, 5], r: [1.6, 5.0], minH: 1.0 },
  pine: { key: 'undergrowthB', n: [2, 4], r: [1.2, 3.8], minH: 0.6 }, windtree: { key: 'undergrowthB', n: [2, 3], r: [1.2, 3.4], minH: 0.6 },
  deadtree: { key: 'undergrowthB', n: [1, 2], r: [1.0, 2.6], minH: 0.6 },
};

/**
 * Driftwood Key's building plots (home.js PLOTS, plus the claim post), the settler plots (settlers.js PLOTS) and the carving stones
 * (carvings.js): [x, z, radius m] kept clear of new plants and trails (flora.js, trails.js). Kept here, a plain table, so neither has
 * to load those modules; tests/flora/node.mjs checks it against all three.
 */
export const HOME_CLEAR = [
  // (S-10, Phase 14: each plot's half diagonal plus about 3 m of yard, so a built workshop, ice house or net loft is not lost in sea grape)
  [11, -12, 7.5], [-8, -14, 7], [-1, -4, 4], [-11, 15, 7.5], [25, 4, 6], [37, 8, 7.5], [25, 27, 6.5], [33, 19.5, 7], [39, 28, 6],
  [53, 23, 9], [19, 41, 8], [-14, 39, 6], [-5, -21, 4],
  // the settler plots (settlers.js PLOTS): half the diagonal of the biggest house a plot takes (SIZE_DIM) plus 1.5 m of yard
  [32, -17, 5.9], [42, -5, 5.0], [-24, -6, 5.0], [-38, 3, 4.3], [-35, 18, 5.0], [-26, 31, 5.9], [-3, 33, 5.0], [7, 34, 5.0], [22, -15, 4.3],
  [-27, 10, 5.9], [21, -4, 5.0],
  // the two carving stones on the Key (carvings.js), at their present sites and where the layout pass moves them
  [-34, -16, 2.5], [38, -22, 2.5], [-32.5, -21.5, 2.5], [41.5, -20.5, 2.5],
];
/** The jetty, the boat shed and the aquarium stand on the beach itself: [x, z, ry, half width, back, front (m)] of the ground each covers at its biggest (home.js
 *  PLOTS and its drawings). Shore rocks and palms keep off it; offShorePlots(x, z) -> null, or the nearest free place to its side [x, z]. */
export const SHORE_PLOTS = [[39, 28, 0.57, 2.6, -4, 40], [53, 23, 0.57, 4.6, -8, 12], [19, 41, 0.57, 6.2, -9, 8]];
export function offShorePlots(x, z, pad = 0) {
  for (const [px, pz, ry, hw, z0, z1] of SHORE_PLOTS) {
    const c = Math.cos(ry), s = Math.sin(ry), dx = x - px, dz = z - pz, u = dx * c - dz * s, v = dx * s + dz * c;
    if (Math.abs(u) < hw + pad && v > z0 - pad && v < z1 + pad) { const q = (hw + pad + 0.01) * (u < 0 ? -1 : 1) - u; return [x + q * c, z - q * s]; }
  }
  return null;
}
