// Tidewright: how Brightwater is built, close up (village.js draws these over its plain blocks): twilled mats of split palm on the walls,
// upright boards in worn paint, blocks of coral stone in lime, palm thatch laid course over course with a ragged edge, windows with a
// lattice, a sill and a shutter, a painted lintel, sennit lashings. All of it is vertex colour in one mesh of its own (village.js
// 'brightwater-skin', shore.js mats().solid), drawn only near the village. Nothing here moves a wall, a lit pane or anything you can bump into.
import * as THREE from 'three';
import * as S from '../../shore.js';

const C = S.C, fr = (v) => v - Math.floor(v);
export const rnd = (a, b = 0, c = 0) => fr(Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + 1.3) * 43758.5453);
const sh = (c, k) => c.clone().multiplyScalar(k), mix = (a, b, t) => a.clone().lerp(b, t);
export const TONE = {
  palm: C('#e0c68d'), palmD: C('#b8955b'), palmG: C('#a9a565'), foot: C('#7a6038'), bare: C('#9b8468'), dark: C('#2a231d'), post: C('#6e4a30'), postL: C('#94694a'),
  coral: C('#ece2ca'), coralB: C('#d8cbae'), coralC: C('#e6c3ad'), lime: C('#a89a80'), thatch: C('#c9a869'), thatchL: C('#e0c486'), thatchD: C('#8f7040'), ridge: C('#7a5c34'),
  white: C('#f1e8d4'), red: C('#b5432f'), blue: C('#2f7f94'), yellow: C('#e6b544'), sennit: C('#d8c08c'), cloth: ['#e8e0c8', '#c2593c', '#3f8fa0', '#e0a83e', '#8e4f34'].map(C),
};
const DOWN = [0, -1, 0], UP = [0, 1, 0];

/** Triangles straight into a shore.js Builder, each turned to face along n. */
export class Skin {
  constructor(b) { this.b = b; }
  tri(a, b, c, n, ca, cb = ca, cc = cb) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0) { let t = b; b = c; c = t; t = cb; cb = cc; cc = t; }
    this.b.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); this.b.col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b); this.b.sway.push(0, 0, 0);
  }
  quad(a, b, c, d, n, ca, cb = ca, cc = ca, cd = cb) { this.tri(a, b, c, n, ca, cb, cc); this.tri(a, c, d, n, ca, cc, cd); }
}

const loc = (x, z, ry) => { const fx = Math.sin(ry), fz = Math.cos(ry), rx = Math.cos(ry), rz = -Math.sin(ry); return (u, v) => [x + rx * u + fx * v, z + rz * u + fz * v]; };
/** The four sides of a block w by dp at (x, z) turned ry, front, back, right, left: at(a, y, out) is a point a m along the side from its middle. */
export function sides(x, z, ry, w, dp) {
  const P = loc(x, z, ry), W = w / 2, D = dp / 2;
  return ['f', 'b', 'r', 'l'].map((k) => {
    const f = k === 'f' || k === 'b', s = k === 'f' || k === 'r' ? 1 : -1, uv = f ? (a, o) => P(a, s * (D + o)) : (a, o) => P(s * (W + o), a), p0 = uv(0, 0), p1 = uv(0, 1);
    return { k, half: f ? W : D, n: [p1[0] - p0[0], 0, p1[1] - p0[1]], at: (a, y, o = 0) => { const p = uv(a, o); return [p[0], y, p[1]]; } };
  });
}
/** A piece of a side, from a0 to a1 along it (round a doorway). */
export const part = (F, a0, a1) => ({ ...F, half: (a1 - a0) / 2, at: (a, y, o = 0) => F.at(a + (a0 + a1) / 2, y, o) });
/** The pieces of a side that has a doorway from d0 to d1 up to dTop: [[side, y0]]. */
export const round = (F, y0, d0, d1, dTop) => [[part(F, -F.half, d0), y0], [part(F, d1, F.half), y0], [part(F, d0, d1), dTop]];

