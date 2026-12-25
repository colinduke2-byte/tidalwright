// Tidewright: the shapes of coral, sponges and reef dwellers, one set for both coral kits (corals.js and the home reef's reef.js), so a
// colony looks the same on every reef. About 1 m tall at scale 1, base at y = 0. Every shape has a cheap far version (coarse(true)) with
// the same seed and silhouette. Forms are round (coral-look.js shades each part as one smooth body) and the fine detail, ridges, polyps,
// pores, a fan's lace, is drawn by the shader from the pattern each part is given.
import * as THREE from 'three';
import { ringOn } from './islands/common.js';
import { GB, PAT } from './coral-look.js';

const V3 = THREE.Vector3, TAU = Math.PI * 2;
const clamp01 = (x) => Math.min(1, Math.max(0, x)), C = (h) => new THREE.Color(h);
const _v = new V3(), _gc = new THREE.Color(), gray = (v) => _gc.setRGB(v, v, v);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _s = new V3();
function mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) { _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); return _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); }
// smooth value noise in space, for lumps (its own table, independent of the two kits')
const H = (() => { let a = 77123; const t = new Float32Array(512); for (let i = 0; i < 512; i++) { a = Math.imul(a ^ (a >>> 15), 2246822519) + 374761393 | 0; t[i] = ((a >>> 8) & 65535) / 32767.5 - 1; } return t; })();
function lump(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); const h = (a, b, c) => H[(a * 73 + b * 151 + c * 283) & 511], m = (a, b, t) => a + (b - a) * t;
  return m(m(m(h(i, j, k), h(i + 1, j, k), u), m(h(i, j + 1, k), h(i + 1, j + 1, k), u), v), m(m(h(i, j, k + 1), h(i + 1, j, k + 1), u), m(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v), w); }

let LQ = false;
const lq = (hi, lo) => (LQ ? lo : hi);
/** While on, every builder makes its cheap far version. */
export function coarse(on) { LQ = !!on; }

