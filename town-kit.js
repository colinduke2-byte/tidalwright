// Tidewright: Gullhaven's town kit. Everything here writes flat-shaded, vertex-coloured triangles into merged builders
// (shore.js Builder arrays: pos, col, sway), so the whole town stays a handful of draw calls:
//   solid  the buildings, quay, plots, cobbles, props (one mesh, toon material, casts shadows)
//   glass  windows, lantern panes (unlit, vertex colour; the lit colour of each vertex is kept in `lit`, tag = how lit it gets)
//   glow   additive spill of window and lamp light on the ground (same lit/tag scheme)
//   spr    lights as soft round points (lamps, and from afar the lit windows): one Points draw, lightsMaterial() below
// Weathering is vertex colour: grime at the plinth, rising damp, faded paint, roof moss, soot, streaks under sills.
// Houses: six silhouettes (cottage, two-up-two-down, net loft, tavern, harbour office, shed with lean-to), pitched and hipped
// roofs with real eaves, chimneys with corbels, caps and pots, recessed windows with frames, sills and shutters, doors with
// frames and steps, dormers, porches, bargeboards. Also the quay, terraced plots, cobbles, props, boats and the far version.
import * as THREE from 'three';
import * as S from './shore.js';
import { HAZE, SKY_GLSL, HAZE_GLSL } from './horizon.js';
import { mass, herb } from './town-leaves.js';   // leaves for the square's tree, the shrubs by the houses and the tubs
import { MARKET, hallSteps } from './work-rooms.js';   // where the hall's counters stand and its steps lie
import { noteSmall } from './town-lod.js';   // Gullhaven's near build: which small pieces need not be drawn from afar

const V3 = THREE.Vector3;
export const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const fract = (x) => x - Math.floor(x);
export const hash = (x, y = 0, z = 0) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + 1.3) * 43758.5453);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// (the four corners of a noise cell are kept: the vertices of one wall or roof fall in the same few cells, and a hash is a sine)
const VN = 2048, vnK = new Float64Array(VN * 7).fill(NaN);
export function vnoise(x, z, s = 0) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const h = (Math.imul(xi, 73856093) ^ Math.imul(zi, 19349663) ^ Math.imul((s * 64) | 0, 83492791)), o = ((h ^ (h >>> 13)) & (VN - 1)) * 7;
  if (vnK[o] !== xi || vnK[o + 1] !== zi || vnK[o + 2] !== s) {
    vnK[o] = xi; vnK[o + 1] = zi; vnK[o + 2] = s;
    vnK[o + 3] = hash(xi, zi, s); vnK[o + 4] = hash(xi + 1, zi, s); vnK[o + 5] = hash(xi, zi + 1, s); vnK[o + 6] = hash(xi + 1, zi + 1, s);
  }
  const a = vnK[o + 3], b = vnK[o + 4], c = vnK[o + 5], d = vnK[o + 6];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// ───────────────────────── palettes ─────────────────────────
export const PAL = {
  stone: lin('#a9a396'), stoneD: lin('#7d786d'), stoneL: lin('#c8c2b3'), granite: lin('#bdb8ac'), weed: lin('#4c5a34'), slate: lin('#4a525c'),
  wood: lin('#7a5b44'), woodD: lin('#4e3a2c'), woodL: lin('#a98660'), tar: lin('#2a2725'), trim: lin('#f1ede2'), iron: lin('#34373c'),
  brass: lin('#c9a14a'), rope: lin('#c9b48a'), moss: lin('#4d6a2a'), lichen: lin('#9a9a5e'), brick: lin('#8a4a38'), soot: lin('#2a2523'),
  glassOff: lin('#33434f'), glassOn: lin('#ffd48a'), glassOnD: lin('#e8913f'), glow: lin('#ff9a3c'),
};
// harbour colour-wash: ochre, pale blue, pink, green, white, cream, terracotta
export const WASH = ['#d9b45f', '#9fc0cf', '#d99a8e', '#8fb59a', '#f0ece0', '#e6d6b0', '#c7794f', '#b9c9d6'].map(lin);
export const ROOFC = { slate: lin('#4f5963'), slateD: lin('#3f4750'), pantile: lin('#a2543a'), tarred: lin('#322e2c'), shingle: lin('#6b5a4c'), green: lin('#5d6f63') };

// ───────────────────────── weathering colour functions ─────────────────────────
/** Painted wall: faded and patchy, grime and rising damp at the base, a green tint low down on the damp side. */
export function wallPaint(base, floorY, seed, o = {}) {
  const grime = o.grime ?? 0.55, fade = o.fade ?? 0.12, tide = o.tide ?? 0;
  return (x, y, z) => {
    const n = vnoise(x * 0.55 + seed, z * 0.55 - seed * 1.7, 1), n2 = vnoise(x * 2.7 + z * 1.9, y * 2.3, seed), h = y - floorY;
    let k = 1 + (n - 0.5) * fade * 2 + (n2 - 0.5) * 0.05;
    const g = grime * (1 - sstep(0.0, 0.95, h + (n2 - 0.5) * 0.35));
    let c = mulc(base, k * (1 - 0.6 * g));
    if (g > 0.05) c = mixc(c, PAL.weed, g * 0.22 * n);
    if (tide && y < tide) c = mixc(c, PAL.weed, 0.4);
    return c;
  };
}
/** Roof: courses of slightly different tiles, patches of moss low and on the shady side, lichen specks, sooty ridge. */
export function roofPaint(base, seed, o = {}) {
  const mossy = o.moss ?? 0.5;
  return (x, y, z) => {
    const row = Math.floor((y * 2.1 + x * 0.0) / 0.32 + z * 0.0), col = Math.floor((x + z) / 0.7);
    const k = 0.9 + 0.2 * hash(row, col, seed) + (vnoise(x * 0.4, z * 0.4, seed) - 0.5) * 0.12;
    let c = mulc(base, k);
    const m = sstep(0.55 - mossy * 0.3, 0.8, vnoise(x * 0.8 + seed, z * 0.8, 7) * 0.7 + vnoise(x * 3, z * 3, 3) * 0.3);
    c = mixc(c, PAL.moss, m * mossy * 0.75);
    const l = sstep(0.8, 0.95, vnoise(x * 5 + 2, z * 5, 9)); c = mixc(c, PAL.lichen, l * 0.35 * mossy);
    return c;
  };
}
/** Stone courses: blocks vary in tone, darker and weedy under the tide line, pale and dry above. */
export function blockPaint(base, o = {}) {
  const tide = o.tide ?? 0.2, seed = o.seed ?? 0, ch = o.course ?? 0.4;
  return (x, y, z) => {
    const row = Math.floor(y / ch), col = Math.floor((x * 0.9 + z * 0.9 + row * 0.37) / 0.9), k = 0.86 + 0.28 * hash(row, col, seed);
    let c = mulc(base, k);
    if (y < tide + 0.5) { const w = 1 - sstep(tide - 0.6, tide + 0.5, y); c = mixc(c, PAL.weed, w * (0.35 + 0.35 * vnoise(x * 1.7, z * 1.7, 2))); c = mulc(c, 1 - 0.28 * w); }
    return c;
  };
}

// ───────────────────────── the emitter ─────────────────────────
const _bv = new V3(), _T = new Float64Array(12);   // the corners of the face being written
/** Writes triangles into a builder target ({ pos, col, sway, lit? }). A local frame (matrix) maps local points to the world. */
export class Poly {
  constructor(L) { this.L = L; this.m = new THREE.Matrix4(); this.stack = []; this.jit = 0.04; this.n = 0; this.tag = 0; this._v = new V3(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); }
  at(x, y, z, ry = 0, rx = 0, rz = 0) { this.m.copy(S.mat(x, y, z, rx, ry, rz)); this.stack.length = 0; return this; }
  /** Frame standing on a slope: up follows the ground normal, then turned by yaw. */
  align(x, y, z, yaw, nx, ny, nz) {
    const q = this._q.setFromUnitVectors(new V3(0, 1, 0), new V3(nx, ny, nz).normalize()), qy = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), yaw);
    this.m.compose(new V3(x, y, z), q.multiply(qy), new V3(1, 1, 1)); this.stack.length = 0; return this;
  }
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) { this.stack.push(this.m.clone()); this.m.multiply(S.mat(x, y, z, rx, ry, rz)); return this; }
  pop() { this.m.copy(this.stack.pop()); return this; }
  W(p) { const v = this._v.set(p[0], p[1], p[2]).applyMatrix4(this.m); return [v.x, v.y, v.z]; }
  /** The world place of p into _T at o (what W does, without an array made for it). */
  _put(p, o) {
    const e = this.m.elements, x = p[0], y = p[1], z = p[2], w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    _T[o] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w; _T[o + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w; _T[o + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
  }
  _jit(a) { return this.jit ? 1 + (hash(++this.n, a[0] * 3.1, a[2] * 1.7) - 0.5) * this.jit : 1; }
  /** One face of the corners in _T at i, j, k, with their colours and lit colours, all turned by the one shade q. */
  _face(i, j, k, A, B, C, q, la, lb, lc) {
    const L = this.L, t = this.tag;
    L.pos.push(_T[i], _T[i + 1], _T[i + 2], _T[j], _T[j + 1], _T[j + 2], _T[k], _T[k + 1], _T[k + 2]);
    L.col.push(A[0] * q, A[1] * q, A[2] * q, B[0] * q, B[1] * q, B[2] * q, C[0] * q, C[1] * q, C[2] * q); L.sway.push(t, t, t);
    if (L.lit) L.lit.push(la[0], la[1], la[2], lb[0], lb[1], lb[2], lc[0], lc[1], lc[2]);
  }
  tri(a, b, c, col, lit) {
    const j = this._jit(a), f = typeof col === 'function', g = this.L.lit ? (typeof lit === 'function' ? 2 : 1) : 0; this._put(a, 0); this._put(b, 3); this._put(c, 6);
    const A = f ? col(_T[0], _T[1], _T[2]) : col, B = f ? col(_T[3], _T[4], _T[5]) : col, C = f ? col(_T[6], _T[7], _T[8]) : col;
    if (!g) this._face(0, 3, 6, A, B, C, j); else if (g === 1) this._face(0, 3, 6, A, B, C, j, lit || A, lit || B, lit || C);
    else this._face(0, 3, 6, A, B, C, j, lit(_T[0], _T[1], _T[2]), lit(_T[3], _T[4], _T[5]), lit(_T[6], _T[7], _T[8]));
  }
  /** a, b, c, d counter-clockwise seen from the front: the faces a b c and a c d, each with its own shade; each corner is placed and coloured once. */
  quad(a, b, c, d, col, lit) {
    if (this.L.lit) { this.tri(a, b, c, col, lit); this.tri(a, c, d, col, lit); return; }
    const j0 = this._jit(a), j1 = this._jit(a), f = typeof col === 'function'; this._put(a, 0); this._put(b, 3); this._put(c, 6); this._put(d, 9);
    const A = f ? col(_T[0], _T[1], _T[2]) : col, B = f ? col(_T[3], _T[4], _T[5]) : col, C = f ? col(_T[6], _T[7], _T[8]) : col, D = f ? col(_T[9], _T[10], _T[11]) : col;
    this._face(0, 3, 6, A, B, C, j0); this._face(0, 6, 9, A, C, D, j1);
  }
  /** Quad with a colour per corner (a smooth gradient: glass, glow). */
  gquad(a, b, c, d, ca, cb, cc, cd, la, lb, lc, ld) {
    const L = this.L, P = [a, b, c, d].map((p) => this.W(p)), C = [ca, cb, cc, cd], Lc = [la || ca, lb || cb, lc || cc, ld || cd];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const w = P[i]; L.pos.push(w[0], w[1], w[2]); L.col.push(C[i][0], C[i][1], C[i][2]); L.sway.push(this.tag);
      if (L.lit) L.lit.push(Lc[i][0], Lc[i][1], Lc[i][2]);
    }
  }
  /** Box centred at (cx, cy, cz). o: rx, ry, rz turn it about its centre; skip: faces to leave out ('-y', '+y', '-z' ...). */
  box(cx, cy, cz, sx, sy, sz, col, o = {}) {
    const p0 = this.L.pos.length;
    const hx = sx / 2, hy = sy / 2, hz = sz / 2, rot = (o.rx || o.ry || o.rz) ? new THREE.Matrix4().makeRotationFromEuler(this._e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')) : null;
    const q = (x, y, z) => { if (!rot) return [cx + x, cy + y, cz + z]; const v = _bv.set(x, y, z).applyMatrix4(rot); return [cx + v.x, cy + v.y, cz + v.z]; };
    const sk = o.skip || '', l = o.lit, a = q(-hx, -hy, -hz), b = q(hx, -hy, -hz), c = q(hx, hy, -hz), d = q(-hx, hy, -hz), e = q(-hx, -hy, hz), f = q(hx, -hy, hz), g = q(hx, hy, hz), h = q(-hx, hy, hz);
    if (!sk.includes('+x')) this.quad(b, c, g, f, col, l);
    if (!sk.includes('-x')) this.quad(e, h, d, a, col, l);
    if (!sk.includes('+y')) this.quad(d, h, g, c, col, l);
    if (!sk.includes('-y')) this.quad(e, a, b, f, col, l);
    if (!sk.includes('+z')) this.quad(f, g, h, e, col, l);
    if (!sk.includes('-z')) this.quad(a, d, c, b, col, l);
    if (this.L.det) noteSmall(this.L, p0, sx, sy, sz);
  }
  /** Box between two points (a beam or rail) with a square section. */
  beam(a, b, t, col, th = t) {
    const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length(); if (len < 1e-4) return;
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], yaw = Math.atan2(d.x, d.z), pitch = -Math.asin(d.y / len);
    this.box(mid[0], mid[1], mid[2], t, th, len, col, { ry: yaw, rx: pitch });
  }
  /** Lathe about the local y axis: profile = [[radius, y], ...] bottom to top. */
  lathe(cx, cy, cz, profile, sides, col, o = {}) {
    const p0 = this.L.pos.length, sx = o.sx ?? 1, sz = o.sz ?? 1, P = (r, y, a) => [cx + Math.cos(a) * r * sx, cy + y, cz + Math.sin(a) * r * sz];
    for (let i = 0; i + 1 < profile.length; i++) for (let k = 0; k < sides; k++) {
      const a0 = k / sides * Math.PI * 2, a1 = (k + 1) / sides * Math.PI * 2, [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
      if (r1 < 1e-4) this.tri(P(r0, y0, a1), P(r0, y0, a0), P(r1, y1, a0), col); else if (r0 < 1e-4) this.tri(P(r0, y0, a0), P(r1, y1, a0), P(r1, y1, a1), col);
      else this.quad(P(r0, y0, a1), P(r0, y0, a0), P(r1, y1, a0), P(r1, y1, a1), col);
    }
    if (this.L.det) { let r = 0, lo = Infinity, hi = -Infinity; for (const q of profile) { r = Math.max(r, q[0]); lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); } noteSmall(this.L, p0, 2 * r * Math.abs(sx), hi - lo, 2 * r * Math.abs(sz)); }
  }
  cyl(cx, y0, cz, r, h, col, sides = 6, o = {}) { this.lathe(cx, y0, cz, [[r, 0], [r, h], [0, h]], sides, col, o); this.lathe(cx, y0, cz, [[0, 0], [r, 0]], sides, col, o); }
}

// ───────────────────────── walls with real openings ─────────────────────────
/**
 * One wall face in the frame where the face is the plane z = 0 facing +z, centred on u = 0, from y0 to y1. Openings are cut out of a
 * grid (so the colour can grade smoothly) and get a recessed reveal `dp` deep; returns nothing, the glass and the dressing are the
 * caller's job (see dressOpening).
 */
export function wallFace(P, W, y0, y1, openings, col, o = {}) {
  const us = new Set([-W / 2, W / 2]), vs = new Set([y0, y1]), maxU = o.cellU ?? 1.5, base = o.floorY ?? y0;
  for (const q of openings) { us.add(q.u0); us.add(q.u1); vs.add(q.v0); vs.add(q.v1); }
  for (const v of [base + 0.3, base + 0.75, base + 1.4]) if (v > y0 + 0.05 && v < y1 - 0.05) vs.add(v);
  const U = [...us].sort((a, b) => a - b), Vv = [...vs].sort((a, b) => a - b), uu = [], vv = [];
  for (let i = 0; i + 1 < U.length; i++) { uu.push(U[i]); const n = Math.floor((U[i + 1] - U[i]) / maxU); for (let k = 1; k <= n; k++) uu.push(U[i] + (U[i + 1] - U[i]) * k / (n + 1)); } uu.push(U[U.length - 1]);
  for (let i = 0; i + 1 < Vv.length; i++) { vv.push(Vv[i]); const n = Math.floor((Vv[i + 1] - Vv[i]) / 1.3); for (let k = 1; k <= n; k++) vv.push(Vv[i] + (Vv[i + 1] - Vv[i]) * k / (n + 1)); } vv.push(Vv[Vv.length - 1]);
  const inside = (um, vm) => openings.some((q) => um > q.u0 && um < q.u1 && vm > q.v0 && vm < q.v1);
  for (let i = 0; i + 1 < uu.length; i++) for (let j = 0; j + 1 < vv.length; j++) {
    if (inside((uu[i] + uu[i + 1]) / 2, (vv[j] + vv[j + 1]) / 2)) continue;
    P.quad([uu[i], vv[j], 0], [uu[i + 1], vv[j], 0], [uu[i + 1], vv[j + 1], 0], [uu[i], vv[j + 1], 0], col);
  }
  for (const q of openings) {
    const dp = q.dp ?? 0.2, { u0, u1, v0, v1 } = q, shade = mulc(PAL.stoneD, 0.8), lite = PAL.stoneL;
    P.quad([u0, v0, -dp], [u0, v1, -dp], [u0, v1, 0], [u0, v0, 0], (x, y, z) => mulc(col(x, y, z), 0.62));     // jambs
    P.quad([u1, v0, 0], [u1, v1, 0], [u1, v1, -dp], [u1, v0, -dp], (x, y, z) => mulc(col(x, y, z), 0.52));
    P.quad([u0, v1, -dp], [u1, v1, -dp], [u1, v1, 0], [u0, v1, 0], mulc(shade, 0.7));                          // head
    if (!q.door) P.quad([u0, v0, 0], [u1, v0, 0], [u1, v0, -dp], [u0, v0, -dp], lite);                         // sill top
  }
}

/**
 * The glass of a window that is lit by the hour (q.lit), with a hint of the room behind it: the lamp stands to one side near the
 * sill, so the light is hottest there and the far upper corner is dim; in some a plant or the lamp itself stands on the sill.
 * q.lit.tone: the colour of the light at its hottest; q.lit.r: 0..1, what this window has. Four quads in place of one.
 */
function roomGlass(G, q, gz, bot, top, o) {
  const w = q.u1 - q.u0, h = q.v1 - q.v0, r = q.lit.r ?? 0.5, T = q.lit.tone, left = (r * 7) % 1 < 0.5, um = q.u0 + w * (left ? 0.3 : 0.7), vm = q.v0 + h * 0.42, mid = mixc(bot, top, 0.42);
  // (dimmer light is also redder: the green and blue go sooner)
  const L = (k) => [T[0] * k, T[1] * k * (0.72 + 0.28 * k), T[2] * k * (0.5 + 0.5 * k)], near = left ? [0.8, 0.64, 0.32] : [0.46, 0.38, 0.15], far = left ? [0.46, 0.38, 0.15] : [0.8, 0.64, 0.32], cen = [0.92, 0.94, 0.4];
  for (const [u0, u1, a, b] of [[q.u0, um, near, cen], [um, q.u1, cen, far]]) {
    G.gquad([u0, q.v0, gz], [u1, q.v0, gz], [u1, vm, gz], [u0, vm, gz], bot, bot, mid, mid, L(a[0]), L(b[0]), L(b[1]), L(a[1]));
    G.gquad([u0, vm, gz], [u1, vm, gz], [u1, q.v1, gz], [u0, q.v1, gz], mid, mid, top, top, L(a[1]), L(b[1]), L(b[2]), L(a[2]));
  }
  if (o.curtain) return;
  const z = gz + 0.012, dk = [0.05, 0.07, 0.055], dl = L(0.07), s = q.v0 + 0.05;
  if (r < 0.42) {   // a plant in a pot: dark against the light
    const x = q.u0 + w * (left ? 0.68 : 0.32), t = (a, b, c) => G.tri(a, b, c, dk, dl);
    G.quad([x - 0.06, s, z], [x + 0.06, s, z], [x + 0.08, s + 0.11, z], [x - 0.08, s + 0.11, z], dk, dl);
    for (const [dx, dy, ww] of [[-0.13, 0.27, 0.07], [0.01, 0.36, 0.08], [0.14, 0.24, 0.07]]) t([x - 0.03, s + 0.11, z], [x + 0.03, s + 0.11, z], [x + dx, s + dy, z]), t([x + dx * 0.5 - ww, s + 0.17 + dy * 0.2, z], [x + dx * 0.5 + ww, s + 0.17 + dy * 0.2, z], [x + dx, s + dy, z]);
  } else if (r > 0.7) {   // the lamp: a dark foot and a bright flame in its glass
    const x = um; G.quad([x - 0.05, s, z], [x + 0.05, s, z], [x + 0.03, s + 0.12, z], [x - 0.03, s + 0.12, z], dk, dl);
    G.quad([x - 0.035, s + 0.12, z], [x + 0.035, s + 0.12, z], [x + 0.02, s + 0.29, z], [x - 0.02, s + 0.29, z], bot, [1.5, 1.24, 0.72]);
  }
}
/**
 * Window furniture for an opening on the +z face frame: frame, glazing bars, stone sill and lintel, glass (with its lit colour),
 * shutters, curtains. Solid parts go to P, the glass to G, the ground spill to Wl (pass spill = { H, ... } to add it).
 */
