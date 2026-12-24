// Tidewright: the old wreck on the home reef, the first one a player finds. She was bare pale bars with a white sheet; now she is a small
// trader that broke her back long ago: sawn ribs, strakes laid along them that end in splinters, a snapped mast with a rag of sail on its
// yard, her rudder, guns, casks and ballast. Place, size (17 m by 5 m), the ribs, the leaning mast, the chest and the open middle are as
// they were, so what wrecks.js knows of her (walls, the way through, what lies in her) still fits.
//
//   homeWreckGeometry()    -> BufferGeometry in the hull's frame: bow toward +z, y up from the sand under the keel
//   homeWreckMaterial()    the steamer's silt, weed and crusts (coral-look.js) over wood with its own grain
//   HOME_WRECK_GROWTH      [{ kind, v, x, y, z, s, up, ry, c }]: fans, sponges and sea rods on her timbers, drawn in reef.js's own pools (no draw of their own)
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { wreckLook } from './coral-look.js';

const V3 = THREE.Vector3, C = (h) => new THREE.Color(h), TAU = Math.PI * 2, rngOf = (a) => () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const L = 17, B = 5, HD = 2.6, FULL = Math.PI / 2;
const hw = (z) => 0.5 * B * Math.sqrt(Math.max(0, 1 - (z / (L / 2)) ** 2));
/** A point of the hull's side: phi 0 at the keel, FULL at the rail; out: metres outside the ribs' own line. */
const arc = (z, side, phi, out = 0) => new V3(side * (hw(z) * Math.sin(phi) + out * Math.sin(phi)), 0.3 + HD * (1 - Math.cos(phi)) - out * Math.cos(phi), z);
const RIBS = Array.from({ length: 13 }, (_, i) => -7.6 + i * 1.27);
const WOOD = ['#8f6f4c', '#7b5c3f', '#9c7f5c', '#6d5139', '#87694a'].map(C), IRON = C('#5b5148'), ROPE = C('#8a7a58'), CANVAS = C('#c2bda2'), STAIN = C('#6a7352'), STONE = ['#8b887e', '#77756c', '#9a9486'].map(C);