// ---------- primitives ----------
/** A tube through pts; its uv in GB.add: { uv: tubeUV } would need the part's own space, so tips are given by `tip` in add() below. */
export function tubeGeo(pts, radii, sides = 5, cap = true, flat = 1, dome = 0.7) {
  if (LQ) sides = Math.max(3, Math.min(sides, flat < 0.6 ? 4 : 3));
  const pos = [], idx = [], n = pts.length, T = new V3(), N1 = new V3(), B1 = new V3(), up = new V3(0, 1, 0), alt = new V3(1, 0, 0), N0 = new V3(), T0 = new V3();
  for (let i = 0; i < n; i++) {
    T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    N1.crossVectors(Math.abs(T.y) > 0.95 ? alt : up, T).normalize(); if (i) ringOn(N1, T, N0, T0); N0.copy(N1); T0.copy(T); B1.crossVectors(T, N1);
    for (let k = 0; k < sides; k++) { const a = (k / sides) * TAU, c = Math.cos(a) * radii[i], s = Math.sin(a) * radii[i] * flat; pos.push(pts[i].x + N1.x * c + B1.x * s, pts[i].y + N1.y * c + B1.y * s, pts[i].z + N1.z * c + B1.z * s); }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const a = i * sides + k, b = i * sides + (k + 1) % sides, c = a + sides, d = b + sides; idx.push(a, b, c, b, d, c); }
  if (cap) {
    const e = pts[n - 1], ap = pos.length / 3; T.subVectors(e, pts[n - 2]).normalize();
    pos.push(e.x + T.x * radii[n - 1] * dome, e.y + T.y * radii[n - 1] * dome, e.z + T.z * radii[n - 1] * dome);
    for (let k = 0; k < sides; k++) idx.push((n - 1) * sides + k, (n - 1) * sides + (k + 1) % sides, ap);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
const along = (a, b, t0 = 0, t1 = 1) => { const d = new V3().subVectors(b, a), l2 = d.lengthSq() || 1; return (v) => [t0 + (t1 - t0) * clamp01(((v.x - a.x) * d.x + (v.y - a.y) * d.y + (v.z - a.z) * d.z) / l2), 0]; };
/** A ribbon along c, `side` across, hw half widths, folded up the middle; uvs across (-1..1) and along (0..1) come with it. */
function ribbonGeo(c, side, hw, fold = 0.2) {
  const pos = [], uv = [], idx = [], n = c.length;
  for (let i = 0; i < n; i++) {
    const w = hw[i], s = side[i] || side[0], t = i / (n - 1);
    pos.push(c[i].x - s.x * w, c[i].y - s.y * w, c[i].z - s.z * w, c[i].x + (s.z || 0) * fold * w, c[i].y, c[i].z - (s.x || 0) * fold * w, c[i].x + s.x * w, c[i].y + s.y * w, c[i].z + s.z * w); uv.push(-1, t, 0, t, 1, t);
    if (i) { const a = (i - 1) * 3, b = i * 3; idx.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
export function blobGeo(detail, rough, seed, flatBottom, f = 1.7) {
  const g = new THREE.IcosahedronGeometry(1, LQ ? 0 : detail), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    v.multiplyScalar(1 + rough * lump(v.x * f + seed, v.y * f + seed * 0.7, v.z * f - seed) + rough * 0.4 * lump(v.x * f * 2.3 - seed, v.y * f * 2.3, v.z * f * 2.3 + seed));
    if (flatBottom !== undefined && v.y < flatBottom) v.y = flatBottom;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
/** polar disc / cap: rings x segs, radius rad(a), height hgt(t, a) with t = 0 at the centre */
export function discGeo(rings, segs, rad, hgt) {
  if (LQ) { rings = Math.max(1, rings - 1); segs = Math.max(6, segs >> 1); }
  const pos = [], P = (t, j) => { const a = (j % segs) / segs * TAU, r = rad(a) * t; return [Math.sin(a) * r, hgt(t, a), Math.cos(a) * r]; };
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const t0 = i / rings, t1 = (i + 1) / rings, a = P(t0, j), b = P(t1, j), c = P(t1, j + 1), d = P(t0, j + 1);
    if (i === 0) pos.push(...a, ...b, ...c); else pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
}
/** a curved sheet: grid u (0..1 along) x v (0..1 up), point(u, v) -> [x, y, z]; w, h: its size in metres for the ridges */
function sheetGeo(nu, nv, point, w = 1, h = 1) {
  if (LQ) { nu = Math.max(2, nu >> 1); nv = Math.max(1, nv >> 1); }
  const pos = [], uv = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u0 = i / nu, u1 = (i + 1) / nu, v0 = j / nv, v1 = (j + 1) / nv, a = point(u0, v0), b = point(u1, v0), c = point(u1, v1), d = point(u0, v1);
    pos.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(u0 * w, v0 * h, u1 * w, v0 * h, u1 * w, v1 * h, u0 * w, v0 * h, u1 * w, v1 * h, u0 * w, v1 * h);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
const lathe = (pts, segs) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segs);
export const ico0 = () => new THREE.IcosahedronGeometry(1, 0), octa = () => new THREE.OctahedronGeometry(1, 0);

// ---------- stony corals ----------
export function brain(seed, freq = 10, sx = 1, flat = 0.62) {   // a dome with a few broad swellings; the ridges are the shader's
  const b = new GB(seed), g = new THREE.IcosahedronGeometry(1, lq(3, 1)), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); v.multiplyScalar(1 + 0.075 * lump(v.x * 2.1 + seed, v.y * 2.1, v.z * 2.1 - seed)); v.y = Math.max(v.y * flat, -0.1); v.x *= sx; p.setXYZ(i, v.x, v.y, v.z); }
  b.add(g, null, (q) => gray(0.70 + 0.42 * clamp01(q.y / flat)), { pat: PAT.brain, glow: 0.35 });
  return b;
}
export function starBoulder(seed, lobes, tall = 0.7) {   // star / boulder coral: massive rounded lobes grown into each other
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < lobes; i++) {
    const a = r() * TAU, d = i ? 0.3 + r() * 0.35 : 0, s = i ? 0.38 + r() * 0.3 : 0.6;
    b.add(blobGeo(i ? lq(1, 0) : lq(2, 1), 0.12, seed + i * 3.1, -0.35), mat(Math.sin(a) * d, s * 0.2, Math.cos(a) * d, 0, r() * 6, 0, s, s * tall * (0.9 + r() * 0.4), s), (q) => gray(0.68 + 0.42 * clamp01(q.y * 1.3)), { pat: PAT.star, glow: 0.45 });
  }
  return b;
}
export function staghorn(seed, { trunks = 4, depth = 3, len = 0.42, rad = 0.075, spread = 0.9, up = 0.4, H: top = 1.4, more = 0.12 } = {}) {
  const b = new GB(seed), r = b.rng; if (LQ) { depth = Math.max(1, depth - 1); len *= 1.25; rad *= 1.25; }
  const grow = (p, dir, l, rd, d) => {
    const e = p.clone().addScaledVector(dir, l);
    b.add(tubeGeo([p, e], [rd, rd * (d ? 0.8 : 0.5)], d >= 2 ? 4 : 3, d === 0), null, (v) => gray(0.62 + 0.5 * clamp01(v.y / top)), { pat: PAT.branch, uv: along(p, e, d ? 0.1 : 0.2, d ? 0.45 : 1), glow: (v) => 0.25 + 0.6 * clamp01(v.y / top) });
    if (d === 0) return;
    for (let i = 0, n = 2 + (r() < more ? 1 : 0); i < n; i++) {
      const nd = new V3(dir.x + (r() - 0.5) * spread * 2, dir.y + (r() - 0.25) * 0.5 + up * 0.4, dir.z + (r() - 0.5) * spread * 2).normalize();
      if (nd.y < 0.15) { nd.y = 0.15; nd.normalize(); }
      grow(e.clone().addScaledVector(dir, -rd * 0.5), nd, l * (0.76 + r() * 0.22), rd * 0.8, d - 1);
    }
  };
  for (let i = 0; i < trunks; i++) {
    const a = i / trunks * TAU + r() * 0.8, o = 0.05 + r() * 0.22, lean = 0.25 + r() * spread * 0.6;
    grow(new V3(Math.sin(a) * o, -0.05, Math.cos(a) * o), new V3(Math.sin(a) * lean, 1, Math.cos(a) * lean).normalize(), len * (0.8 + r() * 0.4), rad, depth);
  }
  return b;
}
export function elkhorn(seed, arms = 5, fingers = arms * 2 + (arms < 6 ? 2 : 1)) {   // broad palms like antlers on a stout foot, their edges breaking into fingers
  const b = new GB(seed), r = b.rng, col = (v) => gray(0.6 + 0.46 * clamp01(v.y / 1.0));
  b.add(tubeGeo([new V3(0, -0.1, 0), new V3(0.02, 0.2, 0), new V3(0, 0.38, 0)], [0.27, 0.2, 0.2], 6, false), null, col, { pat: PAT.branch, glow: 0.3 });
  for (let i = 0; i < arms; i++) {
    const a = i / arms * TAU + (r() - 0.5) * 0.7, el = 0.25 + r() * 0.45, L = 0.8 + r() * 0.5, dx = Math.sin(a), dz = Math.cos(a);
    const p0 = new V3(dx * 0.06, 0.34, dz * 0.06), p1 = p0.clone().add(new V3(dx * L * 0.5, L * 0.5 * Math.tan(el) * 0.6, dz * L * 0.5)), p2 = p1.clone().add(new V3(dx * L * 0.46, L * 0.46 * Math.tan(el), dz * L * 0.46));
    b.add(tubeGeo([p0, p1, p2], [0.13, 0.19, 0.27], 6, false, 0.24), null, col, { pat: PAT.branch, uv: along(p0, p2, 0, 0.55), glow: 0.3 });
    for (let k = 0, nk = 2 + (i < fingers - arms * 2 ? 1 : 0); k < nk; k++) {
      const s = k - (nk - 1) / 2, a2 = a + s * (0.55 + r() * 0.25), l2 = 0.28 + r() * 0.26, q = p2.clone().add(new V3(dz * s * 0.17 - dx * 0.05, 0, -dx * s * 0.17 - dz * 0.05)), p3 = q.clone().add(new V3(Math.sin(a2) * l2, l2 * (0.3 + r() * 0.5), Math.cos(a2) * l2));
      b.add(tubeGeo([q, p3], [0.13, 0.055], 5, true, lq(0.42, 0.62)), null, col, { pat: PAT.branch, uv: along(q, p3, 0.5, 1), glow: 0.3 });
    }
  }
  return b;
}
function plateDisc(b, y, rr, ox, oz, seed, tilt, ry, thick, cup) {
  const g = new THREE.CylinderGeometry(rr, rr * 0.72, thick, lq(20, 8), 1), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x), k = 1 + 0.08 * Math.sin(a * 3 + seed) + 0.05 * Math.sin(a * 7 + seed * 2);
    v.x *= k; v.z *= k; const d = Math.hypot(v.x, v.z) / rr; v.y += cup * rr * d * d + (0.05 * Math.sin(a * 4 + seed) + 0.03 * Math.sin(a * 7 - seed)) * d; p.setXYZ(i, v.x, v.y, v.z);
  }
  b.add(g, mat(ox, y, oz, tilt, ry, 0), (q) => { const d = Math.hypot(q.x - ox, q.z - oz) / rr; return gray((0.64 + 0.42 * d * d) * (q.y > y + 0.02 ? 1 : 0.6)); }, { pat: PAT.plate, uv: (q) => [q.x, q.z], crease: 0.35, glow: (q) => (q.y > y ? 0.5 : 0.1) });
}
export function plateCoral(seed, whorl) { const it = plateSteps(seed, whorl); let r; do r = it.next(); while (!r.done); return r.value; }
/** The same in steps, one or two tiers in each. */
export function* plateSteps(seed, whorl) {   // thin tiers in a spiral (whorl) or a wide shingled shelf
  const b = new GB(seed), r = b.rng;
  if (whorl) for (let i = 0; i < 9; i++) { if (i && i % 2 === 0) yield; const a = i * 2.4 + r() * 0.3, d = 0.18 + i * 0.05; plateDisc(b, 0.12 + i * 0.07, 0.34 + r() * 0.16 + i * 0.03, Math.sin(a) * d, Math.cos(a) * d, seed + i, -(0.35 + r() * 0.3), a, 0.05, 0.25); }
  else for (let i = 0; i < 5; i++) { if (i) yield; const a = (i - 2) * 0.55 + (r() - 0.5) * 0.2, d = 0.3 + r() * 0.25; plateDisc(b, 0.18 + r() * 0.25, 0.6 + r() * 0.3, Math.sin(a) * d, Math.cos(a) * d, seed + i * 3, -(0.12 + r() * 0.15), a, 0.05, 0.08); }
  return b;
}
export function pillar(seed, n = 7) {   // round columns with blunt domed heads, of all heights, swelling a little on the way up
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = r() * 0.38, h = 0.6 + r() * 1.1, rad = 0.11 + r() * 0.07, lx = (r() - 0.5) * 0.15, lz = (r() - 0.5) * 0.15, x = Math.sin(a) * d, z = Math.cos(a) * d, A = new V3(x, -0.05, z), E = new V3(x + lx, h, z + lz);
    b.add(tubeGeo([A, new V3(x + lx * 0.6, h - rad * 0.75, z + lz * 0.6), E], [rad * 0.92, rad * 1.12, rad * 0.74], 6, true, 1, 0.36), null, (v) => gray(0.66 + 0.4 * clamp01(v.y / h)), { pat: PAT.branch, uv: along(A, E, 0, 0.82), glow: 1 });
  }
  return b;
}
export function finger(seed) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU, d = 0.05 + r() * 0.5, h = 0.4 + r() * 0.8, bx = Math.sin(a) * d, bz = Math.cos(a) * d, lean = (r() - 0.5) * 0.4, A = new V3(bx, -0.05, bz), E = new V3(bx + lean, h, bz + lean * 0.3);
    b.add(tubeGeo([A, new V3(bx + lean * 0.65, h - 0.1, bz + lean * 0.1), E], [0.1, 0.135, 0.092], 5, true, 1, 0.4), null, (v) => gray(0.7 + 0.4 * clamp01(v.y / h)), { pat: PAT.branch, uv: along(A, E, 0, 1), glow: 0.6 });
  }
  return b;
}
export function lettuce(seed, n = 7) {   // ruffled upright leaves
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = r() * 0.3, yaw = r() * TAU, w = 0.35 + r() * 0.25, h = 0.35 + r() * 0.35, ph = r() * 9, x0 = Math.sin(a) * d, z0 = Math.cos(a) * d, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const pt = (u, v) => { const s = (u - 0.5) * w * (0.75 + 0.35 * v), bend = 0.18 * Math.sin(u * 3 + ph) * v + 0.07 * Math.sin(u * 13 + ph) * v * v, yy = v * h * (1 - 0.45 * (2 * u - 1) ** 2); return [x0 + s * cy + bend * sy, yy - 0.03, z0 - s * sy + bend * cy]; };
    b.add(sheetGeo(7, 3, pt, w, h), null, (q) => gray(0.55 + 0.6 * clamp01(q.y / 0.6)), { double: true, pat: PAT.sheet, uvs: true, glow: (q) => 0.2 + 0.8 * clamp01(q.y / 0.6) });
  }
  return b;
}
export function fireCoral(seed) {   // upright blades with lobed, pale edges
  const b = new GB(seed), r = b.rng;
  for (let i = 0, nb = lq(6, 4); i < nb; i++) {
    const yaw = r() * TAU, ox = (r() - 0.5) * 0.5, oz = (r() - 0.5) * 0.5, h = 0.4 + r() * 0.5, w = 0.15 + r() * 0.15, c = [], sd = [], hw = [], P = lq([0.62, 1.08, 1.12, 0.5], [0.8, 0.8]);
    for (let j = 0; j < P.length; j++) { const s = j / (P.length - 1); c.push(new V3(ox + 0.05 * Math.sin(s * 3 + i), -0.05 + s * (h - 0.03 * (j % 2)), oz)); sd.push(new V3(Math.cos(yaw + s * 0.4), 0, -Math.sin(yaw + s * 0.4))); hw.push(w * P[j]); }
    b.add(ribbonGeo(c, sd, hw, 0.35), null, (v) => gray(0.7 + 0.6 * clamp01((v.y - 0.15) / 0.6)), { double: true, pat: PAT.branch, uvs: (u, v) => [0.2 + 0.8 * v * v, 0], tint: (v) => 1 - 0.55 * clamp01((v.y - 0.55) / 0.35), glow: 0.4 });
  }
  return b;
}
export function encrusting(seed, lobed) {
  const b = new GB(seed), k1 = 2 + (seed % 3), k2 = 5 + (seed % 4), rad = (a) => 0.5 * (1 + (lobed ? 0.26 : 0.12) * Math.sin(a * k1 + seed) + 0.1 * Math.sin(a * k2 + seed * 2));
  b.add(discGeo(3, 18, rad, (t, a) => (lobed ? 0.085 : 0.055) * (1 - t * t * t * t) + 0.018 * Math.sin(a * 5 + seed + t * 3) * t * (1 - t) * 4 - 0.01 * t), null, (q) => gray(0.84 + 0.22 * Math.hypot(q.x, q.z)), { pat: PAT.crust, glow: 0.3 });
  return b;
}
export function coralline(seed) {   // pink coralline algae: a thin crust with knobby rhodolith lumps
  const b = new GB(seed), r = b.rng;
  b.add(discGeo(2, 16, (a) => 0.55 + 0.15 * Math.sin(a * 4 + seed) + 0.06 * Math.sin(a * 11), (t, a) => 0.034 * (1 - t * t) + 0.006 * Math.sin(a * 5) * t), null, gray(0.95), { pat: PAT.crust });
  for (let i = 0, n = lq(7, 3); i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.4, s = 0.05 + r() * 0.06; b.add(blobGeo(0, 0.2, seed + i, -0.2), mat(Math.sin(a) * d, s * 0.4, Math.cos(a) * d, 0, r() * 6, 0, s, s * 0.8, s), gray(1.05), { pat: PAT.crust }); }
  return b;
}
export function cupCoral(seed) {   // orange sun corals: cups with a star of tentacles that open at night
  const b = new GB(seed), r = b.rng;
  for (let i = 0, n = lq(12, 6); i < n; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.3, x = Math.sin(a) * d, z = Math.cos(a) * d, h = 0.06 + r() * 0.12, s = 0.05 + r() * 0.03, tx = (r() - 0.5) * 0.5, tz = (r() - 0.5) * 0.5, m = mat(x, 0, z, tx, 0, tz).clone();
    b.add(new THREE.CylinderGeometry(s, s * 0.85, h, lq(6, 4), 1, true).translate(0, h / 2, 0), m, gray(0.72), { pat: PAT.soft, glow: 0.2 });
    b.add(discGeo(1, lq(10, 5), (aa) => s * (1.5 + 0.5 * Math.cos(aa * 5)), (t) => 0.02 * t).translate(0, h, 0), m, (q) => gray(1.1), { pat: PAT.soft, uv: (q) => [Math.hypot(q.x, q.z) / s / 2, 0], glow: 1, writhe: 0.15 });
  }
  return b;
}
// ---------- soft corals ----------
export function seaFan(seed, span, tallK, two) {   // a lace of veins on a short stem, cupped to the current; the holes are the shader's
  const b = new GB(seed), R = lq(5, 3), A = lq(12, 6);
  const one = (ry, sc) => {
    const pos = [], uv = [], put = (i, j) => { const a = (j / A - 0.5) * span, rr = i / R, x = Math.sin(a) * rr, y = Math.cos(a) * rr; pos.push(x * 1.1, 0.28 + y * tallK, 0.16 * x * x + 0.07 * Math.sin(rr * 5 + a * 2 + seed) * rr); uv.push(x, y); };
    for (let i = 1; i <= R; i++) for (let j = 0; j < A; j++) { if (i === 1) { put(0, j); put(1, j); put(1, j + 1); } else { put(i - 1, j); put(i, j); put(i, j + 1); put(i - 1, j); put(i, j + 1); put(i - 1, j + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    b.add(g, new THREE.Matrix4().makeRotationY(ry).multiply(new THREE.Matrix4().makeScale(sc, sc, sc)), gray(0.95), { double: true, pat: PAT.net, uvs: true, sway: (v) => 0.13 * Math.pow(Math.max(0, v.y - 0.25), 1.5), glow: 0.35 });
  };
  one(0, 1); if (two) one(0.7, 0.75);
  b.add(tubeGeo([new V3(0, -0.1, 0), new V3(0, 0.34, 0)], [0.07, 0.04], 4, false), null, gray(0.6), { pat: PAT.soft });
  return b;
}
export function seaWhips(seed, n, plumes) {   // sea rods, velvety and round; or a clump of feathery sea plumes
  const b = new GB(seed), r = b.rng, sway = (v) => 0.24 * Math.pow(clamp01(v.y / 2.2), 1.8), ns = lq(4, 2);
  const stem = (p0, dir, len, rad, bendK) => { const pts = [], rads = [], bend = (r() - 0.5) * bendK; for (let i = 0; i <= ns; i++) { const t = i / ns; pts.push(new V3(p0.x + dir.x * len * t + bend * t * t, p0.y + dir.y * len * t * (1 - 0.06 * t), p0.z + dir.z * len * t + bend * 0.5 * t * t)); rads.push(rad * (1 - 0.2 * t)); } return [pts, rads]; };
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + r() * 0.9, d = 0.03 + r() * 0.12;
    if (!plumes) {
      const [p, q] = stem(new V3(Math.sin(a) * d, -0.05, Math.cos(a) * d), new V3(Math.sin(a) * 0.17, 1, Math.cos(a) * 0.17).normalize(), 1.1 + r() * 1.1, 0.036, 0.75);
      b.add(tubeGeo(p, q, 3, true), null, (v) => gray(0.7 + 0.34 * clamp01(v.y / 2)), { pat: PAT.branch, uv: along(p[0], p[ns], 0, 0.85), sway, glow: 0.5 });
    } else {
      const len = 0.9 + r() * 0.95, [p] = stem(new V3(Math.sin(a) * 0.04, -0.03, Math.cos(a) * 0.04), new V3(Math.sin(a) * 0.32, 1, Math.cos(a) * 0.32).normalize(), len, 0.05, 0.6), yaw = a + 1.2 + r() * 0.8, w = 0.12 + r() * 0.05;
      b.add(ribbonGeo(p, [new V3(Math.cos(yaw), 0, -Math.sin(yaw))], p.map((_, k) => w * [0.5, 0.85, 1, 1, 0.55][LQ ? k * 2 : k]), 0.35), null, (v) => gray(0.74 + 0.36 * clamp01(v.y / 1.8)), { double: true, pat: PAT.plume, uvs: (u, v) => [u, v * len], sway, glow: 0.5 });
    }
  }
  return b;
}
export function blackCoral(seed) {   // a dark wiry trunk hung with pale feathers of living polyps
  const b = new GB(seed), r = b.rng, top = 1.6, sway = (v) => 0.07 * Math.pow(clamp01(v.y / top), 2), P = [new V3(0, -0.05, 0), new V3(0.05, 0.6, 0), new V3(-0.04, 1.2, 0.03), new V3(0, top, 0)];
  b.add(tubeGeo(P, [0.05, 0.04, 0.03, 0.015], 4, true), null, C('#3a2a22'), { tint: 0, sway, pat: PAT.soft });
  for (let i = 0, n = lq(26, 13); i < n; i++) {
    const t = 0.12 + i / n * 0.86, a = i * 2.39 + r() * 0.5, y = t * top, l = 0.16 + 0.36 * Math.sin(Math.min(1, t * 1.1) * Math.PI), dx = Math.sin(a), dz = Math.cos(a), rise = 0.45 + r() * 0.3;
    const c = lq([0, 0.55, 1], [0, 1]).map((s) => new V3(dx * l * s, y + l * rise * s * (1.35 - 0.35 * s), dz * l * s));
    b.add(ribbonGeo(c, [new V3(dz * 0.8, 0.6, -dx * 0.8)], lq([0.03, 0.085, 0.015], [0.05, 0.04]), 0.3), null, gray(0.85 + r() * 0.2), { double: true, pat: PAT.plume, uvs: (u, v) => [u, v * l], sway, glow: 1 });
  }
  return b;
}
export function anemone(seed) {   // a host anemone: column and three rings of writhing tentacles with bulb tips
  const b = new GB(seed), r = b.rng;
  b.add(new THREE.CylinderGeometry(0.22, 0.27, 0.3, lq(8, 5)).translate(0, 0.1, 0), null, gray(0.5), { tint: 0.6, pat: PAT.soft });
  for (const [n, rad, h] of LQ ? [[5, 0.07, 0.55], [8, 0.17, 0.48]] : [[8, 0.07, 0.55], [12, 0.15, 0.5], [16, 0.23, 0.4]]) for (let i = 0; i < n; i++) {
    const a = i / n * TAU + r(), dx = Math.sin(a), dz = Math.cos(a), hh = h * (0.8 + r() * 0.4), w = (v) => Math.pow(Math.max(0, v.y - 0.2) / 0.6, 1.3), A = new V3(dx * rad, 0.2, dz * rad), E = new V3(dx * (rad + 0.2), 0.2 + hh, dz * (rad + 0.2));
    b.add(tubeGeo([A, new V3(dx * (rad + 0.1), 0.2 + hh * 0.55, dz * (rad + 0.1)), E], [0.045, 0.034, 0.034], 3, true), null, (v) => gray(0.62 + (v.y - 0.2) * 1.1), { pat: PAT.soft, uv: along(A, E, 0, 1), sway: (v) => 0.1 * w(v), writhe: w, glow: 0.5 });
  }
  return b;
}
export function carpetAnemone(seed) {
  const b = new GB(seed), r = b.rng;
  b.add(discGeo(3, 22, (a) => 0.5 + 0.06 * Math.sin(a * 6 + seed), (t, a) => 0.1 + 0.05 * t * Math.sin(a * 11) - 0.04 * t * t), null, (q) => gray(0.72 + 0.4 * Math.hypot(q.x, q.z)), { double: true, pat: PAT.star, sway: (v) => 0.03 * Math.hypot(v.x, v.z), writhe: (v) => 0.4 * Math.hypot(v.x, v.z), glow: 0.6 });
  for (let i = 0, nb = lq(16, 5); i < nb; i++) { const a = r() * TAU, d = 0.1 + r() * 0.36; b.add(octa(), mat(Math.sin(a) * d, 0.12, Math.cos(a) * d, 0, 0, 0, 0.045, 0.06, 0.045), gray(1.08), { pat: PAT.soft, sway: 0.03, writhe: 0.4, glow: 1 }); }
  return b;
}
export function zoanthids(seed) {   // a carpet of little button polyps
  const b = new GB(seed), r = b.rng;
  b.add(discGeo(2, 14, (a) => 0.55 + 0.1 * Math.sin(a * 3 + seed) + 0.05 * Math.sin(a * 7), (t) => 0.025 * (1 - t * t)), null, gray(0.45), { tint: 0.5, pat: PAT.crust });
  for (let i = 0, n = lq(26, 0); i < n; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.48, x = Math.sin(a) * d, z = Math.cos(a) * d, h = 0.04 + r() * 0.05, s = 0.035 + r() * 0.02, tilt = (r() - 0.5) * 0.4;
    b.add(new THREE.CylinderGeometry(s, s * 0.8, h, 5, 1, true).translate(0, h / 2, 0), mat(x, 0, z, tilt, 0, tilt), gray(0.6), { tint: 0.6, pat: PAT.soft });
    b.add(discGeo(1, 6, () => s * 1.35, () => 0), mat(x + Math.sin(tilt) * h, h, z, tilt, r() * 6, tilt), (q) => gray(Math.hypot(q.x - x, q.z - z) < s * 0.5 ? 1.25 : 0.9), { pat: PAT.soft, glow: 1 });
  }
  if (LQ) for (let i = 0; i < 10; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.45; b.add(discGeo(1, 6, () => 0.07, () => 0), mat(Math.sin(a) * d, 0.035, Math.cos(a) * d), gray(1.1), { pat: PAT.soft, glow: 1 }); }
  return b;
}
export function seaPen(seed) {   // a feather on a stalk, standing on sand
  const b = new GB(seed), top = 0.7, sway = (v) => 0.09 * clamp01(v.y / top);
  b.add(tubeGeo([new V3(0, -0.05, 0), new V3(0, top, 0)], [0.028, 0.012], 4, true), null, gray(0.9), { tint: 0.5, sway, pat: PAT.soft });
  for (const yaw of lq([0.3, 1.9], [0.3])) { const n = lq(6, 3), c = [], hw = []; for (let i = 0; i <= n; i++) { const t = i / n; c.push(new V3(0, 0.17 + t * (top - 0.15), 0)); hw.push(0.015 + 0.13 * Math.pow(Math.sin((0.12 + 0.86 * t) * Math.PI), 0.7)); } b.add(ribbonGeo(c, [new V3(Math.cos(yaw), 0, -Math.sin(yaw))], hw, 0.5), null, gray(1), { double: true, sway, pat: PAT.plume, uvs: (u, v) => [u, v * 0.55], glow: 0.9 }); }
  return b;
}
// ---------- sponges ----------
const turn = (h) => (q) => [Math.atan2(q.z, q.x) / TAU + 0.5, q.y / h];
export function barrelSponge(seed, wide) {
  const b = new GB(seed), w = wide ? 1.35 : 1, h = wide ? 0.8 : 1.15, sg = lq(16, 7);
  b.add(lathe([[0.25, -0.05], [0.42, 0.22], [0.52, 0.58], [0.5, 0.86], [0.44, 1]].map(([x, y]) => [x * w, y * h]), sg), null, (v) => gray(0.6 + 0.46 * v.y / h), { pat: PAT.sponge, uv: turn(h) });
  b.add(lathe([[0.36, 0.985], [0.33, 0.6], [0.05, 0.42]].map(([x, y]) => [x * w, y * h]), sg), null, (v) => gray(0.16 + 0.5 * clamp01((v.y / h - 0.6) / 0.4)), { double: true, pat: PAT.sponge, uv: turn(h) });
  return b;
}
export function tubeSponge(seed, n) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = i ? 0.1 + r() * 0.2 : 0, h = 0.45 + r() * 0.8, rad = 0.08 + r() * 0.06, m = mat(Math.sin(a) * d, -0.05, Math.cos(a) * d, 0.1 + r() * 0.25, a, 0).clone(), g = new THREE.CylinderGeometry(rad, rad * 0.72, h, lq(8, 5), lq(2, 1), true).translate(0, h / 2, 0);
    if (!LQ) { const p = g.attributes.position; for (let k = 0; k < p.count; k++) if (Math.abs(p.getY(k) - h / 2) < 0.01) p.setXYZ(k, p.getX(k) * 1.16, h * 0.62, p.getZ(k) * 1.16); }
    b.add(g, m, (v) => gray(0.66 + 0.4 * clamp01(v.y / h)), { pat: PAT.sponge, uv: (q) => [Math.atan2(q.z, q.x) / TAU * 0.6 + 0.5, q.y] });
    b.add(new THREE.CylinderGeometry(rad * 0.8, rad * 0.6, h * 0.7, lq(8, 5), 1, true).translate(0, h * 0.65, 0), m, (v) => gray(v.y > h * 0.8 ? 0.55 : 0.14), { double: true });
  }
  return b;
}
export function ropeSponge(seed, n) {   // a few thin cords arching and trailing over the rock, knobbly and soft
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + r() * 0.8, len = 0.6 + r() * 0.5, up = 0.35 + r() * 0.5, pts = [], rads = [], ns = lq(5, 2), curl = (r() - 0.5) * 1.4;
    for (let k = 0; k <= ns; k++) { const t = k / ns, aa = a + curl * t; pts.push(new V3(Math.sin(aa) * len * t, up * Math.sin(Math.PI * Math.min(1, t * 1.25)) - 0.02, Math.cos(aa) * len * t)); rads.push(0.042 * (1 - 0.3 * t) * (1 + 0.2 * Math.sin(t * 17 + i))); }
    b.add(tubeGeo(pts, rads, 4, true), null, (v) => gray(0.76 + 0.32 * clamp01(v.y / 0.8)), { pat: PAT.sponge, uv: () => [0, 0], sway: (v) => 0.05 * clamp01(v.y / 0.8), glow: 0.3 });
  }
  return b;
}
export function vaseSponge(seed) {   // a flared vase / azure tube with a rippled lip
  const b = new GB(seed), g = lathe([[0.08, -0.05], [0.14, 0.2], [0.22, 0.5], [0.34, 0.8], [0.42, 0.95]], lq(14, 6)), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); const a = Math.atan2(_v.z, _v.x), k = 1 + 0.1 * Math.sin(a * 5 + seed) * clamp01(_v.y); p.setXYZ(i, _v.x * k, _v.y + 0.05 * Math.sin(a * 5 + seed) * clamp01(_v.y - 0.6), _v.z * k); }
  b.add(g, null, (v) => gray(0.62 + 0.5 * v.y), { double: true, pat: PAT.sponge, uv: turn(1), glow: 0.2 });
  return b;
}
// ---------- dead coral, rubble, rock ----------
export function rubble(seed) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0, nb = lq(9, 5); i < nb; i++) { const a = r() * TAU, d = r() * 0.7, yaw = r() * TAU, l = 0.16 + r() * 0.26, x = Math.sin(a) * d, z = Math.cos(a) * d, dx = Math.sin(yaw) * l / 2, dz = Math.cos(yaw) * l / 2;
    b.add(tubeGeo([new V3(x - dx, 0.02, z - dz), new V3(x + dx, 0.03 + r() * 0.05, z + dz)], [0.045 + r() * 0.03, 0.028], 3, true), null, gray(0.78 + r() * 0.24), { pat: PAT.branch }); }
  for (let i = 0; i < 2; i++) { const a = r() * TAU, d = r() * 0.6; b.add(ico0(), mat(Math.sin(a) * d, 0.02, Math.cos(a) * d, r(), r() * 6, 0, 0.06 + r() * 0.06, 0.045, 0.07), gray(0.78), { pat: PAT.star }); }
  return b;
}
export function deadStag(seed) {   // a dead staghorn thicket: broken stubs furred with algae
  const b = staghorn(seed, { trunks: 5, depth: 1, len: 0.38, spread: 1.0, up: 0.2, H: 0.8 }), r = b.rng;
  for (let i = 0; i < 4; i++) { const a = r() * TAU, d = r() * 0.6; b.add(tubeGeo([new V3(Math.sin(a) * d, 0.02, Math.cos(a) * d), new V3(Math.sin(a) * d + 0.25, 0.06, Math.cos(a) * d + 0.1)], [0.05, 0.04], 3, true), null, gray(0.8)); }
  for (let i = 0; i < b.k.length; i += 3) { b.k[i] = PAT.crust; b.k[i + 1] = 0; }   // furred, no living tips
  for (let i = 2; i < b.a.length; i += 4) b.a[i] = 0;   // and no polyps to glow
  return b;
}
export function rockShape(seed, slab) {
  const b = new GB(seed), r = b.rng;
  if (!slab) b.add(blobGeo(1, 0.26, seed * 1.7, -0.4), null, (v) => gray(0.7 + 0.35 * clamp01(v.y * 0.7 + 0.3)), { pat: PAT.crust });
  else for (let i = 0; i < 2; i++) b.add(blobGeo(1, 0.2, seed + i * 5, -0.3), mat((r() - 0.5) * 0.4, i * 0.35, (r() - 0.5) * 0.4, 0, r() * 6, 0, 1 - i * 0.35, 0.4, 0.8 - i * 0.2), (v) => gray(0.68 + 0.35 * clamp01(v.y)), { pat: PAT.crust });
  return b;
}
/** A loose boulder with a worn ledge or two (84 triangles, base sunk by the caller): rings from the top down, open below where it stands in the
 *  sand, so that its outline is a boulder's from above too (an icosahedron of as many triangles is a hexagon seen from the boat). */