export function dressOpening(P, G, q, o = {}) {
  const w = q.u1 - q.u0, h = q.v1 - q.v0, cu = (q.u0 + q.u1) / 2, cv = (q.v0 + q.v1) / 2, dp = q.dp ?? 0.2, fr = o.frame ?? PAL.trim, ft = 0.06, up = q.lit ? 0.007 : 0;
  const gz = -dp + 0.02;
  // glass: a dim sky-blue reflection by day (lighter at the bottom), warm gradient when lit (hotter at the sill)
  const top = mixc(PAL.glassOff, [0.1, 0.14, 0.2], 0.5), bot = mulc(PAL.glassOff, 1.25), lt = q.lit?.litTop ?? o.litTop ?? PAL.glassOnD, lb = q.lit?.litBot ?? o.litBot ?? PAL.glassOn;
  G.tag = o.tag ?? 1;
  if (q.lit) roomGlass(G, q, gz, bot, top, o); else G.gquad([q.u0, q.v0, gz], [q.u1, q.v0, gz], [q.u1, q.v1, gz], [q.u0, q.v1, gz], bot, bot, top, top, lb, lb, lt, lt);
  // frame, in front of the glass, inside the reveal
  P.box(cu, q.v0 + ft / 2, -dp + 0.07, w + 0.02, ft, 0.07, fr, { skip: '-z-x+x' });
  P.box(cu, q.v1 - ft / 2, -dp + 0.07, w + 0.02, ft, 0.07, fr, { skip: '-z-x+x' });
  for (const s of [-1, 1]) P.box(cu + s * (w / 2 - ft / 2), cv, -dp + 0.07, ft, h, 0.07 + up, fr, { skip: '-z-y+y' });   // (Gullhaven's: 3 mm proud: two faces in one plane take the street lamp twice, and shone as squares)
  if (!o.noBars) {
    if (w > 0.7) P.box(cu, cv, -dp + 0.07, 0.035, h, 0.05 + up, fr, { skip: '-z-x+x-y+y' });
    P.box(cu, q.v0 + h * 0.58, -dp + 0.07, w, 0.035, 0.05, fr, { skip: '-z-x+x-y+y' });
  }
  // stone sill that projects, lintel above
  P.box(cu, q.v0 - 0.035, 0.07, w + 0.3, 0.07, 0.3, PAL.stoneL, { skip: '-y-z' });
  if (!o.noLintel) P.box(cu, q.v1 + 0.07, 0.015, w + 0.3, 0.14, 0.08, PAL.stoneD, { skip: '-y-z' });
  // streak of damp under the sill
  P.quad([cu - w * 0.35, q.v0 - 0.9, 0.012], [cu + w * 0.35, q.v0 - 0.9, 0.012], [cu + w * 0.28, q.v0 - 0.07, 0.012], [cu - w * 0.28, q.v0 - 0.07, 0.012], (x, y, z) => {
    const n = vnoise(x * 3 + z * 3, 0, 5); return mulc(o.wall || PAL.stone, 0.78 + 0.1 * n);
  });
  if (o.shutters) {
    const sc = o.shutters, sw = w * 0.5 - 0.02;
    for (const s of [-1, 1]) {
      const sx = cu + s * (w / 2 + sw / 2 + 0.05);
      P.box(sx, cv, 0.035, sw, h, 0.04, sc, { skip: '-z-y' });
      for (let k = 1; k < 5; k++) P.box(sx, q.v0 + h * k / 5, 0.062, sw - 0.04, 0.025, 0.012, mulc(sc, 0.7), { skip: '-z-x+x-y+y' });   // louvre lines
    }
  }
  if (o.curtain) {   // drawn halfway, in the room behind the glass
    const cc = o.curtain;
    P.quad([q.u0 + 0.04, q.v0 + 0.05, gz + 0.025], [cu - 0.02, q.v0 + 0.05, gz + 0.025], [cu - 0.02, q.v1 - 0.05, gz + 0.025], [q.u0 + 0.04, q.v1 - 0.05, gz + 0.025], cc);
    P.quad([cu + 0.02, q.v0 + 0.05, gz + 0.025], [q.u1 - 0.04, q.v0 + 0.05, gz + 0.025], [q.u1 - 0.04, q.v1 - 0.05, gz + 0.025], [cu + 0.02, q.v1 - 0.05, gz + 0.025], mulc(cc, 0.9));
  }
  // at night (q.lit.Wl: the glow target, in the same frame; buildHouse sets it for a town that lights its windows by the hour): the room's light through the drawn curtain, softer than bare glass, and on the sill and the jambs
  if (q.lit) {
    const Wl = q.lit.Wl, c0 = [0, 0, 0], z = gz + 0.03, G4 = (a, b, c, d, la, lb2, lc, ld) => Wl.gquad(a, b, c, d, c0, c0, c0, c0, la, lb2, lc, ld); Wl.tag = o.tag ?? 1;
    if (o.curtain) { const c = o.curtain, lo = [c[0] * 0.7, c[1] * 0.38, c[2] * 0.15], hi = mulc(lo, 0.5); G4([q.u0 + 0.04, q.v0 + 0.05, z], [q.u1 - 0.04, q.v0 + 0.05, z], [q.u1 - 0.04, q.v1 - 0.05, z], [q.u0 + 0.04, q.v1 - 0.05, z], lo, lo, hi, hi); }
    const m = mulc(PAL.glow, o.curtain ? 0.3 : 0.5), s = mulc(m, 0.35);
    G4([q.u0, q.v0 + 0.004, 0.2], [q.u1, q.v0 + 0.004, 0.2], [q.u1, q.v0 + 0.004, -dp + 0.1], [q.u0, q.v0 + 0.004, -dp + 0.1], c0, c0, m, m);
    G4([q.u0 + 0.004, q.v0, -dp + 0.1], [q.u0 + 0.004, q.v1, -dp + 0.1], [q.u0 + 0.004, q.v1, 0], [q.u0 + 0.004, q.v0, 0], m, s, c0, s);
    G4([q.u1 - 0.004, q.v0, 0], [q.u1 - 0.004, q.v1, 0], [q.u1 - 0.004, q.v1, -dp + 0.1], [q.u1 - 0.004, q.v0, -dp + 0.1], s, c0, s, m);
  }
}

// ───────────────────────── roofs ─────────────────────────
/** A planar roof surface from eave points p0, p1 up to ridge points r1, r0, as rows x columns of coloured quads (a triangle if r0 == r1). */
function slab(P, p0, p1, r1, r0, cols, rows, col) {
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const pt = (s, t) => lerp(lerp(p0, p1, s), lerp(r0, r1, s), t);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = pt(i / cols, j / rows), b = pt((i + 1) / cols, j / rows), c = pt((i + 1) / cols, (j + 1) / rows), d = pt(i / cols, (j + 1) / rows);
    if (j === rows - 1 && Math.abs(r0[0] - r1[0]) + Math.abs(r0[2] - r1[2]) < 1e-3) P.tri(a, b, c, col); else P.quad(a, b, c, d, col);
  }
}
/**
 * A pitched or hipped roof over a W x D footprint, ridge along local x, eaves toward +z and -z, base at y = wallH. Returns { rh, slope }.
 * Gable ends are filled with wall colour (wallCol) and trimmed with bargeboards. oe: eave overhang, ov: verge overhang.
 */
export function roof(P, W, D, wallH, o = {}) {
  const a = D / 2, L = W / 2, oe = o.oe ?? 0.42, ov = o.ov ?? 0.34, rh = o.rh ?? Math.min(a * 0.78, 2.6), t = 0.13, sl = rh / a, hip = !!o.hip;
  const col = o.col, trim = o.trim ?? PAL.trim, ye = wallH - oe * sl;           // eave height at the overhang
  const Le = L + ov, Lr = hip ? Math.max(0.25, L - a * 0.95) : Le;              // ridge half-length
  const ze = a + oe, y1 = wallH + rh;
  // Four (or two) planes. Hip planes slope at the same pitch at the ends.
  const hz = a + oe, ex = hip ? L + oe : Le;                                      // end eave distance
  const side = (sd) => {
    const p0 = [-(hip ? L + oe : Le), ye, sd * ze], p1 = [hip ? L + oe : Le, ye, sd * ze], r1 = [Lr, y1, 0], r0 = [-Lr, y1, 0];
    const n = o.coarse ? 1 : Math.ceil((a + oe) / Math.cos(Math.atan(sl)) / 0.58), cols = o.coarse ? 1 : Math.max(3, Math.ceil((2 * Le) / 1.25));
    if (sd > 0) slab(P, p0, p1, r1, r0, cols, n, col); else slab(P, p1, p0, r0, r1, cols, n, col);
    // fascia along the eave and soffit under the overhang
    const f = (sd > 0 ? [[p0, p1]] : [[p1, p0]])[0];
    P.quad([f[0][0], f[0][1] - t, f[0][2]], [f[1][0], f[1][1] - t, f[1][2]], [f[1][0], f[1][1], f[1][2]], [f[0][0], f[0][1], f[0][2]], trim);
    const q0 = [f[0][0], f[0][1] - t, f[0][2]], q1 = [f[1][0], f[1][1] - t, f[1][2]], wz = sd * (a - 0.05), wy = wallH - 0.04;
    if (sd > 0) P.quad([q0[0], q0[1], wz], [q1[0], q1[1], wz], q1, q0, mulc(trim, 0.8)); else P.quad(q1, q0, [q0[0], q0[1], wz], [q1[0], q1[1], wz], mulc(trim, 0.8));
    void wy;
  };
  side(1); side(-1);
  if (hip) {
    for (const sx of [-1, 1]) {   // hip ends: triangle from the end eave to the ridge end
      const p0 = [sx * ex, ye, sx > 0 ? -ze : ze], p1 = [sx * ex, ye, sx > 0 ? ze : -ze], r = [sx * Lr, y1, 0];
      slab(P, p0, p1, r, r, o.coarse ? 1 : Math.ceil(2 * ze / 1.25), o.coarse ? 1 : Math.ceil(ze / 0.58 / 0.8), col);
      P.quad([p0[0], p0[1] - t, p0[2]], [p1[0], p1[1] - t, p1[2]], [p1[0], p1[1], p1[2]], [p0[0], p0[1], p0[2]], trim);
    }
  } else {
    // gable end walls, bargeboards along the verge
    for (const sx of [-1, 1]) {
      const x = sx * L;
      const A = [x, wallH, -a], B = [x, wallH, a], Cc = [x, y1, 0];
      if (sx > 0) P.tri(A, Cc, B, o.wallCol); else P.tri(A, B, Cc, o.wallCol);
      if (o.vent !== false) { const vc = mulc(PAL.stoneD, 0.8); for (const s2 of [0]) { const ww = a * 0.18, vy = wallH + rh * 0.38; P.box(x + sx * 0.02, vy, s2, 0.05, ww * 1.6, ww * 0.9, vc, {}); } }
      // verge boards (barge), the rake of the roof
      for (const sd of [-1, 1]) P.beam([sx * Le, ye, sd * ze], [sx * Le, y1, 0], 0.07, trim, 0.2);
    }
  }
  // ridge cap
  P.box(0, y1 + 0.04, 0, 2 * Lr + (hip ? 0.1 : 2 * ov), 0.12, 0.28, mulc(col(0, y1, 0), 0.8), { skip: '' });
  if (hip) for (const sx of [-1, 1]) for (const sd of [-1, 1]) P.beam([sx * Lr, y1, 0], [sx * ex, ye + 0.05, sd * ze], 0.14, mulc(col(0, y1, 0), 0.8), 0.1);
  return { rh, slope: sl, ye, y1, ze, Lr, ex };
}
/** Lean-to roof (single plane) from a wall at height yHigh down to yLow, over width W and depth Dp (toward +z). */
export function leanTo(P, W, Dp, yHigh, yLow, col, trim = PAL.trim) {
  const ov = 0.25;
  slab(P, [-W / 2 - ov, yLow, Dp + 0.3], [W / 2 + ov, yLow, Dp + 0.3], [W / 2 + ov, yHigh, 0], [-W / 2 - ov, yHigh, 0], Math.max(3, Math.ceil(W / 0.7)), Math.max(3, Math.ceil(Dp / 0.4)), col);
  P.quad([-W / 2 - ov, yLow - 0.1, Dp + 0.3], [W / 2 + ov, yLow - 0.1, Dp + 0.3], [W / 2 + ov, yLow, Dp + 0.3], [-W / 2 - ov, yLow, Dp + 0.3], trim);
  for (const s of [-1, 1]) P.beam([s * (W / 2 + ov), yLow, Dp + 0.3], [s * (W / 2 + ov), yHigh, 0], 0.06, trim, 0.16);
}

/** Chimney: stack with a corbel, a cap slab and two pots; sooty at the top. Base sinks into the roof. */
export function chimney(P, x, z, y0, y1, o = {}) {
  const sw = o.w ?? 0.85, sd = o.d ?? 0.7, base = o.col ?? PAL.brick, seed = o.seed ?? 0;
  const stack = (px, py, pz) => { const k = sstep(y1 - 1.0, y1, py); return mixc(mulc(base, 0.85 + 0.3 * hash(Math.floor(py / 0.12), Math.floor(px + pz), seed)), PAL.soot, k * 0.55); };
  const sub = Math.max(2, Math.ceil((y1 - y0) / 0.7)), dy = (y1 - 0.45 - y0) / sub;
  for (let i = 0; i < sub; i++) P.box(x, y0 + dy * (i + 0.5), z, sw, dy + 0.002, sd, stack, {});
  P.box(x, y1 - 0.38, z, sw + 0.16, 0.12, sd + 0.16, PAL.stoneD);          // corbel
  P.box(x, y1 - 0.26, z, sw + 0.08, 0.14, sd + 0.08, mulc(PAL.stone, 0.9));
  P.box(x, y1 - 0.1, z, sw, 0.2, sd, stack);
  P.box(x, y1 + 0.03, z, sw + 0.22, 0.1, sd + 0.22, PAL.stoneL);           // cap slab
  const pots = o.pots ?? 2;
  for (let i = 0; i < pots; i++) { const px = x + (pots === 1 ? 0 : (i - 0.5) * sw * 0.45); P.lathe(px, y1 + 0.08, z, [[0.13, 0], [0.12, 0.25], [0.15, 0.3], [0.1, 0.34]], 6, PAL.brick); P.lathe(px, y1 + 0.32, z, [[0.09, 0.0], [0.0, 0.0]], 6, PAL.soot); }
  // flashing where it meets the roof
  P.box(x, y0 + 0.05, z, sw + 0.1, 0.08, sd + 0.1, PAL.iron);
}

/** A gabled dormer standing on the front (+z) slope of a roof returned by roof(): window, cheeks, roof, trim. */
export function dormer(K, rf, lx, wallCol, roofCol, o = {}) {
  const P = K.P, G = K.G;
  const sl = rf.slope, a = rf.ze - 0.42, zf = o.zf ?? a * 0.38, ysf = rf.y1 - zf * sl, dw = o.w ?? 1.25, yt = ysf + (o.h ?? 1.45), depth = (yt - ysf) / sl + 0.1;
  const hw = dw / 2;
  P.push(lx, 0, 0); G.push(lx, 0, 0);
  // front wall with the window
  const wq = { u0: -0.4, u1: 0.4, v0: ysf + 0.28, v1: yt - 0.22, dp: 0.16 };
  P.push(0, 0, zf); G.push(0, 0, zf); wallFace(P, dw, ysf - 0.12, yt, [wq], wallCol, { floorY: ysf, cellU: 2 }); dressOpening(P, G, wq, { shutters: o.shutters, noLintel: true, tag: 0.5 }); P.pop(); G.pop();
  // cheeks and roof
  for (const s of [-1, 1]) {
    const x = s * hw;
    const A = [x, ysf - 0.12, zf], B = [x, yt, zf], Cc = [x, yt, zf - depth];
    if (s > 0) P.tri(A, Cc, B, wallCol); else P.tri(A, B, Cc, wallCol);
  }
  const rise = hw * 0.8, ov = 0.16, rbk = zf - depth - 0.2, rfr = zf + 0.28;
  const ycol = roofCol;
  slab(P, [-hw - ov, yt - 0.02, rbk], [-hw - ov, yt - 0.02, rfr], [0, yt + rise, rfr], [0, yt + rise, rbk], 3, 4, ycol);
  slab(P, [hw + ov, yt - 0.02, rfr], [hw + ov, yt - 0.02, rbk], [0, yt + rise, rbk], [0, yt + rise, rfr], 3, 4, ycol);
  P.tri([-hw, yt, zf + 0.02], [hw, yt, zf + 0.02], [0, yt + rise - 0.02, zf + 0.02], wallCol);
  for (const s of [-1, 1]) P.beam([s * (hw + ov), yt - 0.02, rfr], [0, yt + rise, rfr], 0.05, PAL.trim, 0.14);
  P.box(0, yt + rise + 0.02, (rfr + rbk) / 2, 0.12, 0.08, rfr - rbk, mulc(roofCol(0, 0, 0), 0.8));
  P.pop(); G.pop();
}

// ───────────────────────── faces: stone blocks and boards ─────────────────────────
/** Coursed stone face in the z = 0 plane facing +z, u from -W/2 to W/2, y0 to y1. Dark joints show between inset blocks. */
export function blocksFace(P, W, y0, y1, colfn, ch = 0.38, bw = 0.85, seed = 0) {
  if (y1 - y0 < 0.02) return;
  P.quad([-W / 2, y0, -0.025], [W / 2, y0, -0.025], [W / 2, y1, -0.025], [-W / 2, y1, -0.025], mulc(PAL.stoneD, 0.5));
  const rows = Math.max(1, Math.round((y1 - y0) / ch)), rh = (y1 - y0) / rows;
  for (let r = 0; r < rows; r++) {
    let u = -W / 2 - ((r * 0.37 + seed * 0.13) % bw);
    while (u < W / 2) {
      const wdt = bw * (0.75 + 0.5 * hash(r, Math.floor(u * 3 + seed), seed)), a = Math.max(u, -W / 2), b = Math.min(u + wdt, W / 2);
      if (b - a > 0.06) {
        const ya = y0 + r * rh, yb = ya + rh, c = colfn((a + b) / 2, (ya + yb) / 2);
        const e = 0.012, z = 0.01 * hash(r, Math.floor(u * 7), 3);
        P.quad([a + e, ya + e, z], [b - e, ya + e, z], [b - e, yb - e, z], [a + e, yb - e, z], c);
      }
      u += wdt;
    }
  }
}
/** Weatherboard / tarred board cladding: vertical boards, each its own tone, grimy at the foot. */
export function boardPaint(base, floorY, seed, ry = 0, o = {}) {
  const cs = Math.cos(ry), sn = Math.sin(ry), bw = o.bw ?? 0.2;
  return (x, y, z) => {
    const lx = (x * cs - z * sn) + (x * sn + z * cs), id = Math.floor(lx / bw), k = 0.8 + 0.4 * hash(id, 3, seed), edge = Math.abs(fract(lx / bw) - 0.5) * 2;
    let c = mulc(base, k * (1 - 0.18 * sstep(0.8, 1, edge)));
    const h = y - floorY; c = mixc(c, PAL.weed, 0.18 * (1 - sstep(0, 0.6, h)) * hash(id, 1, seed));
    c = mixc(c, mulc(base, 1.6), 0.25 * vnoise(x * 0.7, z * 0.7, seed));
    return c;
  };
}

// ───────────────────────── plots, retaining walls, steps ─────────────────────────
const _GRASS = lin('#6f8a3c'), _GRASS2 = lin('#5d7a34'), _GRAV = lin('#a89c84'), _EARTH = lin('#6d5a42');
const FLOWER = ['#e86f8f', '#f2c14e', '#f4f0e6', '#a98be0', '#e8553d'].map(lin);
function frames(K, x, y, z, ry) { K.P.at(x, y, z, ry); K.G.at(x, y, z, ry); K.Wl.at(x, y, z, ry); }
function pushAll(K, ...a) { K.P.push(...a); K.G.push(...a); K.Wl.push(...a); }
function popAll(K) { K.P.pop(); K.G.pop(); K.Wl.pop(); }
/** Ground height under a local point of the current solid frame. */
const gy = (K, lx, lz) => { const w = K.P.W([lx, 0, lz]); return K.H(w[0], w[2]); };

/**
 * The terraced plot under a house at floor height 0 (local frame already set): a flat platform wider than the house, a coursed
 * retaining wall on every side where the ground falls away (its height follows the ground, sunk below it), coping, a gravel and grass top
 * with flower beds, and the steps from the door down to the street that follow the slope. Returns the number of steps and the colliders.
 */
export function plot(K, f, s) { const it = plotSteps(K, f, s); let r; do r = it.next(); while (!r.done); return r.value; }
/** The same in steps: over() says when this frame has had enough. */
export function* plotSteps(K, f, s, over = NEVER) {
  const { P } = K, w = f.w, d = f.d, seed = s.seed, x0 = -w / 2 - 1.0, x1 = w / 2 + 1.0, z0 = -d / 2 - 0.9, z1 = d / 2 + (s.stoop ?? 0.5), top = -0.03;
  const doorX = s.doorX ?? 0, stairHalf = 0.95;
  // top surface: gravel by the door, grass and beds at the sides and back (skipping the footprint)
  const nx = Math.ceil((x1 - x0) / 1.2), nz = Math.ceil((z1 - z0) / 1.2);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    if (j === 0 && over()) yield 'plot';
    const a = x0 + (x1 - x0) * i / nx, b = x0 + (x1 - x0) * (i + 1) / nx, c = z0 + (z1 - z0) * j / nz, e = z0 + (z1 - z0) * (j + 1) / nz;
    if (b > -w / 2 + 0.05 && a < w / 2 - 0.05 && e > -d / 2 + 0.05 && c < d / 2 - 0.05) continue;
    const front = c > d / 2 - 0.4, mx = (a + b) / 2, mz = (c + e) / 2, gv = hash(i, j, seed), col = front ? mulc(_GRAV, 0.85 + 0.25 * gv) : (x, y, z) => mulc(mixc(_GRASS2, _GRASS, vnoise(x * 0.6, z * 0.6, seed)), 0.8 + 0.36 * vnoise(x * 1.7, z * 1.7, seed + 3));
    P.quad([a, top, e], [b, top, e], [b, top, c], [a, top, c], col);
    if (!front) for (let t = 0; t < 2; t++) {   // two tufts to a square: a bare green sheet with a ruled edge looked like felt
      const tx = a + (b - a) * (0.15 + 0.7 * hash(i, j, seed + 11 + t)), tz = c + (e - c) * (0.15 + 0.7 * hash(j, i, seed + 13 + t)), tw = 6.283 * hash(i + t, j, seed + 17); if (Math.abs(tx) < w / 2 + 0.12 && Math.abs(tz) < d / 2 + 0.12) continue;
      for (let q = 0; q < 3; q++) { const u = tw + q * 2.1, H1 = 0.13 + 0.13 * hash(q, i + t, j), ux = Math.sin(u), uz = Math.cos(u); P.tri([tx - uz * 0.03, top, tz + ux * 0.03], [tx + uz * 0.03, top, tz - ux * 0.03], [tx + ux * H1 * 0.55, top + H1, tz + uz * H1 * 0.55], mulc(_GRASS, 0.95 + 0.4 * hash(q, t, i + j))); }
    }
  }
  // garden: low shrubs and flower specks along the back and the sides
  const rng = (k) => hash(k, seed, 9);
  for (let k = 0; k < (s.garden === false ? 0 : 5); k++) {   // (working buildings have a yard, not a garden)
    const side = k % 2 ? 1 : -1, lx = side * (w / 2 + 0.55), lz = -d / 2 + 0.6 + (k * 0.9) % (d - 0.6); if (s.bare === side) continue;   // bare: the side a washing line or a lean-to takes up
    if (P.leaves) mass(P, lx, top + 0.33, lz, 0.5, 0.42, 11, mixc(_GRASS2, [0.15, 0.3, 0.1], rng(k)), { size: [0.3, 0.46], cells: ['bushy', 'glossy'], core: 0.36, sway: 0.01, belly: 0.8 }); else P.lathe(lx, top, lz, [[0, 0], [0.38, 0.12], [0.46, 0.35], [0.3, 0.6], [0, 0.7]], 6, mixc(_GRASS2, [0.15, 0.3, 0.1], rng(k)));
    for (let q = 0; q < 2; q++) { const fx = (rng(k + q * 3) - 0.5) * 0.6, fz = (rng(k * 5 + q) - 0.5) * 0.6; for (let m = 0; m < (P.leaves ? 3 : 1); m++) bloom(P, lx + fx + 0.11 * Math.cos(m * 2.1 + k), top + 0.62 + rng(q + k) * 0.2 - 0.04 * m, lz + fz + 0.11 * Math.sin(m * 2.1 + k), 0.075, FLOWER[(k + q) % FLOWER.length], Math.atan2(fz, fx) + m, 0.5); }
  }
  // retaining wall on each edge, strip by strip; the ground decides the height
  const edge = (a0, a1, fixed, axis, outward) => {   // axis 'x': runs along local x at z = fixed; outward = +1 / -1 along z
    const len = a1 - a0, n = Math.ceil(len / 1.5);
    for (let i = 0; i < n; i++) {
      const u0 = a0 + len * i / n, u1 = a0 + len * (i + 1) / n, um = (u0 + u1) / 2, wd = u1 - u0;
      if (axis === 'x' && fixed > 0 && Math.abs(um - doorX) < stairHalf + 0.1) continue;
      const lx = axis === 'x' ? um : fixed, lz = axis === 'x' ? fixed : um, ox = axis === 'x' ? 0 : outward * 0.8, oz = axis === 'x' ? outward * 0.8 : 0;
      const g = Math.min(gy(K, lx, lz), gy(K, lx + ox, lz + oz)) - f.y;
      if (top - g < 0.1) continue;
      const yb = g - 0.35, ang = axis === 'x' ? (outward > 0 ? 0 : Math.PI) : (outward > 0 ? Math.PI / 2 : -Math.PI / 2);
      if (top - g < 0.3) {   // a low edge: one dressed kerb stone down to the ground, no coursed wall
        P.box(lx, (top + 0.06 + yb + 0.2) / 2, lz, axis === 'x' ? wd + 0.03 : 0.42, top + 0.06 - yb - 0.2, axis === 'x' ? 0.42 : wd + 0.03, mulc(PAL.granite, 0.86 + 0.2 * hash(i, seed, 2)), { skip: '-y' });
        continue;
      }
      P.push(lx, 0, lz, ang);
      blocksFace(P, wd + 0.02, yb, top + 0.0, (u, y) => blockPaint(PAL.stone, { tide: -9, seed, course: 0.38 })(lx + u, y + f.y, lz) , 0.36, 0.8, seed + i);
      P.pop();
      P.box(lx, top + 0.045, lz, axis === 'x' ? wd + 0.03 : 0.5, 0.09, axis === 'x' ? 0.5 : wd + 0.03, mulc(PAL.granite, 0.9 + 0.2 * hash(i, seed, 2)));   // coping
    }
  };
  if (over()) yield 'plot'; edge(x0, x1, z1, 'x', 1); if (over()) yield 'plot'; edge(x0, x1, z0, 'x', -1); if (over()) yield 'plot'; edge(z0, z1, x1, 'z', 1); if (over()) yield 'plot'; edge(z0, z1, x0, 'z', -1); if (over()) yield 'plot';
  // steps from the door down to the ground, each tread following the ground until it is flush
  const rise = 0.22, run = f.run ?? 0.36; let n = 0; const treads = [];
  for (let i = 0; i < 24; i++) {
    const lz = z1 + 0.18 + i * run, topY = top - (i + 1) * rise, g = gy(K, doorX, lz) - f.y;
    if (g > topY - 0.02) break;
    treads.push([lz, topY, g]); n++;
    if (topY - g < rise + 0.05) break;
  }
  for (const [lz, topY, g] of treads) {
    P.box(doorX, (topY + g - 0.3) / 2, lz, 1.6, topY - g + 0.3, run - 0.02, mulc(PAL.stoneL, 0.85 + 0.2 * hash(lz, seed, 4)), {});
    for (const sd of [-1, 1]) P.box(doorX + sd * 0.89, (topY + 0.42 + g - 0.3) / 2, lz, 0.2, topY + 0.42 - g + 0.3, run, mulc(PAL.stone, 0.9));
  }
  f.nSteps = n; f.treads = treads;   // (town-rooms.js walks on them)
  return { n, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
}

