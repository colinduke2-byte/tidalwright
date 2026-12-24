// Tidewright: what grows on the bottom close round a diver in the coral chain, between and beyond the reef's own colonies (corals.js): coral
// heads, table corals, thickets of branching coral, sea fans and whips on the walls, meadows of sea grass on the lagoon's sand, a blue star here and
// there. Kinds the chain's reefs already grow (reefs.js KINDS), drawn as whole shapes that read across the water. Dressing only: nothing here can
// be caught, taken or bumped (every piece is lower than a diver's fins, or thin). Drawn while the camera is under water, and
// (fewer, nearer) from a deck over the shallows, where the reef shows through the surface.
//   installGarden(ctx) -> { update, hide, dispose, stats }   a region system (systems.js)
//   gardenPlan(ground, ix, iz, clear)  -> the things of one cell (pure: the same on every visit and for everyone)
import * as THREE from 'three';
import { twinMaterial } from '../../shared.js';
import { mulberry, N, sm, TAU } from '../../islands/common.js';
import * as S from '../../shore.js';
import { SHAPES as GROWN, materialOf } from './growth.js';
import { LEDGES, ledgesAt, onLedge, faceCell } from './ledges.js';

export const GARDEN = { cell: 12, reach: 50, fade: 10, cap: { head: 260, table: 120, stag: 210, leaf: 170, fan: 100, whip: 50, grass: 150, star: 14 }, top: -0.85, deep: 95,
  lod: { head: [18, 15], table: [14, 15], stag: [14, 13], leaf: [12, 12] },   // the full shape for the nearest [how many, within m]; plainer ones (…Far) beyond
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
function starShape() { const s = new Shape(), mid = [0, 0.15, 0]; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, p = (t, r, y) => [Math.sin(t) * r, y, Math.cos(t) * r], T = p(a + 0.12 * Math.sin(i * 2.3), 1, 0.04), M = p(a, 0.5, 0.12), L = p(a - 0.3, 0.3, 0.02), Q = p(a + 0.3, 0.3, 0.02), l1 = p(a - 0.14, 0.72, 0.02), q1 = p(a + 0.14, 0.72, 0.02); s.tri(L, M, mid, 0.7, 1, 1); s.tri(M, Q, mid, 1, 0.7, 1); s.tri(L, l1, M, 0.7, 0.7, 1); s.tri(q1, Q, M, 0.7, 0.7, 1); s.tri(l1, T, M, 0.7, 1.1, 1); s.tri(T, q1, M, 1.1, 0.7, 1); } return s.done(); }
const SHAPES = { ...GROWN, star: starShape };   // (growth.js: heads, tables, thickets, lettuce, fans, whips, grass and their plainer forms)
let GEO = null; const geos = () => (GEO ??= Object.fromEntries(Object.entries(SHAPES).map(([k, f]) => [k, f()])));
const matOf = (k) => (k === 'star' ? twinMaterial(S.mats().solid, 'icol') : materialOf(k));
let WARM = null;
/** For the package's warm list: the programs only this draws, linked at sea. */
export function gardenWarm() { if (!WARM) WARM = ['grass', 'leaf'].map((k) => { const m = new THREE.InstancedMesh(geos()[k], matOf(k), 1); m.setColorAt(0, W1); m.name = 'coral-garden-warm-' + k; return m; }); return WARM; }