/** Walls of woven palm: a twill of split leaf in two tones, a greener leaf here and there, damp and worn at the foot. */
export function weave(Q, F, y0, y1, seed, o = {}) {
  const A = o.a ?? TONE.palm, B = o.b ?? TONE.palmD, nu = Math.max(1, Math.round(F.half * 2 / 0.3)), nv = Math.max(1, Math.round((y1 - y0) / 0.23)), du = F.half * 2 / nu, dv = (y1 - y0) / nv, p = o.out ?? 0.014;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = -F.half + i * du, y = y0 + j * dv, over = (i + j) % 3 === 0, g = Math.max(0, 1 - j * dv / 0.6);
    let c = sh(over ? B : A, 0.86 + 0.26 * rnd(seed, i, j)); if (rnd(seed, i >> 1, j + 40) < 0.07) c = mix(c, TONE.palmG, 0.55); if (g) c = mix(c, TONE.foot, 0.45 * g);
    Q.quad(F.at(a, y, p), F.at(a + du, y, p), F.at(a + du, y + dv, p + (over ? 0 : 0.01)), F.at(a, y + dv, p + (over ? 0 : 0.01)), F.n, sh(c, 0.82), sh(c, 0.9), c, c);
  }
}
/** Upright boards in paint the sun has thinned: bare wood shows at the foot and in places, a dark joint between them. */
export function boards(Q, F, y0, y1, paint, seed, o = {}) {
  const top = typeof y1 === 'function' ? y1 : () => y1, p = o.out ?? 0.014; let a = -F.half, i = 0;
  while (a < F.half - 0.02) {
    let w = 0.2 + 0.1 * rnd(seed, i, 1); if (F.half - a - w < 0.1) w = F.half - a;
    const b = a + w, ya = top(a), yb = top(b), worn = rnd(seed, i, 2) < 0.14 ? 0.6 : 0.12 * rnd(seed, i, 3), c = mix(sh(paint, 0.84 + 0.3 * rnd(seed, i, 4)), TONE.bare, worn), lo = mix(c, sh(TONE.bare, 0.7), 0.65), ym = Math.min(y0 + 0.22 + 0.4 * rnd(seed, i, 5), ya, yb), g = 0.012, q = p + 0.012 * rnd(seed, i, 6);
    if (Math.min(ya, yb) > y0 + 0.02) { Q.quad(F.at(a + g, y0, q), F.at(b - g, y0, q), F.at(b - g, ym, q), F.at(a + g, ym, q), F.n, lo, lo, c, c); Q.quad(F.at(a + g, ym, q), F.at(b - g, ym, q), F.at(b - g, yb, q), F.at(a + g, ya, q), F.n, c, c, sh(c, 0.92), sh(c, 0.92)); }
    a = b; i++;
  }
  if (!o.bare) Q.quad(F.at(-F.half, y0, 0.006), F.at(F.half, y0, 0.006), F.at(F.half, top(F.half), 0.006), F.at(-F.half, top(-F.half), 0.006), F.n, sh(paint, 0.35));
}
/** Coral stone: rounded pale blocks, no two the same, bedded in lime. */
export function coralStone(Q, F, y0, y1, seed, o = {}) {
  const n = Math.max(1, Math.round((y1 - y0) / (o.h ?? 0.3))), h = (y1 - y0) / n, A = [TONE.coral, TONE.coral, TONE.coralB, TONE.coralC];
  Q.quad(F.at(-F.half, y0, 0.008), F.at(F.half, y0, 0.008), F.at(F.half, y1, 0.008), F.at(-F.half, y1, 0.008), F.n, TONE.lime);
  for (let r = 0; r < n; r++) { let a = -F.half, k = 0; while (a < F.half - 0.03) {
    let w = 0.3 + 0.45 * rnd(seed + r * 7, k); if (F.half - a - w < 0.2) w = F.half - a;
    const p = 0.03 + 0.04 * rnd(seed + r, k, 4), g = 0.02, y = y0 + r * h, c = mix(sh(A[Math.floor(rnd(seed + r * 3, k, 2) * 4)], 0.86 + 0.2 * rnd(seed + r, k, 3)), TONE.lime, r === 0 ? 0.4 : 0), L = a + g, R = a + w - g, B = y + g, U = y + h - g, e = Math.min(0.07, w * 0.2), m = h * 0.28, lo = sh(c, 0.84), hi = sh(c, 1.05);
    // an eight-sided face: a flat middle, its corners taken off
    Q.quad(F.at(L, B + m, p), F.at(R, B + m, p), F.at(R, U - m, p), F.at(L, U - m, p), F.n, c, c, c, c);
    Q.quad(F.at(L + e, B, p * 0.6), F.at(R - e, B, p * 0.6), F.at(R, B + m, p), F.at(L, B + m, p), F.n, lo, lo, c, c); Q.quad(F.at(L, U - m, p), F.at(R, U - m, p), F.at(R - e, U, p * 0.6), F.at(L + e, U, p * 0.6), F.n, c, c, hi, hi);
    a += w; k++; } }
}
/** A window: a dark opening (or none, o.open), its frame, a lattice of split cane, a sill, a shutter hinged at the top and propped out. */
export function window(Q, F, a, y, w, h, seed, o = {}) {
  const W = w / 2, H = h / 2, bar = (a0, a1, y0, y1, d, c) => { Q.quad(F.at(a0, y0, d), F.at(a1, y0, d), F.at(a1, y1, d), F.at(a0, y1, d), F.n, c); Q.quad(F.at(a0, y1, d), F.at(a1, y1, d), F.at(a1, y1, 0), F.at(a0, y1, 0), UP, sh(c, 1.1)); Q.quad(F.at(a0, y0, d), F.at(a1, y0, d), F.at(a1, y0, 0), F.at(a0, y0, 0), DOWN, sh(c, 0.5)); };
  if (!o.open && !o.trim) Q.quad(F.at(a - W, y - H, 0.022), F.at(a + W, y - H, 0.022), F.at(a + W, y + H, 0.022), F.at(a - W, y + H, 0.022), F.n, TONE.dark);
  const c = o.paint ?? TONE.postL; for (const s of [-1, 1]) { bar(a + s * (W + 0.045) - 0.045, a + s * (W + 0.045) + 0.045, y - H - 0.05, y + H + 0.05, 0.07, c); }
  bar(a - W - 0.12, a + W + 0.12, y - H - 0.09, y - H, 0.14, sh(c, 0.95)); bar(a - W - 0.1, a + W + 0.1, y + H, y + H + 0.08, 0.08, c);
  if (!o.open) { const n = Math.max(2, Math.round(w / 0.17)); for (let i = 1; i < n; i++) { const u = a - W + w * i / n; Q.quad(F.at(u - 0.011, y - H, 0.04), F.at(u + 0.011, y - H, 0.04), F.at(u + 0.011, y + H, 0.04), F.at(u - 0.011, y + H, 0.04), F.n, TONE.palmD); } Q.quad(F.at(a - W, y - 0.012, 0.044), F.at(a + W, y - 0.012, 0.044), F.at(a + W, y + 0.012, 0.044), F.at(a - W, y + 0.012, 0.044), F.n, TONE.palmD); }
  if (o.shutter) { const t = o.tilt ?? 0.95, L = h + 0.08, dy = Math.cos(t) * L, out = Math.sin(t) * L, yt = y + H + 0.06, n = 6, up = [F.n[0], 1, F.n[2]], dn = [-F.n[0] * 0.2, -1, -F.n[2] * 0.2];
    for (let i = 0; i < n; i++) { const a0 = a - W - 0.03 + (w + 0.06) * i / n, a1 = a - W - 0.03 + (w + 0.06) * (i + 1) / n - 0.012, k = sh(o.shutter, 0.86 + 0.24 * rnd(seed, i, 8)); Q.quad(F.at(a0, yt, 0.05), F.at(a1, yt, 0.05), F.at(a1, yt - dy, 0.05 + out), F.at(a0, yt - dy, 0.05 + out), up, k, k, sh(k, 0.85), sh(k, 0.85)); Q.quad(F.at(a0, yt - 0.02, 0.04), F.at(a1, yt - 0.02, 0.04), F.at(a1, yt - dy - 0.02, 0.04 + out), F.at(a0, yt - dy - 0.02, 0.04 + out), dn, sh(k, 0.6)); }
    for (const s of [-1, 1]) Q.quad(F.at(a + s * W - 0.015, y - H, 0.12), F.at(a + s * W + 0.015, y - H, 0.12), F.at(a + s * W + 0.015, yt - dy, 0.02 + out), F.at(a + s * W - 0.015, yt - dy, 0.02 + out), F.n, TONE.postL); }
}
/** A painted board: a dark ground with a row of white and coloured lozenges between two lines (lintels, eave boards, gables). */
export function painted(Q, F, a0, a1, y0, y1, out, seed) {
  const h = y1 - y0, g = [TONE.red, TONE.blue, TONE.dark][seed % 3], f = [TONE.yellow, TONE.white, TONE.red][seed % 3], n = Math.max(1, Math.round((a1 - a0) / (h * 1.35))), q = (l, r, b, t, o, c) => Q.quad(F.at(l, b, o), F.at(r, b, o), F.at(r, t, o), F.at(l, t, o), F.n, c);
  q(a0, a1, y0, y1, out, g); q(a0, a1, y0 + h * 0.06, y0 + h * 0.16, out + 0.006, TONE.white); q(a0, a1, y1 - h * 0.16, y1 - h * 0.06, out + 0.006, TONE.white);
  for (let i = 0; i < n; i++) { const u = a0 + (a1 - a0) * (i + 0.5) / n, y = (y0 + y1) / 2, e = h * 0.28, w = Math.min(h * 0.55, (a1 - a0) / n * 0.46); Q.quad(F.at(u - w, y, out + 0.008), F.at(u, y - e, out + 0.008), F.at(u + w, y, out + 0.008), F.at(u, y + e, out + 0.008), F.n, i % 2 ? TONE.white : f); }
}
/** Sennit wound round a post or a joint at (x, y, z): three turns. */
export function lashing(Q, x, y, z, r) {
  for (let k = 0; k < 3; k++) for (let i = 0; i < 5; i++) { const a = i / 5 * 6.2832, b = (i + 1) / 5 * 6.2832, y0 = y + k * 0.06, c = sh(TONE.sennit, k % 2 ? 0.8 : 1), p = (t, h) => [x + Math.sin(t) * r, h, z + Math.cos(t) * r]; Q.quad(p(a, y0), p(b, y0), p(b, y0 + 0.05), p(a, y0 + 0.05), [Math.sin((a + b) / 2), 0, Math.cos((a + b) / 2)], c); }
}
/**
 * One slope of a roof in palm thatch: from the eave corners e0, e1 to the ridge corners r0, r1 (points), n its outward way. Courses of leaf laid up
 * the slope, each lapping the last; every tuft its own length and tone; the lowest hangs ragged over the eave.
 */