// ───────────────────────── the house ─────────────────────────
/** Sign positions are collected in K.signs: { x, y, z, ry, w, id } (town.js makes one atlas mesh from them). */
const TONES = [[1.1, 0.66, 0.24], [1.06, 0.78, 0.42], [0.98, 0.5, 0.15]], TANK = [0.2, 0.62, 0.74];   // lamplight, a paler lamp, a low fire; and the light over the aquarium's tanks
/** What the hour lights in one window of a house: its tone and its furniture, by the house's seed and the window's number. */
const litWin = (s, wi, Wl, tank = false) => { const r = hash(wi, s.seed ?? 1, 13), t = hash(wi, s.seed ?? 1, 17); return { ...LIT_WIN, Wl, r: s.tanks && tank ? 0.5 : r, tone: s.tanks && tank ? TANK : TONES[t < 0.5 ? 0 : t < 0.8 ? 1 : 2] }; };
const LIT_WIN = { litBot: [1.12, 0.74, 0.32], litTop: mulc(PAL.glassOnD, 0.72) };   // a lit pane by the hour: bright at the sill where the lamp stands, dimmer toward the lintel
/** The light of a window or a doorway on the ground before it: brightest a step out from the wall, and gone to nothing at its sides and its end (three strips by three rows, no edge). */
function softSpill(Wl, pt, cu, z0, len, hw, spread, k) {
  const c0 = [0, 0, 0], C = [0.62, 0.34, 0.125], rows = [[0, 0.5, 0.0, 0.5], [0.3, 0.8, 0.25, 0.42], [0.62, 0.9, 0.7, 0.17], [1, 1, 1, 0]];   // [how far out, half width of the bright strip, share of the spread, strength]
  const at = rows.map(([f, a, b, s]) => { const i = hw * a + spread * b * 0.4, o = hw + 0.18 + spread * b, z = z0 + len * f, c = mulc(C, s * k); const p0 = pt(cu - o, z), p3 = pt(cu + o, z), t = (o - i) / (2 * o), m = (q) => [p0[0] + (p3[0] - p0[0]) * q, p0[1] + (p3[1] - p0[1]) * q, z]; return { p: [p0, m(t), m(1 - t), p3], c: [c0, c, c, c0] }; });   // (the ground is asked at the sides only)
  for (let r = 0; r < 3; r++) for (let j = 0; j < 3; j++) { if (r === 2 && j !== 1 && !at[r].c[j]) continue; const A = at[r], B = at[r + 1]; Wl.gquad(A.p[j], A.p[j + 1], B.p[j + 1], B.p[j], c0, c0, c0, c0, A.c[j], A.c[j + 1], B.c[j + 1], B.c[j]); }
}
const drainG = (g) => { let r; do r = g.next(); while (!r.done); return r.value; }, NEVER = () => false;
export function buildHouse(K, f, s) { return drainG(buildHouseSteps(K, f, s)); }
/** The same a part at a time: it gives way where over() says the step's time is up (town.js). Nothing else may use the kit K meanwhile. */
export function* buildHouseSteps(K, f, s, over = NEVER) {
  const { P, G, Wl } = K, w = f.w, d = f.d, seed = s.seed ?? 1, nSt = s.storeys ?? 1, wallH = nSt === 2 ? 5.0 : 2.75, doorX = s.doorX ?? 0;
  frames(K, f.x, f.y, f.z, f.ry);
  const wallFn = s.boards ? boardPaint(s.wall, f.y, seed, f.ry) : wallPaint(s.wall, f.y, seed, { grime: s.grime ?? 0.55, fade: s.fade ?? 0.12 });
  const roofFn = roofPaint(s.roof, seed, { moss: s.moss ?? 0.5 }), shut = s.shutters || null, curtains = [lin('#e8d9c0'), lin('#c46a5a'), lin('#8aa7b8'), lin('#e0cf8a')];
  const doorCol = s.door ?? lin('#2f5f7a');
  const pl = yield* plotSteps(K, f, s, over);
  // 1. plinth band and body
  P.at(f.x, f.y, f.z, f.ry);
  // 2. the four faces with their openings; windows are laid out per face
  const wins = [], opening = (face, u, v, ww, hh, extra = {}) => { const q = { u0: u - ww / 2, u1: u + ww / 2, v0: v, v1: v + hh, dp: 0.2, face, ...extra }; return q; };
  const slots = []; { const n = Math.max(2, Math.round((w - 1.4) / 2.1)); for (let i = 0; i < n; i++) slots.push(-w / 2 + 0.9 + (w - 1.8) * i / (n - 1)); }
  const front = [];
  front.push({ u0: doorX - 0.52, u1: doorX + 0.52, v0: 0, v1: 2.12, dp: 0.2, face: 'f', door: true });
  const rowsV = nSt === 2 ? [[0.95, 1.1], [3.45, 1.1]] : [[0.95, 1.1]];
  for (const [ri, [v, hh]] of rowsV.entries()) for (const [si, u] of slots.entries()) {
    if (ri === 0 && Math.abs(u - doorX) < 1.25) continue;
    if (s.bayAt != null && ri === 0 && Math.abs(u - s.bayAt) < 1.6) continue;
    if (s.big && ri === 0) continue;
    if (s.loft && ri === 1) continue;
    if (s.blind) continue;
    front.push(opening('f', u, v, 0.85, hh, { stor: ri, id: `f${ri}.${si}` }));
  }
  if (s.big) front.push({ u0: s.big.u - 1.2, u1: s.big.u + 1.2, v0: 0, v1: 2.6, dp: 0.16, face: 'f', door: true, planks: true, half: s.big.half });
  if (s.loft) front.push({ u0: -0.55, u1: 0.55, v0: 3.0, v1: 4.6, dp: 0.2, face: 'f', door: true, planks: true, upper: true });
  const side = (face) => { const L = []; const dd = d; if (s.blind) return L; const n = dd > 5.4 ? 2 : 1; for (let i = 0; i < n; i++) { const u = n === 1 ? 0 : (i ? 1 : -1) * dd * 0.22; for (const [ri, [v, hh]] of rowsV.entries()) { if (s.loft && ri === 1 && face === 'r') continue; L.push(opening(face, u, v, 0.8, hh, { stor: ri })); } } return L; };
  const back = []; if (!s.blind) { for (const [ri, [v, hh]] of rowsV.entries()) back.push(opening('b', ri ? w * 0.18 : -w * 0.22, v + 0.1, 0.7, hh - 0.2, { stor: ri })); }
  const cfg = { f: [0, d / 2, 0, w, front], b: [0, -d / 2, Math.PI, w, back], r: [w / 2, 0, Math.PI / 2, d, side('r')], l: [-w / 2, 0, -Math.PI / 2, d, side('l')] };
  let wi = 0;
  for (const k of ['f', 'b', 'r', 'l']) {
    const [px, pz, pr, W, ops] = cfg[k];
    pushAll(K, px, 0, pz, pr);
    wallFace(P, W, 0, wallH, ops, wallFn, { floorY: f.y }); if (over()) yield 'house';
    // stone plinth band, proud of the wall
    { const band = (x, y, z) => mulc(PAL.stone, 0.7 + 0.2 * vnoise(x * 2, z * 2, seed)), L = W / 2 + 0.05; let a = -L;   // (it stops at a door: it used to run across the foot of it, knee-high)
      for (const q of [...ops.filter((o) => o.door && o.v0 < 0.4).sort((p, r) => p.u0 - r.u0), { u0: L, u1: L }]) { if (q.u0 - a > 0.03) P.box((a + q.u0) / 2, 0.22, 0.03, q.u0 - a, 0.5, 0.06, band, { skip: '-y' }); a = q.u1; } }
    if (nSt === 2) P.box(0, 2.62, 0.03, W + 0.08, 0.1, 0.06, s.string ?? PAL.trim);     // string course between storeys
    for (const q of ops) {
      if (q.door) {
        const dp = q.dp, cu = (q.u0 + q.u1) / 2, ww = q.u1 - q.u0, hh = q.v1 - q.v0;
        if (q.planks) {   // plank doors (loading door, boat-shed door), shut: boards in the reveal
          const top = q.half ? 1.05 : q.v1; if (q.half) {   // a half door: the upper leaves stand folded back within, and what is behind them is town-fronts.js's; from further off it is dark, or lit by the hour
            const m0 = markOf(K), dk = lin('#241c16'); G.tag = 1; G.gquad([q.u0, top, -dp + 0.02], [q.u1, top, -dp + 0.02], [q.u1, q.v1, -dp + 0.02], [q.u0, q.v1, -dp + 0.02], dk, dk, mulc(dk, 0.7), mulc(dk, 0.7), PAL.glassOnD, PAL.glassOnD, mulc(PAL.glassOnD, 0.6), mulc(PAL.glassOnD, 0.6)); winRange(K, m0, 'big', -1); P.box(cu, top + 0.02, -dp / 2, ww + 0.02, 0.07, dp + 0.08, PAL.woodL); }
          const pc = (x, y, z) => mulc(s.big ? PAL.woodD : PAL.woodL, 0.8 + 0.3 * hash(Math.floor((x + z) / 0.16), 0, seed));
          P.quad([q.u0, q.v0, -dp + 0.04], [q.u1, q.v0, -dp + 0.04], [q.u1, top, -dp + 0.04], [q.u0, top, -dp + 0.04], pc);
          for (let i = 1; i < 4; i++) P.box(q.u0 + ww * i / 4, (q.v0 + top) / 2, -dp + 0.06, 0.035, top - q.v0, 0.03, PAL.woodD);
          P.beam([q.u0, q.v0, -dp + 0.07], [q.u1, top, -dp + 0.07], 0.09, PAL.woodD, 0.03);
          P.beam([q.u0, top, -dp + 0.07], [q.u1, q.v0, -dp + 0.07], 0.09, PAL.woodD, 0.03);
        } else {
          // doorway behind the swinging door: dark, warm when the house is lit
          const m0 = markOf(K); G.tag = 1; if (!s.room) G.gquad([q.u0, 0, -dp + 0.02], [q.u1, 0, -dp + 0.02], [q.u1, q.v1, -dp + 0.02], [q.u0, q.v1, -dp + 0.02], lin('#241c16'), lin('#241c16'), lin('#241c16'), lin('#241c16'), PAL.glassOnD, PAL.glassOnD, PAL.glassOnD, PAL.glassOnD); winRange(K, m0, 'door', -1);
        }
        // frame: posts and lintel, a stone threshold and a lamp
        for (const sd of [-1, 1]) P.box(cu + sd * (ww / 2 + 0.06), hh / 2, 0.03, 0.12, hh + 0.02, 0.12, s.trimDoor ?? PAL.trim);
        P.box(cu, hh + 0.09, 0.04, ww + 0.36, 0.17, 0.14, s.trimDoor ?? PAL.trim);
        P.box(cu, hh + 0.2, 0.0, ww + 0.5, 0.06, 0.2, PAL.stoneD);
        if (!q.planks) P.box(cu, 0.03, -dp / 2 + 0.01, ww, 0.06, dp, PAL.stoneL);
        continue;
      }
      const tag = (hash(++wi, seed, 7) < 0.3 && !s.alwaysLit && !K.wins) ? 0.15 : 1, m0 = markOf(K); if (K.wins) q.lit = litWin(s, wi, Wl, q.stor === 0);   // (with K.wins the hour decides, window by window)
      const sh = k !== 'f' && k !== s.shutSide ? null : shut && q.stor === 0 && hash(wi, seed, 5) < 0.85 ? shut : (shut && hash(wi, seed, 6) < 0.6 ? shut : null);   // shutters on the street front (and one named side)
      q.shut = !!sh;
      dressOpening(P, G, q, { wall: s.wall, shutters: sh, tag, curtain: tag === 1 && !s.tanks && !(s.show && k === 'f' && q.stor === 0) && hash(wi, 4, seed) < 0.55 ? curtains[Math.floor(hash(wi, 8, seed) * 4)] : null, frame: s.frame });
      winRange(K, m0, q.id ?? `${k}${q.stor}.${wi}`, q.stor);
    }
    popAll(K); if (over()) yield 'house';
  }
  // 3. warm light spilled on the ground from the ground-floor windows and the door (additive, lit at night with the house)
  for (const q of front) {
    if (q.upper || q.planks) continue;
    const ww = q.u1 - q.u0, door = q.door, len = door ? 2.6 : 2.0, spread = door ? 1.6 : 1.3, cu = (q.u0 + q.u1) / 2, z0 = d / 2 + 0.12, ix = door ? 0.5 : 0.35;
    if (!door && q.stor !== 0) continue;
    const pt = (lx, lz) => [lx, gy(K, lx, lz) - f.y + 0.1, lz], c0 = [0, 0, 0], hot = mulc(PAL.glow, door ? 1.1 : 0.9), mid = mulc(PAL.glow, door ? 0.55 : 0.42);
    Wl.tag = (door || K.wins ? 1 : (hash(cu * 3, seed, 1) < 0.3 ? 0.15 : 1)); const m0 = markOf(K);
    const a = pt(cu - ww / 2 - ix * 0.2, z0), b = pt(cu + ww / 2 + ix * 0.2, z0), n0 = pt(cu - ww / 2 - spread * 0.55, z0 + len * 0.45), n1 = pt(cu + ww / 2 + spread * 0.55, z0 + len * 0.45), e0 = pt(cu - ww / 2 - spread, z0 + len), e1 = pt(cu + ww / 2 + spread, z0 + len);
    if (K.wins) softSpill(Wl, pt, cu, z0, len, ww / 2, spread, door ? 1 : 0.78);
    else {
      Wl.gquad(a, b, n1, n0, c0, c0, c0, c0, hot, hot, mid, mid);
      Wl.gquad(n0, n1, e1, e0, c0, c0, c0, c0, mid, mid, c0, c0);
    }
    winRange(K, m0, door ? 'door' : q.id, door ? -1 : q.stor);
  }
  if (over()) yield 'house';
  // 4. roof and what stands on it
  const wallRoofCol = wallFn;
  let rf = null;
  if (s.ridge === 'z') { pushAll(K, 0, 0, 0, Math.PI / 2); rf = roof(P, d, w, wallH, { col: roofFn, wallCol: (x, y, z) => wallFn(x, y, z), hip: s.hip, rh: s.rh, trim: s.roofTrim }); popAll(K); }
  else rf = roof(P, w, d, wallH, { col: roofFn, wallCol: wallRoofCol, hip: s.hip, rh: s.rh, trim: s.roofTrim });
  if (over()) yield 'house';
  // chimneys at the gable ends (local frame of the house)
  const cols = s.chimneys ?? (s.chimney === false ? [] : [-1]);
  for (const sgn of cols) {
    const cx = s.ridge === 'z' ? 0 : sgn * (w / 2 - (s.hip ? Math.max(0.9, w / 2 - rf.Lr) : 0.55)), cz = s.ridge === 'z' ? sgn * (d / 2 - (s.hip ? 1 : 0.55)) : 0;
    chimney(P, cx, cz, rf.y1 - 0.9, rf.y1 + 1.15, { col: s.brick ?? PAL.brick, seed: seed + sgn, pots: s.pots ?? 2 });
  }
  if (s.dormers && s.ridge !== 'z') for (const [i, lx] of s.dormers.entries()) { const m0 = markOf(K); dormer(K, rf, lx, wallFn, roofFn, { shutters: shut }); winRange(K, m0, 'dormer' + i, 1); }
  if (over()) yield 'house';
  // 5. porch or door canopy
  const dcx = doorX, z1 = d / 2;
  if (s.porch) {
    pushAll(K, dcx, 0, z1, 0);
    P.push(0, 0, 0.25); for (const sd of [-1, 1]) { P.box(sd * 1.25, 1.35, 0.55, 0.14, 2.7, 0.14, PAL.trim); P.box(sd * 1.25, 0.1, 0.55, 0.3, 0.2, 0.3, PAL.stoneD); } P.pop();
    leanTo(P, 2.8, 0.85, 3.05, 2.62, roofFn, PAL.trim);
    popAll(K);
  } else if (s.canopy !== false) {
    pushAll(K, dcx, 0, z1, 0); leanTo(P, 1.7, 0.5, 2.62, 2.42, roofFn, PAL.trim);
    for (const sd of [-1, 1]) P.beam([sd * 0.7, 2.2, 0.02], [sd * 0.7, 2.62, 0.5], 0.05, PAL.iron, 0.05);
    popAll(K);
  }
  // 6. bay window (tavern), awning (shop), lean-to store, hoist, signs
  if (s.bayAt != null) {
    const bu = s.bayAt; pushAll(K, bu, 0, d / 2, 0);
    const bw = 2.4, bd = 0.75, bh = 1.7, by = 0.7;
    P.box(0, by / 2, bd / 2, bw + 0.1, by, bd + 0.02, mulc(PAL.stone, 0.85));
    const bq = { u0: -bw / 2 + 0.2, u1: bw / 2 - 0.2, v0: by + 0.15, v1: by + bh - 0.1, dp: 0.15 };
    const m0 = markOf(K);
    if (K.wins) { bq.lit = { ...litWin(s, 90, Wl), tone: TONES[0] }; G.push(0, 0, bd); Wl.push(0, 0, bd); }   // (the pane stood behind the house wall: the bay never lit)
    P.push(0, 0, bd); wallFace(P, bw, by, by + bh, [bq], wallFn, { floorY: f.y }); dressOpening(P, G, bq, { wall: s.wall, noLintel: true, tag: 1, frame: s.frame }); P.pop();
    if (K.wins) { G.pop(); Wl.pop(); }
    for (const sd of [-1, 1]) P.box(sd * (bw / 2 - 0.02), by + bh / 2, bd / 2, 0.06, bh, bd, wallFn, {});
    P.push(0, by + bh, 0); leanTo(P, bw, bd, 0.2, -0.1, ROOFC.slateD, PAL.trim); P.pop();
    // glow spill from the bay
    const pt = (lx, lz) => [lx, gy(K, lx, lz) - f.y + 0.1, lz], hot = mulc(PAL.glow, 0.95), c0 = [0, 0, 0]; Wl.tag = 1; winRange(K, m0, 'bay', 0); const m1 = markOf(K);
    if (K.wins) softSpill(Wl, pt, bu, d / 2 + bd + 0.05, 2.9, bw / 2 - 0.2, 1.4, 0.9);
    else Wl.gquad(pt(bu - bw / 2, d / 2 + bd), pt(bu + bw / 2, d / 2 + bd), pt(bu + bw / 2 + 0.8, d / 2 + bd + 2.6), pt(bu - bw / 2 - 0.8, d / 2 + bd + 2.6), c0, c0, c0, c0, hot, hot, c0, c0); winRange(K, m1, 'bay', 0);
    popAll(K);
  }
  if (s.awning) {   // striped shop awning above the window
    pushAll(K, s.awning.u, 0, d / 2, 0); const aw = s.awning.w, ay = 2.55;
    for (let i = 0; i < 6; i++) { const u0 = -aw / 2 + aw * i / 6, u1 = u0 + aw / 6, c = i % 2 ? lin('#f1ece0') : s.awning.col; P.quad([u0, ay - 0.45, 0.95], [u1, ay - 0.45, 0.95], [u1, ay, 0.02], [u0, ay, 0.02], c); }
    P.box(0, ay - 0.5, 0.95, aw, 0.05, 0.05, PAL.iron); popAll(K);
  }
  if (s.leanTo) {   // a lean-to store against the right-hand wall: walls, plank door, pent roof, stove pipe
    const L = s.leanTo, lw = L.w, ld = L.d, hy = L.h; pushAll(K, w / 2, 0, -d / 2 + ld / 2 + 0.2, 0);
    pushAll(K, lw / 2, 0, 0, 0);
    const wallL = s.boards ? wallFn : wallPaint(L.col, f.y, seed + 4, { grime: 0.7 });
    P.box(0, hy / 2, ld / 2, lw, hy, 0.12, wallL, {}); P.box(0, hy / 2, -ld / 2, lw, hy, 0.12, wallL, {});
    P.box(lw / 2, hy / 2, 0, 0.12, hy, ld, wallL, {});
    P.box(-0.0, hy / 2, ld / 2 + (L.seated ? 0.05 : 0.01), 0.9, L.seated ? hy - 0.1 : 2.0, 0.06, PAL.woodD, {});
    if (L.seated) {   // (the town's: the roof meets the house, its two ends are walled up to it, and it stands on a footing where the plot stops short)
      let g = 0; for (const a of [-1, 0, 1]) for (const c of [-1, 1]) g = Math.min(g, gy(K, a * (lw / 2 + 0.1), c * (ld / 2 + 0.1)) - f.y); const r = lw + 0.3, yh = wallH - 0.32, yl = hy + 0.08, ya = yh + (yl - yh) * lw / r;
      if (g < -0.1) P.box(0, (g - 0.35 + 0.02) / 2, 0, lw + 0.2, 0.37 - g, ld + 0.2, blockPaint(PAL.stone, { tide: -9, seed, course: 0.38 }), { skip: '-x-y' });
      for (const e of [-1, 1]) { const z = e * (ld / 2 + 0.06), q = [[-lw / 2, hy - 0.01, z], [lw / 2, hy - 0.01, z], [lw / 2, ya, z], [-lw / 2, yh, z]]; if (e > 0) P.quad(...q, wallL); else P.quad(q[1], q[0], q[3], q[2], wallL); }
      const x = lw / 2 + 0.06; P.quad([x, hy - 0.01, ld / 2], [x, hy - 0.01, -ld / 2], [x, ya, -ld / 2], [x, ya, ld / 2], wallL);
    }
    P.push(L.seated ? -lw / 2 : 0, 0, 0, Math.PI / 2); leanTo(P, ld, lw, wallH - 0.3, hy + 0.1, roofFn, PAL.trim); P.pop();
    P.lathe(lw * 0.3, hy + 0.1, ld * 0.2, [[0.09, 0], [0.09, 1.6], [0.14, 1.65], [0.0, 1.75]], 6, PAL.iron);
    popAll(K); popAll(K);
  }
  if (s.hoist) {   // hoist beam under the gable apex, with a block and a rope
    const hy = wallH + (rf.rh ?? 1.8) * 0.45;
    pushAll(K, 0, 0, d / 2, 0);
    P.beam([0, hy, 0.0], [0, hy + 0.0, 1.5], 0.16, PAL.woodD, 0.16);
    P.beam([0, hy - 0.9, 0.02], [0, hy, 1.2], 0.1, PAL.woodD, 0.1);
    P.box(0, hy - 0.2, 1.4, 0.16, 0.3, 0.16, PAL.iron);
    P.lathe(0, hy - 2.6, 1.4, [[0.02, 0], [0.02, 2.4]], 4, PAL.rope);
    P.box(0, hy - 2.7, 1.4, 0.3, 0.2, 0.3, PAL.iron);
    popAll(K);
  }
  if (s.sign) {   // projecting bracket and a hanging board; the lettering is a plane from the sign atlas (town.js)
    const sg = s.sign;
    pushAll(K, sg.u, sg.y, d / 2, 0);
    P.beam([0, 0, 0.02], [0, 0, 1.15], 0.05, PAL.iron, 0.05); P.beam([0, -0.5, 0.02], [0, -0.02, 0.8], 0.035, PAL.iron, 0.035);
    for (const sd of [-1, 1]) P.lathe(sd * sg.w * 0.4, -0.5, 1.0, [[0.01, 0], [0.01, 0.5]], 3, PAL.iron);
    P.box(0, -0.25 - sg.h / 2, 1.0, sg.w, sg.h, 0.07, sg.col ?? PAL.woodD);
    const p = P.W([0, -0.25 - sg.h / 2, 1.0]), q0 = P.W([0, 0, 0]), q1 = P.W([1, 0, 0]);
    K.signs.push({ x: p[0], y: p[1], z: p[2], ry: f.ry, w: sg.w - 0.12, h: sg.h - 0.12, id: sg.id, off: 0.045 });
    popAll(K); void q0; void q1;
  }
  if (s.board) {   // a lettering board above the door
    const sg = s.board; pushAll(K, doorX, 0, d / 2, 0);
    P.box(0, sg.y, 0.06, sg.w + 0.2, sg.h + 0.2, 0.1, PAL.trim);
    const p = P.W([0, sg.y, 0.12]); K.signs.push({ x: p[0], y: p[1], z: p[2], ry: f.ry, w: sg.w, h: sg.h, id: sg.id, off: 0.0 });
    popAll(K);
  }
  if (s.turret) {   // clock turret: base, shaft with clock faces, belfry, pyramid cap, vane
    const ty = rf.y1 - 0.5;
    P.box(0, ty + 0.9, 0, 1.5, 1.8, 1.5, (x, y, z) => wallFn(x, y + 2, z), {});
    P.box(0, ty + 1.85, 0, 1.75, 0.14, 1.75, PAL.stoneL);
    P.box(0, ty + 2.5, 0, 1.3, 1.2, 1.3, mulc(s.wall, 0.95), {});
    for (const [ox, oz, rr] of [[0, 0.66, 0], [0.66, 0, Math.PI / 2], [0, -0.66, Math.PI], [-0.66, 0, -Math.PI / 2]]) {
      pushAll(K, ox, ty + 2.5, oz, rr);
      P.lathe(0, 0, 0.01, [[0.5, 0]], 12, PAL.trim);
      P.box(0, 0, 0.012, 0.95, 0.95, 0.02, PAL.trim); P.box(0, 0, 0.026, 0.8, 0.8, 0.02, lin('#f4efe0'));
      P.box(0, 0.12, 0.04, 0.045, 0.3, 0.02, PAL.iron); P.box(0.12, 0, 0.04, 0.3, 0.045, 0.02, PAL.iron);
      popAll(K);
    }
    P.box(0, ty + 3.15, 0, 1.55, 0.12, 1.55, PAL.stoneL);
    slab(P, [-0.78, ty + 3.1, 0.78], [0.78, ty + 3.1, 0.78], [0.02, ty + 4.3, 0.02], [-0.02, ty + 4.3, 0.02], 1, 1, roofFn);
    slab(P, [0.78, ty + 3.1, -0.78], [-0.78, ty + 3.1, -0.78], [-0.02, ty + 4.3, -0.02], [0.02, ty + 4.3, -0.02], 1, 1, roofFn);
    slab(P, [0.78, ty + 3.1, 0.78], [0.78, ty + 3.1, -0.78], [0.02, ty + 4.3, -0.02], [0.02, ty + 4.3, 0.02], 1, 1, roofFn);
    slab(P, [-0.78, ty + 3.1, -0.78], [-0.78, ty + 3.1, 0.78], [-0.02, ty + 4.3, 0.02], [-0.02, ty + 4.3, -0.02], 1, 1, roofFn);
    P.lathe(0, ty + 4.3, 0, [[0.03, 0], [0.03, 0.7]], 4, PAL.iron); P.box(0.18, ty + 4.85, 0, 0.4, 0.14, 0.02, PAL.brass);
  }
  if (s.quoins) {   // alternating long and short corner stones
    const n = Math.floor(wallH / 0.46);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < n; i++) {
      const lg = i % 2 === 0, y = 0.55 + i * 0.46;
      if (y > wallH - 0.2) break;
      P.box(sx * (w / 2 - (lg ? 0.0 : 0.17)), y, sz * (d / 2 + 0.01), lg ? 0.55 : 0.28, 0.4, 0.06, mulc(PAL.stoneL, 0.85 + 0.2 * hash(i, sx + sz, seed)), { skip: '-z-y' });
      P.box(sx * (w / 2 + 0.01), y, sz * (d / 2 - (lg ? 0.17 : 0.0)), 0.06, 0.4, lg ? 0.28 : 0.55, mulc(PAL.stoneL, 0.85 + 0.2 * hash(i, sx - sz, seed)), { skip: '-x-y' });
    }
  }
  // rain pipe at a corner (rainPipe: false leaves it to the caller: town-dress.js hangs gutters and pipes of its own)
  if (s.rainPipe !== false) { const sx = (hash(seed, 1) < 0.5 ? -1 : 1); P.box(sx * (w / 2 + 0.03), wallH / 2, d / 2 - 0.12, 0.07, wallH, 0.07, PAL.iron); }
  return { x: f.x, z: f.z, hw: w / 2 + 0.25, hd: d / 2 + 0.25, rot: f.ry, top: f.y + wallH + (rf.rh ?? 2.5) + 1.2, wallH, rf, plot: pl, faces: cfg };
}