/** Triangles with a colour and a grain a corner (g: metres along the grain, metres across it, 1 for wood, 0 for what has none, -1 for what keeps clean: the sail's cloth, gold). */
class Hull {
  constructor() { this.p = []; this.c = []; this.g = []; this.r = rngOf(9); }
  tri(a, b, c, col, ga, gb, gc, w = 1) { for (const [q, g] of [[a, ga], [b, gb], [c, gc]]) { this.p.push(q.x, q.y, q.z); this.c.push(col.r, col.g, col.b); this.g.push(g ? g[0] : 0, g ? g[1] : 0, g ? w : this.clean ? -1 : 0); } }
  quad(a, b, c, d, col, ga, gb, gc, gd) { this.tri(a, b, c, col, ga, gb, gc); this.tri(a, c, d, col, ga, gc, gd); }
  tone(k = 1) { return WOOD[(this.r() * WOOD.length) | 0].clone().multiplyScalar(k * (0.86 + 0.28 * this.r())); }
  /** A timber of four sides along pts; side: the direction its width w runs in, its depth d is across that. torn: the far end is snapped into splinters. */
  timber(pts, w, d, side, col, torn = 0) {
    const n = pts.length, T = new V3(), N = new V3(), rings = [], v0 = this.r() * 9; let u = v0;
    for (let i = 0; i < n; i++) {
      T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize(); N.crossVectors(T, side).normalize(); if (i) u += pts[i].distanceTo(pts[i - 1]);
      const k = typeof w === 'function' ? w(i / (n - 1)) : 1, W = (typeof w === 'function' ? k : w) / 2, D = (typeof d === 'function' ? d(i / (n - 1)) : d) / 2;
      rings.push({ u, q: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => pts[i].clone().addScaledVector(side, a * W).addScaledVector(N, b * D)) });
    }
    for (let i = 0; i + 1 < n; i++) for (let k = 0; k < 4; k++) { const a = rings[i], b = rings[i + 1], m = (k + 1) % 4, x0 = v0 + k * 0.3, x1 = x0 + 0.26, c = col.clone().multiplyScalar([0.86, 1, 1.05, 0.94][k]); this.quad(a.q[k], a.q[m], b.q[m], b.q[k], c, [a.u, x0], [a.u, x1], [b.u, x1], [b.u, x0]); }
    const dark = col.clone().multiplyScalar(0.62), a = rings[0].q; this.quad(a[3], a[2], a[1], a[0], dark);
    const e = rings[n - 1], mid = pts[n - 1].clone();
    if (!torn) { this.quad(e.q[0], e.q[1], e.q[2], e.q[3], dark); return this; }
    T.subVectors(pts[n - 1], pts[n - 2]).normalize(); const pale = col.clone().multiplyScalar(1.2);   // splinters: each side runs out to a point of its own
    for (let k = 0; k < 4; k++) { const m = (k + 1) % 4, tip = e.q[k].clone().lerp(e.q[m], 0.2 + 0.6 * this.r()).addScaledVector(T, torn * (0.25 + 0.9 * this.r())); this.tri(e.q[k], e.q[m], tip, pale, [e.u, v0], [e.u, v0 + 0.2], [e.u + torn, v0 + 0.1]); this.tri(e.q[m], e.q[k], mid, dark, 0, 0, 0); }
    return this;
  }
  /** A strake: the hull's skin between phi0 and phi1 from z0 to z1, laid on the outside of the ribs. a, b: how far its ends are splintered. */
  strake(side, phi0, phi1, z0, z1, a, b, col, o = {}) {
    const n = Math.max(1, Math.round((z1 - z0) / 1.27)), v = this.r() * 7, lanes = 3, sag = o.sag ?? 0, out = 0.13 + (o.out ?? 0), th = 0.075;
    const at = (z, k, off) => { const t = k / lanes, q = arc(z, side, phi0 + (phi1 - phi0) * t, off); if (sag) { const s = (z - z0) / (z1 - z0); q.y -= sag * s * s; q.x += side * sag * 0.5 * s * s; } return q; };
    const e0 = [], e1 = []; for (let k = 0; k <= lanes; k++) { e0.push(z0 - a * this.r()); e1.push(z1 + b * this.r()); }
    const zAt = (i, k) => (i === 0 ? e0[k] : i === n ? e1[k] : z0 + (z1 - z0) * i / n), wide = (phi1 - phi0) * HD, inner = col.clone().multiplyScalar(0.66), edge = col.clone().multiplyScalar(0.8), pale = col.clone().multiplyScalar(1.16);
    for (let i = 0; i < n; i++) for (let k = 0; k < lanes; k++) {
      const q = [at(zAt(i, k), k, out), at(zAt(i + 1, k), k, out), at(zAt(i + 1, k + 1), k + 1, out), at(zAt(i, k + 1), k + 1, out)], p = [at(zAt(i, k), k, out - th), at(zAt(i + 1, k), k, out - th), at(zAt(i + 1, k + 1), k + 1, out - th), at(zAt(i, k + 1), k + 1, out - th)];
      const g = [[zAt(i, k), v + wide * k / lanes], [zAt(i + 1, k), v + wide * k / lanes], [zAt(i + 1, k + 1), v + wide * (k + 1) / lanes], [zAt(i, k + 1), v + wide * (k + 1) / lanes]];
      if (side > 0) { this.quad(q[3], q[2], q[1], q[0], col, g[3], g[2], g[1], g[0]); this.quad(p[0], p[1], p[2], p[3], inner, ...g); } else { this.quad(q[0], q[1], q[2], q[3], col, ...g); this.quad(p[3], p[2], p[1], p[0], inner, g[3], g[2], g[1], g[0]); }
      if (k === 0) this.quad(p[0], p[1], q[1], q[0], edge, g[0], g[1], g[1], g[0]); if (k === lanes - 1) this.quad(q[3], q[2], p[2], p[3], edge, g[3], g[2], g[2], g[3]);
      if (i === 0) this.quad(p[0], q[0], q[3], p[3], pale); if (i === n - 1) this.quad(q[1], p[1], p[2], q[2], pale);
    }
  }
  /** A round body about an axis: profile [[radius, distance along]]. */
  round(o, dir, profile, sides, col, wood = 0, seed = 0) {
    const T = dir.clone().normalize(), X = new V3().crossVectors(Math.abs(T.y) > 0.9 ? new V3(1, 0, 0) : new V3(0, 1, 0), T).normalize(), Y = new V3().crossVectors(T, X), P = (r, d, k) => { const a = k / sides * TAU; return o.clone().addScaledVector(T, d).addScaledVector(X, Math.cos(a) * r).addScaledVector(Y, Math.sin(a) * r); };
    for (let i = 0; i + 1 < profile.length; i++) for (let k = 0; k < sides; k++) { const [r0, d0] = profile[i], [r1, d1] = profile[i + 1], c = (typeof col === 'function' ? col(i, k) : col), g = (r, d, q) => (wood ? [seed + d, seed + q / sides * TAU * 0.3] : 0); this.quad(P(r0, d0, k), P(r0, d0, k + 1), P(r1, d1, k + 1), P(r1, d1, k), c, g(r0, d0, k), g(r0, d0, k + 1), g(r1, d1, k + 1), g(r1, d1, k)); }
  }
  box(m, sx, sy, sz, col, wood = 1) {
    const q = (x, y, z) => new V3(x * sx / 2, y * sy / 2, z * sz / 2).applyMatrix4(m), v = this.r() * 9, long = sx > sz ? 0 : 1;
    for (const [n, a, b] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]]) {
      const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [0, 1, 2].map((i) => n[i] + a[i] * s + b[i] * t)), g = P.map((p) => { const x = p[0] * sx / 2, y = p[1] * sy / 2, z = p[2] * sz / 2; return wood ? (long ? [z + v, v + x + y] : [x + v, v + z + y]) : 0; }), c = col.clone().multiplyScalar(n[1] < 0 ? 0.7 : n[1] > 0 ? 1.06 : 0.92);
      this.quad(q(...P[0]), q(...P[1]), q(...P[2]), q(...P[3]), c, ...g);
    }
  }
  rope(a, b, sag, r = 0.028) { const n = 6, pts = []; for (let i = 0; i <= n; i++) { const t = i / n; pts.push(a.clone().lerp(b, t).add(new V3(0, -sag * 4 * t * (1 - t), 0))); } for (let i = 0; i < n; i++) this.round(pts[i], pts[i + 1].clone().sub(pts[i]), [[r, 0], [r, pts[i].distanceTo(pts[i + 1]) + 0.01]], 3, ROPE); }
  geometry() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3)); g.setAttribute('aGrn', new THREE.BufferAttribute(new Float32Array(this.g), 3));
    g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}