export function thatchSlope(...o) { const g = thatchSlopeSteps(...o); let r = g.next(); while (!r.done) r = g.next(); return r.value; }
/** The same a course at a time (as the other builders here called ...Steps). */
export function* thatchSlopeSteps(Q, e0, e1, r0, r1, n, seed, o = {}) {
  const mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const nl = Math.hypot(...n), N = n.map((v) => v / nl), up = dist(mid(e0, e1, 0.5), mid(r0, r1, 0.5)), rows = Math.max(3, Math.round(up / (o.h ?? 0.46))), at = (s, t, l) => { const p = mid(mid(e0, e1, s), mid(r0, r1, s), t); return [p[0] + N[0] * l, p[1] + N[1] * l, p[2] + N[2] * l]; };
  for (let r = 0; r < rows; r++) {
    yield; const t0 = r / rows, t1 = Math.min(1, (r + 1.12) / rows), len = dist(mid(e0, r0, t0), mid(e1, r1, t0)), k = Math.max(1, Math.round(len / (o.w ?? 0.4))), lift = 0.1;
    for (let i = 0; i < k; i++) {
      const a = i / k, b = (i + 1) / k, d = (r ? 0.055 : 0.14) / up * (r ? 1 : 1.5), j0 = rnd(seed + r, i, 1) * d * 2, j1 = rnd(seed + r, i, 2) * d * 2, q = rnd(seed + r * 5, i, 3), c = sh(q < 0.2 ? TONE.thatchL : q > 0.86 ? mix(TONE.thatch, TONE.thatchD, 0.6) : TONE.thatch, 0.86 + 0.22 * rnd(seed + r, i, 4)), dk = mix(c, TONE.thatchD, 0.62);
      Q.quad(at(a, t0 - j0, lift), at(b, t0 - j1, lift), at(b, t1, 0.02), at(a, t1, 0.02), N, c, sh(c, 0.93), dk, dk);
    }
    if (r === 0) Q.quad(at(0, 0, lift - 0.02), at(1, 0, lift - 0.02), at(1, 0, -0.1), at(0, 0, -0.1), [N[0], 0.05, N[2]], TONE.thatchD);
  }
}
/** The four slopes of a roof w by d at height y (ridge along u, its half length r of w) in thatch, a bound ridge on top. */
export function thatchRoof(...o) { const g = thatchRoofSteps(...o); let r = g.next(); while (!r.done) r = g.next(); return r.value; }
export function* thatchRoofSteps(Q, cx, cz, ry, y, w, d, rh, r, seed, o = {}) {
  const P = loc(cx, cz, ry), p = (u, v, h) => { const [x, z] = P(u, v); return [x, y + h, z]; }, W = w / 2, D = d / 2, R = w * r, dir = (u, v, h) => { const [x, z] = P(u, v); return [x - cx, h, z - cz]; };
  yield* thatchSlopeSteps(Q, p(-W, D, 0), p(W, D, 0), p(-R, 0, rh), p(R, 0, rh), dir(0, rh, D), seed); yield* thatchSlopeSteps(Q, p(W, -D, 0), p(-W, -D, 0), p(R, 0, rh), p(-R, 0, rh), dir(0, -rh, D), seed + 3);
  if (r < 0.49) for (const s of [-1, 1]) yield* thatchSlopeSteps(Q, p(s * W, s * D, 0), p(s * W, -s * D, 0), p(s * R, 0, rh), p(s * R, 0, rh), dir(s * rh, 0, W - R), seed + 7 + s);
  else for (const s of [-1, 1]) { yield;   // a gable: a painted face over a woven one, its edge boards crossed at the top
    const F = { half: D, n: dir(s, 0, 0), at: (a, yy, out = 0) => p(s * (W + 0.03 + out), a, yy - y) }, half = (h) => D * (1 - h / rh);
    const bands = [[0.0, 0.42, TONE.palm], [0.42, 0.5, TONE.dark], [0.5, 0.66, s * (seed % 2 ? 1 : -1) > 0 ? TONE.red : TONE.blue], [0.66, 0.72, TONE.white], [0.72, 0.97, TONE.dark]];
    for (const [a, b, c] of bands) { const h0 = a * rh, h1 = b * rh, w0 = half(h0) - 0.05, w1 = half(h1) - 0.02, m = Math.max(1, Math.round(w0 * 2 / 0.3)); for (let i = 0; i < m; i++) { const q = sh(c, a ? 1 : 0.8 + 0.3 * rnd(seed, i, 6)); Q.quad(F.at(-w0 + 2 * w0 * i / m, y + h0), F.at(-w0 + 2 * w0 * (i + 1) / m, y + h0), F.at(-w1 + 2 * w1 * (i + 1) / m, y + h1), F.at(-w1 + 2 * w1 * i / m, y + h1), F.n, q); } }
    for (let i = 0, m = Math.round(D / 0.45); i < m; i++) { const u = (i - (m - 1) / 2) * 0.42, h = rh * 0.58, e = 0.07; if (Math.abs(u) < half(h) - 0.12) Q.quad(F.at(u - e, y + h, 0.01), F.at(u, y + h - e, 0.01), F.at(u + e, y + h, 0.01), F.at(u, y + h + e, 0.01), F.n, i % 2 ? TONE.white : TONE.yellow); }
    for (const t of [-1, 1]) { const q = (v, h, o2) => p(s * (W + o2), v, h); for (const [o2, c] of [[0.09, TONE.postL]]) Q.quad(q(t * (D + 0.1), -0.06, o2), q(t * (D + 0.02), -0.2, o2), q(-t * 0.16, rh + 0.1, o2), q(-t * 0.12, rh + 0.34, o2), F.n, c); }
  }
  for (let u = -R; u < R - 0.05; u += 0.5) { const a = u, b = Math.min(R, u + 0.5) + 0.03, c = sh(TONE.ridge, 0.9 + 0.4 * rnd(seed, Math.round(u * 9))); for (const s of [-1, 1]) Q.quad(p(a, s * 0.34, rh - 0.12), p(b, s * 0.34, rh - 0.12), p(b, 0, rh + 0.21), p(a, 0, rh + 0.21), dir(0, s, 1), sh(c, 0.85), sh(c, 0.85), c, c); for (const s of [-1, 1]) Q.quad(p(a + 0.1, s * 0.38, rh - 0.14), p(a + 0.17, s * 0.38, rh - 0.14), p(a + 0.17, 0, rh + 0.235), p(a + 0.1, 0, rh + 0.235), dir(0, s, 1), TONE.sennit); }
}
/** A cloth hung over a rail or drawn to the side of a doorway: folds from a0 to a1, y1 down to y0. */
export function cloth(Q, F, a0, a1, y0, y1, out, k, folds = 5) {
  const c = TONE.cloth[k % 5]; for (let i = 0; i < folds; i++) { const l = a0 + (a1 - a0) * i / folds, r = a0 + (a1 - a0) * (i + 1) / folds, o0 = out + (i % 2 ? 0.05 : 0), o1 = out + (i % 2 ? 0 : 0.05), q = sh(c, i % 2 ? 0.8 : 1.02), dy = 0.03 * rnd(k, i, 3); Q.quad(F.at(l, y0 - dy, o0), F.at(r, y0 - dy, o1), F.at(r, y1, o1), F.at(l, y1, o0), F.n, sh(q, 0.88), sh(q, 0.88), q, q); Q.quad(F.at(l, y0 + 0.09, o0 + 0.004), F.at(r, y0 + 0.09, o1 + 0.004), F.at(r, y0 + 0.17, o1 + 0.004), F.at(l, y0 + 0.17, o0 + 0.004), F.n, sh(TONE.white, i % 2 ? 0.8 : 1)); }
}
/**
 * A big curved roof (village-green.js meetingShape) in the same thatch. at(t, k, lift)(s): t -1..1 along the ridge, k 0 at the ridge to 1 at the
 * eave, s which side; tiers: [[k0, k1, lift at k0, lift at k1]] from the eave's up.
 */