// ───────────────────────── the kit context ─────────────────────────
const flatOf = new WeakMap(), _av = new V3(), _at = new Float64Array(21);
/**
 * The kit's builder: shore.js Builder with an add() that writes the same numbers without an array for every corner, and that keeps the
 * unindexed copy of the shared unit shapes (S.unitBox and the rest) instead of making one for each box.
 */
class KitBuilder extends S.Builder {
  add(geo, m, color, o = {}) {
    let g = geo; const keep = geo === S.unitBox || geo === S.unitCyl || geo === S.unitIco;
    if (geo.index) { g = flatOf.get(geo); if (!g) { g = geo.toNonIndexed(); if (keep) flatOf.set(geo, g); } }
    const p = g.attributes.position, n = p.count / 3, f = typeof color === 'function', T = _at, P = this.pos, C = this.col, S1 = this.sway;
    for (let t = 0; t < n; t++) {
      const j = o.jitter ? 1 + (this.rng() - 0.5) * o.jitter : 1;
      for (let k = 0, q = 0; k < 3; k++, q += 7) {
        _av.fromBufferAttribute(p, t * 3 + k); if (m) _av.applyMatrix4(m);
        const c = f ? color(_av, k) : color;
        T[q] = _av.x; T[q + 1] = _av.y; T[q + 2] = _av.z; T[q + 3] = c.r * j; T[q + 4] = c.g * j; T[q + 5] = c.b * j; T[q + 6] = o.sway ? o.sway(_av) : 0;
      }
      P.push(T[0], T[1], T[2], T[7], T[8], T[9], T[14], T[15], T[16]); C.push(T[3], T[4], T[5], T[10], T[11], T[12], T[17], T[18], T[19]); S1.push(T[6], T[13], T[20]);
      if (o.double) { P.push(T[0], T[1], T[2], T[14], T[15], T[16], T[7], T[8], T[9]); C.push(T[3], T[4], T[5], T[17], T[18], T[19], T[10], T[11], T[12]); S1.push(T[6], T[20], T[13]); }
    }
    if (g !== geo && !keep) g.dispose();
    return this;
  }
}
/** A growing list of numbers with its room set aside at the start, read by index and .length and filled by push() like an array. An array that has filled its
 *  room copies itself into a bigger one: 5 to 27 ms in one step, again and again, while Gullhaven's 1.3 million numbers were written. Room never written to costs nothing. */
export class NumList extends Float64Array {
  constructor(room) { super(room); this.n = 0; }
  get length() { return this.n; }
  push(...q) { const n = this.n; if (n + q.length > this.byteLength / 8) throw new RangeError(`NumList: more than ${this.byteLength / 8} numbers`); for (let i = 0; i < q.length; i++) this[n + i] = q[i]; return (this.n = n + q.length); }
  /** What is in it, as a plain array of doubles (no more push). */
  done() { return new Float64Array(this.buffer, 0, this.n); }
}
/** Three emitters over three targets: solid (S.Builder), glass and glow (S.Builder with an extra `lit` array). */
export function makeKit(H) {
  const solid = new KitBuilder(91), glass = new KitBuilder(92), glow = new KitBuilder(93);
  glass.lit = []; glow.lit = [];
  const spr = { pos: [], col: [], lit: [], sway: [], size: [], fade: [], kind: [] };
  return { H, solid, glass, glow, spr, P: new Poly(solid), G: new Poly(glass), Wl: new Poly(glow), signs: [], obstacles: [], owner: { glass: [], glow: [], spr: [] } };
}
/** Mark the vertices written to glass, glow and the light points since `mark` as belonging to owner id (a house index, or -1 for the dusk-driven ones). */
export const markOf = (K) => [K.glass.pos.length / 3, K.glow.pos.length / 3, K.spr.pos.length / 3];
export function assign(K, mark, id) {
  K.owner.glass.push([mark[0], K.glass.pos.length / 3, id]); K.owner.glow.push([mark[1], K.glow.pos.length / 3, id]);
  if (mark[2] != null) K.owner.spr.push([mark[2], K.spr.pos.length / 3, id]);
}
/**
 * Windows by the hour (town-light.js), only for a kit that asks (K.wins = [], K.key = the house being built): remember that what was written since `mark`
 * belongs to one window. id is the same in the near and the far town ('f1.0': front, upper row, first), ri its storey (-1: a door and its lantern).
 */
export function winRange(K, mark, id, ri, key = K.key) { if (K.wins) K.wins.push({ key, id, ri, glass: [mark[0], K.glass.pos.length / 3], glow: [mark[1], K.glow.pos.length / 3], spr: [mark[2], K.spr.pos.length / 3] }); }
/** ... to a street lamp (or a lantern lit with them): ph, 0..1, is when in the dusk it is lit (town-light.js lampWave). */
export function lampRange(K, mark, ph) { winRange(K, mark, 'lamp', -2, '~' + Math.round(ph * 32)); }
/** Build the final Int16 owner array and a Float32 lit array for a target. */
export function ownerArray(target, ranges) { const a = new Int16Array(target.pos.length / 3).fill(-1); for (const [v0, v1, id] of ranges) a.fill(id, v0, v1); return a; }

