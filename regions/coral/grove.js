// Tidewright: the undergrowth of the coral islands, close round whoever walks there: young pandanus, ti plants, ferns, broad-leaved taro, low beach
// naupaka, fallen fronds and split husks under the palms. Dressing only: nothing here is taken or bumped. Drawn in instances round the camera
// (garden.js nearField) and only over dry land, so it costs nothing at sea or under water.
//   installGrove(ctx) -> { update, hide, dispose, stats }   a region system (systems.js)
//   grovePlan(ground, ix, iz, clear) -> the plants of one cell (pure)      UNDER.clear: where none may stand (ringatoll.js fills it in)      UNDER.indoors: in a room of the village nothing of it is drawn (village.js)
import * as THREE from 'three';
import { makeToonMaterial } from '../../shared.js';
import { mulberry, N, sm, TAU } from '../../islands/common.js';
import * as S from '../../shore.js';
import { Shape, nearField } from './garden.js';

export const GROVE = { cell: 10, reach: 42, fade: 9, cap: { pandan: 26, ti: 34, fern: 66, taro: 30, naupaka: 24, frond: 26, husk: 24 }, low: 1.25, top: 9 };
export const UNDER = { clear: null, indoors: () => false };   // (x, z, r) -> true where the village, the footpath and the sights keep the ground clear
const C = S.C, V = THREE.Vector3, UP = new V(0, 1, 0), PALE = [1.3, 1.32, 1.0], BARK = [0.62, 0.5, 0.36];
/** A folded leaf from (0, y0, 0) outward along a, arching over: len long, wide w, rising to h and hanging to end. */
function blade(s, a, y0, len, w, h, end, k0 = 0.55, k1 = 1.1, r0 = 0.02) {
  const sx = Math.sin(a), cx = Math.cos(a), P = [[r0, y0, 0.35], [len * 0.45, y0 + h, 1], [len * 0.8, y0 + h * 0.75 + end * 0.4, 0.7], [len, y0 + end, 0]];
  for (let i = 0; i < 3; i++) { const [r1, y1, w1] = P[i], [r2, y2, w2] = P[i + 1], q = (r, y, e) => [sx * r + cx * e * w, y + Math.abs(e) * w * 0.35, cx * r - sx * e * w], k = k0 + (k1 - k0) * i / 3, m = k0 + (k1 - k0) * (i + 1) / 3;
    for (const e of [-1, 1]) { const d = e < 0 ? 0.86 : 1; if (w2 > 0) s.quad(q(r1, y1, 0), q(r1, y1, e * w1), q(r2, y2, e * w2), q(r2, y2, 0), k * d * 0.9, k * d, m * d, m * d * 0.9); else s.tri(q(r1, y1, 0), q(r1, y1, e * w1), q(r2, y2, 0), k * d * 0.9, k * d, m * d); } }
}
const SHAPES = {
  pandan() { const s = new Shape(); s.stick([0, 0, 0], [0.05, 0.95, 0.03], 0.075, 0.06, BARK, BARK, 5); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.4; s.stick([Math.sin(a) * 0.34, -0.05, Math.cos(a) * 0.34], [0.02, 0.42, 0.01], 0.022, 0.026, BARK, BARK); } for (let i = 0; i < 17; i++) blade(s, i * 2.39996, 0.92 + i * 0.022, 0.95 - i * 0.022, 0.045, 0.26 + i * 0.028, -0.3 + i * 0.036, 0.5, 1.12); return s.done(0.5); },
  ti() { const s = new Shape(); s.stick([0, 0, 0], [0.02, 0.5, 0], 0.03, 0.025, BARK, BARK); for (let i = 0; i < 12; i++) blade(s, i * 2.39996, 0.34 + i * 0.03, 0.56 - i * 0.012, 0.085, 0.16 + i * 0.03, -0.06 + i * 0.05, 0.55, 1.18); return s.done(0.5); },
  /** Nine arching fronds, each a thin rib with nine pairs of narrow leaflets that shorten to the tip (five broad pairs made folded paper stars of them). */
  fern() {
    const s = new Shape(); for (let i = 0; i < 9; i++) {
      const a = i * 2.39996, L = 0.92 - 0.1 * (i % 3), sx = Math.sin(a), cx = Math.cos(a), rise = 1.15 + 0.3 * (i % 2), at = (t) => [sx * L * t, 0.02 + 1.3 * t * (0.98 - 0.86 * t) * rise, cx * L * t], tone = 0.9 + 0.08 * (i % 3);
      s.tri([0.014 * cx, 0, -0.014 * sx], at(0.55), [-0.014 * cx, 0, 0.014 * sx], 0.5, 0.62, 0.5);
      for (let k = 0; k < 9; k++) { const t = 0.14 + k * 0.092, p = at(t), q = at(t + 0.078), w = 0.215 * Math.pow(Math.sin(Math.PI * (k + 1.3) / 10.6), 0.8), c = (0.56 + 0.055 * k) * tone, f = 0.05 + 0.05 * (k / 8); for (const e of [-1, 1]) s.tri(p, q, [q[0] + cx * e * w + sx * f, q[1] - 0.03 - w * 0.22, q[2] - sx * e * w + cx * f], c * (e < 0 ? 0.88 : 1), c * 1.02, c * 1.32); }
      s.tri(at(0.93), at(1.03), [at(0.95)[0] + cx * 0.02, at(0.95)[1], at(0.95)[2] - sx * 0.02], 1.05 * tone);
    } return s.done(0.6);
  },
  taro() { const s = new Shape(); for (let i = 0; i < 7; i++) { const a = i * 2.39996, r = 0.18 + 0.05 * i, h = 0.86 - 0.075 * i, T = [Math.sin(a) * r, h, Math.cos(a) * r]; s.stick([Math.sin(a) * 0.04, 0, Math.cos(a) * 0.04], T, 0.016, 0.012, 0.55, 0.8); const q = (f, l, d) => [T[0] + Math.sin(a + f) * l, T[1] + d, T[2] + Math.cos(a + f) * l], R = [q(2.6, 0.17, 0.03), q(1.5, 0.19, 0.05), q(0.6, 0.27, -0.02), q(0, 0.42, -0.14), q(-0.6, 0.27, -0.02), q(-1.5, 0.19, 0.05), q(-2.6, 0.17, 0.03)]; for (let j = 0; j < 6; j++) s.tri(T, R[j], R[j + 1], 1.2, j % 2 ? 0.86 : 0.74, 0.8); } return s.done(0.6); },
  naupaka() {   // a low round bush: rosettes of broad blunt leaves standing out all over a dark mound, a few white half-flowers
    const s = new Shape(), at = (a, e, m = 1) => { const k = (0.86 + 0.16 * Math.sin(a * 3 + e * 4)) * m, r = Math.sin(e) * k * 0.72; return [Math.sin(a) * r, Math.cos(e) * 0.7 * k, Math.cos(a) * r]; }, R = [0, 0.8, 1.58], n = 8;
    for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU; if (j) s.quad(at(a, R[1], 0.86), at(a, R[2], 0.86), at(b, R[2], 0.86), at(b, R[1], 0.86), 0.36, 0.28, 0.28, 0.36); else s.tri(at(0, 0, 0.86), at(a, R[1], 0.86), at(b, R[1], 0.86), 0.42, 0.36); }
    for (let i = 0; i < 20; i++) { const a = i * 2.39996, e = Math.acos(1 - (i + 0.5) / 20 * 0.9), p = at(a, e, 0.86), out = [Math.sin(a) * Math.sin(e), Math.cos(e), Math.cos(a) * Math.sin(e)], T = [Math.cos(a), 0, -Math.sin(a)], B = [out[1] * T[2], out[2] * T[0] - out[0] * T[2], -out[1] * T[0]], c = (0.72 + 0.3 * Math.cos(e)) * (0.86 + 0.09 * (i % 4));
      for (let k = 0; k < 5; k++) { const t = k * TAU / 5 + i * 0.7, q = (u, l, h) => { const x = Math.cos(t + u) * l, y = Math.sin(t + u) * l; return [p[0] + T[0] * x + B[0] * y + out[0] * h, p[1] + B[1] * y + out[1] * h, p[2] + T[2] * x + B[2] * y + out[2] * h]; }; s.quad(p, q(-0.42, 0.2, 0.13), q(0, 0.3, 0.12), q(0.42, 0.2, 0.13), c * 0.6, c, c * 1.35, c * 1.12); }
      if (i % 6 === 2) s.tri([p[0] - 0.05, p[1] + 0.16, p[2]], [p[0] + 0.05, p[1] + 0.16, p[2]], [p[0], p[1] + 0.22, p[2] + 0.05], [2, 1.7, 1.9]); }
    return s.done(0.25);
  },
  frond() { const s = new Shape(); for (let k = 0; k < 7; k++) { const x0 = -1 + k * 0.3, x1 = x0 + 0.3, y = 0.1 + 0.05 * Math.sin(k); s.stick([x0, 0.06 + 0.05 * Math.sin(k), 0], [x1, 0.06 + 0.05 * Math.sin(k + 1), 0], 0.022, 0.02, 0.8, 0.85); if (k > 0) for (const e of [-1, 1]) { const l = 0.42 * Math.sin(Math.PI * (k + 0.8) / 8.4) + 0.06; s.tri([x0, y, 0], [x0 + 0.13, y, 0], [x0 + 0.24, 0.02, e * l], 0.85, 0.9, 1.15); s.tri([x0 + 0.15, y, 0], [x0 + 0.27, y, 0], [x0 + 0.38, 0.02, e * l * 0.95], 0.8, 0.85, 1.1); } } return s.done(0.7); },
  husk() { const s = new Shape(), n = 7; for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, p = (t, r, y) => [Math.sin(t) * r, y, Math.cos(t) * r * 1.25]; s.quad(p(a, 0.07, 0), p(b, 0.07, 0), p(b, 0.15, 0.1), p(a, 0.15, 0.1), 0.6, 0.6, 1, 1); s.quad(p(a, 0.15, 0.1), p(b, 0.15, 0.1), p(b, 0.11, 0.1), p(a, 0.11, 0.1), 1.15); s.tri(p(a, 0.11, 0.1), p(b, 0.11, 0.1), [0, 0.03, 0], [1.9, 1.95, 2.1], [1.9, 1.95, 2.1], [1.2, 1.3, 1.5]); } return s.done(0.3); },
};
let GEO = null, MAT = null, WARM = null; const geos = () => (GEO ??= Object.fromEntries(Object.entries(SHAPES).map(([k, f]) => [k, f()]))), mat = () => (MAT ??= makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'coral-grove' }));
export function groveWarm() { if (!WARM) { const m = new THREE.InstancedMesh(geos().fern, mat(), 1); m.setColorAt(0, C('#ffffff')); m.name = 'coral-grove-warm'; m.receiveShadow = true; WARM = [m]; } return WARM; }
const TINTS = Object.fromEntries(Object.entries({ pandan: ['#5f9a4a', '#6fa552', '#4f8a4c'], ti: ['#5aa048', '#9c3450', '#74ac4a', '#4f8f46'], fern: ['#5fa84a', '#4c9446', '#78b454'], taro: ['#4f9a58', '#5fa85c', '#437f58'], naupaka: ['#6fb04e', '#86bc5a', '#5fa04c'], frond: ['#b48a52', '#a07a4a', '#c49c62', '#8c8a48'], husk: ['#8a5f3a', '#9c7044', '#74502f'] }).map(([k, l]) => [k, l.map(C)]));
const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new V(), _p = new V();
/** One cell's plants: [{ k, x, y, z, m, c }]. Companies of one or two kinds in the lee of the crown, naupaka toward the sand, litter anywhere under palms. */
export function grovePlan(ground, ix, iz, clear = null) {
  const out = [], L = GROVE.cell, r = mulberry((Math.imul(ix, 83492791) ^ Math.imul(iz, 29475683) ^ 0x71b3) >>> 0), cx = (ix + 0.5) * L, cz = (iz + 0.5) * L, h0 = ground(cx, cz); if (!(h0 > -0.5)) return out;
  const put = (k, x, z, s, tone, rad = 0.4) => { const y = ground(x, z); if (!(y > GROVE.low && y < GROVE.top) || clear && clear(x, z, rad)) return; const n = new V(ground(x - 0.6, z) - y, 0.6, ground(x, z - 0.6) - y); if (n.y / n.length() < 0.8) return; n.normalize(); if (k !== 'frond' && k !== 'husk') n.lerp(UP, 0.7).normalize();
    _q.setFromUnitVectors(UP, n).multiply(_r.setFromAxisAngle(UP, r() * TAU)); const T = TINTS[k]; out.push({ k, x, y, z, m: new THREE.Matrix4().compose(_p.set(x, y - 0.02, z), _q, _s.set(s, s * (0.88 + 0.24 * r()), s)), c: T[tone % T.length].clone().multiplyScalar(0.85 + 0.3 * r()) }); };
  const wood = N(cx * 0.034 + 21.7, cz * 0.034 - 9.4), inner = sm(1.5, 2.5, h0), n = Math.round((1.2 + 3.4 * sm(-0.25, 0.3, wood)) * (0.4 + r()));
  for (let i = 0; i < n; i++) {
    const X = (ix + r()) * L, Z = (iz + r()) * L, h = ground(X, Z), q = r(), sand = h < 2.05 && r() < 0.8, k = sand ? 'naupaka' : q < 0.3 ? 'fern' : q < 0.52 ? 'ti' : q < 0.72 ? 'pandan' : q < 0.86 ? 'taro' : 'naupaka', tone = (r() * 4) | 0, m = k === 'pandan' ? 1 + ((r() * 2) | 0) : 2 + ((r() * 4) | 0);
    for (let j = 0; j < m; j++) { const a = j * 2.39996 + tone, o = j ? 0.75 + 0.35 * j : 0; put(k, X + Math.sin(a) * o, Z + Math.cos(a) * o, (k === 'pandan' ? 1.15 : k === 'naupaka' ? 0.8 : 0.85) + 0.6 * r(), tone, 0.5); }
    if (!sand) for (let j = 0, f = (r() * 4) | 0; j < f; j++) { const a = r() * TAU, o = 0.9 + r() * 0.9; put('fern', X + Math.sin(a) * o, Z + Math.cos(a) * o, 0.55 + 0.4 * r(), tone + 1); }
  }
  for (let i = 0, k = Math.round(inner * 1.6 * r() + r() * 0.7); i < k; i++) { const x = (ix + r()) * L, z = (iz + r()) * L; if (r() < 0.55) put('frond', x, z, 0.9 + 0.5 * r(), (r() * 4) | 0); else for (let j = 0; j < 2; j++) put('husk', x + j * 0.34, z + r() * 0.3, 0.9 + 0.35 * r(), j); }
  return out;
}
export function installGrove(ctx = {}) {
  const { scene = null, camera = null, world = null } = ctx; if (!scene || !camera || !world || typeof world.groundAt !== 'function') return { update() {}, hide() {}, dispose() {}, stats: {} };
  const ground = (x, z) => world.groundAt(x, z), on = { reach: GROVE.reach, k: 1 }; let clear = null;
  const F = nearField(ctx, { ...GROVE, name: 'coral-grove', shade: true, geos, matOf: mat, plan: (ix, iz) => grovePlan(ground, ix, iz, UNDER.clear), state: (p) => (UNDER.clear && !UNDER.indoors() && p.y > 0.4 && p.y < 26 && ground(p.x, p.z) > 0.2 ? on : null) }), up = F.update;
  F.update = () => { if (clear !== UNDER.clear) { clear = UNDER.clear; F.forget(); } up(); }; return F;
}