// ---- where things are ------------------------------------------------------------------------------------------------------------
const TINTS = Object.fromEntries(Object.entries({
  head: ['#b8923e', '#8f6ea6', '#7f9440', '#bd7446', '#6f86a8', '#a8527c'], table: ['#6d8fae', '#9a72a8', '#a8843e', '#6f9468', '#bd7658'], stag: ['#6a94c4', '#bd9a4e', '#9280c8', '#74ac84', '#cc7e66'], leaf: ['#a08848', '#78985e', '#a8708a', '#8c7a56'],
  fan: ['#99523f', '#bd8438', '#8a4f8c', '#bfa055', '#7560a6', '#9c5a70', '#a8693e'], whip: ['#b8693a', '#c99a44', '#8f4450', '#a8785a', '#7f5a84', '#c4b078'], grass: ['#5f9c58', '#79ae5c', '#4f8a5e'], star: ['#2f62c8', '#3b7bd6'] }).map(([k, l]) => [k, l.map(C)]));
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
    if (channel(x, z) < 0.6 || Math.hypot(ground(x + 1.5, z) - ground(x - 1.5, z), ground(x, z + 1.5) - ground(x, z - 1.5)) > 1.5 || !(y + h + 0.9 < GARDEN.top) || out.some((b) => Math.hypot(b.x - x, b.z - z) < (b.R + R) * 1.15)) continue; out.push({ x, z, y, R, h, tone, seed }); break;
  }
  return out;
}
const _n = new V(), _spot = {};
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
  const d = -g0, onFace = (x, z) => { const F = faceCell(ground, Math.floor(x / LEDGES.cell), Math.floor(z / LEDGES.cell), clear); if (!F) return null; F.spot(x, z, _spot); return _spot.k > 0 && _spot.out > 0 ? _spot : null; };   // (on the cut face, ledges.js, where the face really is over that place: lifted straight up by its thickness, coral hung in the water beside it)
  const put = (k, x, z, n, s, tone, sy = 1, ry = r() * TAU, sink = 0.03, yy = null) => { const f = yy === null && d > 8 ? onFace(x, z) : null; if (f) { x = f.x; z = f.z; } const y = f ? f.y : yy ?? ground(x, z); if (!(y + s * 0.9 < GARDEN.top)) return; _q.setFromUnitVectors(UP, n).multiply(_r.setFromAxisAngle(UP, ry)); const T = TINTS[k], c = T[tone % T.length].clone().multiplyScalar(0.86 + 0.28 * r()), w = sm(16, 44, -y); c.r *= 1 + 1.9 * w; c.g *= 1 + 0.5 * w;   // (the deep takes the red out: the fans and heads keep some of it)
    out.push({ k, x, y, z, s, m: new THREE.Matrix4().compose(_p.set(x, y - s * sink, z), _q, _s.set(s, s * sy, s)), c }); };
  const Q = L / 4, H = new Float32Array(49); for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) H[i * 7 + j] = ground((ix - 0.25) * L + i * Q, (iz - 0.25) * L + j * Q);   // (how the ground leans, from one grid a cell: asking it four times a coral was most of the cost)
  const nrm = (x, z, k) => { const u = Math.max(0, Math.min(5.99, (x / L - ix + 0.25) * 4)), v = Math.max(0, Math.min(5.99, (z / L - iz + 0.25) * 4)), i = u | 0, j = v | 0, fu = u - i, fv = v - j, A = H[i * 7 + j], Bq = H[i * 7 + 7 + j], Cq = H[i * 7 + j + 1], D = H[i * 7 + 8 + j]; return new V(((A - Bq) * (1 - fv) + (Cq - D) * fv) / Q, 1, ((A - Cq) * (1 - fu) + (Bq - D) * fu) / Q).normalize().lerp(UP, k).normalize(); };
  const wall = sm(0.45, 0.95, slope), light = sm(62, 16, d), grow = N(cx * 0.031 + 11.3, cz * 0.031 - 4.1), mead = N(cx * 0.022 - 7.7, cz * 0.022 + 15.2), face = Math.min(2.6, Math.hypot(1, slope));
  if (wall > 0.3) {   // a face: fans across the current, whips, plates and lettuce standing out of it as shelves, in crowds of one kind and tone
    for (let i = 0, n = Math.round((4.6 + 3.6 * r()) * wall * face); i < n; i++) {
      const X = (ix + r()) * L, Z = (iz + r()) * L, q = r(), k = q < 0.42 ? 'fan' : q < 0.6 ? 'whip' : q < 0.6 + 0.2 * light ? 'leaf' : q < 0.7 + 0.2 * light ? 'table' : 'fan', tone = (r() * 5) | 0, m = 2 + ((r() * 3) | 0), ry = Math.atan2(-gx, -gz) + (r() - 0.5) * 0.7;
      for (let j = 0; j < m; j++) { const a = r() * TAU, o = 1.7 * Math.sqrt(r()), x = X + Math.sin(a) * o, z = Z + Math.cos(a) * o; put(k, x, z, nrm(x, z, k === 'fan' || k === 'whip' ? 0.55 : 0.9), k === 'fan' ? 0.9 + 1.3 * r() * r() + (j ? 0 : 0.5) : k === 'whip' ? 0.8 + 0.8 * r() : 0.45 + 0.55 * r(), k === 'fan' && j % 3 === 1 ? tone + 2 : tone, 1, k === 'fan' ? ry : r() * TAU, 0.05); }
    }
  }
  if (wall > 0.3) for (let i = 0, n = Math.round((2 + 2.5 * r()) * wall * face * (0.4 + 0.6 * light)); i < n; i++) {   // and knuckles of coral on it, each with its crown: a face is never bare rock between the fans
    const X = (ix + r()) * L, Z = (iz + r()) * L, R = 0.45 + 0.6 * r(), tone = (r() * 6) | 0, u = nrm(X, Z, 0.35); put('head', X, Z, u, R, tone, 0.8, r() * TAU, 0.12);
    for (let j = 0, m = 3 + ((r() * 3) | 0); j < m; j++) { const a = j * 2.4 + tone, x = X + Math.sin(a) * R * 1.2, z = Z + Math.cos(a) * R * 1.2, k = j % 3 === 0 ? 'fan' : light > 0.3 ? (j % 3 === 1 ? 'leaf' : 'table') : 'whip'; put(k, x, z, nrm(x, z, k === 'fan' || k === 'whip' ? 0.5 : 0.9), k === 'fan' || k === 'whip' ? 0.7 + 0.6 * r() : 0.35 + 0.3 * r(), tone + j, 1, k === 'fan' ? Math.atan2(-gx, -gz) + (r() - 0.5) : r() * TAU, 0.06); }
  }
  if (d > 6) for (const l of ledgesAt(ground, Math.floor(cx / LEDGES.cell), Math.floor(cz / LEDGES.cell), clear)) {   // the ledges (ledges.js) that stand in this cell: plates and heads on their tops, fans and whips off their lips; wallgrowth.js the rest)
    if (Math.floor(l.x / L) !== ix || Math.floor(l.z / L) !== iz) continue; const q = mulberry(l.seed), tone = (q() * 5) | 0, out = (k) => new V(l.ox * k, 1, l.oz * k).normalize(), low = l.y < -45;
    for (let i = 0, n = 3 + Math.round(l.w * 0.9); i < n; i++) { const u = -0.82 + 1.64 * (i + 0.6 * q()) / n, t = q(), k = t < 0.34 ? 'table' : t < 0.6 ? 'leaf' : t < 0.78 ? 'head' : low ? 'whip' : 'stag', p = onLedge(l, u, 0.35 + 0.5 * q()); put(k, p[0], p[2], out(0.12), k === 'head' ? 0.3 + 0.4 * q() : k === 'table' ? 0.6 + 0.6 * q() : 0.4 + 0.4 * q(), tone + (i % 3 === 0 ? 1 : 0), 1, q() * TAU, 0.05, p[1]); }
    for (let i = 0, n = 2 + Math.round(l.w * 0.5); i < n; i++) { const u = -0.75 + 1.5 * (i + q()) / n, p = onLedge(l, u, 0.95); put(q() < 0.7 ? 'fan' : 'whip', p[0], p[2], out(1.1), 0.9 + 0.9 * q(), tone + (i & 1), 1, Math.atan2(l.ox, l.oz) + (q() - 0.5) * 0.8, 0.05, p[1] - 0.1 * l.H); }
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
 *  def: { name, cell, reach, fade, vy, cap: { kind: most drawn }, geos(), matOf(kind), plan(ix, iz) -> things, state(p) -> 0 (not drawn) or { reach, k } } */
export function nearField({ scene, camera }, def) {
  const cells = new Map(), near = {}, stats = { cells: 0, shown: 0, tris: 0, on: false, cellMs: 0, fillMs: 0 }, L = def.cell, vy = def.vy || 0;   // vy: how much a metre up or down counts (on a wall what is far below is not near)
  let ims = null, group = null, hidden = false, lx = NaN, ly = 0, lz = NaN, dirty = false, was = null, fx = 0, fz = 0;
  /** Has the view turned past what was filled for it? (the view is about 95 degrees wide, what is filled about 155) */
  function turned() { if (!camera.getWorldDirection) return false; camera.getWorldDirection(_f); const l = Math.hypot(_f.x, _f.z); if (l < 0.6) return !!(fx || fz); return !(fx || fz) || (_f.x * fx + _f.z * fz) / l < 0.92; }
  function make() { group = new THREE.Group(); group.name = def.name; ims = {}; const G = def.geos(); for (const k of Object.keys(G)) { if (!k.endsWith('Far')) near[k] = []; const im = new THREE.InstancedMesh(G[k], def.matOf(k), def.lod?.[k] ? def.lod[k][0] : def.cap[k.replace('Far', '')]); im.name = def.name + '-' + k; im.setColorAt(0, W1); im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = !!def.shade; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); ims[k] = im; group.add(im); } scene.add(group); }
  const byD = (a, b) => a.d - b.d;
  /** l[a..b) into one mesh, shrinking to nothing at the edge of sight. */
  function pour(im, l, a, b, edge, w) {
    for (let i = a; i < b; i++) { const o = l[i], e = o.s ? Math.min(edge, 9 + o.s * (SOFTK[o.k] ?? 62)) : edge, v = Math.min(w, e * 0.3), s = 1 - sm(e - v, e, o.d); if (s < 1) { _m.copy(o.m); _m.scale(_s.set(s, s, s)); im.setMatrixAt(i - a, _m); } else im.setMatrixAt(i - a, o.m); im.setColorAt(i - a, o.c); }
    const n = b - a; im.count = n; im.visible = n > 0; if (n) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; } stats.shown += n; stats.tris += n * im.geometry.attributes.position.count / 3;
  }
  function fill(x, y, z, st) {   // the nearest things of each kind, small at the edge of sight so none pops in
    const t0 = performance.now(); for (const k in near) near[k].length = 0;
    camera.getWorldDirection?.(_f); const fl = Math.hypot(_f.x, _f.z), all = !camera.getWorldDirection || fl < 0.6; fx = all ? 0 : _f.x / fl; fz = all ? 0 : _f.z / fl;   // (what lies well behind the camera is left out; looking steeply up or down, nothing is)
    for (const c of cells.values()) for (const o of c) { const dx = o.x - x, dz = o.z - z; o.d = vy ? Math.hypot(dx, dz, (o.y - y) * vy) : Math.hypot(dx, dz); if (o.d < (o.s ? Math.min(st.reach, 9 + o.s * (SOFTK[o.k] ?? 62)) : st.reach) && (all || o.d < 6 || dx * fx + dz * fz > (vy ? 0.2 * Math.hypot(dx, dz) : 0.2 * o.d))) near[o.k].push(o); }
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
      if (dirty && left > 0 || !(Math.hypot(p.x - lx, p.z - lz, (p.y - ly) * vy) < 2.5) || turned()) { fill(p.x, p.y, p.z, st); lx = p.x; ly = p.y; lz = p.z; dirty = left <= 0; }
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
