// Tidewright: what grows on the bottom close round a diver in the coral chain, between and beyond the reef's own colonies (corals.js): coral
// heads, table corals, thickets of branching coral, sea fans and whips on the walls, meadows of sea grass on the lagoon's sand, a blue star here and
// there. Kinds the chain's reefs already grow (reefs.js KINDS), drawn as whole shapes that read across the water. Dressing only: nothing here can
// be caught, taken or bumped (every piece is lower than a diver's fins, or thin). Drawn while the camera is under water, and
// (fewer, nearer) from a deck over the shallows, where the reef shows through the surface.
//   installGarden(ctx) -> { update, hide, dispose, stats }   a region system (systems.js)
//   gardenPlan(ground, ix, iz, clear)  -> the things of one cell (pure: the same on every visit and for everyone)
import * as THREE from 'three';
import { makeToonMaterial, twinMaterial, SHARED } from '../../shared.js';
import { mulberry, N, sm, TAU } from '../../islands/common.js';
import * as S from '../../shore.js';

export const GARDEN = { cell: 12, reach: 50, fade: 10, cap: { head: 260, table: 120, stag: 210, leaf: 170, fan: 100, whip: 50, grass: 150, star: 14 }, top: -0.85, deep: 95,
  lod: { head: [18, 15], table: [14, 15], stag: [14, 13], leaf: [12, 12], fan: [22, 17] },   // the full shape for the nearest [how many, within m]; plainer ones (…Far) beyond
  indoors: () => false,   // (village.js: in a room of the village none of it is drawn)
  air: { y: 14, deep: 13, reach: 34, k: 0.45 } };   // air: from above the water, the camera's height, how deep the floor may lie, how far it goes and what share of the caps
const C = S.C, V = THREE.Vector3, W1 = C('#ffffff');