export function* thatchCurveSteps(Q, at, tiers, half, seed) {
  for (const s of [-1, 1]) for (const [ti, [k0, k1, l0, l1]] of tiers.entries()) {
    const A = at(0, k0, l0)(s), B = at(0, k1, l1)(s), up = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]), rows = Math.max(2, Math.round(up / 0.52)), n = Math.round(half * 2 / 0.5), Z = at(0.02, k1, l1)(s), a1 = [Z[0] - B[0], Z[1] - B[1], Z[2] - B[2]], d1 = [A[0] - B[0], A[1] - B[1], A[2] - B[2]];
    let N = [a1[1] * d1[2] - a1[2] * d1[1], a1[2] * d1[0] - a1[0] * d1[2], a1[0] * d1[1] - a1[1] * d1[0]]; const nl = Math.hypot(...N) * (N[1] < 0 ? -1 : 1); N = N.map((v) => v / nl);
    const p = (t, r, l) => { const k = k1 + (k0 - k1) * r, q = at(t, Math.max(0.001, k), l1 + (l0 - l1) * r)(s); return [q[0] + N[0] * l, q[1] + N[1] * l, q[2] + N[2] * l]; };
    for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
      if (!i) yield;
      const t0 = r / rows, t1 = Math.min(1, (r + 1.12) / rows), a = -1 + 2 * i / n, b = -1 + 2 * (i + 1) / n, sd = seed + ti * 40 + r * 3 + s, c = sh(rnd(sd, i, 1) < 0.2 ? TONE.thatchL : TONE.thatch, 0.84 + 0.24 * rnd(sd, i, 2)), dk = mix(c, TONE.thatchD, 0.62), lo = (j) => { const q = p(j ? b : a, t0, 0.12); q[1] -= (r ? 0.05 : 0.16) * (0.4 + 1.6 * rnd(sd, i + j, 3)); return q; };
      Q.quad(lo(0), lo(1), p(b, t1, 0.025), p(a, t1, 0.025), N, c, sh(c, 0.93), dk, dk);
    } }
}
/** The underside of the same roof, seen from the floor: leaf between battens, rafters bound to them. drop: how far under the surface. */
export function* underCurveSteps(Q, at, half, seed, drop = 0.3) {
  const N = [0.02, -1, 0.01], nt = 16, nk = 9, ks = (j) => 0.02 + 0.96 * j / nk, lf = (k) => -drop + (k < 0.45 ? 0.05 : 0);
  for (const s of [-1, 1]) {
    for (let i = 0; i < nt; i++) for (let j = 0; j < nk; j++) { if (!j && !(i & 1)) yield; const a = -0.96 + 1.92 * i / nt, b = -0.96 + 1.92 * (i + 1) / nt, k0 = ks(j), k1 = ks(j + 1), c = sh(j % 2 ? TONE.thatch : TONE.thatchD, 0.8 + 0.4 * rnd(seed + s, i, j)); Q.quad(at(a, k0, lf(k0))(s), at(b, k0, lf(k0))(s), at(b, k1, lf(k1))(s), at(a, k1, lf(k1))(s), N, c, c, sh(c, 0.85), sh(c, 0.85)); }
    const e = 0.07 / half; for (let i = 0; i <= 8; i++) { if (i % 3 === 0) yield; const t = -0.93 + 1.86 * i / 8; for (let j = 0; j < nk; j += 3) { const k0 = ks(j), k1 = ks(j + 3), l0 = lf(k0) - 0.1, l1 = lf(k1) - 0.1, p = (u, k, l) => at(u, k, l)(s); Q.quad(p(t - e, k0, l0), p(t + e, k0, l0), p(t + e, k1, l1), p(t - e, k1, l1), N, TONE.postL); for (const m of [-1, 1]) Q.quad(p(t + m * e, k0, l0), p(t + m * e, k0, l0 + 0.1), p(t + m * e, k1, l1 + 0.1), p(t + m * e, k1, l1), [at(m, 0.5)(s)[0] - at(0, 0.5)(s)[0], 0, at(m, 0.5)(s)[2] - at(0, 0.5)(s)[2]], TONE.post); } }
  }
}
const GABLE_LIT = new THREE.Color(1.75, 1.5, 1.05);   // it stands upright in the roof's shade, where only the sky lights it: painted lighter and warmer, to sit with the leaf over it, which the floor lights from below
/** The inside of that roof's gable at the end e (-1, 1), over the boards village-green.js closes it with: plaited palm in panels between
 *  a king post and two rails, a painted band of diamonds over the lower one as on the front. mid: meetingShape's. */