/** Ground normal and a sink amount for a prop of radius r at (x, z). */
export function groundFrame(H, x, z, r = 0.4) {
  const e = Math.max(0.3, r), hx = H(x + e, z) - H(x - e, z), hz = H(x, z + e) - H(x, z - e), n = new V3(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
  const lo = Math.min(H(x, z), H(x + e, z), H(x - e, z), H(x, z + e), H(x, z - e));
  return { n, y: (H(x, z) + lo) / 2 - 0.03, slope: Math.hypot(hx, hz) / (2 * e) };
}
/** Put the solid frame on the ground at (x, z): tilted to the slope, sunk by the lower of the sample points. */
export function onGround(K, x, z, yaw, r = 0.4, tilt = 1) {
  const g = groundFrame(K.H, x, z, r), n = g.n.clone().lerp(new V3(0, 1, 0), 1 - tilt).normalize();
  K.P.align(x, g.y, z, yaw, n.x, n.y, n.z); return g;
}

// ───────────────────────── the quay ─────────────────────────
/**
 * The stone quay (an axis-aligned rectangle: Q.x0..x1, Q.z0..z1, top Q.y): coursed blocks darker and weedy below the tide line, a granite
 * coping with joints, paving, lathe bollards, iron rings, timber fenders, two ladders, and the lamp posts' bases are the caller's.
 */
export function buildQuay(K, Q, rng) { const s = buildQuaySteps(K, Q, rng); let r; do r = s.next(); while (!r.done); return r.value; }
/** The same in parts: it gives way wherever over() says the step's time is up. */
export function* buildQuaySteps(K, Q, rng, over = () => false) {
  const { P } = K, H = K.H, cx = (Q.x0 + Q.x1) / 2, cz = (Q.z0 + Q.z1) / 2, lx = Q.x1 - Q.x0, lz = Q.z1 - Q.z0, y = Q.y;
  const bot = Math.min(H(Q.end.x, Q.end.z), -1) - 0.5, topB = y - 0.26;
  const faces = [['+x', Q.x1, cz, Math.PI / 2, lz], ['-x', Q.x0, cz, -Math.PI / 2, lz], ['+z', cx, Q.z1, 0, lx], ['-z', cx, Q.z0, Math.PI, lx]];
  const bp = blockPaint(PAL.stone, { tide: 0.1, seed: 5, course: 0.4 });
  for (const [, fx, fz, ry, W] of faces) {
    P.at(fx, 0, fz, ry);
    // under the water the faces are drawn plain and dark; above, in courses
    blocksFace(P, W, bot, topB, (u, yy) => { const w = P.W([u, yy, 0]); return bp(w[0], yy, w[2]); }, 0.4, 0.95, 3);
    if (over()) yield 'quay:stone';
  }
  // paving: slabs of slightly different tone inside the coping
  P.at(0, 0, 0, 0);
  // (setts in courses across the quay, their joints broken, no two the same length; worn pale down the middle where feet and barrows go,
  // darker with weed and tar along the coping; a few have sunk or been patched with small stones)
  const ix0 = Q.x0 + 0.5, ix1 = Q.x1 - 0.5, iz0 = Q.z0 + 0.5, iz1 = Q.z1 - 0.5, alongX = Math.abs(Q.dv[0]) > Math.abs(Q.dv[1]), A0 = alongX ? ix0 : iz0, A1 = alongX ? ix1 : iz1, B0 = alongX ? iz0 : ix0, B1 = alongX ? iz1 : ix1, sett = (a0, a1, b0, b1, h, col) => { const g = 0.011, v = y + h; alongX ? P.quad([a0 + g, v, b1 - g], [a1 - g, v, b1 - g], [a1 - g, v, b0 + g], [a0 + g, v, b0 + g], col) : P.quad([b0 + g, v, a1 - g], [b1 - g, v, a1 - g], [b1 - g, v, a0 + g], [b0 + g, v, a0 + g], col); };
  for (let a = A0, i = 0; a < A1 - 0.01; i++) {
    let w = 0.42 + 0.26 * hash(i, 5, 17); if (A1 - a - w < 0.35) w = A1 - a; let b = B0, j = 0;
    while (b < B1 - 0.01) {
      let l = 0.55 + 0.6 * hash(i, j, 19); if (j === 0) l *= 0.5 + 0.5 * (i % 2); if (B1 - b - l < 0.3) l = B1 - b;
      const m = (b + l / 2 - (B0 + B1) / 2) / ((B1 - B0) / 2), worn = Math.exp(-m * m * 5), r = hash(i, j, 23), k = 0.8 + 0.24 * hash(i, j, 11) + 0.1 * worn;
      let col = mixc(mulc(PAL.stoneL, k), PAL.stoneD, 0.3 * (1 - worn) * hash(j, i, 3)); if (r > 0.93) col = mixc(col, PAL.granite, 0.6); if (Math.abs(m) > 0.62) col = mixc(col, PAL.weed, 0.16 * hash(i, j, 29));
      if (r < 0.05 && l > 0.6) for (let q = 0; q < 3; q++) for (let n = 0; n < 2; n++) sett(a + w * n / 2, a + w * (n + 1) / 2, b + l * q / 3, b + l * (q + 1) / 3, 0.004 + 0.004 * hash(q, n, i), mulc(col, 0.8 + 0.3 * hash(q, n, j)));
      else sett(a, a + w, b, b + l, 0.004 + 0.012 * hash(j, i, 31), col);
      b += l; j++;
    }
    a += w; if (over()) yield 'quay:paving';
  }
  P.quad([ix0, y + 0.002, iz1], [ix1, y + 0.002, iz1], [ix1, y + 0.002, iz0], [ix0, y + 0.002, iz0], mulc(PAL.stoneD, 0.5));
  // coping: granite slabs round the edge, each its own tone, a dark joint between
  const slab = (x, z, sx, sz) => P.box(x, y - 0.1, z, sx, 0.25, sz, mulc(PAL.granite, 0.85 + 0.25 * hash(x * 3, z * 3, 6)), { skip: '-y' });
  for (let a = Q.x0; a < Q.x1 - 0.01; a += 1.4) { const l = Math.min(1.4, Q.x1 - a) - 0.04; slab(a + l / 2 + 0.02, Q.z0 + 0.25, l, 0.5 + 0.2); slab(a + l / 2 + 0.02, Q.z1 - 0.25, l, 0.5 + 0.2); }
  for (let a = Q.z0 + 0.5; a < Q.z1 - 0.5; a += 1.4) { const l = Math.min(1.4, Q.z1 - 0.5 - a) - 0.04; slab(Q.x0 + 0.25, a + l / 2 + 0.02, 0.5 + 0.2, l); slab(Q.x1 - 0.25, a + l / 2 + 0.02, 0.5 + 0.2, l); }
  if (over()) yield 'quay:coping';
  // fixtures along the sea faces: bollards, rings, fenders. a runs from the root along the quay, s is -1 / +1 across it
  const sa = [-Q.dv[1], Q.dv[0]], at = (a, s, off = 0) => [Q.root.x + Q.dv[0] * a + sa[0] * s * (4.2 / 2 - off), Q.root.z + Q.dv[1] * a + sa[1] * s * (4.2 / 2 - off)];
  const yawA = Math.atan2(Q.dv[0], Q.dv[1]);
  for (let a = 3; a < Q.len - 0.5; a += 5) for (const s of [-1, 1]) {
    const [bx, bz] = at(a, s, 0.42);
    P.lathe(bx, y, bz, [[0.23, 0], [0.2, 0.08], [0.15, 0.22], [0.14, 0.42], [0.22, 0.46], [0.22, 0.56], [0.12, 0.6], [0, 0.6]], 8, (xx, yy) => mixc(PAL.tar, [0.5, 0.45, 0.4], sstep(y + 0.45, y + 0.6, yy) * 0.3));
    K.obstacles.push({ x: bx, z: bz, r: 0.3 });
  }
  for (const s of [-1, 1]) {
    if (over()) yield 'quay:fixtures';
    const faceYaw = Math.atan2(sa[0] * s, sa[1] * s);   // facing outward from the quay
    for (let a = 1.8; a < Q.len - 0.6; a += 3.1) {   // fender timbers hang on the face
      const [fx, fz] = at(a, s, -0.07);
      P.at(fx, 0, fz, faceYaw); P.box(0, (y - 0.25 - 1.5) / 2 - 0.0, 0, 0.22, y + 1.25, 0.16, (x, yy) => mulc(PAL.woodD, 0.8 + 0.4 * hash(a, s, 2)));
      P.box(0, y - 0.62, 0.0, 0.3, 0.05, 0.2, PAL.iron); P.box(0, -0.4, 0.0, 0.3, 0.05, 0.2, PAL.iron);
    }
    for (let a = 4.5; a < Q.len - 1; a += 5) {   // iron rings
      const [rx, rz] = at(a, s, -0.02); P.at(rx, y - 0.62, rz, faceYaw);
      P.box(0, 0, 0.0, 0.2, 0.03, 0.05, PAL.iron); P.box(0, -0.16, 0.0, 0.2, 0.03, 0.05, PAL.iron); P.box(-0.09, -0.08, 0.0, 0.03, 0.2, 0.05, PAL.iron); P.box(0.09, -0.08, 0.0, 0.03, 0.2, 0.05, PAL.iron);
    }
  }
  // two ladders, one each side, near the end: rails and rungs down into the water, a grab rail above the coping
  for (const [a, s] of [[Q.len - 5.5, 1], [Q.len - 9.5, -1]]) {
    const [lx0, lz0] = at(a, s, -0.1), faceYaw = Math.atan2(sa[0] * s, sa[1] * s);
    P.at(lx0, 0, lz0, faceYaw);
    for (const sd of [-1, 1]) { P.box(sd * 0.22, (y + 0.45 - 1.7) / 2, 0.0, 0.05, y + 0.45 + 1.7, 0.06, PAL.iron); P.beam([sd * 0.22, y + 0.45, 0.0], [sd * 0.22, y + 0.3, -0.38], 0.05, PAL.iron); }
    for (let k = 0; k < 10; k++) P.box(0, y - 0.1 - k * 0.3, -0.0, 0.44, 0.04, 0.06, PAL.iron);
    P.box(0, y + 0.45, -0.0, 0.48, 0.05, 0.05, PAL.iron);
  }
  return { bot };
}

// ───────────────────────── ground dressing: cobbles, kerbs, verges ─────────────────────────
/** The ground height, remembered per point: neighbouring setts, kerbs and verges ask for the same corners. */
function heights(H) { const m = new Map(); return (q) => { const k = Math.round(q[0] * 64) * 4194304 + Math.round(q[1] * 64); let h = m.get(k); if (h === undefined) m.set(k, h = H(q[0], q[1])); return h; }; }
/**
 * The other paving round a street: a list of strips { x, z, ux, uz, len, hw, join, over, k } from ways ([{ id, pts, hw, rank }], the
 * lower rank runs through where two meet), the square and the quay's deck. id, rank: the street asking. Square ends, round inner bends.
 */
function otherPaving(o, id, rank) {
  const out = [];
  for (const w of o.ways ?? []) if (w.id !== id) for (let i = 0; i + 1 < w.pts.length; i++) {
    const a = w.pts[i], c = w.pts[i + 1], len = Math.hypot(c.x - a.x, c.z - a.z); out.push({ x: a.x, z: a.z, ux: (c.x - a.x) / len, uz: (c.z - a.z) / len, len, hw: w.hw, join: i > 0, over: w.rank < rank, k: 'way' });
  }
  const s = o.square, Q = o.quay;
  if (s) out.push({ x: s.x - s.ax * s.hu, z: s.z - s.az * s.hu, ux: s.ax, uz: s.az, len: 2 * s.hu, hw: s.hv, join: false, over: true, k: 'square' });
  if (Q) out.push({ x: Q.x0, z: (Q.z0 + Q.z1) / 2, ux: 1, uz: 0, len: Q.x1 - Q.x0, hw: (Q.z1 - Q.z0) / 2, join: false, over: true, k: 'quay' });
  return out;
}
/** Is the point q inside one of the strips, each widened by pad(strip)? (pad < 0 or NaN: the strip does not count) */
function inPaving(list, q, pad) {
  for (const w of list) { const e = pad(w); if (!(e >= 0)) continue; const dx = q[0] - w.x, dz = q[1] - w.z, s = dx * w.ux + dz * w.uz, r = w.hw + e, f = w.k === 'way' ? 0 : e;
    if ((s >= -f && s <= w.len + f && Math.abs(dz * w.ux - dx * w.uz) < r) || (w.join && dx * dx + dz * dz < r * r)) return true; }
  return false;
}
/** The part of the line at(f), f0..f1, that lies clear of the other paving: [from, to], or null when all of it is covered. */
function clearPart(list, at, f0, f1, pad) {
  if (!list.length) return [f0, f1];
  let A = inPaving(list, at(f0), pad), B = inPaving(list, at(f1), pad), f = null; if (A && B) return null;
  if (!A && !B) {   // clear at both ends: it may still run across the corner of the other paving (then the longer part stays)
    for (const t of [0.2, 0.4, 0.6, 0.8]) if (inPaving(list, at(f0 + (f1 - f0) * t), pad)) { f = f0 + (f1 - f0) * t; A = t < 0.5; break; }
    if (f === null) return [f0, f1];
  }
  let ok = A ? f1 : f0, no = f ?? (A ? f0 : f1); for (let i = 0; i < 7; i++) { const m = (ok + no) / 2; if (inPaving(list, at(m), pad)) no = m; else ok = m; }
  return A ? [ok, f1] : [f0, ok];
}
/** Both sides of a strip cut to their clear parts; a side that is wholly covered closes to a point where the other is clear. */
function clearPair(a, b, f0, f1) {
  if (!a && !b) return null; if (a && b) return [a, b];
  const c = a ?? b, p = c[0] > f0 ? [f1, f1] : c[1] < f1 ? [f0, f0] : null; return p && (a ? [a, p] : [p, b]);
}
const OVER = (w) => (w.over ? 0 : -1), KERB = (w) => (w.k === 'square' ? 0.15 : w.over ? 0 : 0.24), VERGE = () => 0.24;

/**
 * Setts laid along the street polyline, a kerb of granite stones on each side and a grass verge beyond. opt: hw (half the paved
 * width), steps (a flight of steps where it climbs), and in a town: id, rank, ways, square, quay (the other paving: setts, kerb and
 * verge stop where it begins, otherPaving above), doors ([{ fx, fz, nx, nz }]: a worn slab and a dropped kerb before each), ends
 * ([start, end]: a kerb across an end that leads nowhere), seg ([from, to]: only these
 * segments, so a long street can be built in parts), cell (the length of a row, 1 m).
 */
export function buildStreet(K, street, opt = {}) { const it = buildStreetSteps(K, street, opt); while (!it.next().done); }
/** The same in steps, for a build that shares its frames: it gives way when over() says the time is up. */
export function* buildStreetSteps(K, street, opt = {}, over = () => false) {
  const { P } = K, h = heights(K.H), hw = opt.hw ?? 1.45, GR = lin('#6d8a3a'), cob = [lin('#a9a090'), lin('#9a9283'), lin('#b6ad9b'), lin('#8e8779'), lin('#a39a86')], BED = lin('#4a4439'), DRY = [0.55, 0.5, 0.35];
  const others = otherPaving(opt, opt.id, opt.rank ?? 0), doors = opt.doors ?? [], N = street.length - 1, dir = [];
  for (let i = 0; i < N; i++) { const a = street[i], c = street[i + 1], len = Math.hypot(c.x - a.x, c.z - a.z); dir.push([(c.x - a.x) / len, (c.z - a.z) / len, len]); }
  // before a door (within half of w across, 4 m out): where feet leave the street
  const atDoor = (q, w) => doors.some((D) => { const dx = q[0] - D.fx, dz = q[1] - D.fz, out = dx * D.nx + dz * D.nz; return out > -0.6 && out < 3.4 && Math.abs(dx * D.nz - dz * D.nx) < w; });
  P.at(0, 0, 0, 0); P.jit = 0.06;
  const V = (q, y) => [q[0], y, q[1]];
  let run = 6;   // metres since the last drain cover
  for (let i = opt.seg?.[0] ?? 0; i < Math.min(N, opt.seg?.[1] ?? N); i++) {
    const a = street[i], [ux, uz, len] = dir[i], nx = -uz, nz = ux, n = Math.max(1, Math.ceil(len / (opt.cell ?? 1))), step = len / n;
    // the ends of a segment are cut along the bisector of the bend, so setts, kerbs and verges meet there without a gap or an overlap
    const bend = (j) => { if (j < 0 || j >= N) return 0; const wx = ux + dir[j][0], wz = uz + dir[j][1], d = wx * ux + wz * uz; return d > 0.2 ? -(wx * nx + wz * nz) / d : 0; }, b0 = bend(i - 1), b1 = bend(i + 1);
    const pt = (f, v) => { const s = v * b0 + (len + v * (b1 - b0)) * f; return [a.x + ux * s + nx * v, a.z + uz * s + nz * v]; };
    const near = others.filter((w) => Math.hypot(w.x + w.ux * w.len / 2 - a.x - ux * len / 2, w.z + w.uz * w.len / 2 - a.z - uz * len / 2) < (len + w.len) / 2 + w.hw + hw + 3);
    const cut = (v, f0, f1, pad) => clearPart(near, (f) => pt(f, v), f0, f1, pad);
    for (let k = 0; k < n; k++) {
      if (over()) yield 'street';
      const f0 = k / n, f1 = (k + 1) / n, fm = (f0 + f1) / 2, climb = (p, q) => (opt.steps ? Math.abs(h(pt(q, 0)) - h(pt(p, 0))) / step : 0), stairs = climb(f0, f1) > 0.11;
      // where the way climbs steeply (Phase 14, S-09): a regular flight of granite steps the full width of the way, each
      // tread level across, all risers the same height (they were setts laid cell by cell at uneven heights, with loose
      // risers on top: a jumble of slabs). The ground still carries the walker; the treads sit on its highest point.
      if (stairs) flight(P, h, pt, cut, f0, f1, hw, i * 31 + k, opt.ways ? 0.65 : 0, opt.ways && [k === 0 || climb(f0 - 1 / n, f0) <= 0.11, k === n - 1 || climb(f1, f1 + 1 / n) <= 0.11]);
      else {
        // one row of setts over a dark bed of joints. The rows differ: the joints wander, some setts are split, and here and there a
        // repair in small dark cobbles. The middle is worn pale, the edges are darker and a little green.
        const mend = opt.ways && hash(i, k, 41) < 0.05, cols = mend ? 5 : 3, parts = mend ? 2 : 1, vs = [];
        for (let q = 0; q <= cols; q++) vs.push(-hw + 2 * hw * q / cols + (opt.ways && !mend && q && q < cols ? (hash(i, k, q + 50) - 0.5) * 0.24 : 0));
        const lines = vs.map((v) => cut(v, f0, f1, OVER));
        for (let q = 0; q < cols; q++) {
          const L2 = clearPair(lines[q], lines[q + 1], f0, f1); if (!L2 || Math.max(L2[0][1] - L2[0][0], L2[1][1] - L2[1][0]) * len < 0.06) continue; const [r0, r1] = L2, whole = r0[0] === f0 && r1[0] === f0 && r0[1] === f1 && r1[1] === f1;
          const v0 = vs[q], v1 = vs[q + 1], m = mend ? parts : opt.ways && whole && hash(i, k, q + 60) < 0.3 ? 2 : 1, e = 0.025, ef = e / len;
          // the bed under this column, on the sett's own corners, so it can never stand through it where the ground is hollow or humped
          { const B = [pt(r0[0], v0), pt(r1[0], v1), pt(r1[1], v1), pt(r0[1], v0)]; P.quad(...B.map((q) => V(q, h(q) + 0.025)), BED); }   // (wound to face up, as the setts and verges: lamplight goes by the face's own normal)
          for (let t = 0; t < m; t++) {
            const g = (r, u) => r[0] + (r[1] - r[0]) * u, u0 = m === 1 ? 0 : t ? 0.4 + 0.2 * hash(i, k, q + 70) : 0, u1 = m === 1 ? 1 : t ? 1 : 0.4 + 0.2 * hash(i, k, q + 70);
            const e0 = Math.min(ef, (r0[1] - r0[0]) * 0.4), e1 = Math.min(ef, (r1[1] - r1[0]) * 0.4), c = [pt(g(r0, u0) + e0, v0 + e), pt(g(r1, u0) + e1, v1 - e), pt(g(r1, u1) - e1, v1 - e), pt(g(r0, u1) - e0, v0 + e)], y = [pt(g(r0, u0), v0), pt(g(r1, u0), v1), pt(g(r1, u1), v1), pt(g(r0, u1), v0)].map(h), cm = pt((g(r0, u0) + g(r1, u1)) / 2, (v0 + v1) / 2);   // (heights at the lines the setts share, so a street asks the ground once per corner)
            // each sett follows the ground at its corners (lifted over a hump under its middle), so a sloping street is a smooth
            // run of setts, not a staircase of flat cells at different heights
            const lift = Math.max(0, h(cm) - (y[0] + y[1] + y[2] + y[3]) / 4) + 0.05 + 0.015 * hash(i, k, q + 9 + t * 7);
            const mid = 1 - Math.abs((v0 + v1) / (2 * hw)), wear = 0.88 + 0.24 * mid, base = mend ? mulc(cob[3], 0.78) : cob[Math.floor(hash(i + 3, k, q + t * 11) * cob.length)];
            let col = mixc(mulc(base, wear * (0.85 + 0.25 * hash(k, q, i + t))), GR, (1 - mid) * 0.18 * vnoise(cm[0] * 1.2, cm[1] * 1.2, 4));
            if (!mend && q !== 1 && atDoor(cm, 0.75)) col = mixc(col, PAL.stoneL, 0.55);
            P.quad(V(c[0], y[0] + lift), V(c[1], y[1] + lift), V(c[2], y[2] + lift), V(c[3], y[3] + lift), col);
          }
        }
        // an iron drain cover by the kerb every so often: a plate with slots
        run += step;
        if (opt.ways && run > 17 && !mend && k > 0 && k < n - 1 && lines.every((r) => r && r[0] === f0 && r[1] === f1)) {
          run = 0; const sd = hash(i, k, 80) < 0.5 ? 1 : -1, v = sd * (hw - 0.26), D = (s, w, y, col, ds = 0) => { const c = [[-s, -w], [-s, w], [s, w], [s, -w]].map(([p, r]) => pt(fm + (ds + p) / len, v + r)); P.quad(...c.map((q) => V(q, h(q) + y)), col); };
          D(0.3, 0.2, 0.074, PAL.iron); for (let s = -2; s <= 2; s++) D(0.022, 0.14, 0.079, mulc(PAL.tar, 0.45), s * 0.11);
        }
      }
      // kerb stones and verge on both sides
      for (const sd of [-1, 1]) {
        const vi = sd * hw, vo = sd * (hw + 0.24), r = cut(sd * (hw + 0.12), f0, f1, KERB);
        if (r) {
          const g = 0.012 / len, e0 = r[0] + (r[0] === f0 ? g : 0), e1 = r[1] - (r[1] === f1 ? g : 0), I0 = pt(e0, vi), I1 = pt(e1, vi), O0 = pt(e0, vo), O1 = pt(e1, vo), col = mulc(PAL.granite, 0.78 + 0.3 * hash(i, k, sd + 5));
          const i0 = h(pt(r[0], vi)), i1 = h(pt(r[1], vi)), o0 = h(pt(r[0], vo)), o1 = h(pt(r[1], vo)), up = (p, q, w) => Math.max(p, q) + (atDoor(w, 0.8) ? 0.075 : stairs ? 0.2 : 0.14), y0 = up(i0, o0, O0), y1 = up(i1, o1, O1), F = (A, B, C, D) => (sd > 0 ? P.quad(A, B, C, D, col) : P.quad(D, C, B, A, col));
          F(V(I0, y0), V(O0, y0), V(O1, y1), V(I1, y1));
          F(V(I1, i1 - 0.1), V(I0, i0 - 0.1), V(I0, y0), V(I1, y1)); F(V(O0, o0 - 0.15), V(O1, o1 - 0.15), V(O1, y1), V(O0, y0));
          if (r[0] > f0 || (i + k === 0)) F(V(I0, i0 - 0.1), V(O0, o0 - 0.1), V(O0, y0), V(I0, y0)); if (r[1] < f1 || (i === N - 1 && k === n - 1)) F(V(O1, o1 - 0.1), V(I1, i1 - 0.1), V(I1, y1), V(O1, y1));
        }
        const w0 = sd * (hw + 0.24), w1 = sd * (hw + 1.3), vr = clearPair(cut(w0, f0, f1, VERGE), cut(w1, f0, f1, VERGE), f0, f1); if (!vr) continue;
        const c = [pt(vr[0][0], w0), pt(vr[1][0], w1), pt(vr[1][1], w1), pt(vr[0][1], w0)], vm = pt(fm, sd * (hw + 0.79)); if (c.some((q) => h(q) < 0.85)) continue;   // the beach has none
        // the far edge goes into the turf; before a door it is trodden to stone. Each corner has its own green, so no tile of it shows, and the walker's grass grows on it (groundlife.js scan)
        const col = atDoor(vm, 0.6) ? mulc(PAL.stoneL, 0.78 + 0.14 * hash(i, k, 90)) : (x, y, z) => mixc(mulc(GR, 0.72 + 0.5 * vnoise(x * 0.8, z * 0.8, 6)), DRY, 0.7 * vnoise(x * 0.37, z * 0.37, 8) ** 2), Q = c.map((q, j) => V(q, h(q) + (j === 1 || j === 2 ? 0.012 : 0.05)));
        if (sd > 0) P.quad(...Q, col); else P.quad(Q[3], Q[2], Q[1], Q[0], col);
      }
    }
    // a kerb across an end that leads nowhere
    for (const [on, f, s] of [[opt.ends?.[0] && i === 0, 0, -1], [opt.ends?.[1] && i === N - 1, 1, 1]]) if (on) {
      const c = pt(f, 0), y = Math.max(h(pt(f, -hw)), h(c), h(pt(f, hw))) + 0.14; P.box(c[0] + ux * s * 0.12, y - 0.13, c[1] + uz * s * 0.12, 2 * hw + 0.48, 0.26, 0.24, mulc(PAL.granite, 0.92), { ry: Math.atan2(ux, uz), skip: '-y' });
    }
  }
  P.jit = 0.04;
}

/**
 * One stretch f0..f1 of a street (pt(f, v): the point at the fraction f of the segment, v across) as a flight of steps: treads of equal
 * rise (at most 0.18 m), each a full-width granite slab level across the way at the highest ground under it, its front down to the
 * tread below and its sides down into the ground, however that falls away. Kerb stones still run along both sides (buildStreet).
 * lean: where the way climbs a hillside aslant, how much of the ground's fall across it the treads take (0 level, 1 all of it), so that the
 * lower side does not stand half a metre in the air. ends: [does the flight begin here, does it end here]: its top end is closed there.
 */
function flight(P, h, pt, cut, f0, f1, hw, seed, lean = 0, ends = null) {
  const hi = (f) => Math.max(h(pt(f, -hw)), h(pt(f, 0)), h(pt(f, hw))), y0 = hi(f0), y1 = hi(f1), nT = Math.max(1, Math.ceil(Math.abs(y1 - y0) / 0.18)), up = y1 > y0, w = hw + 0.06, V = (q, y) => [q[0], y, q[1]];
  for (let t = 0; t < nT; t++) {
    const t0 = f0 + (f1 - f0) * t / nT, t1 = f0 + (f1 - f0) * (t + 1) / nT, m = cut(0, t0, t1, OVER), ab = clearPair(cut(-w, t0, t1, OVER), cut(w, t0, t1, OVER), t0, t1) ?? (m && [m, m]); if (!ab) continue;
    const [a, b] = ab, top = Math.max(hi(t0), hi(t1), hi((t0 + t1) / 2)) + 0.06, sg = (v) => Math.max(h(pt(t0, v)), h(pt(t1, v))), ga = sg(-hw), gb = sg(hw), hump = Math.max(0, sg(0) - (ga + gb) / 2) + 0.06, ta = top + (ga + hump - top) * lean, tb = top + (gb + hump - top) * lean, col = mulc(PAL.granite, 0.84 + 0.16 * hash(seed, t, 3));
    const A0 = pt(a[0], -w), A1 = pt(a[1], -w), B0 = pt(b[0], w), B1 = pt(b[1], w), dn = (q) => V(q, h(q) - 0.2), nose = 0.1 / Math.max(0.12, Math.hypot(A1[0] - A0[0], A1[1] - A0[1])), z = (p, q, s) => [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];
    // the tread, a darker worn line along its nosing (the edge you step on), the riser under it and the two sides
    const s = Math.min(0.45, nose), e = up ? s : 1 - s, Am = z(A0, A1, e), Bm = z(B0, B1, e), dark = mulc(col, 0.78);
    P.quad(V(A0, ta), V(B0, tb), V(Bm, tb), V(Am, ta), up ? dark : col); P.quad(V(Am, ta), V(Bm, tb), V(B1, tb), V(A1, ta), up ? col : dark);
    const foot = () => P.quad(dn(A0), dn(B0), V(B0, tb), V(A0, ta), mulc(col, 0.9)), head = () => P.quad(dn(B1), dn(A1), V(A1, ta), V(B1, tb), mulc(col, 0.9)); if (up) foot(); else head();
    if (ends && (up ? ends[1] && t === nT - 1 : ends[0] && t === 0)) { if (up) head(); else foot(); }
    P.quad(dn(B0), dn(B1), V(B1, tb), V(B0, tb), col); P.quad(dn(A1), dn(A0), V(A0, ta), V(A1, ta), col);
  }
}

/**
 * The town square (a rectangle in the harbour frame: centre x z, half sizes hu along a, hv along p), draped on the ground: a walk of
 * pale worn flags where the street crosses it, a stone gutter down each side of that, flags in courses, a border course of darker
 * stone, a granite kerb. opt: ways (the streets: the kerb opens where one comes in), rings ([{ u, v, r0, r1, star }]: setts laid in
 * rings round the pump and the tree, star: with the eight points of the compass, the long ones to the true quarters).
 */
export function buildSquare(K, sq, opt = {}) { const g = buildSquareSteps(K, sq, opt); while (!g.next().done); }
/** The same in steps, for a town built over frames (over(): the step's time is up). */
export function* buildSquareSteps(K, sq, opt = {}, over = () => false) {
  const { P } = K, h = heights(K.H), hu = sq.hu, hv = sq.hv, B = 0.6, WK = 1.5, GU = 0.26;
  P.at(0, 0, 0, 0);
  const at = (u, v) => [sq.x + sq.ax * u + sq.px * v, sq.z + sq.az * u + sq.pz * v];
  const lay = (c, y, col) => { const Q = c.map((q) => [q[0], h(q) + y, q[1]]), k = (c[1][0] - c[0][0]) * (c[2][1] - c[0][1]) - (c[1][1] - c[0][1]) * (c[2][0] - c[0][0]); if (k < 0) P.quad(Q[0], Q[1], Q[2], Q[3], col); else P.quad(Q[3], Q[2], Q[1], Q[0], col); };   // (always face up: lamplight and daylight go by the face's own normal)
  const e = 0.025, flag = (u0, u1, v0, v1, y, col) => lay([at(u0 + e, v0 + e), at(u1 - e, v0 + e), at(u1 - e, v1 - e), at(u0 + e, v1 - e)], y, col);
  /** Courses of flags over u0..u1, v0..v1: about du long and dv wide, every other course set half a flag along. */
  const course = (u0, u1, v0, v1, du, dv, tone) => { const n = Math.max(1, Math.round((u1 - u0) / du)), m = Math.max(1, Math.round((v1 - v0) / dv)); for (let j = 0; j < m; j++) for (let i = 0; i < n + (j % 2); i++) { const o = (j % 2) * 0.5, a = u0 + (u1 - u0) * Math.max(0, i - o) / n, b = u0 + (u1 - u0) * Math.min(n, i + 1 - o) / n, c = v0 + (v1 - v0) * j / m, d = v0 + (v1 - v0) * (j + 1) / m; flag(a, b, c, d, 0.06, tone((a + b) / 2, (c + d) / 2, i, j)); } };
  const FL = mulc(PAL.stoneL, 0.9), WARM = lin('#b8a98a'), SETT = mulc(PAL.stoneD, 0.95), GUT = mulc(PAL.stoneD, 0.62);
  // the walk, worn palest down its middle, and trodden ways off it to the pump and the bench under the tree
  course(-hu, hu, -WK, WK, 1.15, 1.0, (u, v, i, j) => mulc(mixc(FL, WARM, 0.18 * hash(i, j, 31)), 1.02 + 0.12 * hash(i, j, 32) - 0.05 * Math.abs(v)));
  for (const s of [-1, 1]) {
    if (over()) yield 'square';
    for (let i = 0, n = Math.ceil(2 * hu / 1.6); i < n; i++) flag(-hu + 2 * hu * i / n, -hu + 2 * hu * (i + 1) / n, Math.min(s * WK, s * (WK + GU)), Math.max(s * WK, s * (WK + GU)), 0.048, mulc(GUT, 0.85 + 0.3 * hash(i, s, 33)));
    const v0 = WK + GU, v1 = hv - B; course(-hu + B, hu - B, s < 0 ? -v1 : v0, s < 0 ? -v0 : v1, 1.15, 1.05, (u, v, i, j) => { const worn = Math.max(0, 1 - Math.abs(u - (s < 0 ? 0 : 1.2)) / 1.3) * 0.5; return mulc(mixc(FL, WARM, 0.35 * hash(j, i, 22)), 0.76 + 0.2 * hash(i, j, 21) + 0.18 * worn); });
    // the border: a course of darker setts inside the kerb, along the side and round the corners to the gutter
    for (let i = 0, n = Math.round(2 * hu / 0.95); i < n; i++) flag(-hu + 2 * hu * i / n, -hu + 2 * hu * (i + 1) / n, s < 0 ? -hv : hv - B, s < 0 ? -hv + B : hv, 0.06, mulc(SETT, 0.8 + 0.3 * hash(i, s, 34)));
    for (const su of [-1, 1]) for (let i = 0, n = 6; i < n; i++) { const a = v0 + (v1 - v0) * i / n, b = v0 + (v1 - v0) * (i + 1) / n; flag(su < 0 ? -hu : hu - B, su < 0 ? -hu + B : hu, s < 0 ? -b : a, s < 0 ? -a : b, 0.06, mulc(SETT, 0.8 + 0.3 * hash(i, s, su + 36))); }
  }
  // the joints between the flags: a dark bed in 2 m panels just under them (one quad over the whole square would stand above the flags
  // where the combe's floor dips between its corners)
  if (over()) yield 'square';
  const nb = Math.ceil(hu), mb = Math.ceil(hv); for (let i = 0; i < nb; i++) for (let j = 0; j < mb; j++) { const u0 = -hu + 2 * hu * i / nb, u1 = -hu + 2 * hu * (i + 1) / nb, v0 = -hv + 2 * hv * j / mb, v1 = -hv + 2 * hv * (j + 1) / mb; lay([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], 0.025, lin('#5a5246')); }
  // the rings, laid just over the flags
  for (const R of opt.rings ?? []) {
    const c = at(R.u, R.v), pol = (a, r) => [c[0] + Math.sin(a) * r, c[1] - Math.cos(a) * r], n = 20, TA = Math.PI * 2, g = 0.012, r1 = R.r1 - 0.32;   // a: clockwise from north (-z)
    const ring = (ra, rb, m, o, col) => { for (let k = 0; k < m; k++) { const a0 = (k + o) / m * TA, a1 = (k + 1 + o) / m * TA; lay([pol(a0 + g / ra, ra), pol(a1 - g / ra, ra), pol(a1 - g / rb, rb), pol(a0 + g / rb, rb)], 0.076, mulc(col, 0.82 + 0.3 * hash(k, m, ra * 10))); } };
    if (over()) yield 'square';
    ring(r1 + 0.012, R.r1, n, 0, SETT); if (!R.star) { ring(R.r0, r1 - 0.012, n, 0.5, mulc(SETT, 1.2)); continue; }
    ring(R.r0, r1 - 0.012, 16, 0, mulc(PAL.granite, 0.95));
    for (let k = 0; k < 8; k++) { const a = k / 8 * TA, long = k % 2 === 0, tip = pol(a, long ? R.r1 + 0.18 : r1 - 0.1), q0 = pol(a, R.r0), w = long ? 0.3 : 0.2; for (const s of [-1, 1]) { const b = pol(a + s * w / 1, R.r0), T = [q0, b, tip].map((q) => [q[0], h(q) + 0.083, q[1]]), col = s < 0 ? mulc(PAL.slate, long ? 0.8 : 1.1) : mulc(FL, 1.12); if (s < 0) P.tri(T[0], T[2], T[1], col); else P.tri(T[0], T[1], T[2], col); } }
  }
  // kerb round the edge, stone by stone, open where a street comes in
  const ways = otherPaving({ ways: opt.ways }, null, 9), pad = () => 0.24, C = [at(-hu, -hv), at(hu, -hv), at(hu, hv), at(-hu, hv)];
  for (let i = 0; i < 4; i++) {
    if (over()) yield 'square';
    const p0 = C[i], p1 = C[(i + 1) % 4], len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), nS = Math.ceil(len / 1.2), yaw = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]), on = (t) => [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
    for (let q = 0; q < nS; q++) { const r = clearPart(ways, on, q / nS, (q + 1) / nS, pad); if (!r || r[1] - r[0] < 0.1 / len) continue; const c = on((r[0] + r[1]) / 2); P.box(c[0], h(c) + 0.06, c[1], 0.3, 0.18, (r[1] - r[0]) * len - 0.03, mulc(PAL.granite, 0.8 + 0.25 * hash(q, len, 23)), { ry: yaw, skip: '-y' }); }
  }
}