// ---- the shapes (one unit each, foot at the origin, y up): vertex colour is light and shade and pale tips, the instance colour the coral's own ----
export class Shape {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, ka, kb = ka, kc = kb) { for (const [q, k] of [[a, ka], [b, kb], [c, kc]]) { this.p.push(q[0], q[1], q[2]); if (typeof k === 'number') this.c.push(k, k, k); else this.c.push(k[0], k[1], k[2]); } }
  quad(a, b, c, d, ka, kb = ka, kc = ka, kd = kb) { this.tri(a, b, c, ka, kb, kc); this.tri(a, c, d, ka, kc, kd); }
  /** A tapering stick from a to b. */
  stick(a, b, r0, r1, k0, k1, n = 3) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz), d = [dx / l, dy / l, dz / l], u = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let e = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]; const el = Math.hypot(...e); e = e.map((v) => v / el);
    const f = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]], at = (p, r, i) => { const t = i / n * TAU, c = Math.cos(t) * r, s = Math.sin(t) * r; return [p[0] + e[0] * c + f[0] * s, p[1] + e[1] * c + f[1] * s, p[2] + e[2] * c + f[2] * s]; }, tip = [b[0] + d[0] * r1 * 1.2, b[1] + d[1] * r1 * 1.2, b[2] + d[2] * r1 * 1.2];
    for (let i = 0; i < n; i++) { this.quad(at(a, r0, i), at(a, r0, i + 1), at(b, r1, i + 1), at(b, r1, i), k0, k0, k1, k1); this.tri(at(b, r1, i), at(b, r1, i + 1), tip, k1); }
  }
  done(up = 0) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); if (up) { const q = g.attributes.normal, v = new V(); for (let i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i); if (v.y < 0) v.negate(); v.lerp(new V(0, 1, 0), up).normalize(); q.setXYZ(i, v.x, v.y, v.z); } } return g; }
}
const PALE = [1.2, 1.2, 1.12];
function headShape() {   // a massive coral: a lobed dome, darker between its lobes and under its skirt
  const g0 = new THREE.IcosahedronGeometry(1, 2), q = g0.attributes.position, s = new Shape(), v = new V(), at = (i) => { v.fromBufferAttribute(q, i).normalize(); const lob = Math.abs(Math.sin(v.x * 4.1 + 0.7) * Math.sin(v.z * 3.9 + 2) + 0.55 * Math.sin(v.y * 5 + v.x * 2)), k = 0.86 + 0.17 * lob, y = v.y * k; return { p: [v.x * k, y < -0.1 ? -0.1 : y * 0.86, v.z * k], c: (0.5 + 0.34 * lob + 0.16 * Math.max(0, v.y)) * (y < 0.12 ? 0.72 : 1) }; };
  for (let i = 0; i < q.count; i += 3) { const a = at(i), b = at(i + 1), c = at(i + 2); if (a.p[1] <= -0.1 && b.p[1] <= -0.1 && c.p[1] <= -0.1) continue; s.tri(a.p, b.p, c.p, a.c, b.c, c.c); }
  g0.dispose(); return s.done();
}
function tableShape() {   // a table coral: a stout foot and two broad tiers, knuckled on top with a pale rim
  const s = new Shape(); s.stick([0, 0, 0], [0.05, 0.42, 0], 0.17, 0.12, 0.45, 0.5, 5);
  for (const [cx, cz, y, R, n] of [[0.04, 0, 0.5, 1, 13], [-0.42, 0.3, 0.28, 0.55, 9]]) { const r = (i) => R * (0.86 + 0.16 * Math.sin(i * 2.3 + R * 5)), p = (i, k, h) => { const a = i / n * TAU; return [cx + Math.sin(a) * r(i % n) * k, y + h, cz + Math.cos(a) * r(i % n) * k]; };
    for (let i = 0; i < n; i++) { s.quad(p(i, 0.62, 0.02), p(i + 1, 0.62, 0.02), p(i + 1, 1, 0.075), p(i, 1, 0.075), 0.78, 0.86, PALE, PALE); s.tri([cx, y - 0.03, cz], p(i, 0.62, 0.02), p(i + 1, 0.62, 0.02), 0.66, 0.84, 0.76); s.tri([cx, y - 0.16, cz], p(i + 1, 1, 0.055), p(i, 1, 0.055), 0.34, 0.42);
      if (R > 0.9) { const a = (i + 0.5) / n * TAU, k = 0.35 + 0.42 * ((i * 7) % 5) / 5, x = cx + Math.sin(a) * k * R, z = cz + Math.cos(a) * k * R, e = 0.05; for (let j = 0; j < 3; j++) { const t = j * 2.1 + i, u = t + 2.1; s.tri([x + Math.sin(t) * e, y, z + Math.cos(t) * e], [x + Math.sin(u) * e, y, z + Math.cos(u) * e], [x, y + 0.13, z], 0.8, 0.8, PALE); } } } }
  return s.done();
}
function stagShape() {   // a thicket of branching coral, every branch forked, the growing tips pale
  const s = new Shape(); for (let i = 0; i < 11; i++) { const a = i * 2.39996, r = 0.32 * Math.sqrt((i + 0.5) / 11), lean = 0.25 + 0.75 * r, b = [Math.sin(a) * r, 0, Math.cos(a) * r], h = 0.72 + 0.28 * Math.abs(Math.sin(i * 5.1)), m = [b[0] + Math.sin(a) * lean * 0.42, h * 0.52, b[2] + Math.cos(a) * lean * 0.42], t = [m[0] + Math.sin(a + 0.5) * lean * 0.36, h, m[2] + Math.cos(a + 0.5) * lean * 0.36];
    s.stick(b, m, 0.062, 0.05, 0.5, 0.82); s.stick(m, t, 0.05, 0.026, 0.82, PALE); const u = [m[0] + Math.sin(a - 0.9) * 0.27, h * 0.84, m[2] + Math.cos(a - 0.9) * 0.27]; s.stick(m, u, 0.042, 0.024, 0.8, PALE); }
  return s.done();
}
function leafShape() {   // lettuce coral: upright folded plates in a whorl
  const s = new Shape(); for (let i = 0; i < 9; i++) { const a = i * 0.7 + (i > 4 ? 0.35 : 0), r = i > 4 ? 0.24 : 0.52, h = i > 4 ? 0.8 : 0.52, w = 0.4, n = 5, p = (k, y) => { const t = k / n - 0.5, x = t * 2 * w, o = r + 0.1 * Math.sin(k * 2.2 + i) * (y ? 1 : 0.3) + (y ? 0.14 : -0.06); return [Math.sin(a) * o + Math.cos(a) * x, y ? h * (1 - 2.2 * t * t) : 0, Math.cos(a) * o - Math.sin(a) * x]; };
    for (let k = 0; k < n; k++) { s.quad(p(k, 0), p(k + 1, 0), p(k + 1, 1), p(k, 1), 0.46, 0.46, PALE, PALE); } }
  return s.done(0.35);
}
function fanShape() {   // a sea fan: ribs spreading in one plane from a short stem, crossed by a net of small ones
  const s = new Shape(), rib = (a, b, w, k0, k1) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), nx = -dy / l * w, ny = dx / l * w; s.quad([a[0] - nx, a[1] - ny, a[2]], [a[0] + nx, a[1] + ny, a[2]], [b[0] + nx * 0.6, b[1] + ny * 0.6, b[2]], [b[0] - nx * 0.6, b[1] - ny * 0.6, b[2]], k0, k0, k1, k1); };
  const P = (a, r) => [Math.sin(a) * r, 0.16 + r * (0.62 + 0.38 * Math.cos(a)), 0.07 * Math.sin(a * 3 + r * 4)], n = 9; rib([0, 0, 0], [0, 0.18, 0], 0.04, 0.5, 0.6);
  for (let i = 0; i < n; i++) { const a = -1.25 + 2.5 * i / (n - 1), R = 0.86 - 0.1 * Math.abs(Math.sin(i * 1.9)); rib(P(a * 0.5, 0.02), P(a * 0.8, R * 0.4), 0.021, 0.62, 0.8); rib(P(a * 0.8, R * 0.4), P(a, R * 0.75), 0.017, 0.8, 0.95); rib(P(a, R * 0.75), P(a + 0.06, R), 0.013, 0.95, PALE); rib(P(a, R * 0.72), P(a - 0.13, R * 0.95), 0.011, 0.95, PALE); }
  for (let k = 0; k < 6; k++) { const r = 0.24 + k * 0.105, w = 0.8 + 0.2 * Math.min(1, r / 0.6); for (let i = 0; i < 9; i++) { const a = (-1.2 + 2.4 * i / 9) * w, b = (-1.2 + 2.4 * (i + 1) / 9) * w; if ((i * 3 + k) % 7 !== 0) rib(P(a, r + 0.03 * (i % 2)), P(b, r + 0.03 * ((i + 1) % 2)), 0.008, 0.8, 0.86); } }
  return s.done(0.25);
}
function whipShape() { const s = new Shape(); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.08 + 0.1 * (i % 3), h = 0.7 + 0.3 * Math.abs(Math.sin(i * 3.7)), p = (t) => [Math.sin(a) * (r + 0.3 * t * t), h * t, Math.cos(a) * (r + 0.3 * t * t)]; for (let k = 0; k < 3; k++) { const A = p(k / 3), B = p((k + 1) / 3), w = 0.02 - 0.004 * k, x = Math.cos(a) * w, z = -Math.sin(a) * w; s.quad([A[0] - x, A[1], A[2] - z], [A[0] + x, A[1], A[2] + z], [B[0] + x, B[1], B[2] + z], [B[0] - x, B[1], B[2] - z], 0.55 + 0.2 * k, 0.55 + 0.2 * k, 0.75 + 0.2 * k, 0.75 + 0.2 * k); } } return s.done(0.4); }
function grassShape() { const s = new Shape(); for (let i = 0; i < 13; i++) { const a = i * 2.4, r = 0.5 * Math.sqrt((i + 0.4) / 13), h = 0.62 + 0.38 * Math.abs(Math.sin(i * 4.3)), f = i * 1.7, x = Math.sin(a) * r, z = Math.cos(a) * r, dx = Math.sin(f) * 0.24, dz = Math.cos(f) * 0.24, w = 0.028, ux = Math.cos(f) * w, uz = -Math.sin(f) * w, A = [x - ux, 0, z - uz], B = [x + ux, 0, z + uz], M = [x + dx * 0.35, h * 0.55, z + dz * 0.35], T = [x + dx, h, z + dz]; s.quad(A, B, [M[0] + ux, M[1], M[2] + uz], [M[0] - ux, M[1], M[2] - uz], 0.5, 0.5, 0.86, 0.86); s.tri([M[0] - ux, M[1], M[2] - uz], [M[0] + ux, M[1], M[2] + uz], T, 0.86, 0.86, 1.25); } return s.done(0.9); }
function starShape() { const s = new Shape(), mid = [0, 0.15, 0]; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, p = (t, r, y) => [Math.sin(t) * r, y, Math.cos(t) * r], T = p(a + 0.12 * Math.sin(i * 2.3), 1, 0.04), M = p(a, 0.5, 0.12), L = p(a - 0.3, 0.3, 0.02), Q = p(a + 0.3, 0.3, 0.02), l1 = p(a - 0.14, 0.72, 0.02), q1 = p(a + 0.14, 0.72, 0.02); s.tri(L, M, mid, 0.7, 1, 1); s.tri(M, Q, mid, 1, 0.7, 1); s.tri(L, l1, M, 0.7, 0.7, 1); s.tri(q1, Q, M, 0.7, 0.7, 1); s.tri(l1, T, M, 0.7, 1.1, 1); s.tri(T, q1, M, 1.1, 0.7, 1); } return s.done(); }
// The same five seen from further off: a few faces each, the same outline and tones.
function headFar() {
  const g0 = new THREE.IcosahedronGeometry(1, 1), q = g0.attributes.position, s = new Shape(), v = new V(), at = (i) => { v.fromBufferAttribute(q, i).normalize(); const lob = Math.abs(Math.sin(v.x * 4.1 + 0.7) * Math.sin(v.z * 3.9 + 2) + 0.55 * Math.sin(v.y * 5 + v.x * 2)), k = 0.9 + 0.13 * lob; return { p: [v.x * k, v.y < -0.1 ? -0.1 : v.y * k * 0.86, v.z * k], c: (0.58 + 0.26 * lob + 0.16 * v.y) * (v.y < 0.1 ? 0.7 : 1) }; };
  for (let i = 0; i < q.count; i += 3) { const a = at(i), b = at(i + 1), c = at(i + 2); if (a.p[1] <= -0.1 && b.p[1] <= -0.1 && c.p[1] <= -0.1) continue; s.tri(a.p, b.p, c.p, a.c, b.c, c.c); }
  g0.dispose(); return s.done();
}
function tableFar() { const s = new Shape(); s.stick([0, 0, 0], [0.04, 0.45, 0], 0.17, 0.12, 0.45, 0.5, 3); for (const [cx, cz, y, R, n] of [[0.04, 0, 0.5, 1, 8], [-0.42, 0.3, 0.28, 0.55, 5]]) { const p = (i, h) => { const a = i / n * TAU, r = R * (0.88 + 0.14 * Math.sin((i % n) * 2.3)); return [cx + Math.sin(a) * r, y + h, cz + Math.cos(a) * r]; }; for (let i = 0; i < n; i++) { s.tri([cx, y, cz], p(i, 0.07), p(i + 1, 0.07), 0.76, 1.02); s.tri([cx, y - 0.16, cz], p(i + 1, 0.05), p(i, 0.05), 0.34, 0.42); } } return s.done(); }
function stagFar() { const s = new Shape(), spike = (a, b, w, k) => { const p = (i) => { const t = i / 3 * TAU + a[0]; return [a[0] + Math.sin(t) * w, a[1], a[2] + Math.cos(t) * w]; }; for (let i = 0; i < 3; i++) s.tri(p(i), p(i + 1), b, k, k, PALE); };
  for (let i = 0; i < 9; i++) { const a = i * 2.39996, r = 0.32 * Math.sqrt((i + 0.5) / 9), lean = 0.3 + 0.8 * r, b = [Math.sin(a) * r, 0, Math.cos(a) * r], h = 0.72 + 0.28 * Math.abs(Math.sin(i * 5.1)), m = [b[0] + Math.sin(a) * lean * 0.4, h * 0.5, b[2] + Math.cos(a) * lean * 0.4]; spike(b, [m[0] + Math.sin(a + 0.5) * lean * 0.4, h, m[2] + Math.cos(a + 0.5) * lean * 0.34], 0.085, 0.6); if (i % 2) spike(m, [m[0] + Math.sin(a - 0.9) * 0.27, h * 0.86, m[2] + Math.cos(a - 0.9) * 0.27], 0.06, 0.8); }
  return s.done(); }
