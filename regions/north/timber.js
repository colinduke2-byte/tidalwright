// Tidewright: how Ravenhithe is built, plank by plank (town.js calls these over its plain blocks): tarred upright boards with cover strips,
// painted lap boarding, coursed stone, slates in rows, turf that grows and hangs over the eaves, windows with bars, sills and curtains,
// plank doors with iron straps, and the damp ground and tussocks at a wall's foot. All of it is vertex colour in the island's one merged
// props mesh (shore.js Builder): no material and no draw call of its own. Nothing here moves a wall, a pane or anything you can bump into.
import * as S from '../../shore.js';
import { COL, loc, Quads } from './town-parts.js';

const C = S.C, SOIL = C('#3b352a'), GRASS = C('#4c6a34'), GRASSL = C('#6d8a48'), DRYL = C('#93874f'), CURTAIN = ['#d8cbb0', '#a8503f', '#7f97a4', '#c9a860'].map(C);
const FLOWERS = ['#e9d27a', '#f0ece0', '#c98aa8'].map(C);
const fr = (v) => v - Math.floor(v);
const rnd = (a, b = 0, c = 0) => fr(Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + 1.3) * 43758.5453);
const sh = (c, k) => c.clone().multiplyScalar(k), mixC = (a, b, t) => a.clone().lerp(b, t);