const M4 = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
const MAST = (() => { const dir = new V3(0.72, 0.55, 0.15).normalize(), foot = new V3(0.2, 0.6, 1.5); return { dir, foot, at: (d) => foot.clone().addScaledVector(dir, d), yard: new V3(-0.15, 0.2, 1).normalize() }; })();
/** How far up each rib still stands (a share of FULL), [side -1, side 1]. The side that lies up is broken lower. */
const RIBTOP = (() => { const r = rngOf(31); return RIBS.map(() => [0.24 + 0.5 * r(), 0.62 + 0.38 * r()]); })();
/** What is left of each side's planking: [first rib, last rib, splinters aft, splinters forward], strake by strake from the keel. The middle of side 1 (ribs 3 to 8) is wrecks.js's wall. */
const SKIN = {
  1: [[[1, 11, 0.2, 0.7]], [[1, 7, 0.4, 0.05], [7, 12, 0.05, 0.3]], [[2, 9, 0.9, 0.1], [9, 11, 0.1, 0.8]], [[1, 5, 0.3, 0.05], [5, 10, 0.05, 0.9]], [[2, 6, 0.8, 0.6], [7, 11, 0.5, 0.5]], [[3, 9, 0.9, 0.7]], [[2, 5, 0.6, 0.4], [6, 9, 0.7, 1.0]], [[3, 7, 0.5, 0.9]]],
  [-1]: [[[1, 3, 0.4, 0.6], [9, 12, 0.5, 0.2]], [[1, 3, 0.7, 0.3], [9, 11, 0.9, 0.6]], [[2, 3, 0.4, 0.5], [9, 10, 0.3, 0.8]]],
};