function leafFar() { const s = new Shape(); for (let i = 0; i < 8; i++) { const a = i * 0.785 + (i > 4 ? 0.35 : 0), r = i > 4 ? 0.24 : 0.5, h = i > 4 ? 0.8 : 0.52, w = 0.42, p = (x, y) => [Math.sin(a) * (r + (y ? 0.14 : -0.06)) + Math.cos(a) * x, y, Math.cos(a) * (r + (y ? 0.14 : -0.06)) - Math.sin(a) * x]; s.tri(p(-w * 0.7, 0), p(w * 0.7, 0), p(w, h * 0.7), 0.46, 0.46, 1.05); s.tri(p(-w * 0.7, 0), p(w, h * 0.7), p(0, h), 0.46, 1.05, PALE); s.tri(p(-w * 0.7, 0), p(0, h), p(-w, h * 0.66), 0.46, PALE, 1.05); } return s.done(0.35); }
function fanFar() { const s = new Shape(), P = (a, r) => [Math.sin(a) * r, 0.16 + r * (0.62 + 0.38 * Math.cos(a)), 0.07 * Math.sin(a * 3 + r * 4)]; for (let i = 0; i < 9; i++) { const a = -1.2 + 2.4 * i / 8, R = 0.92 - 0.12 * Math.abs(Math.sin(i * 1.9)), w = 0.105, m = P(a * 0.86, R * 0.52); s.tri([0, 0.02, 0], P(a * 0.86 - w * 0.8, R * 0.5), P(a * 0.86 + w * 0.8, R * 0.5), 0.6, 0.76); s.tri(P(a * 0.86 - w * 0.8, R * 0.5), P(a * 0.86 + w * 0.8, R * 0.5), P(a + 0.02, R), 0.8, 0.8, PALE); void m; } return s.done(0.25); }
const FARS = { headFar, tableFar, stagFar, leafFar, fanFar };
const SHAPES = { head: headShape, table: tableShape, stag: stagShape, leaf: leafShape, fan: fanShape, whip: whipShape, grass: grassShape, star: starShape, ...FARS }, SOFT = { fan: 1, fanFar: 1, whip: 1, grass: 1 };
let GEO = null, SWAY = null; const geos = () => (GEO ??= Object.fromEntries(Object.entries(SHAPES).map(([k, f]) => [k, f()])));
/** What bends in the surge: fans, whips and grass, more toward the tips. */
function sway() {
  return (SWAY ??= makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'coral-garden', onShader: (sh) => { sh.uniforms.uCgT = SHARED.time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uCgT;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { float cgP = instanceMatrix[3].x * 0.23 + instanceMatrix[3].z * 0.19, cgK = position.y * position.y; transformed.x += cgK * (0.11 * sin(uCgT * 0.8 + cgP) + 0.03 * sin(uCgT * 2.1 + cgP * 3.0)); transformed.z += cgK * 0.09 * sin(uCgT * 0.65 + cgP * 1.7); }
      #endif`); } }));
}
let LEAF = null; const leafMat = () => (LEAF ??= makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'coral-garden-still' }));
const matOf = (k) => (SOFT[k] ? sway() : k === 'leaf' || k === 'leafFar' ? leafMat() : twinMaterial(S.mats().solid, 'icol'));
let WARM = null;
/** For the package's warm list: the programs only this draws, linked at sea. */
export function gardenWarm() { if (!WARM) WARM = ['grass', 'leaf'].map((k) => { const m = new THREE.InstancedMesh(geos()[k], matOf(k), 1); m.setColorAt(0, W1); m.name = 'coral-garden-warm-' + k; return m; }); return WARM; }