/** The fish market: an open hall on granite piers under a hipped slate roof, slate counters, a paved floor. Faces +z in f's frame. */
export function marketHall(K, f, seed = 0) {
  const { P } = K, w = f.w, d = f.d, H = K.H, postH = 3.0;
  P.at(f.x, f.y, f.z, f.ry);
  // the floor: a stone platform, its edge stepped down to the ground on the low side
  P.box(0, -0.3, 0, w + 0.6, 0.6, d + 0.6, (x, y, z) => mulc(PAL.stone, 0.75 + 0.2 * vnoise(x * 2, z * 2, seed)), { skip: '-y' });
  const lowest = Math.min(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const c = Math.cos(f.ry), s = Math.sin(f.ry), lx = a * (w / 2 + 0.3), lz = b * (d / 2 + 0.3); return H(f.x + lx * c + lz * s, f.z - lx * s + lz * c); }));
  if (f.y - 0.6 > lowest - 0.1) P.box(0, (lowest - 0.2 - f.y - 0.6) / 2 - 0.0, 0, w + 0.5, f.y - 0.6 - lowest + 0.2, d + 0.5, mulc(PAL.stoneD, 0.95), { skip: '+y' });
  for (let i = 0; i < Math.ceil(w / 0.9); i++) P.box(-w / 2 + (i + 0.5) * w / Math.ceil(w / 0.9), 0.012, 0, w / Math.ceil(w / 0.9) - 0.05, 0.02, d + 0.4, mulc(PAL.stoneL, 0.85 + 0.2 * hash(i, seed, 31)), { skip: '-y' });
  // steps up from the street across the open front (work-rooms.js: the same ones are walked on), each down to the ground
  for (const [k, [z0, z1, y]] of hallSteps(f).entries()) { const foot = Math.min(y - 0.2, f.front.y - f.y - 0.25); P.box(0, (y + foot) / 2, (z0 + z1) / 2, w * 0.6, y - foot, z1 - z0 + 0.03, mulc(PAL.stoneL, 0.85 + 0.15 * hash(k, seed, 32)), { skip: '-y' }); }
  // granite piers and a timber wall plate
  const nx = 4, nz = 3;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    if (j > 0 && j < nz - 1 && i > 0 && i < nx - 1) continue;
    const x = -w / 2 + 0.3 + (w - 0.6) * i / (nx - 1), z = -d / 2 + 0.3 + (d - 0.6) * j / (nz - 1);
    P.box(x, postH / 2, z, 0.42, postH, 0.42, (xx, y, zz) => mulc(PAL.granite, 0.8 + 0.2 * vnoise(xx * 3, y * 3, seed + i)));
    P.box(x, 0.12, z, 0.56, 0.24, 0.56, PAL.stoneD);
  }
  P.box(0, postH + 0.1, d / 2 - 0.3, w - 0.2, 0.22, 0.24, PAL.woodD); P.box(0, postH + 0.1, -d / 2 + 0.3, w - 0.2, 0.22, 0.24, PAL.woodD);
  for (const sx of [-1, 1]) P.box(sx * (w / 2 - 0.3), postH + 0.1, 0, 0.24, 0.22, d - 0.2, PAL.woodD);
  // the back wall, half height, and the slate counters
  P.box(0, 0.6, -d / 2 + 0.3, w - 0.9, 1.2, 0.3, (x, y, z) => mulc(PAL.stone, 0.8 + 0.2 * vnoise(x * 2, y * 3, seed)));
  for (const sx of [-1, 1]) P.box(sx * (w / 2 - 0.3), 0.6, -d / 4 + 0.15, 0.3, 1.2, d / 2 - 0.6, (x, y, z) => mulc(PAL.stone, 0.8 + 0.2 * vnoise(z * 2, y * 3, seed + 1)));
  for (const q of MARKET.counters) {
    P.push(q.x, 0, q.z, q.ry); P.box(0, 0.86, 0, q.len, 0.08, MARKET.d, PAL.slate);   // (what lies on them: town-fronts.js)
    for (const sx of [-1, 1]) P.box(sx * (q.len / 2 - 0.12), 0.42, 0, 0.2, 0.84, MARKET.d - 0.14, PAL.stoneD); P.pop();
  }
  roof(P, w + 0.2, d + 0.2, postH + 0.2, { col: roofPaint(ROOFC.slateD, seed, { moss: 0.5 }), wallCol: PAL.woodD, hip: true, rh: 1.7, oe: 0.55, ov: 0.45 });
  // a louvre on the ridge, for the smell
  P.box(0, postH + 2.05, 0, 1.6, 0.5, 0.8, PAL.woodD); P.box(0, postH + 2.38, 0, 1.9, 0.08, 1.1, ROOFC.slateD);
  return { x: f.x, z: f.z, hw: w / 2 + 0.3, hd: d / 2 + 0.3, rot: f.ry, top: f.y + postH + 2.5, open: true };
}

// ───────────────────────── props ─────────────────────────
// ───────────────────────── flowers and fruit ─────────────────────────
const speck = (P, x, y, z, r, col) => P.lathe(x, y, z, [[r, 0], [0, r * 1.05]], 3, col);   // either of them seen from far off
const EYE = lin('#f3c545'), EYE_D = lin('#7a4a1e');
/** An open flower: five blunt petals in a shallow cup round a small eye, turned up and out (toward the angle a). Seven triangles; from far off a dot. */
export function bloom(P, x, y, z, r, col, a, out = 0.55) {
  if (!P.leaves) return speck(P, x, y, z, r, col);
  const p0 = P.L.pos.length, ca = Math.cos(a), sa = Math.sin(a), c = Math.cos(out), s = Math.sin(out), n = [ca * s, c, sa * s], w = [c * ca, -s, c * sa];   // the flower's own axes: t = (-sa, 0, ca), w and n
  const at = (u, v, h) => [x + (-sa * u + w[0] * v + n[0] * h) * r, y + (w[1] * v + n[1] * h) * r, z + (ca * u + w[2] * v + n[2] * h) * r], hub = at(0, 0, 0);
  for (let i = 0; i < 5; i++) { const e = i * Math.PI * 0.4 + a * 3, q = 0.56, k = 1.02 + 0.14 * hash(i, Math.round(x * 50), 88), lift = 0.26 + 0.16 * hash(i, Math.round(z * 50), 89); P.tri(hub, at(Math.cos(e - q) * k, Math.sin(e - q) * k, lift), at(Math.cos(e + q) * k, Math.sin(e + q) * k, lift * 0.8), mulc(col, 0.86 + 0.2 * hash(i, Math.round(y * 50), 90))); }
  const E = col[2] < 0.12 && col[1] > 0.3 ? EYE_D : EYE, o = 0.27, h = 0.2; P.quad(at(o, 0, h), at(0, o, h), at(-o, 0, h), at(0, -o, h), E);
  if (P.L.det) noteSmall(P.L, p0, 2 * r, 0.5 * r, 2 * r);   // (left out where it is too small to see: town-lod.js)
}
/** An apple or a pear among the leaves: round, paler where the sun has not coloured it. From far off a dot. */
export function fruit(P, x, y, z, r, col, pear = 0) {
  if (!P.leaves) return speck(P, x, y, z, r, col);
  P.lathe(x, y, z, pear ? [[0, -r], [r * 0.95, -r * 0.35], [r * 0.45, r * 0.7], [0, r * 1.15]] : [[0, -r * 0.85], [r, -r * 0.1], [r * 0.72, r * 0.68], [0, r * 0.56]], 5, (px, py) => mulc(col, 0.8 + 0.4 * hash(Math.round(px * 40), Math.round(py * 40), 91)));
}
const CRATE = lin('#8a6a46'), BARREL = lin('#8a6440'), FISHBOX = ['#3f7fa6', '#e8e4d8', '#d9822b', '#4f9a6a'].map(lin);
export const prop = {
  /** A slatted crate: dark inside, three boards round it with gaps, posts at the corners, four boards on top (36 faces, as many as six plain boxes). */
  crate(P, s = 1, seed = 0) {
    const c = mulc(CRATE, 0.95 + 0.3 * hash(seed, 1)), dk = mulc(c, 0.3), tone = (k) => mulc(c, 0.86 + 0.3 * hash(seed, k, 9));
    P.box(0, 0.35 * s, 0, 0.7 * s, 0.68 * s, 0.7 * s, dk, { skip: '-y+y' });
    for (let k = 0; k < 3; k++) P.box(0, (0.13 + 0.23 * k) * s, 0, 0.75 * s, 0.185 * s, 0.75 * s, tone(k), { skip: k === 1 ? '-y' : '-y+y' });
    for (const a of [-1, 1]) for (const b of [-1, 1]) P.box(a * 0.345 * s, 0.35 * s, b * 0.345 * s, 0.1 * s, 0.7 * s, 0.1 * s, mulc(c, 0.74), { skip: (a > 0 ? '-x' : '+x') + (b > 0 ? '-z' : '+z') + '-y' });
    P.quad([-0.35 * s, 0.7 * s, 0.35 * s], [0.35 * s, 0.7 * s, 0.35 * s], [0.35 * s, 0.7 * s, -0.35 * s], [-0.35 * s, 0.7 * s, -0.35 * s], dk);
    for (let k = 0; k < 4; k++) { const x0 = (-0.375 + 0.19 * k) * s, x1 = x0 + 0.178 * s, z = 0.38 * s, y = 0.718 * s; P.quad([x0, y, z], [x1, y, z], [x1, y, -z], [x0, y, -z], tone(k + 4)); }
  },
  barrel(P, seed = 0, h = 0.92) {
    const c = mulc(BARREL, 0.8 + 0.4 * hash(seed, 2));
    const m = P.m.elements, stave = (x, y, z) => mulc(c, 0.84 + 0.3 * hash(Math.round(Math.atan2(z - m[14], x - m[12]) * 1.27 + 9), seed, 3));   // no two staves the same brown
    P.lathe(0, 0, 0, [[0.28, 0], [0.34, 0.2 * h], [0.37, 0.5 * h], [0.34, 0.8 * h], [0.28, h]], 8, stave);
    P.lathe(0, 0, 0, [[0.28, h], [0.24, h - 0.006]], 8, mulc(c, 1.25)); P.lathe(0, 0, 0, [[0.24, h - 0.006], [0, h - 0.045]], 8, mulc(c, 0.62));   // the pale rim, and the dark head falling away inside it
    // iron hoops round the outside, two at each end and none at the bulge (they were drawn inside the staves). R: the barrel's own radius at that share of its height
    const R = (t) => (t < 0.2 ? 0.28 + 0.3 * t : t < 0.5 ? 0.34 + 0.1 * (t - 0.2) : t < 0.8 ? 0.37 - 0.1 * (t - 0.5) : 0.34 - 0.3 * (t - 0.8)) + 0.009, hoop = mulc(PAL.iron, 1.5);
    for (const [t, w] of [[0.06, 0.055], [0.26, 0.045], [0.69, 0.045], [0.88, 0.055]]) P.lathe(0, 0, 0, [[R(t), t * h], [R(t + w), (t + w) * h]], 8, hoop);
  },
  pot(P, seed = 0) {   // lobster pot: a domed trap of laths with a netting entrance
    const c = mixc(PAL.woodL, [0.3, 0.3, 0.25], 0.3 * hash(seed, 3)), n = mixc(PAL.rope, PAL.moss, 0.3);
    P.lathe(0, 0.0, 0, [[0.4, 0], [0.42, 0.14], [0.34, 0.3], [0.18, 0.4], [0, 0.42]], 8, (x, y) => mulc(c, 0.7 + 0.5 * hash(Math.floor((x + y) * 7), seed, 4)));
    P.lathe(0, 0.0, 0, [[0.41, 0], [0.43, 0.04]], 8, PAL.woodD); P.lathe(0, 0.14, 0, [[0.42, 0], [0.43, 0.03]], 8, PAL.woodD);
    P.box(0, 0.16, 0.37, 0.22, 0.14, 0.05, n);
  },
  coil(P, seed = 0) { P.lathe(0, 0, 0, [[0.38, 0.0], [0.46, 0.07], [0.38, 0.14], [0.3, 0.07], [0.38, 0.0]], 8, (x, y) => mulc(PAL.rope, 0.8 + 0.4 * hash(Math.floor(y * 40), seed, 5))); P.lathe(0, 0.1, 0, [[0.34, 0.0], [0.42, 0.06], [0.34, 0.12], [0.26, 0.06], [0.34, 0.0]], 8, PAL.rope); },
  netHeap(P, seed = 0) {
    const nc = mixc(lin('#5d6b5a'), lin('#7b6a4a'), hash(seed, 6));
    P.lathe(0, 0, 0, [[0.62, 0], [0.7, 0.14], [0.5, 0.34], [0.26, 0.46], [0, 0.5]], 7, (x, y, z) => mulc(nc, 0.7 + 0.5 * hash(Math.floor(x * 5), Math.floor(z * 5), seed)));
    for (let i = 0; i < 4; i++) { const a = i * 1.6 + seed; P.box(Math.cos(a) * 0.55, 0.2 + 0.1 * (i % 2), Math.sin(a) * 0.55, 0.14, 0.1, 0.1, i % 2 ? lin('#e8553d') : lin('#f2c14e'), { ry: a }); }
  },
  /** A painted fish box: a board a side over a dark inside, a thicker rim, ice up to it. load: what lies on the ice (-1 another box stands on it, 0 nothing, 1 mackerel, 2 crabs, 3 flatfish). */
  fishBox(P, seed = 0, load = 0) {
    const c = mulc(FISHBOX[Math.floor(hash(seed, 7) * FISHBOX.length)], 0.9 + 0.2 * hash(seed, 8)), rim = mulc(c, 1.18), dk = mulc(c, 0.3), y = 0.195;
    P.box(0, 0.11, 0, 0.51, 0.17, 0.33, dk, { skip: '-y+y' }); P.box(0, 0.086, 0, 0.55, 0.1, 0.37, c, { skip: '-y+y' });
    P.box(0, 0.193, 0, 0.58, 0.054, 0.4, rim, { skip: '+y-y' });
    if (load < 0) return;
    for (const s of [-1, 1]) { P.quad([-0.29, 0.22, s > 0 ? 0.2 : -0.165], [0.29, 0.22, s > 0 ? 0.2 : -0.165], [0.29, 0.22, s > 0 ? 0.165 : -0.2], [-0.29, 0.22, s > 0 ? 0.165 : -0.2], rim); P.quad([s > 0 ? 0.255 : -0.29, 0.22, 0.165], [s > 0 ? 0.29 : -0.255, 0.22, 0.165], [s > 0 ? 0.29 : -0.255, 0.22, -0.165], [s > 0 ? 0.255 : -0.29, 0.22, -0.165], rim); }
    if (load) P.quad([-0.26, y, 0.17], [0.26, y + 0.012, 0.17], [0.26, y, -0.17], [-0.26, y + 0.014, -0.17], mulc(ICE, 0.86 + 0.1 * hash(seed, 9)));
    else { const q = [[-0.26, y, 0.17], [0.26, y + 0.01, 0.17], [0.26, y, -0.17], [-0.26, y + 0.012, -0.17]], top = [0.07 * (hash(seed, 9) - 0.3), y + 0.055, 0.03]; for (let k = 0; k < 4; k++) P.tri(q[k], q[(k + 1) % 4], top, mulc(ICE, [1, 0.88, 0.74, 0.93][k])); }   // a heap of ice, waiting for a catch
    if (load === 1) for (let k = 0; k < 4; k++) fishOn(P, -0.18 + k * 0.12, y + 0.018 + 0.003 * k, (hash(k, seed, 1) - 0.5) * 0.03, Math.PI / 2 + (hash(k, seed, 2) - 0.5) * 0.25, 0.31, 0.085, lin(k % 2 ? '#2f6f86' : '#3a7f7a'), lin('#dfe6e4'));
    else if (load === 2) for (let k = 0; k < 3; k++) crabOn(P, -0.16 + k * 0.16, y + 0.012, (k % 2 ? 1 : -1) * 0.04, (hash(k, seed, 1) - 0.5) * 1.3, 0.066, lin('#d9622e'));
    else if (load === 3) for (let k = 0; k < 2; k++) fishOn(P, -0.11 + k * 0.21, y + 0.016 + 0.008 * k, 0, Math.PI / 2 + (k % 2 ? 2.9 : 0.15), 0.31, 0.2, lin(k % 2 ? '#8a6a44' : '#9c7a4e'), lin('#c9a878'));
  },
  tub(P, seed = 0) {
    P.lathe(0, 0, 0, [[0.26, 0], [0.34, 0.36], [0.32, 0.4], [0.0, 0.4]], 8, mulc(BARREL, 0.9)); if (P.leaves) herb(P, 0, 0.34, 0, 0.3, 0.26, lin('#4f7a34'), { cells: ['bushy'], n: 5 }); else P.lathe(0, 0.38, 0, [[0.3, 0], [0.0, 0.05]], 8, lin('#3d5a28'));
    for (let i = 0; i < 10; i++) { const a = i * 2.4 + seed, d = i ? 0.1 + 0.17 * hash(i, seed, 11) : 0.02; bloom(P, Math.cos(a) * d, 0.66 - d * 0.55 + 0.07 * hash(i, seed), Math.sin(a) * d, 0.056 + 0.022 * hash(i, seed, 12), FLOWER[Math.abs(Math.floor(seed + (i % 3 ? 0 : 1 + (i % 2)))) % FLOWER.length], a, 0.2 + d * 2.8); }
  },
  bench(P, len = 1.7, seed = 0, back = true) {   // legs and a stretcher: it stands on the ground. back false: a plain form, for a table
    const c = mulc(PAL.wood, 0.9 + 0.2 * hash(seed, 8));
    P.box(0, 0.44, 0, len, 0.07, 0.36, c); if (back) P.box(0, 0.5, -0.17, len, 0.3, 0.05, mulc(c, 0.85), { rx: -0.2 });
    for (const sd of [-1, 1]) { P.box(sd * (len / 2 - 0.2), 0.2, 0.0, 0.07, 0.4, 0.3, PAL.woodD); }
    P.box(0, 0.2, 0, len - 0.4, 0.05, 0.06, PAL.woodD);
  },
  table(P, seed = 0) {
    P.box(0, 0.76, 0, 1.3, 0.07, 0.9, mulc(PAL.wood, 1.0 + 0.2 * hash(seed, 9)));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(sx * 0.55, 0.37, sz * 0.34, 0.07, 0.74, 0.07, PAL.woodD);
    P.box(0, 0.25, 0, 1.0, 0.04, 0.05, PAL.woodD);
  },
  oars(P) { for (let i = 0; i < 2; i++) { P.beam([-0.15 + i * 0.12, 0, 0], [-0.15 + i * 0.12, 2.0, 0.28], 0.05, PAL.woodL); P.box(-0.15 + i * 0.12, 2.02, 0.31, 0.16, 0.5, 0.03, PAL.woodL); } },
  pump(P) { P.lathe(0, 0, 0, [[0.2, 0], [0.16, 0.2], [0.12, 0.9], [0.14, 1.0], [0.0, 1.0]], 6, lin('#3d5a4a')); P.beam([0, 1.0, 0], [0.4, 1.12, 0], 0.06, PAL.iron); P.box(0.15, 0.7, 0, 0.18, 0.05, 0.05, PAL.iron); P.box(0, 0.4, 0.12, 0.2, 0.12, 0.2, lin('#3d5a4a')); },
  /** A small lantern on an iron bracket, to hang on a wall beside a door: the wall is z = 0 facing +z, the origin the foot of the bracket. The lantern's middle is at (0, 0.02, 0.27). */
  doorLantern(P, G) {
    P.box(0, 0.1, 0.02, 0.07, 0.34, 0.04, PAL.iron, { skip: '-z' }); P.box(0, 0.24, 0.16, 0.03, 0.03, 0.28, PAL.iron, { skip: '-z' });
    P.lathe(0, 0.15, 0.27, [[0.12, 0], [0.0, 0.09]], 4, PAL.iron); P.box(0, -0.13, 0.27, 0.17, 0.03, 0.17, PAL.iron);
    G.tag = 1; const lit = [1.0, 0.8, 0.46], top = [1, 0.93, 0.7], off = [0.28, 0.33, 0.37], o2 = mulc(off, 0.8);
    for (const [sx, sz, ry] of [[0, 1, 0], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]]) { G.push(sx * 0.07, 0.02, 0.27 + sz * 0.07, ry); G.gquad([-0.07, -0.13, 0], [0.07, -0.13, 0], [0.07, 0.13, 0], [-0.07, 0.13, 0], off, off, o2, o2, lit, lit, top, top); G.pop(); }
  },
  /** A lantern post: lathe pole, bracket, lantern with four panes (glass target) and a cap. Light spill is added by the caller. */
  lantern(P, G, h = 2.9) {
    P.lathe(0, 0, 0, [[0.14, 0], [0.1, 0.12], [0.06, 0.45], [0.05, h - 0.1], [0.08, h]], 6, PAL.iron);
    P.box(0, h + 0.03, 0, 0.36, 0.05, 0.36, PAL.iron);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(sx * 0.13, h + 0.26, sz * 0.13, 0.025, 0.4, 0.025, PAL.iron);
    P.lathe(0, h + 0.46, 0, [[0.27, 0], [0.12, 0.14], [0.0, 0.2]], 4, PAL.iron); P.lathe(0, h + 0.62, 0, [[0.03, 0], [0.02, 0.08]], 4, PAL.brass);
    G.tag = 1; const lit = [1.0, 0.82, 0.5], off = [0.28, 0.33, 0.37];
    for (const [sx, sz, ry] of [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]]) {
      G.push(sx * 0.115, h + 0.26, sz * 0.115, ry);
      G.gquad([-0.1, -0.17, 0], [0.1, -0.17, 0], [0.1, 0.17, 0], [-0.1, 0.17, 0], off, off, mulc(off, 0.8), mulc(off, 0.8), lit, lit, [1, 0.95, 0.75], [1, 0.95, 0.75]);
      G.pop();
    }
  },
};
/** A tree in a raised round bed with a stone seat round it (the square's tree): granite kerb, earth, a forked trunk and a crown of leafy lobes. */
prop.treeBed = function (P, seed = 0) {
  const leaf = [lin('#4f7a34'), lin('#5d8a3a'), lin('#43692c'), lin('#6a9440')], bark = lin('#5a4a3c');
  P.lathe(0, 0, 0, [[1.55, 0], [1.55, 0.46], [1.2, 0.46], [1.2, 0.4]], 14, (x, y, z) => mulc(PAL.granite, 0.82 + 0.2 * hash(Math.floor(Math.atan2(x, z) * 3), seed, 5)));
  P.lathe(0, 0.38, 0, [[1.22, 0], [0.0, 0.04]], 12, lin('#4a3a2c'));
  P.lathe(0, 0.38, 0, [[0.26, 0], [0.2, 0.9], [0.17, 2.1], [0.12, 2.9], [0.0, 3.1]], 7, bark);
  P.beam([0.05, 2.0, 0], [0.75, 3.1, 0.3], 0.13, bark); P.beam([0, 2.3, 0], [-0.6, 3.3, -0.35], 0.12, bark);
  const lobes = [[0, 4.1, 0, 1.6], [0.95, 3.6, 0.45, 1.15], [-0.85, 3.75, -0.5, 1.2], [0.2, 3.5, -1.0, 1.05], [-0.3, 3.45, 1.0, 1.05], [0.3, 4.8, 0.2, 1.0]];
  for (const [i, [x, y, z, r]] of lobes.entries()) {
    const c0 = leaf[(i + seed) % leaf.length];
    if (P.leaves) { mass(P, x, y, z, r * 1.05, r * 0.86, 12, c0, { cells: ['bushy', 'twig'], sway: 0.04 }); continue; }
    P.lathe(x, y - r * 0.85, z, [[0.0, 0], [r * 0.62, r * 0.2], [r, r * 0.75], [r * 0.9, r * 1.2], [r * 0.5, r * 1.55], [0.0, r * 1.7]], 8, (px, py, pz) => mulc(c0, 0.78 + 0.3 * sstep(y - r, y + r, py) + 0.1 * hash(Math.floor(px * 2), Math.floor(pz * 2), seed)));
  }
};
/** What fills a barrow's crate, heaped toward the middle: lettuces (w 0), tomatoes (1), oranges (2), aubergines (3). */
function harvest(P, cx, y, cz, w, col, seed) {
  if (w === 0) { for (let k = 0; k < 6; k++) herb(P, cx + (k % 2 ? 0.08 : -0.08), y - 0.03, cz + ((k >> 1) - 1) * 0.145, 0.115, 0.13, mulc(lin('#7fae48'), 0.9 + 0.25 * hash(k, seed)), { cells: ['rosette'], n: 3 }); return; }
  if (w === 3) { for (let k = 0; k < 7; k++) { P.push(cx + (k === 6 ? 0 : k % 2 ? 0.08 : -0.08), y + (k === 6 ? 0.085 : 0.035), cz + (k === 6 ? 0 : ((k >> 1) - 1) * 0.135), k * 0.9, 1.35); fruit(P, 0, 0, 0, 0.052, mulc(col, 0.55 + 0.2 * hash(k, seed)), 1); P.pop(); } return; }
  for (let k = 0; k < 16; k++) { const top = k > 11, u = top ? (k % 2 - 0.5) * 0.1 : (k % 3 - 1) * 0.108, v = top ? ((k >> 1) % 2 - 0.5) * 0.12 : (Math.floor(k / 3) - 1.5) * 0.112; fruit(P, cx + u, y + (top ? 0.095 : 0.03), cz + v, 0.061, mulc(col, 0.85 + 0.3 * hash(k, seed))); }
}
/** A small market barrow with a striped awning, crates of greens and a few baskets (for the square). Faces +z. */
prop.barrow = function (P, seed = 0) {
  const can = [lin('#3f6f8a'), lin('#efe9da')], greens = [lin('#6a9a3a'), lin('#c9452f'), lin('#e0a33a'), lin('#7a4a8a')];
  P.box(0, 0.72, 0, 1.9, 0.08, 1.0, PAL.woodL); P.box(0, 0.42, -0.1, 1.8, 0.5, 0.8, PAL.wood, { skip: '-y' });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(sx * 0.85, 0.85, sz * 0.42, 0.07, 1.7, 0.07, PAL.woodD);
  for (let i = 0; i < 4; i++) { P.box(-0.68 + i * 0.45, 0.84, 0.12, 0.4, 0.16, 0.5, PAL.woodD); { const w = Math.abs(i + seed) % 4, cx = -0.68 + i * 0.45; P.box(cx, 0.9, 0.12, 0.34, 0.06, 0.44, P.leaves ? mulc(greens[w], 0.4) : greens[w]); if (P.leaves) harvest(P, cx, 0.93, 0.12, w, greens[w], seed + i * 5); } }
  for (let i = 0; i < 5; i++) { const u0 = -1.1 + i * 0.44, u1 = u0 + 0.44; P.quad([u0, 1.78, 0.75], [u1, 1.78, 0.75], [u1, 1.98, -0.55], [u0, 1.98, -0.55], can[i % 2]); P.quad([u0, 1.78, 0.75], [u1, 1.78, 0.75], [u1, 1.66, 0.75], [u0, 1.66, 0.75], can[i % 2]); }
  P.push(-1.35, 0, 0.5); prop.tub(P, seed); P.pop(); P.push(1.3, 0, 0.55); prop.crate(P, 0.7, seed + 1); P.pop();
};
prop.cart = function (P) {
  P.box(0, 0.62, 0, 1.0, 0.1, 1.7, PAL.wood); for (const sd of [-1, 1]) P.box(sd * 0.5, 0.82, 0, 0.06, 0.34, 1.7, PAL.woodD);
  P.box(0, 0.82, -0.85, 1.0, 0.34, 0.06, PAL.woodD);
  for (const sd of [-1, 1]) { P.push(sd * 0.62, 0.42, 0.1, 0, 0, Math.PI / 2); P.lathe(0, -0.04, 0, [[0.42, 0], [0.42, 0.08], [0.1, 0.08]], 10, PAL.woodD); P.lathe(0, -0.04, 0, [[0.1, 0], [0.1, 0.1]], 6, PAL.iron); P.pop(); }
  P.beam([-0.35, 0.62, 0.85], [-0.4, 0.5, 2.3], 0.07, PAL.woodD); P.beam([0.35, 0.62, 0.85], [0.4, 0.5, 2.3], 0.07, PAL.woodD);
  for (let i = 0; i < 2; i++) { P.push(0, 0.67 + i * 0.22, -0.3 + 0.0, 0); prop.fishBox(P, i, i || -1); P.pop(); }
};
/** A soft bulb of light round a lantern: two crossed quads, bright in the middle and fading to nothing at the rim (a vertex-colour radial gradient). */
export function lampHalo(K, x, y, z, r = 0.9, strength = 0.9) {
  const Wl = K.Wl; Wl.tag = 1; const c0 = [0, 0, 0], cols = [1, 0.34, 0].map((k) => mulc(PAL.glow, strength * k)), rings = [0, r * 0.5, r], n = 10;
  // a round fan that fades to nothing at its rim (no visible edge), crossed in two planes
  for (const ry of [0, Math.PI / 2]) {
    Wl.at(x, y, z, ry);
    const P = (ri, k) => { const a = k / n * Math.PI * 2; return [Math.cos(a) * rings[ri], Math.sin(a) * rings[ri], 0]; };
    for (let k = 0; k < n; k++) {
      Wl.gquad(P(0, 0), P(1, k), P(1, k + 1), P(0, 0), c0, c0, c0, c0, cols[0], cols[1], cols[1], cols[0]);
      Wl.gquad(P(1, k), P(2, k), P(2, k + 1), P(1, k + 1), c0, c0, c0, c0, cols[1], cols[2], cols[2], cols[1]);
    }
  }
}
/** Glow spill of a lantern on the ground around (x, z): a fan of rings, brightest at the centre. */
export function lampSpill(K, x, z, r = 3.2, strength = 0.55, tag = 1, y = null) {
  const Wl = K.Wl, H = K.H; Wl.at(0, 0, 0, 0); Wl.tag = tag;
  const rings = [0, r * 0.4, r * 0.75, r], cols = [strength, strength * 0.62, strength * 0.2, 0].map((k) => mulc(PAL.glow, k)), c0 = [0, 0, 0], n = 12;
  const P = (ri, k) => { const a = k / n * Math.PI * 2, px = x + Math.cos(a) * rings[ri], pz = z + Math.sin(a) * rings[ri]; return [px, (y ?? H(px, pz)) + 0.1, pz]; };
  const ctr = [x, (y ?? H(x, z)) + 0.1, z];
  for (let k = 0; k < n; k++) {
    Wl.gquad(ctr, P(1, k), P(1, k + 1), ctr, c0, c0, c0, c0, cols[0], cols[1], cols[1], cols[0]);
    for (let ri = 1; ri < 3; ri++) Wl.gquad(P(ri, k), P(ri + 1, k), P(ri + 1, k + 1), P(ri, k + 1), c0, c0, c0, c0, cols[ri], cols[ri + 1], cols[ri + 1], cols[ri]);
  }
}