export function ledgeRock(seed) {
  const b = new GB(seed), SEG = 12, Y = [[0.62, 0.78], [0.2, 0.98], [-0.12, 0.99], [-0.4, 0.92]], pos = [], idx = [], v = new V3();
  const put = (x, y, z) => { v.set(x, y, z).normalize(); const k = 1 + 0.3 * lump(v.x * 1.7 + seed, v.y * 1.7 + seed * 0.7, v.z * 1.7 - seed) + 0.12 * lump(v.x * 3.9 - seed, v.y * 3.9, v.z * 3.9 + seed), w = y > 0.35 ? 0.9 : y > -0.1 ? 1.08 : 0.96; let h = v.y * k; h = h > 0.35 ? 0.35 + (h - 0.35) * 0.72 : h; pos.push(v.x * k * w, Math.max(h, -0.4), v.z * k * w); };
  put(0.05, 1, 0.03);
  Y.forEach(([y, r], i) => { for (let j = 0; j < SEG; j++) { const a = (j + (i & 1) * 0.5) / SEG * TAU; put(Math.sin(a) * r, y, Math.cos(a) * r); } });
  const P = (i, j) => 1 + i * SEG + (j % SEG);
  for (let j = 0; j < SEG; j++) idx.push(0, P(0, j), P(0, j + 1));
  for (let i = 0; i < Y.length - 1; i++) for (let j = 0; j < SEG; j++) { const o = i & 1; if (o) idx.push(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j), P(i + 1, j + 1), P(i, j + 1)); else idx.push(P(i, j), P(i + 1, j), P(i, j + 1), P(i, j + 1), P(i + 1, j), P(i + 1, j + 1)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return b.add(g, null, (q) => gray(0.78 + 0.32 * clamp01(q.y * 0.7 + 0.3)));
}
export function featherDuster(seed) {   // tube (anim 0) + crown (anim 1) that pulls into the tube
  const b = new GB(seed), r = b.rng, top = new V3(0, 0.45, 0);
  b.add(new THREE.CylinderGeometry(0.035, 0.045, 0.47, 5, 1).translate(0, 0.21, 0), null, C('#b89a72'), { tint: 0 });
  for (let i = 0, nf = lq(10, 6); i < nf; i++) {
    const a = i / nf * TAU + r() * 0.2, dx = Math.sin(a), dz = Math.cos(a), c = [], sd = [], hw = [];
    for (let j = 0; j <= 2; j++) { const s = j / 2; c.push(new V3(top.x + dx * 0.2 * s, top.y + 0.2 * s + 0.03 * s * s, top.z + dz * 0.2 * s)); sd.push(new V3(dz, 0, -dx)); hw.push(0.012 + 0.03 * s); }
    b.add(ribbonGeo(c, sd, hw, 0.0), null, (v) => gray(((Math.floor(v.distanceTo(top) * 28) & 1) ? 0.55 : 1.05)), { anim: 1, double: true, sway: (v) => 0.03 * v.distanceTo(top) / 0.28 });
  }
  return b;
}
/** A tuft of sea grass: long blades that curve over, darker at the root, browned at the tip (dark, light: Colors). */
export function grassTuft(seed, dark, light) {
  const b = new GB(seed), r = b.rng, tc = new THREE.Color();
  for (let i = 0, nb = lq(9, 5); i < nb; i++) {
    const a = r() * TAU, d = r() * 0.3, yaw = r() * TAU, h = 0.48 + r() * 0.52, lx = (r() - 0.5) * 0.55, lz = (r() - 0.5) * 0.55, c = [], hw = [];
    for (let j = 0, ns = lq(3, 1); j <= ns; j++) { const s = j / ns; c.push(new V3(Math.sin(a) * d + lx * s * s, h * (s - 0.12 * s * s), Math.cos(a) * d + lz * s * s)); hw.push(0.034 * lq([1, 1.05, 0.85, 0.12], [1, 0.4])[j]); }
    b.add(ribbonGeo(c, [new V3(Math.cos(yaw), 0, -Math.sin(yaw))], hw, 0.35), null, (v) => tc.copy(dark).lerp(light, clamp01(v.y / 0.9)), { double: true, jitter: 0.12, pat: PAT.blade, uvs: true, tint: 0.35, sway: (v) => 0.16 * v.y * v.y });
  }
  return b;
}