// ---- where things are ------------------------------------------------------------------------------------------------------------
const TINTS = Object.fromEntries(Object.entries({
  head: ['#c9a86a', '#a98fb8', '#9fae6c', '#d0a07c', '#8fa3b8', '#b7788c'], table: ['#7f9fb8', '#a88cb4', '#b59a6a', '#86a88a', '#c98f7c'], stag: ['#7fa8cc', '#c9b27a', '#a99ad0', '#94c0a4', '#d99a86'], leaf: ['#a08848', '#78985e', '#a8708a', '#8c7a56'],
  fan: ['#d9503c', '#e0862f', '#c04a78', '#e6b03e', '#9a58a8'], whip: ['#e6c23c', '#d9702f', '#c84a4a'], grass: ['#5f9c58', '#79ae5c', '#4f8a5e'], star: ['#2f62c8', '#3b7bd6'] }).map(([k, l]) => [k, l.map(C)]));
const UP = new V(0, 1, 0), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new V(), _p = new V(), _m = new THREE.Matrix4(), _f = new V();
const seedOf = (ix, iz) => (Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ 0x5c0a1) >>> 0;
/** 0 in a channel of bare sand, 1 on the ground between channels (they wind between the bommies, some 3 to 5 m wide). */
const channel = (x, z) => sm(0.035, 0.12, Math.abs(N(x * 0.047 + 3.1, z * 0.047 - 8.8)));
/** The bommies of one cell, the fish over them know them too (shoals.js): [{ x, z, y, R, h, tone, seed }], pure. R: how wide, h: how high the rock of it stands. */
export function bommies(ground, ix, iz, clear = null) {
  const out = [], L = GARDEN.cell, r = mulberry(seedOf(ix, iz) ^ 0x77b1), cx = (ix + 0.5) * L, cz = (iz + 0.5) * L, g0 = ground(cx, cz); if (!Number.isFinite(g0) || g0 > -3 || g0 < -48 || clear && clear(cx, cz)) return out;
  const slope = Math.hypot(ground(cx + 3, cz) - ground(cx - 3, cz), ground(cx, cz + 3) - ground(cx, cz - 3)) / 6; if (slope > 0.75) return out;
  const hold = sm(-0.35, 0.25, N(cx * 0.031 + 11.3, cz * 0.031 - 4.1) + 0.35 * sm(0.06, 0.25, slope)), n = Math.floor(0.8 + 2.4 * hold + 0.8 * r());
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {   // (three tries for a place off the sand)
    const x = (ix + 0.12 + 0.76 * r()) * L, z = (iz + 0.12 + 0.76 * r()) * L, y = ground(x, z), R = 0.95 + 1.5 * r() * r() * (0.55 + 0.45 * hold) + (i ? 0 : 0.35 * r()), h = R * (0.7 + 0.35 * r()), tone = (r() * 6) | 0, seed = (r() * 1e9) | 0;
    if (channel(x, z) < 0.6 || !(y + h + 0.9 < GARDEN.top) || out.some((b) => Math.hypot(b.x - x, b.z - z) < (b.R + R) * 1.15)) continue; out.push({ x, z, y, R, h, tone, seed }); break;
  }
  return out;
}
const _n = new V();
/** Growth on growth: a mound of three or four massive heads, tables and plates standing out of its sides as ledges, its crown crowded, a thicket round its foot. */
function growBommie(B, { put, nrm, ground, d }) {
  const r = mulberry(B.seed), { x: X, z: Z, y: Y, R, h, tone } = B, deep = d > 22, big = [[0, 0, R, h]];
  put('head', X, Z, UP, R, tone, h / R / 0.86, r() * TAU, 0.08);
  for (let i = 0, a = r() * TAU, n = 2 + ((r() * 2) | 0); i < n; i++) { a += 2.1 + r(); const q = R * (0.45 + 0.3 * r()), o = R * (0.75 + 0.2 * r()), x = X + Math.sin(a) * o, z = Z + Math.cos(a) * o; big.push([Math.sin(a) * o, Math.cos(a) * o, q, q]); put('head', x, z, UP, q, tone + (r() < 0.4 ? 1 : 0), 1.05, r() * TAU, 0.1); }
  // on(a, k): a place on the mound, k 0 at its top .. 1 at its foot, and which way is out there
  const on = (a, k) => { const o = R * 0.88 * Math.sin(k * 1.5), y = Y + h * 0.94 * Math.cos(k * 1.5) - 0.06; _n.set(Math.sin(a) * k, 1.15 - k * 0.7, Math.cos(a) * k).normalize(); return [X + Math.sin(a) * o, Z + Math.cos(a) * o, y]; };
  const k1 = deep ? ['leaf', 'fan', 'whip'][tone % 3] : ['stag', 'leaf', 'table'][tone % 3];
  for (let i = 0, n = 5 + Math.round(R * 2.4); i < n; i++) {   // the crown
    const a = i * 2.39996 + tone, k = 0.12 + 0.62 * Math.sqrt((i + 0.4) / n), [x, z, y] = on(a, k), q = r(), kind = q < 0.5 ? k1 : q < 0.7 ? 'head' : deep ? (q < 0.86 ? 'fan' : 'whip') : q < 0.86 ? 'stag' : 'leaf';
    put(kind, x, z, _n.clone().lerp(UP, 0.4).normalize(), kind === 'head' ? 0.24 + 0.24 * r() : kind === 'fan' || kind === 'whip' ? 0.6 + 0.6 * r() : 0.34 + 0.3 * r(), kind === k1 ? tone : tone + 1 + (i & 1), 1, r() * TAU, 0.06, y);
  }
  for (let i = 0, n = 2 + ((r() * 3) | 0), a = r() * TAU; i < n; i++) { a += 1.3 + 1.6 * r(); const [x, z, y] = on(a, 0.95), q = 0.5 + 0.5 * r() * R / 1.6; put(deep && r() < 0.4 ? 'leaf' : 'table', x + Math.sin(a) * 0.15, z + Math.cos(a) * 0.15, _n.set(Math.sin(a) * 0.22, 1, Math.cos(a) * 0.22).normalize(), q, tone + i, 0.85, r() * TAU, 0.1, y + 0.05 + 0.3 * h * r()); }   // the ledges
  for (let i = 0, a0 = r() * TAU, n = 6 + ((r() * 6) | 0); i < n; i++) { const a = a0 + 3.6 * i / n + 0.3 * r(), o = R * (1.18 + 0.3 * r()), x = X + Math.sin(a) * o, z = Z + Math.cos(a) * o; put(deep ? (i % 3 ? 'leaf' : 'fan') : i % 4 ? 'stag' : 'leaf', x, z, nrm(x, z, 0.6), 0.42 + 0.34 * r(), tone + 2, 1, r() * TAU, 0.04, null); }   // the thicket at its foot
  for (let i = 0; i < 3; i++) { const a = r() * TAU, o = R * (1.35 + 0.5 * r()), x = X + Math.sin(a) * o, z = Z + Math.cos(a) * o; put('head', x, z, nrm(x, z, 0.5), 0.16 + 0.2 * r(), tone + 3 + i); }
  void ground; void big;
}
/** One cell's things: [{ k, x, y, z, m (Matrix4), c (Color) }]. ground(x, z): the floor's height. clear(x, z): true where nothing may stand (the wreck). */
export function gardenPlan(ground, ix, iz, clear = null) {
  const out = [], L = GARDEN.cell, r = mulberry(seedOf(ix, iz)), cx = (ix + 0.5) * L, cz = (iz + 0.5) * L, g0 = ground(cx, cz); if (!Number.isFinite(g0) || clear && clear(cx, cz)) return out;
  const gx = (ground(cx + 3, cz) - ground(cx - 3, cz)) / 6, gz = (ground(cx, cz + 3) - ground(cx, cz - 3)) / 6, slope = Math.hypot(gx, gz), span = slope * L * 0.6;
  if (g0 - span > GARDEN.top - 0.2 || g0 + span < -GARDEN.deep) return out;
  const put = (k, x, z, n, s, tone, sy = 1, ry = r() * TAU, sink = 0.03, yy = null) => { const y = yy ?? ground(x, z); if (!(y + s * 0.9 < GARDEN.top)) return; _q.setFromUnitVectors(UP, n).multiply(_r.setFromAxisAngle(UP, ry)); const T = TINTS[k], c = T[tone % T.length].clone().multiplyScalar(0.86 + 0.28 * r()), w = sm(16, 44, -y); c.r *= 1 + 3 * w; c.g *= 1 + 0.6 * w;   // (the deep takes the red out: the fans and heads keep some of it)
    out.push({ k, x, y, z, s, m: new THREE.Matrix4().compose(_p.set(x, y - s * sink, z), _q, _s.set(s, s * sy, s)), c }); };
  const Q = L / 4, H = new Float32Array(49); for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) H[i * 7 + j] = ground((ix - 0.25) * L + i * Q, (iz - 0.25) * L + j * Q);   // (how the ground leans, from one grid a cell: asking it four times a coral was most of the cost)
  const nrm = (x, z, k) => { const u = Math.max(0, Math.min(5.99, (x / L - ix + 0.25) * 4)), v = Math.max(0, Math.min(5.99, (z / L - iz + 0.25) * 4)), i = u | 0, j = v | 0, fu = u - i, fv = v - j, A = H[i * 7 + j], Bq = H[i * 7 + 7 + j], Cq = H[i * 7 + j + 1], D = H[i * 7 + 8 + j]; return new V(((A - Bq) * (1 - fv) + (Cq - D) * fv) / Q, 1, ((A - Cq) * (1 - fu) + (Bq - D) * fu) / Q).normalize().lerp(UP, k).normalize(); };
  const d = -g0, wall = sm(0.45, 0.95, slope), light = sm(62, 16, d), grow = N(cx * 0.031 + 11.3, cz * 0.031 - 4.1), mead = N(cx * 0.022 - 7.7, cz * 0.022 + 15.2), face = Math.min(2.6, Math.hypot(1, slope));
  if (wall > 0.3) {   // a face: fans across the current, whips, plates and lettuce standing out of it, in crowds of one kind and tone
    for (let i = 0, n = Math.round((4.6 + 3.6 * r()) * wall * face); i < n; i++) {
      const X = (ix + r()) * L, Z = (iz + r()) * L, q = r(), k = q < 0.42 ? 'fan' : q < 0.6 ? 'whip' : q < 0.6 + 0.2 * light ? 'leaf' : q < 0.7 + 0.2 * light ? 'table' : 'fan', tone = (r() * 5) | 0, m = 2 + ((r() * 3) | 0), ry = Math.atan2(-gx, -gz) + (r() - 0.5) * 0.7;
      for (let j = 0; j < m; j++) { const a = r() * TAU, o = 1.7 * Math.sqrt(r()), x = X + Math.sin(a) * o, z = Z + Math.cos(a) * o; put(k, x, z, nrm(x, z, k === 'fan' || k === 'whip' ? 0.55 : 0.4), k === 'fan' ? 0.9 + 1.3 * r() * r() + (j ? 0 : 0.5) : k === 'whip' ? 0.8 + 0.8 * r() : 0.45 + 0.55 * r(), tone, 1, k === 'fan' ? ry : r() * TAU, 0.05); }
    }
  }
  if (wall > 0.3) for (let i = 0, n = Math.round((2 + 2.5 * r()) * wall * face * (0.4 + 0.6 * light)); i < n; i++) {   // and knuckles of coral on it, each with its crown: a face is never bare rock between the fans
    const X = (ix + r()) * L, Z = (iz + r()) * L, R = 0.45 + 0.6 * r(), tone = (r() * 6) | 0, u = nrm(X, Z, 0.35); put('head', X, Z, u, R, tone, 0.8, r() * TAU, 0.12);
    for (let j = 0, m = 3 + ((r() * 3) | 0); j < m; j++) { const a = j * 2.4 + tone, x = X + Math.sin(a) * R * 1.2, z = Z + Math.cos(a) * R * 1.2, k = j % 3 === 0 ? 'fan' : light > 0.3 ? (j % 3 === 1 ? 'leaf' : 'table') : 'whip'; put(k, x, z, nrm(x, z, 0.5), k === 'fan' || k === 'whip' ? 0.7 + 0.6 * r() : 0.35 + 0.3 * r(), tone + j, 1, k === 'fan' ? Math.atan2(-gx, -gz) + (r() - 0.5) : r() * TAU, 0.06); }
  }
  const flat = 1 - wall, hard = sm(-0.12, 0.3, grow + 0.35 * sm(0.06, 0.25, slope));
  if (flat > 0.25 && d < 60) {
    for (const B of bommies(ground, ix, iz, clear)) growBommie(B, { put, nrm, r, ground, d });
    // between them: thickets of one kind and small gardens, thick where the reef takes hold; the channels of sand between the bommies stay open
    for (let i = 0, n = Math.round((1.2 + 5.2 * hard) * (0.6 + 0.8 * r()) * flat * (0.4 + 0.6 * light)); i < n; i++) {
      const X = (ix + r()) * L, Z = (iz + r()) * L; if (channel(X, Z) < 0.45 && r() < 0.9) continue;
      const q = r(), big = q < 0.3 ? 'head' : q < 0.5 ? 'table' : q < 0.85 ? 'stag' : 'leaf', tone = (r() * 6) | 0, R = big === 'head' ? 0.4 + 0.7 * r() * r() : big === 'table' ? 0.7 + 0.7 * r() : 0.55 + 0.4 * r(); put(big, X, Z, nrm(X, Z, 0.6), R, tone, big === 'head' ? 0.8 + 0.4 * r() : 1);
      if (d > 40) { if (r() < 0.8) put(r() < 0.5 ? 'fan' : 'whip', X + 1, Z, UP, 0.8 + 0.7 * r(), tone); continue; }
      const kinds = d > 22 ? ['leaf', 'whip', 'fan', 'head'] : ['stag', 'stag', 'leaf', 'head', 'table'], k1 = big === 'stag' ? 'stag' : kinds[(r() * kinds.length) | 0], m = 4 + ((r() * 5) | 0), t1 = big === 'stag' ? tone : (r() * 5) | 0;
      for (let j = 0; j < m; j++) { const a = j * 2.39996 + tone, o = R * (0.85 + 0.35 * j / m) + 0.3 * r(), x = X + Math.sin(a) * o, z = Z + Math.cos(a) * o, k = r() < 0.75 ? k1 : kinds[(r() * kinds.length) | 0]; put(k, x, z, nrm(x, z, 0.5), (k === 'head' ? 0.22 : k === 'fan' || k === 'whip' ? 0.7 : 0.36) * (0.75 + 0.8 * r()), k === k1 ? t1 : t1 + 1); }
      if (r() < 0.16) put('star', X + R * 1.3, Z - R * 0.9, nrm(X, Z, 0), 0.14 + 0.06 * r(), i);
    }
    // meadows of sea grass on the sand, thinning to their edges
    const M = sm(0.05, 0.3, mead) * (1 - 0.7 * hard) * sm(26, 15, d) * sm(1.8, 3.5, d) * sm(0.3, 0.12, slope);
    for (let i = 0, n = Math.round(M * 26 * (0.6 + 0.7 * r())); i < n; i++) { const x = (ix + r()) * L, z = (iz + r()) * L; if (N(x * 0.14, z * 0.14) < -0.12) continue; put('grass', x, z, nrm(x, z, 0.5), 0.55 + 0.45 * r(), (N(x * 0.08 + 3, z * 0.08) > 0 ? 0 : 1) + (r() < 0.2 ? 1 : 0), 0.7 + 0.5 * r()); }
    if (M < 0.05 && r() < 0.16) put('star', cx + (r() - 0.5) * L, cz + (r() - 0.5) * L, UP, 0.16, ix & 7);
  }
  return out;
}