// ───────────────────────── lights as soft points ─────────────────────────
// Phase 14 (S-01, S-09): every lamp, and from afar every lit window, is one soft round point of light (lightsMaterial). It is
// round and fades to nothing at its rim, it never gets smaller on screen than LIGHTS.minPx (so a far window still reads), and
// below that size it dims as it shrinks, so a light far off is fainter than one close by. It is additive, and the air takes
// it like it takes the land (the same haze as the toon materials), a little less: a light carries further than a lit wall.
export const LIGHTS = {
  minPx: 1.35,                       // smallest radius on screen, in CSS pixels
  fall: 0.75,                        // below the smallest size: brightness follows (true size / drawn size) to this power
  dimFloor: 0.07,                    // ... but never less than this share
  air: 0.55,                         // the share of the haze that a light keeps: transmitted = (1 - haze) ^ air
  fade: [140, 520],                  // the window points of the near town come in over this range (m): close by, the glass is lit
  window: lin('#ffb862').map((c) => c * 1.7), lamp: lin('#ffc06a').map((c) => c * 1.9), lift: lin('#ff9a48').map((c) => c * 0.05),
};
/** The light of a street lamp standing at (x, y, z): a soft point in the lantern (near and far alike). */
export function lampLight(K, x, y, z) { lightPoint(K, x, y + 3.25, z, 0.75, LIGHTS.lamp, { kind: 1 }); }
/** One light point: world position, radius (m), lit colour; tag: how lit it gets (0..1); fade: 0 = always shown, f > 0 = comes in with distance over LIGHTS.fade times f; kind: 0 window, 1 lamp, 2 the dim lift over a lit house. */
export function lightPoint(K, x, y, z, r, col, o = {}) {
  const L = K.spr; L.pos.push(x, y, z); L.col.push(0, 0, 0); L.lit.push(col[0], col[1], col[2]); L.sway.push(o.tag ?? 1); L.size.push(r); L.fade.push(o.fade ?? 0); L.kind.push(o.kind ?? 1);
}
/** A light point at a local point of a Poly's frame (a window on a wall). */
export function lightPointAt(K, P, p, r, col, o) { const w = P.W(p); lightPoint(K, w[0], w[1], w[2], r, col, o); }
const LIGHTS_VERT = /* glsl */`
  attribute float aSize, aFade;
  uniform float uScale, uMinPx, uFall, uFloor, uAir, uRefl;
  uniform vec2 uFadeR;
  uniform float uTwHzNear, uTwHzFar;
  varying vec3 vC; varying vec2 vW;
  ${SKY_GLSL}
  ${HAZE_GLSL}
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec3 cr = wp.xyz - cameraPosition;
    float rk = 1.0;
    if (uRefl > 0.5) {
      // The reflection lies on the water toward the eye, where flat water would mirror the light (from low down that is far out: at
      // most 40 m), and the ripples draw it out: a long streak seen along the water, a short patch seen from above.
      float hd0 = max(length(cr.xz), 1.0), up = max(cameraPosition.y, 0.3), lh = max((aSize - 25.0) / 1.5, 0.5);
      wp.xz -= cr.xz / hd0 * min(min(40.0, 0.5 * hd0), hd0 * lh / (lh + up));
      rk = mix(1.0, 0.09, smoothstep(0.05, 0.42, up / length(vec2(hd0, up))));
    }
    vec4 mv = viewMatrix * wp;
    gl_Position = projectionMatrix * mv;
    float d = max(-mv.z, 0.5);
    float rw = aSize * uScale / d * (uRefl > 0.5 ? mix(0.5, 1.0, smoothstep(90.0, 320.0, d)) * rk : 1.0), r = max(rw, uMinPx);
    float k = aFade > 0.0 ? smoothstep(uFadeR.x * aFade, uFadeR.y * aFade, d) : 1.0;   // aFade: 0 always shown, else a scale on the fade range
    k *= max(pow(clamp(rw / (r * rk), 0.0, 1.0), uFall), uFloor);
    float hd = length(cr);
    float hk = clamp(twAirK(uTwHzNear, uTwHzFar, hd * twHazeScale(cameraPosition.y, max(wp.y, 0.0))) * uHazeP.z, 0.0, 1.0);
    k *= pow(1.0 - hk, uAir);
    vC = color * k;
    vW = vec2(r, max(0.3 * uScale / d, uMinPx * 0.75));   // the sprite's half height and the lamp's half width there, both in pixels
    gl_PointSize = 2.0 * r;
    if (max(vC.r, max(vC.g, vC.b)) < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // dark: off screen, nothing drawn
  }`;
const LIGHTS_FRAG = /* glsl */`
  uniform float uRefl, uT;
  varying vec3 vC; varying vec2 vW;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float a;
    if (uRefl > 0.5) {
      // A streak down the water from the light's foot. Measured in pixels, so it is as wide as the lamp at any distance and on any
      // screen: whole and narrow at the top, then broken by the ripples into thin dashes that widen, wander and come and go.
      float y = q.y; if (y < 0.0) discard;
      float n = clamp(vW.x / (vW.y * 1.1), 3.0, 44.0), ry = pow(y, 0.75) * n - uT * 0.5, row = floor(ry), rf = fract(ry) - 0.5;
      float h = fract(sin(mod(row, 289.0) * 12.99) * 43758.5), h2 = fract(h * 57.31), on = 0.5 + 0.5 * sin(uT * (0.9 + 1.4 * h) + h2 * 6.283);
      float open = smoothstep(0.02, 0.3, y), w = vW.y * (0.75 + 2.4 * y) * mix(1.0, 0.45 + 1.1 * on, open);
      float x = (q.x * vW.x - (h2 - 0.5) * vW.y * 2.6 * open) / w;
      a = exp(-x * x * 1.6) * mix(1.0, (1.0 - smoothstep(0.12, 0.5, abs(rf))) * (0.25 + 1.15 * on), open * smoothstep(5.0, 12.0, n)) * pow(1.0 - y, 1.5);
    } else {
      float r2 = dot(q, q); if (r2 >= 1.0) discard;
      a = exp(-r2 * 4.5) * (1.0 - r2);
    }
    gl_FragColor = vec4(vC * a, 1.0);
    #include <colorspace_fragment>
  }`;
const _lightMats = {};
/** The light points' material (shared; refl: the dim streaks on the water under far lights). */
export function lightsMaterial(refl = false) {
  const key = refl ? 'refl' : 'lit'; if (_lightMats[key]) return _lightMats[key];
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uScale: { value: 400 }, uMinPx: { value: LIGHTS.minPx }, uFall: { value: LIGHTS.fall }, uFloor: { value: LIGHTS.dimFloor }, uAir: { value: LIGHTS.air },
      uFadeR: { value: new THREE.Vector2(...LIGHTS.fade) }, uRefl: { value: refl ? 1 : 0 }, uT: { value: 0 },
      uHzCol: HAZE.hz, uZenCol: HAZE.zen, uGlowCol: HAZE.glow, uGlowK: HAZE.glowK, uBandK: HAZE.bandK, uSkySun: { value: new THREE.Vector3(0, 1, 0) },
      uHazeP: HAZE.p, uTwHzNear: HAZE.near, uTwHzFar: HAZE.far, uIsleAir: HAZE.isle, uIsleTint: HAZE.isleTint,
    },
    vertexShader: LIGHTS_VERT, fragmentShader: LIGHTS_FRAG, vertexColors: true,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
  });
  m.name = 'tw-lights' + (refl ? '-refl' : '');
  return (_lightMats[key] = m);
}
const _lsz = new THREE.Vector2();
/** Before each draw of a light-points object: its screen scale (drawing-buffer pixels per metre at 1 m) and the smallest size. */
function lightsBeforeRender(renderer, scene, camera) {
  const U = this.material.uniforms; if (!camera.isPerspectiveCamera) return;
  renderer.getDrawingBufferSize(_lsz);
  U.uScale.value = _lsz.y / (2 * Math.tan(camera.fov * Math.PI / 360) / (camera.zoom || 1));
  U.uMinPx.value = LIGHTS.minPx * renderer.getPixelRatio();
  U.uT.value = performance.now() / 1000;
}
/**
 * A Points object for light points (K.spr, or any { pos, col, lit, sway, size, fade } arrays). keep(i) picks which points to take
 * (default: all). Returns { mesh, geo, attr, base, lit, tag, ownerIdx } in the layer shape town.js drives (applyLayer).
 */