export function homeWreckGeometry() {
  const H = new Hull(), r = H.r, Z = new V3(0, 0, 1), X = new V3(1, 0, 0);
  // keel and keelson, stem and sternpost, the rudder off its irons
  H.timber([new V3(0, 0.16, -L / 2 + 0.3), new V3(0, 0.16, 0), new V3(0, 0.16, L / 2 - 0.4)], 0.34, 0.36, X, H.tone(0.8)); H.timber([new V3(0, 0.42, -7.4), new V3(0, 0.42, 0), new V3(0, 0.42, 6.6)], 0.28, 0.2, X, H.tone(0.9), 0.5);
  H.timber([new V3(0, 0.1, L / 2 - 0.7), new V3(0, 0.75, L / 2 - 0.15), new V3(0, 1.6, L / 2 + 0.3), new V3(0, 2.5, L / 2 + 0.75), new V3(0, 3.2, L / 2 + 1.35)], (t) => 0.3 - 0.06 * t, (t) => 0.5 - 0.2 * t, X, H.tone(0.92), 0.35);
  H.timber([new V3(0, 0.1, -L / 2 + 0.55), new V3(0, 0.9, -L / 2 + 0.15), new V3(0, 2.0, -L / 2 - 0.15)], 0.3, 0.34, X, H.tone(0.92), 0.5);
  { const m = M4(0.25, 0.95, -L / 2 - 0.65, 0.12, 0.38, 0.1); for (let k = 0; k < 3; k++) H.box(m.clone().multiply(M4(0, 0.05 * k - 0.05, -0.29 * k + 0.2)), 0.13, 1.75 - 0.18 * k, 0.28, H.tone(0.95)); for (const y of [-0.45, 0.4]) H.box(m.clone().multiply(M4(0, y, -0.06)), 0.17, 0.09, 0.9, IRON, 0); }
  // the ribs: sawn timbers doubled at the turn of the bilge, each broken off at its own height
  for (const [i, z] of RIBS.entries()) for (const side of [-1, 1]) {
    const top = RIBTOP[i][side < 0 ? 0 : 1] * FULL * 0.98, pts = [], n = Math.max(3, Math.round(top / FULL * 7)), c = H.tone(0.9); for (let j = 0; j <= n; j++) pts.push(arc(z, side, top * j / n));
    H.timber(pts, (t) => 0.21 - 0.03 * t, (t) => 0.28 - 0.08 * t, Z, c, 0.22 + 0.2 * r());
    if (top > 0.7) { const a = []; for (let j = 0; j <= 3; j++) a.push(arc(z + 0.2, side, 0.25 + (Math.min(top, 1.15) - 0.25) * j / 3)); H.timber(a, 0.16, 0.22, Z, H.tone(0.84), 0.12); }
  }
  for (const side of [1, -1]) for (const [k, run] of SKIN[side].entries()) for (const [a, b, s0, s1] of run) { const w = FULL * 0.96 / 8; H.strake(side, w * k + 0.012, w * (k + 1) - 0.012, RIBS[a] - (s0 > 0.06 ? 0 : 0.0), RIBS[b], s0, s1, H.tone(1.02), { out: 0.02 * r() }); }
  H.strake(1, FULL * 0.86, FULL * 0.98, RIBS[9], RIBS[11] + 0.4, 0.1, 0.8, H.tone(1.05), { sag: 0.9 });   // one sprung from its nails, its end down
  H.strake(-1, FULL * 0.36, FULL * 0.47, RIBS[2], RIBS[3] + 0.2, 0.3, 0.7, H.tone(1.05), { sag: 0.35 });
  // deck beams with their knees; two snapped and fallen
  for (let i = 0; i < 13; i += 2) { const z = RIBS[i], w = hw(z) * 0.98, y = 0.3 + HD * 0.82; if (i === 2 || i === 10) { H.timber([new V3(w * 0.86, 0.5, z + 0.2), new V3(0.1, 0.95, z), new V3(-w * 0.5, 1.5, z - 0.2)], 0.2, 0.18, Z, H.tone(0.95), 0.6); continue; } if (w < 0.7) continue; const short = i === 0 || i === 12 ? 0 : i === 4 ? 0.3 : 0; H.timber([new V3(w * 0.96, y, z), new V3(0, y + 0.07, z), new V3(-w * (0.96 - short), y - short * 0.6, z)], 0.2, 0.18, Z, H.tone(0.95), short ? 0.4 : 0.12); }
  // the mast, snapped where it struck the sand, irons still on it; the yard and its rag of sail; what is left of the rigging
  H.round(MAST.at(-0.5), MAST.dir, [[0, 0], [0.24, 0], [0.27, 1.0], [0.24, 3.2], [0.2, 5.4], [0.17, 7.0]], 9, H.tone(1.02), 1, 3); for (let k = 0; k < 9; k += 1) { const a = k / 9 * TAU, b = (k + 1) / 9 * TAU, X1 = new V3().crossVectors(new V3(0, 1, 0), MAST.dir).normalize(), Y1 = new V3().crossVectors(MAST.dir, X1), e = MAST.at(6.5), p = (q, d) => e.clone().addScaledVector(X1, Math.cos(q) * 0.17).addScaledVector(Y1, Math.sin(q) * 0.17).addScaledVector(MAST.dir, d); H.tri(p(a, 0), p(b, 0), p((a + b) / 2, 0.15 + 0.5 * r()), H.tone(1.2), [0, 0], [0, 0.1], [0.4, 0.05]); }
  for (const d of [0.7, 2.1, 3.6, 5.2]) H.round(MAST.at(d), MAST.dir, [[0.26 - d * 0.012, 0], [0.3 - d * 0.013, 0.02], [0.3 - d * 0.013, 0.1], [0.26 - d * 0.012, 0.12]], 9, IRON);
  const ym = MAST.at(4.4).add(new V3(-0.2, 0.22, 0)), yard = (d) => ym.clone().addScaledVector(MAST.yard, d); H.round(yard(-2.7), MAST.yard, [[0, 0], [0.08, 0], [0.12, 2.4], [0.09, 5.0], [0, 5.05]], 7, H.tone(0.98), 1, 5);
  for (const d of [-1.9, -1.0, -0.1, 0.9, 1.8]) H.round(yard(d), MAST.yard, [[0.13, 0], [0.15, 0.02], [0.15, 0.09], [0.13, 0.11]], 6, ROPE);   // robands
  sail(H, yard); H.rope(MAST.at(5.9), arc(RIBS[4], 1, FULL * 0.9), 0.5); H.rope(MAST.at(5.6), arc(RIBS[10], 1, FULL * 0.86), 0.7); H.rope(yard(2.2), new V3(1.2, 0.35, 5.4), 0.25, 0.022); H.rope(MAST.at(3.4), arc(RIBS[2], -1, 0.6), 0.9, 0.024);
  H.timber([new V3(0, 0.3, 4.6), new V3(0.1, 1.0, 4.6), new V3(0.17, 1.75, 4.55)], 0.36, 0.34, X, H.tone(0.95), 0.45);   // the stump of a second mast
  // casks, one on its side and one stove in
  const cask = (o, dir, open) => { const s = r() * 9, prof = [[0.36, 0], [0.42, 0.2], [0.45, 0.48], [0.42, 0.76], [0.36, 0.96]]; H.round(o, dir, open ? prof : [[0, 0.03], [0.34, 0.03], ...prof, [0.33, 0.96], [0.33, 0.92], [0, 0.92]], 12, (i, k) => WOOD[(k * 7 + 1) % 5].clone().multiplyScalar(open && i > 2 && k % 5 === 0 ? 0.4 : 0.95), 1, s); if (open) H.round(o, dir, [[0.33, 0.9], [0.38, 0.5], [0.33, 0.1], [0, 0.08]], 12, C('#2e2820')); for (const d of [0.12, 0.3, 0.68, 0.84]) { const q = 0.355 + 0.105 * Math.sin((d + 0.02) * Math.PI); H.round(o.clone().addScaledVector(dir.clone().normalize(), d), dir, [[q, 0], [q + 0.012, 0.01], [q + 0.012, 0.05], [q, 0.06]], 12, IRON); } };
  cask(new V3(4.1, -0.06, -2.4), new V3(0.08, 1, 0.05)); cask(new V3(-3.9, -0.12, 3.8), new V3(-0.2, 1, 0.12), true); cask(new V3(3.0, 0.38, 5.5), new V3(0.75, 0.04, 0.65));
  // two guns, one still on what is left of its carriage; a little pile of shot
  for (const [x, z, a, up] of [[-3.3, -4.3, 0.5, 0.0], [3.7, 1.4, 2.4, 0.3]]) {
    const d = new V3(Math.cos(a), up ? -0.07 : 0.03, -Math.sin(a)), o = new V3(x, 0.24 + up, z), gun = C('#655a4e'); H.round(o.clone().addScaledVector(d, -0.95), d, [[0, 0], [0.06, 0.02], [0.08, 0.09], [0.05, 0.15], [0.2, 0.17], [0.23, 0.22], [0.23, 0.32], [0.205, 0.35], [0.2, 0.85], [0.215, 0.87], [0.215, 0.93], [0.185, 0.95], [0.15, 1.7], [0.16, 1.76], [0.19, 1.86], [0.175, 1.92], [0.085, 1.92], [0.08, 1.6]], 11, (i) => gun.clone().multiplyScalar(i === 16 ? 0.35 : 0.95 + 0.1 * (i % 2)));
    H.round(o.clone().add(new V3(d.z * 0.3, 0, -d.x * 0.3)).addScaledVector(d, 0.05), new V3(-d.z, 0, d.x), [[0, 0], [0.055, 0], [0.055, 0.6], [0, 0.6]], 7, gun);
    if (up) for (const s of [-1, 1]) for (const [k, h] of [[-0.55, 0.42], [-0.15, 0.32], [0.2, 0.22]]) H.box(M4(x + d.x * k - d.z * s * 0.26, h / 2 - 0.02, z + d.z * k + d.x * s * 0.26, 0, a, 0.02 * s), 0.42, h, 0.11, H.tone(0.9));
    for (let k = 0; k < 6; k++) { const px = x + 0.9 * d.z + (k % 3) * 0.23 + (k > 2 ? 0.11 : 0), pz = z + 0.95, py = k > 2 && k < 5 ? 0.28 : 0.1; H.round(new V3(px, py - 0.12, pz + (k > 2 ? 0.02 : 0)), new V3(0, 1, 0), [[0, 0], [0.085, 0.035], [0.12, 0.12], [0.085, 0.205], [0, 0.24]], 7, IRON); }
  }
  // the anchor: shank, wooden stock, arms with their flukes, the ring
  { const m = M4(-5.2, 0.16, -3.2, 0, 0.4, 0), at = (x, y, z) => new V3(x, y, z).applyMatrix4(m), rust = C('#7a4c34'); H.timber([at(0, 0, 0.95), at(0, 0, 0), at(0, 0, -0.95)], 0.12, 0.14, X, rust); H.timber([at(-0.72, 0.12, -0.42), at(-0.42, 0.02, -0.86), at(0, 0, -1.02), at(0.42, 0.02, -0.86), at(0.72, 0.12, -0.42)], 0.11, 0.13, new V3(0, 1, 0), rust); for (const s of [-1, 1]) { const q = [at(s * 0.78, 0.3, -0.3), at(s * 0.52, 0.14, -0.62), at(s * 0.86, -0.06, -0.52)]; H.tri(...(s > 0 ? q : [q[0], q[2], q[1]]), rust); H.tri(...(s > 0 ? [q[0], q[2], q[1]] : q), rust); } H.timber([at(-0.75, 0.1, 0.78), at(0, 0.06, 0.78), at(0.72, 0.02, 0.8)], 0.16, 0.16, new V3(0, 1, 0), H.tone(0.95), 0.1); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, b = (k + 1) / 8 * TAU, p = (q) => at(0, 0.02 + 0.17 * Math.sin(q), 1.1 + 0.17 * Math.cos(q)); H.round(p(a), p(b).sub(p(a)), [[0.025, 0], [0.025, 0.135]], 4, rust); } }
  // ballast spilled from the hold, planks half in the sand
  for (let i = 0; i < 26; i++) { const x = (r() - 0.5) * 1.7, z = -6 + r() * 3.2 + (i % 3 === 0 ? 9 : 0), s = 0.13 + 0.14 * r(); H.round(new V3(x, 0.14 + 0.12 * r(), z), new V3(r() - 0.5, 1, r() - 0.5), [[0, 0], [s, s * 0.35], [s * 0.86, s * 1.0], [0, s * 1.25]], 6, STONE[i % 3]); }
  for (let i = 0; i < 13; i++) { const a = r() * TAU, d = 3.2 + 4.2 * r(), x = Math.sin(a) * d * 0.95, z = Math.cos(a) * d * 1.25, l = 1.1 + 1.6 * r(), q = r() * 3, e = 0.1 * (r() - 0.35), o = new V3(x, 0.05, z), v = new V3(Math.sin(q), e, Math.cos(q)); if (Math.abs(x) < hw(z) + 0.3) continue; H.timber([o.clone().addScaledVector(v, -l / 2), o.clone().addScaledVector(v, l / 2)], 0.26, 0.07, new V3(Math.cos(q), 0, -Math.sin(q)), H.tone(1), 0.35); }
  // the chest, its lid thrown back
  { const m = M4(1.7, 0.26, 7.4, 0, 0.3, 0), c = C('#7a5236'), bx = (x, y, z, sx, sy, sz, col, w, rx = 0) => H.box(m.clone().multiply(M4(x, y, z, rx)), sx, sy, sz, col, w); for (const s of [-1, 1]) { bx(0, 0, s * 0.28, 0.9, 0.5, 0.05, c, 1); bx(s * 0.43, 0, 0, 0.05, 0.5, 0.52, c, 1); } bx(0, -0.02, 0, 0.84, 0.36, 0.5, C('#3a2c20'), 0); for (const s of [-0.32, 0.32]) bx(s, 0, 0, 0.07, 0.53, 0.64, IRON, 0);
    const lid = m.clone().multiply(M4(0, 0.27, -0.3, -1.15)); for (let k = 0; k < 4; k++) { const a = (k + 0.5) / 4 * Math.PI; H.box(lid.clone().multiply(M4(0, 0.17 * Math.sin(a), 0.3 - 0.29 * Math.cos(a), Math.PI / 2 - a)), 0.92, 0.05, 0.25, c.clone().multiplyScalar(0.92 + 0.06 * k)); }
    H.clean = true; for (let k = 0; k < 14; k++) H.round(new V3((r() - 0.5) * 0.66, 0.17 + 0.05 * r(), (r() - 0.5) * 0.36).applyMatrix4(m), new V3(r() - 0.5, 1.6, r() - 0.5), [[0, 0], [0.062, 0], [0.062, 0.022], [0, 0.022]], 7, C('#e0b04a')); H.clean = false; }
  return H.geometry();
}
/** The rag of a sail under the yard: cloth on a grid, torn where a slow noise says so, longer in some cloths than in others, streaming a little with the drift. */
function sail(H, yard) {
  const nx = 20, ny = 14, wd = 3.9, ht = 2.7, r = rngOf(77), len = [0.9, 0.95, 0.7, 0.75, 1.0, 0.6, 0.35, 0.4, 0.85, 1.0, 0.9, 0.5, 0.55, 0.28, 0.6, 0.72, 0.5, 0.3, 0.42, 0.36, 0.2];
  const hole = [[0.24, 0.42, 0.075], [0.56, 0.5, 0.1], [0.5, 0.28, 0.05], [0.12, 0.62, 0.06], [0.76, 0.24, 0.07], [0.4, 0.74, 0.07]], jit = Array.from({ length: (nx + 1) * (ny + 1) }, () => (r() - 0.5) * 0.09);
  const on = (i, j) => { const u = i / nx, v = j / ny + jit[j * (nx + 1) + i]; return j === 0 || (v < len[i] && hole.every(([a, b, q]) => Math.hypot(u - a, (v - b) * 0.75) > q)); };
  const quad = (i, j) => [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].filter(([a, b]) => on(a, b)), held = new Set(), key = (i, j) => j * 99 + i;   // held: the pieces that still hang on the yard; what is torn right off is not drawn
  for (let i = 0; i < nx; i++) held.add(key(i, 0)); for (let go = true; go;) { go = false; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (held.has(key(i, j)) || quad(i, j).length < 3) continue; for (const [a, b] of [[i, j - 1], [i - 1, j], [i + 1, j], [i, j + 1]]) if (a >= 0 && b >= 0 && a < nx && b < ny && held.has(key(a, b)) && quad(a, b).length > 2 && quad(i, j).filter(([x, y]) => quad(a, b).some(([p, q]) => p === x && q === y)).length > 1) { held.add(key(i, j)); go = true; break; } } }
  const P = (i, j) => { const u = i / nx, v = j / ny, q = yard(-1.95 + wd * u), free = v * v; q.x += 0.16 * Math.sin(u * 9 + v * 3) * (0.25 + v) + 0.5 * free; q.y -= 0.1 + ht * v * (1 - 0.1 * free) - 0.07 * Math.sin(u * TAU * 2.5) ** 2 * (1 - v); q.z += 0.14 * Math.sin(v * 6 + u * 4) * v; return q; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c4 = quad(i, j); if (c4.length < 3 || !held.has(key(i, j))) continue;
    const v = j / ny, edge = c4.length === 3 || !on(i, Math.min(ny, j + 2)) ? 1 : 0, cloth = i % 5 === 0 ? 0.88 : 1, c = CANVAS.clone().multiplyScalar(cloth * (0.92 + 0.12 * r())).lerp(STAIN, Math.min(0.75, 0.12 + 0.4 * v + 0.25 * edge));
    const q = c4.map(([a, b]) => P(a, b)); H.clean = true; H.tri(q[0], q[1], q[2], c); if (q[3]) H.tri(q[0], q[2], q[3], c); H.clean = false;
  }
}