/** One side of a block w by dp standing at (x, z) turned ry: at(a, y, out) is a point a m along it from its middle, y high, out m proud of it. */
export function side(x, z, ry, w, dp, which) {
  const P = loc(x, z, ry), W = w / 2, D = dp / 2, f = which === 'f' || which === 'b', s = which === 'f' || which === 'r' ? 1 : -1;
  const uv = f ? (a, o) => P(a, s * (D + o)) : (a, o) => P(s * (W + o), a), p0 = uv(0, 0), p1 = uv(0, 1);
  return { half: f ? W : D, n: [p1[0] - p0[0], 0, p1[1] - p0[1]], at: (a, y, o = 0) => { const p = uv(a, o); return [p[0], y, p[1]]; } };
}
export const sides = (x, z, ry, w, dp) => ['f', 'b', 'r', 'l'].map((k) => side(x, z, ry, w, dp, k));
const DOWN = [0, -1, 0], UP = [0, 1, 0];
/** Upright boards, no two alike, a strip over each joint. top(a): the height at a (a gable). */
export function planks(Q, F, y0, top, col, seed, o = {}) {
  const T = typeof top === 'function' ? top : () => top, out = o.out ?? 0.015; let a = -F.half + (o.from ?? 0), i = 0; const end = o.to ?? F.half;
  while (a < end - 0.02) {
    const w = Math.min(end - a, 0.2 + 0.12 * rnd(seed, i, 1)), b = a + w, k = 0.78 + 0.5 * rnd(seed, i, 2), ya = Math.max(y0, T(a)), yb = Math.max(y0, T(b)), ym = Math.min(y0 + 0.45 + 0.25 * rnd(seed, i, 3), ya, yb);
    const c = sh(col, k), lo = mixC(sh(col, k * 0.62), COL.moss, 0.16), hi = sh(col, k * 0.86);
    Q.quad(F.at(a, y0, out), F.at(b, y0, out), F.at(b, ym, out), F.at(a, ym, out), F.n, lo, lo, c, c);
    if (Math.max(ya, yb) > ym + 0.02) Q.quad(F.at(a, ym, out), F.at(b, ym, out), F.at(b, yb, out), F.at(a, ya, out), F.n, c, c, hi, hi);
    if (b < end - 0.05 && i % (o.every ?? 1) === 0) { const s = sh(col, k * 1.22), e = sh(col, 0.5), p = out + 0.035, h = 0.028; Q.quad(F.at(b - h, y0, p), F.at(b + h, y0, p), F.at(b + h, yb, p), F.at(b - h, yb, p), F.n, s); Q.quad(F.at(b + h, y0, out + 0.004), F.at(b + h + 0.03, y0, out + 0.004), F.at(b + h + 0.03, yb, out + 0.004), F.at(b + h, yb, out + 0.004), F.n, e); }   // (the strip, and the shade beside it)
    a = b; i++;
  }
}
/** Lap boarding: level boards, each with its lower edge proud of the next and a line of shade under it; paint faded high and grubby low. */
export function laps(Q, F, y0, top, col, seed, o = {}) {
  const T = typeof top === 'function' ? top : null, yMax = T ? T(0) : top; let y = y0, i = 0;
  while (y < yMax - 0.03) {
    const h = Math.min(yMax - y, 0.19 + 0.02 * rnd(seed, i)), y1 = y + h; let hw = F.half; if (T && T(hw) < y1) { let lo = 0, hi = hw; for (let q = 0; q < 12; q++) { const m = (lo + hi) / 2; if (T(m) > y + h * 0.5) lo = m; else hi = m; } hw = lo; }
    if (hw > 0.1) {
      const cut = [-hw, hw * (rnd(seed, i, 1) * 0.9 - 0.45), hw], g = Math.max(0, 1 - (y - y0) / 0.9);
      Q.quad(F.at(-hw, y, 0.042), F.at(hw, y, 0.042), F.at(hw, y - 0.02, 0.004), F.at(-hw, y - 0.02, 0.004), DOWN, sh(col, 0.32));
      for (let k = 0; k < 2; k++) { const v = (0.88 + 0.2 * rnd(seed, i, 2 + k)) * (1 - 0.3 * g), c = mixC(sh(col, v), COL.moss, 0.14 * g), d = sh(c, 0.8); Q.quad(F.at(cut[k], y, 0.042), F.at(cut[k + 1], y, 0.042), F.at(cut[k + 1], y1, 0.012), F.at(cut[k], y1, 0.012), F.n, c, c, d, d); }
    }
    y = y1; i++;
  }
}
/** Coursed stone, each stone its own size, shade and stand. */
export function stones(Q, F, y0, y1, seed, o = {}) {
  const n = Math.max(1, Math.round((y1 - y0) / (o.h ?? 0.34))), h = (y1 - y0) / n, A = o.cols ?? [COL.stone, COL.stoneL, COL.stoneD];
  Q.quad(F.at(-F.half, y0, 0.012), F.at(F.half, y0, 0.012), F.at(F.half, y1, 0.012), F.at(-F.half, y1, 0.012), F.n, sh(COL.stoneD, 0.5));
  for (let r = 0; r < n; r++) { let a = -F.half, k = 0; while (a < F.half - 0.03) {
    let w = 0.38 + 0.5 * rnd(seed + r * 7, k); if (F.half - a - w < 0.25) w = F.half - a; const p = 0.03 + 0.045 * rnd(seed + r, k, 4), g = 0.018, low = r === 0 ? 0.78 : 1;
    const c = sh(A[Math.floor(rnd(seed + r * 3, k, 2) * A.length)], (0.84 + 0.3 * rnd(seed + r, k, 3)) * low), m = rnd(seed + r, k, 5) < 0.16 ? mixC(c, COL.moss, 0.45) : c, y = y0 + r * h;
    const L = a + g, R = a + w - g, B = y + g, U = y + h - g; Q.quad(F.at(L, B, p), F.at(R, B, p), F.at(R, U, p), F.at(L, U, p), F.n, sh(m, 0.88), sh(m, 0.88), sh(m, 1.06), sh(m, 1.06));
    Q.quad(F.at(L, U, p), F.at(R, U, p), F.at(R, U + g, 0.012), F.at(L, U + g, 0.012), UP, sh(m, 1.14)); a += w; k++; } }
}
/** Over a pane drawn by town.js windows(): bars, a sill, a drip board and a pair of curtains. The pane's own plane (where the lights glow) stays. */
export function windowTrim(Q, F, a, y, seed, o = {}) {
  const w = 0.36, h = 0.41, p = 0.15, T = COL.trim, bar = (a0, a1, y0, y1, d, c = T) => {
    Q.quad(F.at(a0, y0, d), F.at(a1, y0, d), F.at(a1, y1, d), F.at(a0, y1, d), F.n, c); Q.quad(F.at(a0, y1, d), F.at(a1, y1, d), F.at(a1, y1, 0.02), F.at(a0, y1, 0.02), UP, sh(c, 1.08)); Q.quad(F.at(a0, y0, d), F.at(a1, y0, d), F.at(a1, y0, 0.02), F.at(a0, y0, 0.02), DOWN, sh(c, 0.45)); };
  bar(a - 0.022, a + 0.022, y - h, y + h, p + 0.02); bar(a - w, a + w, y + 0.06, y + 0.1, p + 0.018);
  bar(a - 0.56, a + 0.56, y - 0.62, y - 0.53, 0.24, sh(T, 0.92)); bar(a - 0.55, a + 0.55, y + 0.53, y + 0.62, 0.2, sh(T, 0.96));
  if (rnd(seed, 3) < 0.75) { const c = CURTAIN[Math.floor(rnd(seed, 4) * 4)], d = p + 0.004; for (const s of [-1, 1]) Q.quad(F.at(a + s * w, y - h, d), F.at(a + s * (w - 0.1), y - h, d), F.at(a + s * (w - 0.2), y + h, d), F.at(a + s * w, y + h, d), F.n, sh(c, 0.7), sh(c, 0.95), c, sh(c, 0.75)); }
}
/** A plank door w wide from y0 to y1, with straps, a ring and a worn stone sill. */
export function door(Q, F, a, y0, y1, w, seed, col = COL.wood, p = 0.115) {
  const n = Math.max(4, Math.round(w / 0.2)); for (let i = 0; i < n; i++) { const c = sh(col, 0.7 + 0.35 * rnd(seed, i)), l = a - w / 2 + w * i / n, r = l + w / n - 0.012; Q.quad(F.at(l, y0, p), F.at(r, y0, p), F.at(r, y1, p), F.at(l, y1, p), F.n, sh(c, 0.7), sh(c, 0.7), c, c); }
  for (const y of [y0 + 0.35, y1 - 0.35]) Q.quad(F.at(a - w / 2, y - 0.035, p + 0.015), F.at(a + w * 0.32, y - 0.022, p + 0.015), F.at(a + w * 0.32, y + 0.022, p + 0.015), F.at(a - w / 2, y + 0.035, p + 0.015), F.n, COL.iron);
  const h = (y0 + y1) / 2 - 0.02; Q.quad(F.at(a + w * 0.33, h - 0.07, p + 0.03), F.at(a + w * 0.4, h - 0.07, p + 0.03), F.at(a + w * 0.4, h + 0.07, p + 0.03), F.at(a + w * 0.33, h + 0.07, p + 0.03), F.n, COL.iron);
}
/** One slope of a roof: at(u, t, up): u along the ridge, t 0 at the eave to 1 at the ridge, up m off the slope. L: its length up the slope. */
export function slope(x, z, ry, s, w, run, y, rise, eave, th) {
  const P = loc(x, z, ry), R = run + eave, L = Math.hypot(R, rise * R / run), ny = R / L, nh = (rise * R / run) / L;
  return { L, half: w / 2 + 0.25, n: [P(0, s)[0] - x, 1, P(0, s)[1] - z], at: (u, t, o = 0) => { const v = R * (1 - t), q = th + o, p = P(u, s * (v + nh * q)); return [p[0], y + rise * (1 - v / run) + ny * q, p[1]]; } };
}
export function slates(Q, R, col, colD, seed, o = {}) {
  const n = Math.max(3, Math.round(R.L / (o.h ?? 0.36))), sw = o.w ?? 0.44;
  for (let r = 0; r < n; r++) { const t0 = r / n - (r ? 0.012 : 0), t1 = (r + 1) / n; let u = -R.half - (r % 2) * sw / 2, k = 0;
    while (u < R.half - 0.01) { const a = Math.max(-R.half, u), b = Math.min(R.half, u + sw - 0.012), v = 0.8 + 0.42 * rnd(seed + r, k), c = mixC(sh(rnd(seed + r, k, 2) < 0.3 ? colD : col, v), COL.moss, rnd(seed + r, k, 3) < 0.09 ? 0.35 : 0), d = sh(c, 0.74), l = 0.035 + 0.012 * rnd(seed + r, k, 4);
      if (b > a + 0.02) Q.quad(R.at(a, t0, l), R.at(b, t0, l), R.at(b, t1, 0.012), R.at(a, t1, 0.012), R.n, c, c, d, d); u += sw; k++; } }
}
/** Living turf: uneven sods in patches of green and straw, blades standing on it, a fringe over the eave, a few flowers. */
export function turf(Q, R, seed, o = {}) {
  const top = o.to ?? 1, nu = Math.max(4, Math.round(R.half * 2 / 0.75)), nt = Math.max(3, Math.round(R.L * top / 0.75)), H = [], K = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nt; j++) { H.push(0.02 + 0.13 * rnd(seed + i, j) * (i % nu ? 1 : 0.3)); const m = rnd(seed + (i >> 1), j >> 1, 5), v = 0.82 + 0.36 * rnd(seed + i, j, 6); K.push(sh(m < 0.22 ? COL.turfDry : m < 0.6 ? COL.turf : mixC(COL.turf, GRASS, 0.6), v)); }
  const id = (i, j) => i * (nt + 1) + j, p = (i, j) => R.at(-R.half + 2 * R.half * i / nu, top * j / nt, H[id(i, j)]);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nt; j++) Q.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), R.n, K[id(i, j)], K[id(i + 1, j)], K[id(i + 1, j + 1)], K[id(i, j + 1)]);
  const blade = (u, t, h, lean, c) => { const a = R.at(u - 0.05, t, 0.03), b = R.at(u + 0.05, t, 0.03), e = R.at(u + lean, t, 0.03); e[1] += h; const m = [(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2]; Q.quad(a, b, e, m, R.n, sh(c, 0.7), sh(c, 0.7), c, sh(c, 0.7)); };
  const nb = Math.round(R.half * R.L * top * 2 * (o.blades ?? 1.6)); for (let k = 0; k < nb; k++) { const u = (rnd(seed, k, 11) * 2 - 1) * R.half, t = top * (0.03 + 0.95 * rnd(seed, k, 12)); blade(u, t, 0.12 + 0.2 * rnd(seed, k, 13), (rnd(seed, k, 14) - 0.5) * 0.2, rnd(seed, k, 15) < 0.35 ? DRYL : GRASSL); }
  for (let u = -R.half; u < R.half - 0.05; u += 0.2) { const k = Math.round(u * 50), a = R.at(u, 0.03, 0.05), b = R.at(u + 0.21, 0.03, 0.05), e = R.at(u + 0.1 + (rnd(seed, k, 8) - 0.5) * 0.12, -0.035, 0.0); e[1] -= 0.08 + 0.14 * rnd(seed, k, 7); const c = sh(rnd(seed, k, 9) < 0.4 ? COL.turfDry : COL.turf, 0.8 + 0.3 * rnd(seed, k, 10)); Q.quad(a, b, e, e, R.n, c, c, sh(c, 0.6), sh(c, 0.6)); }
  for (let k = 0; k < (o.flowers ?? 5); k++) { const u = (rnd(seed, k, 21) * 1.8 - 0.9) * R.half, t = top * (0.1 + 0.8 * rnd(seed, k, 22)), c = FLOWERS[k % 3], q = 0.045; Q.quad(R.at(u - q, t, 0.24), R.at(u + q, t, 0.24), R.at(u + q, t + 0.02, 0.24), R.at(u - q, t + 0.02, 0.24), R.n, c); }
}
/** The foot of a wall: a strip of damp dark earth with an uneven edge, and grass that has been missed along it. skip(a, F): true where a door is. */
export function foot(Q, list, H, seed, skip = () => false) {
  for (const [si, F] of list.entries()) { const n = Math.max(2, Math.round(F.half * 2 / 0.7)), row = []; for (let i = 0; i <= n; i++) { const a = -F.half + 2 * F.half * i / n, d = 0.25 + 0.3 * rnd(seed + si, i), p = F.at(a, 0, 0), q = F.at(a * (1 + d / F.half * (i % n ? 0 : 1)), 0, d); p[1] = H(p[0], p[2]) + 0.06; q[1] = H(q[0], q[2]) + 0.035; row.push([p, q]); }
    for (let i = 0; i < n; i++) Q.quad(row[i][0], row[i + 1][0], row[i + 1][1], row[i][1], UP, sh(SOIL, 0.6), sh(SOIL, 0.6), mixC(SOIL, GRASS, 0.75), mixC(SOIL, GRASS, 0.75));
    for (let i = 0; i < n * 3; i++) { const a = (rnd(seed + si, i, 2) * 2 - 1) * F.half; if (skip(a, si)) continue; const p = F.at(a, 0, 0.06 + 0.16 * rnd(seed + si, i, 3)), g = H(p[0], p[2]), h = 0.18 + 0.3 * rnd(seed + si, i, 4), c = rnd(seed + si, i, 5) < 0.25 ? DRYL : GRASSL, w = 0.05;
      const l = F.at(a - w, g, 0.12), r = F.at(a + w, g, 0.12), e = F.at(a + (rnd(seed, i, 6) - 0.5) * 0.24, g + h, 0.2); Q.quad(l, r, e, [(l[0] + r[0]) / 2, g, (l[2] + r[2]) / 2], F.n, sh(c, 0.6), sh(c, 0.6), c, sh(c, 0.6)); } }
}