const SOFTK = { fan: 42, whip: 40, grass: 60 };   // how far a thing of size s shows: 9 m and so many more for each metre of it (62 for the rest). A finger of coral is lost in the water long before a mound is
/** What stands close round the camera, kind by kind: whole shapes in instances, planned a cell at a time, two cells a frame, the nearest first.
 *  def: { name, cell, reach, fade, cap: { kind: most drawn }, geos(), matOf(kind), plan(ix, iz) -> things, state(p) -> 0 (not drawn) or { reach, k } } */
export function nearField({ scene, camera }, def) {
  const cells = new Map(), near = {}, stats = { cells: 0, shown: 0, tris: 0, on: false, cellMs: 0, fillMs: 0 }, L = def.cell;
  let ims = null, group = null, hidden = false, lx = NaN, lz = NaN, dirty = false, was = null, fx = 0, fz = 0;
  /** Has the view turned past what was filled for it? (the view is about 95 degrees wide, what is filled about 155) */
  function turned() { if (!camera.getWorldDirection) return false; camera.getWorldDirection(_f); const l = Math.hypot(_f.x, _f.z); if (l < 0.6) return !!(fx || fz); return !(fx || fz) || (_f.x * fx + _f.z * fz) / l < 0.92; }
  function make() { group = new THREE.Group(); group.name = def.name; ims = {}; const G = def.geos(); for (const k of Object.keys(G)) { if (!k.endsWith('Far')) near[k] = []; const im = new THREE.InstancedMesh(G[k], def.matOf(k), def.lod?.[k] ? def.lod[k][0] : def.cap[k.replace('Far', '')]); im.name = def.name + '-' + k; im.setColorAt(0, W1); im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = !!def.shade; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); ims[k] = im; group.add(im); } scene.add(group); }
  const byD = (a, b) => a.d - b.d;
  /** l[a..b) into one mesh, shrinking to nothing at the edge of sight. */
  function pour(im, l, a, b, edge, w) {
    for (let i = a; i < b; i++) { const o = l[i], e = o.s ? Math.min(edge, 9 + o.s * (SOFTK[o.k] ?? 62)) : edge, v = Math.min(w, e * 0.3), s = 1 - sm(e - v, e, o.d); if (s < 1) { _m.copy(o.m); _m.scale(_s.set(s, s, s)); im.setMatrixAt(i - a, _m); } else im.setMatrixAt(i - a, o.m); im.setColorAt(i - a, o.c); }
    const n = b - a; im.count = n; im.visible = n > 0; if (n) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; } stats.shown += n; stats.tris += n * im.geometry.attributes.position.count / 3;
  }
  function fill(x, z, st) {   // the nearest things of each kind, small at the edge of sight so none pops in
    const t0 = performance.now(); for (const k in near) near[k].length = 0;
    camera.getWorldDirection?.(_f); const fl = Math.hypot(_f.x, _f.z), all = !camera.getWorldDirection || fl < 0.6; fx = all ? 0 : _f.x / fl; fz = all ? 0 : _f.z / fl;   // (what lies well behind the camera is left out; looking steeply up or down, nothing is)
    for (const c of cells.values()) for (const o of c) { const dx = o.x - x, dz = o.z - z; o.d = Math.hypot(dx, dz); if (o.d < (o.s ? Math.min(st.reach, 9 + o.s * (SOFTK[o.k] ?? 62)) : st.reach) && (all || o.d < 6 || dx * fx + dz * fz > 0.2 * o.d)) near[o.k].push(o); }
    stats.shown = stats.tris = 0;
    for (const k in near) {
      const l = near[k], max = Math.round(def.cap[k] * st.k), lod = def.lod?.[k]; let edge = st.reach; if (lod || l.length > max) l.sort(byD); if (l.length > max) { edge = l[max].d; l.length = max; }
      let n0 = l.length; if (lod) { n0 = 0; while (n0 < l.length && n0 < lod[0] && l[n0].d < lod[1]) n0++; }
      const w = Math.min(def.fade, edge * 0.3); pour(ims[k], l, 0, n0, edge, w); if (lod) pour(ims[k + 'Far'], l, n0, l.length, edge, w);
    }
    stats.fillMs = Math.max(stats.fillMs, performance.now() - t0);
  }
  return {
    stats,
    update() {
      const p = camera.position, st = hidden ? null : def.state(p); stats.on = !!st;
      if (!st) { if (group) group.visible = false; return; }
      if (!group) make(); group.visible = true; if (st !== was) { was = st; lx = NaN; }
      const n = Math.ceil(st.reach / L), ix = Math.floor(p.x / L), iz = Math.floor(p.z / L); let left = 2; const tf = performance.now();   // (one cell when it was dear)
      for (let r = 0; r <= n && left > 0; r++) for (let a = -r; a <= r && left > 0; a++) for (let b = -r; b <= r && left > 0; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const k = (ix + a) * 100003 + iz + b; if (cells.has(k)) continue; const t0 = performance.now(), c = def.plan(ix + a, iz + b); c.ix = ix + a; c.iz = iz + b; cells.set(k, c); left--; dirty = true; if (performance.now() - tf > 1.2) left = 0; stats.cellMs = Math.max(stats.cellMs, performance.now() - t0); }
      if (cells.size > 220) for (const [k, c] of cells) if (Math.abs(c.ix - ix) > n + 2 || Math.abs(c.iz - iz) > n + 2) cells.delete(k);
      if (dirty && left > 0 || !(Math.hypot(p.x - lx, p.z - lz) < 2.5) || turned()) { fill(p.x, p.z, st); lx = p.x; lz = p.z; dirty = left <= 0; }
      stats.cells = cells.size;
    },
    hide(v = true) { hidden = !!v; if (hidden && group) group.visible = false; },
    forget() { cells.clear(); lx = NaN; },
    dispose() { if (group) { scene.remove(group); for (const k in ims) ims[k].dispose(); group = ims = null; } cells.clear(); },
  };
}