let MAT = null;
export function homeWreckMaterial() {
  return MAT ??= makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'home-wreck', onShader(sh) {
    // the grain first, on the bare wood; what has settled and grown on it (wreckLook) goes over that. Close by only: a few metres off it would shimmer
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `vec3 hwBare = diffuseColor.rgb, hwN = normal;
    if (vGrn.z > 0.5) {
      float gk = 1.0 - smoothstep(9.0, 22.0, length(vTwWorld - cameraPosition));
      if (gk > 0.0) { vec4 g1 = texture2D(uCoTex, vec2(vGrn.x * 0.12, vGrn.y * 1.7)), g2 = texture2D(uCoTex, vec2(vGrn.x * 0.35 + 0.3, vGrn.y * 5.0));
        float ln = smoothstep(0.42, 0.30, g2.b) * 0.5 + smoothstep(0.40, 0.33, g1.a) * 0.6; diffuseColor.rgb *= mix(1.0, (0.80 + 0.42 * g1.b) * (1.0 - 0.45 * min(ln, 1.0)), gk); }
    }
    #include <normal_fragment_maps>`);
    wreckLook(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'if (vGrn.z < -0.5) { diffuseColor.rgb = mix(diffuseColor.rgb, hwBare, 0.78); normal = normalize(mix(normal, hwN, 0.85)); }\n#include <emissivemap_fragment>');
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aGrn; varying vec3 vGrn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrn = aGrn;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrn;');
  } });
}