export function* underGableSteps(Q, at, mid, e, seed) {
  const lit = (c) => c.clone().multiply(GABLE_LIT), P = Object.fromEntries(['palm', 'palmD', 'dark', 'white', 'red', 'blue', 'post', 'postL'].map((k) => [k, lit(TONE[k])]));
  const T = 0.735 * e, O = at(0, 0)(1), X = at(e, 0)(1), L = Math.hypot(X[0] - O[0], X[2] - O[2]), rx = (X[0] - O[0]) / L, rz = (X[2] - O[2]) / L, N = [-rx * 0.35, -1, -rz * 0.35], IN = [-rx, -0.3, -rz];
  const edge = (h, s) => { const q = 1 - Math.pow(h, 1 / 1.35), k = q < mid ? q / mid : (q - mid) / (1 - mid), a = q < mid ? at(T, 0, -0.27)(s) : at(T, mid, -0.17)(s), b = q < mid ? at(T, mid, -0.17)(s) : at(T, 1, -0.22)(s); return a.map((v, i) => v + (b[i] - v) * k); };
  const p = (h, w, o = 0) => { const a = edge(h, -1), b = edge(h, 1); return a.map((v, i) => v + (b[i] - v) * w - [rx, 0, rz][i] * o); }, wide = (h) => { const a = edge(h, -1), b = edge(h, 1); return Math.hypot(a[0] - b[0], a[2] - b[2]); };
  const rows = 22, h0 = 0.05, h1 = 0.97; for (let j = 0; j < rows; j++) { if (!(j & 1)) yield; const a = h0 + (h1 - h0) * j / rows, b = h0 + (h1 - h0) * (j + 1) / rows, W = wide((a + b) / 2), n = Math.max(1, Math.round(W / 0.36)), band = j === 5 || j === 6;
    for (let i = 0; i < n; i++) { const c = band ? P.dark : sh((i + j) % 3 === 0 ? P.palmD : P.palm, 0.8 + 0.22 * rnd(seed, i, j)), u = i / n, v = (i + 1) / n; Q.quad(p(a, u), p(a, v), p(b, v), p(b, u), N, c, sh(c, 0.92), c, sh(c, 0.92)); } }
  yield; const hB = (j) => h0 + (h1 - h0) * j / rows, W = wide(hB(6)), n = 2 * Math.round(W / 1.7) + 1; for (let i = 0; i < n; i++) { const w = (i + 0.5) / n, d = 0.36 / W, m = hB(6); for (const [k, o, c] of [[1, 0.02, P.white], [0.5, 0.035, i % 2 ? P.blue : P.red]]) Q.quad(p(m - 0.036 * k, w, o), p(m, w + d * k, o), p(m + 0.036 * k, w, o), p(m, w - d * k, o), N, c); }
  const rail = (a, b, r) => { for (const [x0, x1, o0, o1, nn, c] of [[-r, r, 0.13, 0.13, IN, P.postL], [-r, -r, 0, 0.13, DOWN, P.post]]) { const q = (P0, y, o) => [P0[0] - rx * o, P0[1] + y, P0[2] - rz * o]; Q.quad(q(a, x0, o0), q(b, x0, o0), q(b, x1, o1), q(a, x1, o1), nn, c); } };
  for (const h of [hB(5), hB(7), hB(14)]) rail(p(h, 0), p(h, 1), 0.06);
  for (const w of [0.27, 0.5, 0.73]) { const top = w === 0.5 ? h1 : hB(14), a = p(h0, w), b = p(top, 0.5 + (w - 0.5) * wide(h0) / wide(top)), vx = p(h0, w + 0.075 / wide(h0)).map((v, i) => v - a[i]), q = (P0, s, o) => [P0[0] + vx[0] * s - rx * o, P0[1], P0[2] + vx[2] * s - rz * o]; Q.quad(q(a, -1, 0.17), q(a, 1, 0.17), q(b, 1, 0.17), q(b, -1, 0.17), N, P.postL); for (const s of [-1, 1]) Q.quad(q(a, s, 0), q(a, s, 0.17), q(b, s, 0.17), q(b, s, 0), [vx[0] * s, 0, vx[2] * s], P.post); }
}
/** The underside of a gable roof (thatchRoof's own numbers): leaf in courses, rafters and battens, the ridge pole. */
export function* underRoofSteps(Q, cx, cz, ry, y, w, d, rh, seed) {
  const P = loc(cx, cz, ry), p = (u, v, h) => { const [x, z] = P(u, v); return [x, y + h, z]; }, W = w / 2 - 0.12, D = d / 2, N = [0.02, -1, 0.01], nu = Math.round(w / 0.5), nv = 6, at = (s, u, t, l) => p(u, s * D * (1 - t), rh * t - l);
  for (const s of [-1, 1]) {
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { if (!j && !(i & 3)) yield; const a = -W + 2 * W * i / nu, b = -W + 2 * W * (i + 1) / nu, t0 = 0.03 + 0.94 * j / nv, t1 = 0.03 + 0.94 * (j + 1) / nv, c = sh(j % 2 ? TONE.thatch : TONE.thatchD, 0.8 + 0.4 * rnd(seed + s, i, j)); Q.quad(at(s, a, t0, 0.2), at(s, b, t0, 0.2), at(s, b, t1, 0.2), at(s, a, t1, 0.2), N, c, c, sh(c, 0.85), sh(c, 0.85)); }
    for (let i = 0, m = Math.max(2, Math.round(w / 1.3)); i <= m; i++) { const u = -W + 0.1 + (2 * W - 0.2) * i / m, e = 0.05; Q.quad(at(s, u - e, 0.02, 0.32), at(s, u + e, 0.02, 0.32), at(s, u + e, 0.98, 0.32), at(s, u - e, 0.98, 0.32), N, TONE.postL); }
    for (const t of [0.3, 0.65]) Q.quad(at(s, -W, t, 0.27), at(s, W, t, 0.27), at(s, W, t + 0.05, 0.27), at(s, -W, t + 0.05, 0.27), N, TONE.post);
  }
  Q.quad(p(-W, -0.08, rh - 0.42), p(W, -0.08, rh - 0.42), p(W, 0.08, rh - 0.42), p(-W, 0.08, rh - 0.42), N, TONE.post);
}
/** A plaited mat on a floor at (x, y, z) turned ry: a check of two tones inside a coloured border. */
export function mat(Q, x, y, z, ry, w, d, k) {
  const P = loc(x, z, ry), n = Math.round(w / 0.26), m = Math.round(d / 0.26), B = [TONE.red, TONE.blue, TONE.dark][k % 3], q = (i, j) => { const [a, b] = P(-w / 2 + w * i / n, -d / 2 + d * j / m); return [a, y, b]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const e = i === 0 || j === 0 || i === n - 1 || j === m - 1, f = (i === 1 || i === n - 2 || j === 1 || j === m - 2); Q.quad(q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1), UP, sh(e ? B : f && !((i + j) % 2) ? TONE.white : (i + j) % 2 ? TONE.palm : TONE.palmD, 0.86 + 0.24 * rnd(k, i, j))); }
}
/** A Builder's geometry (shore.js Builder geometry(): flat normals, no sway), made in slices. */
export function* skinGeo(b, tick) {
  const n = b.pos.length, pos = new Float32Array(n), col = new Float32Array(n), nor = new Float32Array(n);
  for (let i = 0; i < n; i += 9) {
    if (i && i % 27000 === 0) yield* tick();
    for (let j = i; j < i + 9; j++) { pos[j] = b.pos[j]; col[j] = b.col[j]; }
    const ux = pos[i + 3] - pos[i], uy = pos[i + 4] - pos[i + 1], uz = pos[i + 5] - pos[i + 2], vx = pos[i + 6] - pos[i], vy = pos[i + 7] - pos[i + 1], vz = pos[i + 8] - pos[i + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    for (let j = i; j < i + 9; j += 3) { nor[j] = x / l; nor[j + 1] = y / l; nor[j + 2] = z / l; }
  }
  const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', pos], ['color', col], ['normal', nor]]) g.setAttribute(k, new THREE.BufferAttribute(a, 3));
  yield* tick(); g.computeBoundingSphere(); return g;
}
