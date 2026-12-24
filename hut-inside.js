// What stands in an outpost's hut (outposts.js buildHut): the bunk, the iron stove, the table with its lamp, a shelf of stores, oilskins
// and rope on their pegs, a woven mat, the door folded back. It is part of the site's own merged mesh, so a hut still costs one draw.
// In steps (a generator), so nobody waits for it. B: the outpost Builder (round and skin give smooth sides), o: { F, box, W, fy, hw, hd, ridge, seed, COL, SKIP, jit, FIRE, LAMP }.
// The solid parts stand where outpostColliders has them, and the lamp where buildOutpostLights lights it.
import * as THREE from 'three';
const TAU = Math.PI * 2, C = (h) => new THREE.Color(h);
const OIL = C('#d9a62e'), OILD = C('#a97a1c'), GLASS = C('#9cc4b4'), JAR = [C('#c9bda2'), C('#8d5a3a'), C('#6f8a86')], LABEL = C('#efe6cd'), BREAD = C('#c08a4a'), COPPER = C('#b06a3c'), BRASS = C('#c39a45'), EMBER = C('#ffb04a'), SHADE = C('#4b3a2c'), ENAMEL = C('#e9e6dc');
export const HUT_GOODS = [OIL, OILD, GLASS, ...JAR, LABEL, BREAD, COPPER, BRASS, EMBER, ENAMEL];   // none of it wood (outposts.js outpostPalette)
export function* hutInside(B, o) {
  const { F, box, W, fy, hw, hd, ridge, seed, COL, SKIP, jit } = o, ends = SKIP.top | SKIP.bottom;
  const lathe = (lx, y, lz, prof, col, n = 14) => { const [x, z] = F(lx, lz); B.round(x, y, z, prof, col, n); };
  const tube = (P, r, col, n = 6) => { const R = [], m = P.length; for (let i = 0; i < m; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(m - 1, i + 1)], d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(0, 1, 0); if (Math.abs(d.y) > 0.9) u.set(1, 0, 0); const w = u.clone().cross(d).normalize(), v = d.clone().cross(w), ring = []; for (let k = 0; k < n; k++) { const q = k / n * TAU, c = Math.cos(q) * r, s = Math.sin(q) * r; ring.push(W(P[i][0] + w.x * c + v.x * s, P[i][1] + w.y * c + v.y * s, P[i][2] + w.z * c + v.z * s)); } R.push(ring); } B.skin(R, col); };
  const soft = (x, y, z, w, h, d, col, e = 3, n = 14, m = 6) => { const p = (c) => Math.sign(c) * Math.abs(c) ** (2 / e), R = []; for (let i = 0; i <= m; i++) { const b = -Math.PI / 2 + Math.PI * i / m, cb = Math.max(0.03, p(Math.cos(b))), r = []; for (let j = 0; j < n; j++) { const a = j / n * TAU; r.push(W(x + cb * p(Math.cos(a)) * w / 2, y + h / 2 + p(Math.sin(b)) * h / 2, z - cb * p(Math.sin(a)) * d / 2)); } R.push(r); } B.skin(R, col); };
  const ringOf = (x, y, z, r, t, col) => { const P = []; for (let k = 0; k <= 14; k++) { const a = k / 14 * TAU; P.push([x + Math.sin(a) * r, y + Math.cos(a) * r, z]); } tube(P, t, col, 6); };
  const jar = (x, y, z, r, h, c) => { lathe(x, y, z, [[0, r * 0.86], [h * 0.06, r], [h * 0.7, r], [h * 0.86, r * 0.72], [h, r * 0.74]], c, 12); lathe(x, y + h, z, [[0, r * 0.8], [h * 0.12, r * 0.8]], COL.dark, 10); };

  // the bunk: turned posts, a side board, two drawers' worth of dark under it, a tick mattress, a pillow, and the blanket over its edge
  for (const u of [-1.68, 0.12]) { for (const v of [0.72, 1.42]) lathe(u, fy, v, [[0, 0.036], [0.5, 0.04], [0.54, 0.03], [0.57, 0.046], [0.62, 0.036], [0.645, 0.012]], COL.dark, 10); box(u, fy + 0.4, 1.07, 0.035, 0.16, 0.66, COL.woodL); }
  box(-0.78, fy + 0.26, 0.72, 1.74, 0.16, 0.035, COL.woodL); box(-0.78, fy + 0.345, 0.715, 1.74, 0.02, 0.055, COL.wood, SKIP.bottom); box(-0.78, fy + 0.25, 1.08, 1.72, 0.04, 0.66, COL.dark, SKIP.bottom);
  soft(-0.78, fy + 0.27, 1.08, 1.74, 0.17, 0.68, COL.cloth, 7, 20, 6); soft(-1.4, fy + 0.41, 1.08, 0.36, 0.13, 0.54, COL.cloth, 3.4, 16, 6);
  { const R = [], N = 14, M = [[0.33, 1.405], [0.452, 1.38], [0.465, 1.2], [0.468, 1.0], [0.462, 0.82], [0.445, 0.735], [0.4, 0.692], [0.3, 0.684], [0.2, 0.688]]; const band = (i) => (i === 2 || i === 3 || i === 10 || i === 11 ? COL.cloth : i === 6 || i === 7 ? COL.woodL : COL.stripe), cs = []; for (let i = 0; i <= N; i++) { const u = -0.98 + 1.02 * i / N, k = Math.sin(i * 1.9 + seed) * 0.012, r = M.map(([y, v], j) => W(u, fy + y + (j > 6 ? k * 1.4 : k * 0.5), v - (j > 5 ? Math.abs(k) : 0))).reverse(); if (i && band(i) !== band(i - 1)) { R.push(r); cs.push(band(i - 1)); } R.push(r); cs.push(band(i)); }
    B.skin(R, cs, false); }
  yield;
  // the stove: a round belly on three legs, a rim, a door with the fire behind its bars, a flue with collars, a kettle on it
  for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + 0.5; tube([[1.3 + Math.sin(a) * 0.17, fy + 0.13, 1.02 + Math.cos(a) * 0.17], [1.3 + Math.sin(a) * 0.23, fy + 0.02, 1.02 + Math.cos(a) * 0.23]], 0.02, COL.iron, 6); }
  lathe(1.3, fy, 1.02, [[0.1, 0.16], [0.13, 0.2], [0.2, 0.235], [0.34, 0.25], [0.47, 0.235], [0.55, 0.2], [0.575, 0.2], [0.58, 0.245], [0.61, 0.25], [0.625, 0.235]], COL.iron, 20);
  box(1.3, fy + 0.34, 0.775, 0.23, 0.22, 0.03, COL.soot); for (let k = 0; k < 3; k++) box(1.3, fy + 0.285 + k * 0.05, 0.758, 0.15, 0.028, 0.012, k ? EMBER : o.FIRE); lathe(1.39, fy + 0.335, 0.752, [[0, 0.004], [0.006, 0.013], [0.02, 0.013], [0.026, 0.004]], BRASS, 8);
  lathe(1.3, fy + 0.62, 1.12, [[0, 0.072], [ridge + 0.3 - fy - 0.62, 0.072]], COL.iron, 12); for (const y of [0, 0.62, 1.24]) lathe(1.3, fy + 0.62 + y, 1.12, [[0, 0.084], [0.04, 0.084]], COL.soot, 12); lathe(1.3, ridge + 0.3, 1.12, [[0, 0.12], [0.03, 0.14], [0.09, 0.04]], COL.soot, 12);
  lathe(1.24, fy + 0.625, 0.94, [[0, 0.075], [0.02, 0.088], [0.07, 0.082], [0.105, 0.05], [0.112, 0.044], [0.122, 0.02], [0.14, 0.012], [0.15, 0.004]], COPPER, 14); tube([[1.165, fy + 0.665, 0.92], [1.135, fy + 0.69, 0.91], [1.115, fy + 0.735, 0.905]], 0.011, COPPER, 6); { const P = []; for (let k = 0; k <= 8; k++) { const a = k / 8 * Math.PI; P.push([1.24 + Math.cos(a) * 0.066, fy + 0.71 + Math.sin(a) * 0.09, 0.94]); } tube(P, 0.0055, COL.soot, 5); }
  for (let k = 0; k < 4; k++) tube([[1.02 + k * 0.045, fy + 0.03 + (k & 1) * 0.055, 1.24], [1.03 + k * 0.045, fy + 0.03 + (k & 1) * 0.055, 1.46]], 0.028, jit(COL.wood, 0.14, seed, k + 80), 8);   // split wood by it
  yield;
  // the table under the window: three boards on two trestles; the lamp, a mug, a loaf on a plate, a rolled chart
  for (let k = 0; k < 3; k++) box(1.375 + 0.146 * k, fy + 0.745, -0.35, 0.142, 0.04, 0.96, jit(COL.woodL, 0.08, seed + 5, k)); box(1.52, fy + 0.69, -0.35, 0.32, 0.06, 0.8, COL.wood, ends);
  for (const v of [-0.7, 0]) { for (const u of [1.4, 1.64]) lathe(u, fy, v, [[0, 0.028], [0.1, 0.034], [0.62, 0.03], [0.7, 0.036]], COL.dark, 8); box(1.52, fy + 0.2, v, 0.24, 0.045, 0.03, COL.dark); }
  const T = fy + 0.765; lathe(1.5, T, -0.62, [[0, 0.075], [0.03, 0.074], [0.045, 0.05], [0.055, 0.046]], BRASS, 14); lathe(1.5, fy + 0.82, -0.62, [[0, 0.04], [0.045, 0.057], [0.1, 0.05], [0.14, 0.036]], o.LAMP, 14); lathe(1.5, fy + 0.96, -0.62, [[0, 0.056], [0.012, 0.06], [0.04, 0.03], [0.055, 0.03], [0.062, 0.008]], BRASS, 12);
  for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.6, c = Math.cos(a), s = Math.sin(a); tube([[1.5 + c * 0.066, fy + 0.8, -0.62 + s * 0.066], [1.5 + c * 0.058, fy + 0.97, -0.62 + s * 0.058]], 0.0035, COL.iron, 4); } { const P = []; for (let k = 0; k <= 8; k++) { const a = k / 8 * Math.PI; P.push([1.5, fy + 0.975 + Math.sin(a) * 0.12, -0.62 + Math.cos(a) * 0.055]); } tube(P, 0.004, COL.iron, 4); }
  lathe(1.46, T, -0.38, [[0, 0.036], [0.005, 0.04], [0.085, 0.041], [0.088, 0.034], [0.06, 0.033]], ENAMEL, 14); { const P = []; for (let k = 0; k <= 6; k++) { const a = k / 6 * Math.PI; P.push([1.422 - Math.sin(a) * 0.026, T + 0.045 + Math.cos(a) * 0.024, -0.38]); } tube(P, 0.005, COL.stripe, 5); }
  lathe(1.52, T, -0.14, [[0, 0.06], [0.006, 0.09], [0.016, 0.115], [0.017, 0.1], [0.008, 0.07]], ENAMEL, 18); soft(1.52, T + 0.008, -0.14, 0.12, 0.075, 0.17, BREAD, 2.4, 12, 6); tube([[1.68, T + 0.022, -0.5], [1.68, T + 0.022, 0.06]], 0.02, LABEL, 10); tube([[1.68, T + 0.022, -0.24], [1.68, T + 0.022, -0.2]], 0.0225, COL.stripe, 10);
  yield;
  // a stool half under it
  lathe(1.2, fy, -0.36, [[0.42, 0.12], [0.43, 0.145], [0.455, 0.15], [0.465, 0.14]], COL.woodL, 16); for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + 0.4; tube([[1.2 + Math.sin(a) * 0.09, fy + 0.43, -0.36 + Math.cos(a) * 0.09], [1.2 + Math.sin(a) * 0.14, fy + 0.02, -0.36 + Math.cos(a) * 0.14]], 0.015, COL.dark, 7); }
  yield;
  // the stores on a shelf over the bunk, on two brackets
  const sy = fy + 1.34, sz = hd - 0.18; box(-0.72, sy, sz, 1.5, 0.03, 0.2, COL.woodL); box(-0.72, sy + 0.03, sz - 0.092, 1.5, 0.03, 0.014, COL.wood); for (const u of [-1.32, -0.12]) { box(u, sy - 0.09, hd - 0.1, 0.03, 0.16, 0.035, COL.dark); B.strut(W(u, sy - 0.15, hd - 0.1), W(u, sy - 0.02, sz - 0.06), 0.022, COL.dark); }
  jar(-1.36, sy + 0.015, sz, 0.058, 0.17, JAR[0]); jar(-1.22, sy + 0.015, sz + 0.01, 0.05, 0.13, GLASS); jar(-1.08, sy + 0.015, sz, 0.062, 0.2, JAR[1]);
  for (const [u, y, c] of [[-0.93, 0, COL.stripe], [-0.82, 0, BRASS], [-0.875, 0.1, COL.cloth]]) { lathe(u, sy + 0.015 + y, sz, [[0, 0.046], [0.003, 0.048], [0.022, 0.048], [0.024, 0.0485], [0.074, 0.0485], [0.077, 0.048], [0.095, 0.048], [0.098, 0.044]], [ENAMEL, ENAMEL, ENAMEL, c, c, ENAMEL, ENAMEL, ENAMEL], 14); }
  for (let k = 0; k < 4; k++) box(-0.68 + k * 0.043, sy + 0.105, sz + 0.01, 0.036, 0.18 - (k & 1) * 0.02, 0.12, [COL.stripe, OILD, COL.dark, JAR[2]][k], SKIP.bottom);   // four old logbooks
  { const [x, z] = [-0.36, sz]; const P = []; for (let k = 0; k <= 36; k++) { const a = k / 36 * TAU * 3, h = k / 36 * 0.075; P.push([x + Math.sin(a) * 0.078, sy + 0.03 + h, z + Math.cos(a) * 0.066]); } tube(P, 0.0135, COL.rope, 6); }
  jar(-0.16, sy + 0.015, sz, 0.052, 0.15, JAR[2]);
  yield;
  // on the pegs by the bunk's foot: an oilskin and its hat; a coil and a life ring on the wall by the door
  box(0.66, fy + 1.62, hd - 0.075, 0.62, 0.07, 0.025, COL.wood); for (const u of [0.42, 0.66, 0.9]) tube([[u, fy + 1.62, hd - 0.08], [u, fy + 1.635, hd - 0.15]], 0.011, COL.dark, 6);
  { const R = []; for (const [y, w, d] of [[1.6, 0.05, 0.03], [1.56, 0.13, 0.045], [1.48, 0.19, 0.055], [1.2, 0.17, 0.06], [0.9, 0.2, 0.07], [0.72, 0.225, 0.075]]) { const r = []; for (let j = 0; j < 18; j++) { const a = j / 18 * TAU, f = 1 + 0.1 * Math.sin(a * 5) * (1.6 - y); r.push(W(0.44 + Math.cos(a) * w * f, fy + y, hd - 0.14 - Math.sin(a) * d * f)); } R.push(r); } B.skin(R, (i) => (i > 3 ? OILD : OIL)); for (const s of [-1, 1]) tube([[0.44 + s * 0.14, fy + 1.5, hd - 0.15], [0.44 + s * 0.2, fy + 1.3, hd - 0.16], [0.44 + s * 0.215, fy + 1.04, hd - 0.17]], 0.045, OIL, 9); for (let k = 0; k < 3; k++) box(0.44, fy + 1.4 - k * 0.17, hd - 0.207, 0.05, 0.018, 0.012, SHADE); }
  { const [x, y, z] = [0.9, fy + 1.5, hd - 0.15], R = []; for (const [r, h] of [[0.17, 0], [0.12, 0.012], [0.09, 0.03], [0.085, 0.09], [0.05, 0.115], [0.004, 0.12]]) { const q = []; for (let j = 0; j < 16; j++) { const a = j / 16 * TAU; q.push(W(x + Math.cos(a) * r, y + Math.sin(a) * r * 1.05 - (h ? 0 : 0.01), z + 0.045 - h)); } R.push(q); } B.skin(R, OIL); }
  for (const r of [0, 0.02, 0.04]) ringOf(0.92, fy + 1.32, -hd + 0.12 + r * 0.5, 0.15 - r, 0.013, COL.rope);
  yield;
  // a crate by the door, slats with gaps, a folded net and two floats on it
  { const x = 1.5, z = -1.16, w = 0.42, d = 0.34; box(x, fy + 0.17, z, w - 0.04, 0.3, d - 0.04, SHADE, SKIP.bottom); for (let k = 0; k < 3; k++) for (const s of [-1, 1]) { const c = jit(COL.woodL, 0.12, seed + s, k); box(x, fy + 0.06 + k * 0.115, z + s * d / 2, w, 0.095, 0.018, c); box(x + s * w / 2, fy + 0.06 + k * 0.115, z, 0.018, 0.095, d - 0.02, c); } for (let k = 0; k < 4; k++) box(x - w / 2 + 0.05 + k * 0.107, fy + 0.345, z, 0.095, 0.016, d + 0.02, jit(COL.woodL, 0.1, seed, k + 40)); for (const a of [-1, 1]) for (const b of [-1, 1]) box(x + a * (w / 2 - 0.03), fy + 0.17, z + b * (d / 2 + 0.013), 0.05, 0.33, 0.012, COL.wood); soft(x + 0.02, fy + 0.353, z, 0.32, 0.1, 0.26, COL.basket, 2.6, 14, 6); for (const [u, v, c] of [[-0.05, 0.02, COL.stripe], [0.08, -0.03, OIL]]) lathe(x + u, fy + 0.435, z + v, [[0, 0.02], [0.015, 0.045], [0.045, 0.056], [0.075, 0.045], [0.09, 0.02], [0.094, 0.004]], c, 12); }
  yield;
  // the mat: a plait of rope with bands and a fringe
  { const x0 = -0.85, w = 1.5, n = 15; for (let k = 0; k < n; k++) box(x0 + (k + 0.5) * w / n, fy + 0.012, -0.2, w / n - 0.008, 0.025, 0.85 - (k & 1) * 0.012, k === 2 || k === 3 || k === 11 || k === 12 ? COL.stripe : jit(COL.rope, 0.09, seed + 9, k), SKIP.bottom); box(-0.1, fy + 0.008, -0.2, w, 0.014, 0.84, COL.dark, SKIP.bottom); for (let k = 0; k < 14; k++) for (const s of [-1, 1]) box(-0.1 + s * (w / 2 + 0.03), fy + 0.008, -0.59 + k * 0.06, 0.06, 0.012, 0.016, COL.cloth, SKIP.bottom); }
  yield;
  // the door folded back: four boards, two ledges and a brace, strap hinges and a ring
  for (let k = 0; k < 4; k++) box(-0.79 - 0.27 * k, fy + 0.97, -hd + 0.11, 0.262, 1.9, 0.045, jit(COL.woodL, 0.1, seed + 3, k)); for (const y of [0.35, 1.55]) box(-1.19, fy + y, -hd + 0.147, 1.02, 0.11, 0.03, COL.dark); B.strut(W(-1.62, fy + 1.49, -hd + 0.147), W(-0.76, fy + 0.41, -hd + 0.147), 0.1, COL.dark, 0.028); ringOf(-1.6, fy + 0.96, -hd + 0.15, 0.045, 0.008, COL.iron);
  yield;
  // a skirting board along the walls that show
  for (const [x, z, w, d] of [[0, hd - 0.055, 3.4, 0.022], [-hw + 0.055, 0, 0.022, 2.8], [hw - 0.055, 0, 0.022, 2.8]]) box(x, fy + 0.06, z, w, 0.11, d, COL.wood, SKIP.bottom);
}