/** The bommies' rock is solid: pushes p (a diver, the camera, an animal looking for room) out of those round it. Nothing is kept but the last 64 cells' lists. */
function solidBommies(ground, clear) {
  const kept = new Map(), at = (ix, iz) => { const k = ix * 100003 + iz; let l = kept.get(k); if (!l) { if (kept.size > 64) kept.clear(); kept.set(k, l = bommies(ground, ix, iz, clear)); } return l; };
  return (p, r = 0.45) => {
    if (!(p.y < 0) || p.y < -52) return false; let hit = false; const L = GARDEN.cell, a0 = Math.floor((p.x - 3) / L), a1 = Math.floor((p.x + 3) / L), b0 = Math.floor((p.z - 3) / L), b1 = Math.floor((p.z + 3) / L);
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) for (const B of at(a, b)) {
      const w = B.R * 0.85 + r, t = B.h * 0.85 + r, dx = p.x - B.x, dy = p.y - B.y, dz = p.z - B.z, q = Math.sqrt((dx * dx + dz * dz) / (w * w) + dy * dy / (t * t)); if (q >= 1) continue;
      hit = true; if (q < 1e-3) p.y = B.y + t; else { p.x = B.x + dx / q; p.y = B.y + dy / q; p.z = B.z + dz / q; }
    }
    return hit;
  };
}

export function installGarden(ctx = {}) {
  const { scene = null, camera = null, world = null, clear = null } = ctx; if (!scene || !camera || !world || typeof world.groundAt !== 'function') return { update() {}, hide() {}, dispose() {}, stats: {} };
  const ground = (x, z) => world.groundAt(x, z), F = GARDEN, under = { reach: F.reach, k: 1 }, air = { reach: F.air.reach, k: F.air.k };
  const solid = solidBommies(ground, clear), before = world.reefCollide; let live = true; world.reefCollide = (p, r) => { const a = before ? before(p, r) : false, b = live && !F.indoors() ? solid(p, r) : false; return a || b; };   // (chained like every other module's rock; quiet once the region goes)
  const N0 = nearField(ctx, { ...F, name: 'coral-garden', geos, matOf, plan: (ix, iz) => gardenPlan(ground, ix, iz, clear),
    state: (p) => { if (p.y > F.air.y || F.indoors()) return null; const g = ground(p.x, p.z); return p.y < 0.2 ? (g < -1 ? under : null) : g < -0.3 && g > -F.air.deep ? air : null; } });
  return { ...N0, dispose() { live = false; if (before) world.reefCollide = before; N0.dispose(); } };
}