export function lightsLayer(L, name, o = {}) {
  const idx = []; for (let i = 0; i < L.size.length; i++) if (!o.keep || o.keep(i)) idx.push(i);
  const n = idx.length, pos = new Float32Array(n * 3), lit = new Float32Array(n * 3), size = new Float32Array(n), fade = new Float32Array(n), tag = new Float32Array(n);
  idx.forEach((i, j) => {
    for (let c = 0; c < 3; c++) { pos[j * 3 + c] = L.pos[i * 3 + c]; lit[j * 3 + c] = L.lit[i * 3 + c] * (o.k ?? 1); }
    if (o.water) pos[j * 3 + 1] = 0.35;
    size[j] = L.size[i] * (o.sizeK ?? 1) + (o.sizeAdd ? o.sizeAdd(L.pos[i * 3 + 1]) : 0); fade[j] = o.fade != null ? o.fade(i) : L.fade[i]; tag[j] = L.sway[i];
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); geo.setAttribute('aFade', new THREE.BufferAttribute(fade, 1));
  geo.computeBoundingSphere();
  const mesh = new THREE.Points(geo, lightsMaterial(!!o.water)); mesh.name = name; mesh.renderOrder = 3; mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.onBeforeRender = lightsBeforeRender;
  return { mesh, geo, attr: geo.attributes.color, base: new Float32Array(n * 3), lit, tag, idx };
}
/**
 * Light points for the lit panes of a glass target ({ pos, lit, tag } flat arrays, six vertices per pane as gquad writes them): one
 * point a little in front of each pane that lights up (lit colour bright enough), panes closer than `merge` m taken as one (a
 * lantern's four panes). fade: the points' aFade (a scale on LIGHTS.fade; 0 = always). For a building seen from afar at night.
 */
export function glassLights(G, o = {}) {
  const out = { pos: [], col: [], lit: [], sway: [], size: [], fade: [], kind: [] }, merge = o.merge ?? 0.6, A = new V3(), B = new V3(), D = new V3(), N = new V3(), Cc = new V3();
  const n = Math.floor(G.pos.length / 18), at = [];
  for (let q = 0; q < n; q++) {
    const v = q * 6, l = G.lit, li = (k) => (l[(v + k) * 3] + l[(v + k) * 3 + 1] + l[(v + k) * 3 + 2]) / 3;
    if ((li(0) + li(2)) / 2 < 0.35) continue;
    A.fromArray(G.pos, v * 3); B.fromArray(G.pos, (v + 1) * 3); D.fromArray(G.pos, (v + 5) * 3); Cc.fromArray(G.pos, (v + 2) * 3);
    const size = Math.max(A.distanceTo(B), A.distanceTo(D));
    if (size < 0.12) continue;
    N.subVectors(B, A).cross(D.clone().sub(A)).normalize();
    const mx = (A.x + Cc.x) / 2, my = (A.y + Cc.y) / 2, mz = (A.z + Cc.z) / 2, cx = mx + N.x * 0.35, cy = my + N.y * 0.35, cz = mz + N.z * 0.35;
    if (at.some((p) => Math.hypot(p[0] - mx, p[1] - my, p[2] - mz) < merge)) continue;
    at.push([mx, my, mz]);
    const t = G.tag[v] ?? 1;
    out.pos.push(cx, cy, cz); out.col.push(0, 0, 0); for (let c = 0; c < 3; c++) out.lit.push(LIGHTS.window[c] * (o.k ?? 1));
    out.sway.push(t); out.size.push(Math.max(0.45, size * 0.6)); out.fade.push(o.fade ?? 0); out.kind.push(0);
  }
  return out;
}
/** Owner of each point of a layer made by lightsLayer, from K.owner.spr ranges (mapped through map(id) when given). */
export function lightsOwner(layer, ranges, map = (id) => id) {
  const all = new Int16Array(Math.max(1, layer.idx.length ? Math.max(...layer.idx) + 1 : 1)).fill(-1);
  for (const [v0, v1, id] of ranges) all.fill(map(id), v0, v1);
  return Int16Array.from(layer.idx, (i) => all[i]);
}

// ───────────────────────── boats ─────────────────────────
/**
 * A small open boat or crabber as one coloured mesh in its own local frame (bow +z, waterline y = 0). kind: 'punt' | 'crabber' | 'gig'.
 * Planked topsides in the hull colour over a boot stripe and dark antifouling, a planked interior, thwarts, oars, a painter coil;
 * the crabber has a wheelhouse, a pot stack, a mast with a derrick and a row of fenders.
 */
export function boatGeo(kind, hullCol, seed = 1, opt = {}) {
  const b = new S.Builder(seed + 70), P = new Poly(b); P.at(0, 0, 0, 0); P.jit = 0.03;
  drawBoat(P, kind, hullCol, seed, opt); return b.geometry(false);
}
/** The same boat written into any Poly in its current frame (a boat hauled up on the shingle is merged into the town mesh). */
export function drawBoat(P, kind, hullCol, seed = 1, opt = {}) {   // opt.bare: the hull alone, without oars and gear (a boat turned over). opt.whole: transom and stem planked to the gunwale, and a crabber's pots inside her sides
  const o = { punt: { len: 3.5, beam: 1.35, draft: 0.2, free: 0.5 }, gig: { len: 5.2, beam: 1.3, draft: 0.18, free: 0.42 }, crabber: { len: 6.2, beam: 2.3, draft: 0.5, free: 0.95 } }[kind];
  const N = 8, rings = [], inner = [], hullC = hullCol, anti = kind === 'crabber' ? lin('#7a2c24') : lin('#3d4a3a'), white = lin('#eee9dc');
  // the plan: full aft with a tucked-in transom, a sharp stem that leans out over the water; the bottom rises to it
  const bw = (t) => (o.beam / 2) * (t < 0.45 ? 0.74 + 0.26 * Math.sin(Math.PI / 2 * t / 0.45) : Math.pow(Math.max(0, Math.cos(Math.PI / 2 * (t - 0.45) / 0.55)), 0.72)) + 0.015;
  const sh = (t) => o.free * (1 + 0.45 * t * t * t + 0.12 * (1 - t) * (1 - t));
  for (let i = 0; i < N; i++) {
    const t = 1 - (1 - i / (N - 1)) ** 1.25, z = -o.len / 2 + o.len * t, bm = bw(t), ys = sh(t), dk = o.draft * (1 - 0.7 * Math.max(0, t - 0.55) / 0.45) + 0.02, fl = 0.86 - 0.2 * Math.max(0, t - 0.5), lean = 0.09 * o.len * Math.max(0, t - 0.6) ** 2 / 0.16, zz = (y) => z - lean * (1 - (y + dk) / (ys + dk));
    // from the keel up: the bottom paint to the boot top, a white line, the topsides, a rubbing strake's band at the head
    const half = [[0, -dk], [bm * 0.72 * fl, -dk * 0.55], [bm * fl * 0.93, 0.02], [bm * fl * 0.96, 0.02 + 0.06 * (0.5 + o.free)], [bm, ys]].map(([x, y]) => [x, y, zz(y)]);
    rings.push(half);
    const ib = Math.max(0.004, bm - 0.05), iy = ys - 0.03, fy = Math.min(ys * 0.42, kind === 'crabber' ? 0.3 : 0.1);   // the bottom boards lie above the water, so no sea shows inside her
    inner.push([[0, fy, zz(fy)], [ib * 0.7, fy + 0.01, zz(fy)], [ib, iy, zz(iy)]]);
  }
  const tone = (i, k) => 0.93 + 0.1 * hash(i, k, seed), bands = [anti, anti, white, hullC], wood = (x, y, z) => mulc(PAL.woodL, 0.8 + 0.3 * hash(Math.floor(z / 0.16), Math.floor(x * 2), seed));
  const mx = (p, sd) => [sd * p[0], p[1], p[2]];
  for (const sd of [-1, 1]) for (let i = 0; i + 1 < N; i++) {
    const A = rings[i], B = rings[i + 1], Ai = inner[i], Bi = inner[i + 1], q = (a, c, d, e, col) => (sd > 0 ? P.quad(a, c, d, e, col) : P.quad(e, d, c, a, col));
    for (let k = 0; k < 4; k++) q(mx(A[k], sd), mx(B[k], sd), mx(B[k + 1], sd), mx(A[k + 1], sd), mulc(bands[k], tone(0, k)));
    q(mx(Ai[1], sd), mx(Bi[1], sd), mx(Bi[0], sd), mx(Ai[0], sd), mulc(PAL.woodL, i % 2 ? 0.95 : 0.86)); q(mx(Ai[2], sd), mx(Bi[2], sd), mx(Bi[1], sd), mx(Ai[1], sd), mulc(PAL.woodL, i % 2 ? 1.02 : 0.94));
    q(mx(A[4], sd), mx(B[4], sd), mx(Bi[2], sd), mx(Ai[2], sd), mulc(PAL.woodD, 1.1));
  }
  // the transom outside and in, and the stem post
  { const r = rings[0], n = inner[0]; for (let k = 0; k < 4; k++) P.quad(mx(r[k], -1), mx(r[k], 1), mx(r[k + 1], 1), mx(r[k + 1], -1), mulc(bands[k], 0.93)); P.quad([n[1][0], n[1][1], n[1][2] + 0.04], [-n[1][0], n[1][1], n[1][2] + 0.04], [-n[2][0], n[2][1], n[2][2] + 0.04], [n[2][0], n[2][1], n[2][2] + 0.04], mulc(PAL.woodL, 0.9)); P.beam(mx(r[4], -1), mx(r[4], 1), 0.06, PAL.woodD, 0.06);
    const e = rings[N - 1]; P.beam(e[1], [0, e[4][1] + 0.08, e[4][2] + 0.02], 0.06, PAL.woodD, 0.07); }
  // rubbing strake along the gunwale, thwarts, oars, rowlocks
  for (const sd of [-1, 1]) for (let i = 0; i + 1 < N; i++) { const a = rings[i][4], c = rings[i + 1][4]; P.beam([sd * a[0], a[1] + 0.005, a[2]], [sd * c[0], c[1] + 0.005, c[2]], 0.07, PAL.woodD, 0.05); }
  const thw = kind === 'crabber' ? [0.18] : [0.3, 0.54, 0.76];
  for (const t of thw) P.box(0, sh(t) * 0.58, -o.len / 2 + o.len * t, Math.min(bw(t), bw(t + 0.04) * 0.9) * 1.64, 0.05, 0.28, wood);
  if (opt.bare) return;
  if (kind !== 'crabber') {
    for (const sd of [-1, 1]) { const z0 = -o.len / 2 + o.len * 0.42; P.beam([sd * 0.12, sh(0.4) * 0.65, z0 - 0.5], [sd * (bw(0.5) + 0.7), sh(0.5) + 0.06, z0 + 0.4], 0.05, PAL.woodL); P.box(sd * (bw(0.5) + 0.75), sh(0.5) + 0.06, z0 + 0.45, 0.14, 0.03, 0.4, PAL.woodL); P.box(sd * bw(0.45), sh(0.45) + 0.1, z0, 0.05, 0.1, 0.05, PAL.iron); }
    P.push(0, opt.whole ? 0 : sh(0.9) * 0.55, o.len * (opt.whole ? 0.15 : 0.38)); prop.coil(P, seed); P.pop();
    P.box(0, sh(0.05) * 0.5, -o.len / 2 + 0.3, bw(0.1) * (opt.whole ? 1.4 : 1.7), 0.04, 0.5, wood);   // stern sheets
    if (kind === 'gig') { P.beam([0, 0.3, o.len * 0.2], [0, 2.9, o.len * 0.18], 0.07, PAL.woodL); P.quad([0.0, 0.9, o.len * 0.2], [0, 2.6, o.len * 0.185], [0, 0.9, -0.6], [0, 0.9, -0.6], lin('#ece4cf')); }
  } else {
    // wheelhouse, with dark windows; a flat roof; pot stack aft; mast and derrick forward; fenders
    const wz = o.len * 0.02, wh = 1.45, ww = 1.35, wd = 1.5, wy = sh(0.5);
    P.box(0, wy + wh / 2, wz, ww, wh, wd, (x, y, z) => mulc(white, 0.85 + 0.15 * hash(Math.floor(y * 5), seed)), {});
    P.box(0, wy + wh + 0.04, wz, ww + 0.2, 0.08, wd + 0.2, PAL.woodD);
    for (const [wx, wzz, sx, sz] of [[0, wd / 2 + 0.01, 1.05, 0.5], [ww / 2 + 0.01, 0.1, 0.02, 0.8], [-ww / 2 - 0.01, 0.1, 0.02, 0.8]]) P.box(wx, wy + wh * 0.62, wz + wzz, sx, 0.45, wx ? sz : 0.02, lin('#2a3a44'), {});
    P.box(0.18, wy + wh * 0.46, wz - wd / 2 - 0.01, 0.62, wh * 0.86, 0.03, PAL.woodL);   // her door, aft
    for (let i = 0; i < 3; i++) { const [px, py, pz] = opt.whole ? [(i - 1) * 0.36, sh(0.1) * 0.62 + (i === 1 ? 0.3 : 0), i === 1 ? 0.85 : 1.25] : [-0.55 + i * 0.55, sh(0.1) * 0.45 + (i === 1 ? 0.35 : 0), 0.9]; P.push(px, py, -o.len / 2 + pz); prop.pot(P, i + seed); P.pop(); }
    P.push(0, sh(0.15) * (opt.whole ? 0.62 : 0.45) + 0.4, -o.len / 2 + 1.5); P.push(0, 0, 0); prop.pot(P, seed + 5); P.pop(); P.pop();
    P.beam([0, wy, o.len * 0.3], [0, wy + 3.4, o.len * 0.3], 0.1, PAL.woodL, 0.1);
    P.beam([0, wy + 2.9, o.len * 0.3], [0.9, wy + 1.4, o.len * 0.52], 0.05, PAL.woodD); P.beam([0.9, wy + 1.4, o.len * 0.52], [0.0, wy + 0.5, o.len * 0.3], 0.02, PAL.rope, 0.02);
    for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) P.lathe(sd * (bw(0.3 + i * 0.14) * 0.96 + 0.1), sh(0.3 + i * 0.12) * 0.55, -o.len / 2 + o.len * (0.3 + i * 0.14), [[0.06, 0], [0.12, 0.12], [0.12, 0.25], [0.0, 0.3]], 6, lin('#e8553d'));
    P.lathe(0, wy + wh + 0.08, wz, [[0.02, 0], [0.02, 0.9]], 4, PAL.iron); P.lathe(0, wy + wh + 0.78, wz, [[0.08, 0], [0.08, 0.1], [0, 0.14]], 5, lin('#f2c14e'));
  }
}

// ───────────────────────── the fish stall, washing lines ─────────────────────────
const ICE = lin('#dcecf2'), LEMON = lin('#f2cf4a');
/** Crushed ice filling a box's top: a three by three sheet of little hills. */
function icebed(P, seed) { const y = (i, k) => 0.075 + 0.03 * hash(i, k, seed + 40), p = (i, k) => [-0.19 + i * 0.19, y(i, k), -0.27 + k * 0.27]; for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) P.quad(p(i, k + 1), p(i + 1, k + 1), p(i + 1, k), p(i, k), mulc(ICE, 0.84 + 0.18 * hash(i, k, seed + 41))); }
/** A fish lying on its side, head toward -x of its own turn ry: a dark back, a pale belly, a forked tail and an eye. Ten triangles. */
function fishOn(P, x, y, z, ry, len, deep, back, belly) {
  P.push(x, y, z, ry); const L = len, D = deep, h = D * 0.34, nose = [-L * 0.5, h * 0.4, 0], top = [-L * 0.12, h * 0.25, -D * 0.5], bot = [-L * 0.14, h * 0.2, D * 0.5], mid = [-L * 0.16, h, 0], end = [L * 0.33, h * 0.5, 0], fin = [L * 0.14, h * 0.15, -D * 0.62], lite = mulc(back, 1.45);
  P.tri(nose, mid, top, lite); P.tri(mid, end, top, back); P.tri(nose, bot, mid, belly); P.tri(mid, bot, end, mulc(belly, 0.9)); P.tri(top, end, fin, mulc(back, 0.8));
  P.tri(end, [L * 0.36, h * 0.2, D * 0.02], [L * 0.52, h * 0.7, -D * 0.5], mulc(back, 1.1)); P.tri(end, [L * 0.5, h * 0.5, D * 0.46], [L * 0.37, h * 0.4, -D * 0.02], lite);
  P.quad([-L * 0.37, h * 0.95, -D * 0.04], [-L * 0.33, h * 1.05, D * 0.06], [-L * 0.29, h * 1.08, -D * 0.04], [-L * 0.33, h * 1.0, -D * 0.14], PAL.soot); P.tri([-L * 0.2, h * 1.02, D * 0.3], [-L * 0.13, h * 1.06, D * 0.02], [-L * 0.2, h * 1.06, -D * 0.22], mulc(back, 0.6));
  P.pop();
}
function crabOn(P, x, y, z, ry, r, col) {
  P.push(x, y, z, ry); P.lathe(0, 0, 0, [[r, 0], [r * 0.86, r * 0.34], [0, r * 0.5]], 6, (px, py) => mulc(col, 0.8 + 3 * (py - P.m.elements[13])), { sz: 0.72 });
  for (const e of [-1, 1]) { for (let k = 0; k < 3; k++) { const a = (k - 1) * 0.5; P.tri([e * r * 0.8, r * 0.16, (k - 1) * r * 0.34 + r * 0.08], [e * r * 0.8, r * 0.2, (k - 1) * r * 0.34 - r * 0.08], [e * r * (1.65 - Math.abs(a) * 0.3), 0.01, a * r * 1.7], mulc(col, 0.8)); P.tri([e * r * 0.8, r * 0.2, (k - 1) * r * 0.34 - r * 0.08], [e * r * 0.8, r * 0.16, (k - 1) * r * 0.34 + r * 0.08], [e * r * (1.65 - Math.abs(a) * 0.3), 0.01, a * r * 1.7], mulc(col, 0.8)); }
    P.lathe(e * r * 0.82, r * 0.12, r * 0.95, [[r * 0.3, 0], [r * 0.24, r * 0.24], [0, r * 0.3]], 4, mulc(col, 1.15), { sz: 1.5 }); }
  P.pop();
}
/** What box i of the stall holds: mackerel in a row, crabs, two red snappers with lemons, a heap of mussels, flatfish. */
function catchOf(P, i, seed) {
  const y = 0.105, H = (k, j) => hash(k, j, seed);
  if (i === 0) for (let k = 0; k < 6; k++) fishOn(P, (H(k, 1) - 0.5) * 0.04, y + 0.004 * k, -0.22 + k * 0.088, (H(k, 2) - 0.5) * 0.22, 0.35, 0.085, lin(k % 2 ? '#2f6f86' : '#3a7f7a'), lin('#dfe6e4'));
  else if (i === 1) for (const [x, z] of [[-0.09, -0.17], [0.09, -0.03], [-0.07, 0.14]]) crabOn(P, x, y - 0.01, z, (H(x * 9, z * 9) - 0.5) * 1.2, 0.082, lin('#d9622e'));
  else if (i === 2) { for (let k = 0; k < 3; k++) fishOn(P, 0, y, -0.19 + k * 0.17, 0.12 - k * 0.1, 0.37, 0.15, lin('#cf4a3c'), lin('#f0b8a4')); for (const [x, z] of [[0.13, -0.09], [-0.14, 0.09], [0.14, 0.23]]) P.lathe(x, y - 0.01, z, [[0.034, 0], [0.034, 0.018], [0.0, 0.02]], 6, LEMON); }
  else if (i === 3) for (let k = 0; k < 17; k++) { const a = k * 2.4, d = 0.055 * Math.sqrt(k), c = lin(k % 4 ? '#2c3550' : '#46527a'); P.push(Math.cos(a) * d * 0.75, y + 0.05 - d * 0.18, Math.sin(a) * d, a * 1.7, 0.3); P.lathe(0, 0, 0, [[0.036, 0], [0, 0.03]], 4, c, { sz: 1.7 }); P.pop(); }
  else for (let k = 0; k < 4; k++) fishOn(P, k % 2 ? 0.05 : -0.05, y + 0.012 * k, -0.18 + k * 0.12, k % 2 ? Math.PI - 0.25 : 0.2, 0.29, 0.2, lin(k % 2 ? '#8a6a44' : '#9c7a4e'), lin('#c9a878'));
}
/** A market stall on the quay: counter with fish boxes on ice, four posts, a striped awning, a scale. Faces +z in the current frame. */
export function stall(P, G, seed = 0) {
  const red = lin('#b8402f'), cream = lin('#efe9da');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(sx * 1.15, 1.2, sz * 0.62, 0.09, 2.4, 0.09, PAL.woodD);
  P.box(0, 0.88, 0.5, 2.4, 0.08, 0.7, PAL.woodL); P.box(0, 0.44, 0.5, 2.3, 0.8, 0.62, PAL.wood); P.box(0, 0.44, 0.82, 2.2, 0.7, 0.03, mulc(PAL.wood, 0.7));
  P.box(0, 0.5, -0.5, 2.3, 0.1, 0.5, PAL.woodD); P.box(0, 0.95, -0.6, 2.3, 0.04, 0.4, PAL.woodL);
  for (let i = 0; i < 5; i++) {   // five shallow boxes tipped toward the buyer, each full of ice, the catch laid out on it
    P.push(-0.95 + i * 0.47, 0.97, 0.5, 0, 0.2); const c = FISHBOX[(i + seed) % 4]; P.box(0, 0.02, 0, 0.44, 0.14, 0.6, c, { skip: '-y+y' });
    for (const e of [-1, 1]) { P.box(e * 0.205, 0.09, 0, 0.03, 0.03, 0.6, mulc(c, 1.12), { skip: '-y' }); P.box(0, 0.09, e * 0.285, 0.39, 0.03, 0.03, mulc(c, 1.12), { skip: '-y-x+x' }); }
    icebed(P, seed + i); catchOf(P, i, seed + i * 7); P.pop();
  }
  for (let i = 0; i < 6; i++) {   // awning stripes pitched toward the front
    const u0 = -1.35 + i * 0.45, u1 = u0 + 0.45, c = i % 2 ? cream : red;
    P.quad([u0, 2.05, 1.1], [u1, 2.05, 1.1], [u1, 2.45, -0.35], [u0, 2.45, -0.35], c); P.quad([u0, 2.45, -0.35], [u1, 2.45, -0.35], [u1, 2.25, -0.75], [u0, 2.25, -0.75], c);
    P.quad([u0, 2.05, 1.1], [u1, 2.05, 1.1], [u1, 1.93, 1.1], [u0, 1.93, 1.1], c);
  }
  P.beam([0.7, 0.98, 0.4], [0.7, 1.35, 0.4], 0.04, PAL.iron); P.box(0.7, 1.4, 0.4, 0.3, 0.03, 0.2, PAL.iron);
  P.push(-1.55, 0, 0.7); prop.barrel(P, seed + 1, 0.8); P.pop(); P.push(1.5, 0, 0.9); prop.crate(P, 0.8, seed); P.pop();
}
/** Two poles with a line between them and clothes pegged on it (a sagging line, five garments). */
export function washing(K, x0, z0, x1, z1, seed = 0, yb = null) {
  const { P, H } = K; P.at(0, 0, 0, 0);
  const y0 = yb ?? H(x0, z0), y1 = yb ?? H(x1, z1), top = 2.4;
  for (const [x, z, y] of [[x0, z0, y0], [x1, z1, y1]]) P.lathe(x, y - 0.3, z, [[0.07, 0], [0.05, top + 0.3], [0.0, top + 0.4]], 5, PAL.woodD);
  const n = 8, len = Math.hypot(x1 - x0, z1 - z0), pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + top - 0.35 * Math.sin(t * Math.PI), z0 + (z1 - z0) * t]); }
  for (let i = 0; i < n; i++) P.beam(pts[i], pts[i + 1], 0.015, PAL.rope, 0.015);
  const cl = ['#e9e4d6', '#c25a4a', '#4d7ea8', '#e0c36a', '#8fb59a'].map(lin);
  for (let i = 0; i < 5; i++) { const t = (i + 0.7) / 5.6, p = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + top - 0.35 * Math.sin(t * Math.PI), z0 + (z1 - z0) * t], dx = (x1 - x0) / len, dz = (z1 - z0) / len, w = 0.32 + 0.15 * hash(i, seed), h = 0.5 + 0.35 * hash(i, 2, seed);
    P.quad([p[0] - dx * w, p[1], p[2] - dz * w], [p[0] + dx * w, p[1], p[2] + dz * w], [p[0] + dx * w * 0.8, p[1] - h, p[2] + dz * w * 0.8], [p[0] - dx * w * 0.8, p[1] - h, p[2] - dz * w * 0.8], cl[(i + seed) % 5]); }
}

// ───────────────────────── the far version ─────────────────────────
/**
 * A cheap merged silhouette of the town for when the near town is not drawn: each house a box and a pitched roof with the same
 * footprint, height, roof and wall colours and chimney as the near one (so nothing jumps when the near town takes over), the quay as a slab,
 * and at night enlarged lit windows and lamp points (glow target). The same owner/tag scheme as the near glass, so the same lighting code drives both.
 */
export function buildFar(K, L, specs, hash0 = 3) { const it = buildFarSteps(K, L, specs); let r; while (!(r = it.next()).done); return r.value; }
// The same far town in steps (perf review 2, P2-03): yields after a house once over() says the step's time is up; the same work in
// the same order, so the same bytes (tests/perf/builders-node.mjs). buildFar runs it to the end.
export function* buildFarSteps(K, L, specs, over = () => false) {
  const { P, Wl } = K, H = K.H, houses = []; if (L.hours) K.wins = [];   // L.hours: a town whose windows keep their own hours (winRange, town-light.js)
  P.jit = 0.03;
  for (const sp of specs) {
    const f = sp.f, s = sp.s, w = f.w, d = f.d, nSt = s.storeys ?? 1, wallH = nSt === 2 ? 5.0 : 2.75, seed = s.seed ?? 1;
    const wallFn = s.boards ? (() => mulc(s.wall, 0.8)) : wallPaint(s.wall, f.y, seed, { grime: 0.5 }), roofFn = roofPaint(s.roof, seed, { moss: s.moss ?? 0.5 }), gableFn = s.upper ? s.upper.col : wallFn;
    P.at(f.x, f.y, f.z, f.ry); Wl.at(f.x, f.y, f.z, f.ry);
    P.box(0, -0.8 + (wallH + 0.8) / 2, 0, w, wallH + 0.8, d, wallFn, { skip: '-y' });
    if (s.upper) P.box(0, (s.upper.y + wallH) / 2, 0, w + 0.1, wallH - s.upper.y, d + 0.1, s.upper.col, { skip: '-y+y' });   // an upper wall hung with slates or boards (town-dress.js)
    let rf;
    if (s.ridge === 'z') { P.push(0, 0, 0, Math.PI / 2); rf = roof(P, d, w, wallH, { col: roofFn, wallCol: gableFn, hip: s.hip, rh: s.rh, coarse: true, vent: false }); P.pop(); }
    else rf = roof(P, w, d, wallH, { col: roofFn, wallCol: gableFn, hip: s.hip, rh: s.rh, coarse: true, vent: false });
    for (const sgn of (s.chimneys ?? (s.chimney === false ? [] : [-1]))) { const cx = s.ridge === 'z' ? 0 : sgn * (w / 2 - (s.hip ? Math.max(0.9, w / 2 - rf.Lr) : 0.55)), cz = s.ridge === 'z' ? sgn * (d / 2 - (s.hip ? 1 : 0.55)) : 0; P.box(cx, rf.y1 + 0.1, cz, 0.85, 2.2, 0.7, mulc(s.brick ?? PAL.brick, 0.9)); }
    // lit windows on the front wall and the lit doorway: soft points of light (lightsMaterial), one per window; a few stay dark.
    // Over each house a very dim, wide glow: lamplight on the walls and the air round them, so from afar the lights sit on a town.
    K.key = sp.key; const hi = houses.length; houses.push({ key: sp.key, k: 0, lit: false });
    const mark = K.spr.pos.length / 3, rows = nSt === 2 ? [1.5, 3.9] : [1.5], n = Math.max(2, Math.round((w - 1.4) / 2.1)), fz = d / 2 + 0.35;
    for (const [ri, y] of rows.entries()) for (let i = 0; i < n; i++) {
      const u = -w / 2 + 0.9 + (w - 1.8) * i / (n - 1), t = hash(i + ri * 7, seed, 7) < 0.3 ? 0.15 : 1;
      if (ri === 0 && Math.abs(u - (s.doorX ?? 0)) < (K.wins ? 1.25 : 1.2)) continue;
      if (K.wins && (s.blind || s.market || (ri === 0 && (s.big || (s.bayAt != null && Math.abs(u - s.bayAt) < 1.6))) || (ri === 1 && s.loft))) continue;   // only where the near house has a window (buildHouse)
      const m0 = markOf(K); lightPointAt(K, P, [u, y, fz], 1.0, s.tanks && ri === 0 ? TANK.map((c) => c * 0.8) : LIGHTS.window, { tag: K.wins ? 1 : t, kind: 0 }); winRange(K, m0, `f${ri}.${i}`, ri);
    }
    if (K.wins && s.bayAt != null) { const m0 = markOf(K); lightPointAt(K, P, [s.bayAt, 1.5, fz + 0.8], 1.2, LIGHTS.window, { kind: 0 }); winRange(K, m0, 'bay', 0); }
    const md = markOf(K); if (!(K.wins && s.market)) lightPointAt(K, P, [s.doorX ?? 0, 1.1, fz], 0.9, LIGHTS.window.map((c) => c * 0.8), { kind: 0 }); winRange(K, md, 'door', -1);
    lightPointAt(K, P, [0, wallH + 3.2, d / 2 + 2], Math.max(w, d) * 0.9 + 3, LIGHTS.lift, { kind: 2 });
    K.owner.spr.push([mark, K.spr.pos.length / 3, hi]);
    if (over()) yield 'far-house';
  }
  P.at(0, 0, 0, 0); Wl.at(0, 0, 0, 0); P.jit = 0.04;
  const Q = L.quay, y = Q.y;
  P.box((Q.x0 + Q.x1) / 2, (y - 1.2) / 2 - 0.2, (Q.z0 + Q.z1) / 2, Q.x1 - Q.x0, y + 1.0 - 0.0, Q.z1 - Q.z0, PAL.stoneL, { skip: '-y' });
  // the street lamps: the same soft point as the near town's lanterns (lampLight), lit with the dusk
  const mark = K.spr.pos.length / 3;
  for (const l of L.lamps) { const m0 = markOf(K); lampLight(K, l.x, l.y, l.z); if (l.ph != null) lampRange(K, m0, l.ph); }
  K.owner.spr.push([mark, K.spr.pos.length / 3, -1]);
  return houses;
}