/** Growth on her timbers: the wreck stands above the sand in clean moving water, so what it feeds on sits on what sticks up. */
export const HOME_WRECK_GROWTH = (() => {
  const r = rngOf(404), out = [], add = (kind, v, p, s, up, c, ry) => out.push({ kind, v, x: p.x, y: p.y, z: p.z, s, up: up.clone().normalize(), ry: ry ?? r() * TAU, c }), UP = new V3(0, 1, 0), pick = (a) => a[(r() * a.length) | 0];
  const FAN = ['#8a4a98', '#c4982e', '#a8588e', '#9c5298'], TUBE = ['#d8b22e', '#8352a0', '#c0643c'], CRUST = ['#a4604a', '#b07a3c', '#8f5f62', '#a88c46', '#7f8050'];
  for (const [i, z] of RIBS.entries()) for (const side of [-1, 1]) {   // on the broken heads of the ribs, and crusts down their outsides
    const top = RIBTOP[i][side < 0 ? 0 : 1] * FULL * 0.98, head = arc(z, side, top * 0.97, 0.05), k = r();
    if (k < 0.36) add('fan', (r() * 3) | 0, head, 0.3 + 0.28 * r(), new V3(side * 0.35, 1, 0), pick(FAN), 0.4 * (r() - 0.5)); else if (k < 0.6) add('tube', (r() * 2) | 0, head, 0.4 + 0.25 * r(), new V3(side * 0.3, 1, 0), pick(TUBE)); else if (k < 0.72) add('whip', (r() * 2) | 0, head, 0.32 + 0.2 * r(), UP, '#ae8440');
    for (let q = 0; q < 2; q++) { const phi = top * (0.35 + 0.6 * r()); add('encrust', (r() * 2) | 0, arc(z + 0.02, side, phi, 0.15), 0.14 + 0.16 * r(), new V3(side * Math.sin(phi), -Math.cos(phi), 0), pick(CRUST)); }
  }
  for (let i = 0; i < 40; i++) { const k = (r() * SKIN[1].length) | 0, [a, b] = pick(SKIN[1][k]), z = RIBS[a] + (RIBS[b] - RIBS[a]) * r(), phi = (k + 0.2 + 0.6 * r()) * FULL * 0.12; if (phi < 0.35) continue; add(i % 9 === 4 ? 'fan' : 'encrust', (r() * 2) | 0, arc(z, 1, phi, 0.15), i % 9 === 4 ? 0.3 + 0.2 * r() : 0.16 + 0.34 * r() * r(), new V3(Math.sin(phi), i % 9 === 4 ? 0.6 : -Math.cos(phi), 0), i % 9 === 4 ? pick(FAN) : pick(CRUST), i % 9 === 4 ? Math.PI / 2 : undefined); }   // over the planking
  for (const d of [0.9, 1.7, 2.9, 3.9, 5.0, 6.1]) { add('encrust', (r() * 2) | 0, MAST.at(d).add(new V3(-0.1, 0.2, 0)), 0.16 + 0.12 * r(), new V3(-0.5, 1, 0), pick(CRUST)); if (d > 2) add(d > 5.5 ? 'fan' : 'tube', 0, MAST.at(d + 0.3).add(new V3(-0.08, 0.17, 0)), 0.3 + 0.15 * r(), UP, d > 5.5 ? '#8a4a98' : pick(TUBE)); }
  add('fan', 1, new V3(0, 2.6, L / 2 + 0.85), 0.62, new V3(0, 1, 0.3), '#8a4a98', 0.2); add('fan', 0, new V3(0, 1.7, L / 2 + 0.45), 0.4, new V3(0.3, 1, 0.6), '#c4982e', 1.0); add('tube', 0, new V3(0, 2.05, -L / 2 - 0.15), 0.55, UP, '#d8b22e'); add('barrel', 0, new V3(-2.7, 0.04, -6.9), 0.4, UP, '#a05840'); add('barrel', 1, new V3(3.1, 0.05, -5.0), 0.6, UP, '#8c4c44');
  add('whip', 0, new V3(-3.4, 0.05, 6.2), 0.6, UP, '#8f5f4a'); add('whip', 1, new V3(4.4, 0.05, 3.7), 0.55, UP, '#6c5a8a'); add('tube', 1, new V3(3.7, 0.7, 1.4), 0.4, UP, '#8352a0'); add('encrust', 0, new V3(-3.4, 0.46, -4.2), 0.22, UP, '#a4604a');
  return out;
})();
