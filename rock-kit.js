// Tidewright rock kit: faceted rocks for every island, in four families. Each is real geometry (convex hulls of random points, so the facets are
// true flat planes, and a little chipping on top), vertex-coloured per facet, and shared by every island (built once, instanced).
//
//   Prop keys (add them to a Scatter like any prop, or use placeRock below):
//     basalt     'basaltA'  angular volcanic boulder, near black with rust and grey facets         about 70 triangles
//                'basaltB'  a cluster of six-sided columns of different heights, slanted tops       about 100
//     granite    'graniteA' a rounded boulder, warm grey and pink, lichen on top                   about 120
//                'graniteB' a boulder with a smaller one leaning on it                             about 220
//     coral      'coralA'   a heap of bleached coral rubble                                        about 70
//                'coralB'   one pitted chunk of coral rag                                          about 60
//     limestone  'limeA'    stacked beds (strata bands) with chipped corners, cream and grey       about 110
//                'limeB'    a broken slab with a ledge and two dark flint nodules                   about 90
//     Chalk (Gullhaven) is limestone: use the limestone kit with a paler tint (rockTint('limestone', rng, 0.5)).
//
//   ROCK_KITS                       { basalt: [keys], granite: [keys], coral: [keys], limestone: [keys] }
//   rockKey(kit, rng)               one key of the kit (the first is the common one, about two in three)
//   rockTint(kit, rng, pale = 0)    an instance colour for the kit (multiplies the vertex colours); pale 0..1 washes it toward white (chalk)
//   placeRock(sc, H, kit, x, z, rng, o)
//        Put one rock on the ground. sc: the island's Scatter; H: ground height; (x, z) the spot; rng the island's. o:
//          s       size scale (default: a skewed 0.5 to 2.6; a rock at scale 1 is about 1.6 m across, 1 m high)
//          sink    fraction of its height buried (default 0.3; boulders on beaches 0.4, a fresh block on a slope 0.2)
//          slopeK  0..1 how much of the slope's tilt it takes (default 0.85: a rock lies on the hillside, it does not stand on a corner)
//          pale    chalk wash (see rockTint), ry yaw (default random), c colour override, flat 0..1 squash (default random 0.7 to 1.2 high)
//        Returns { key, s, r, x, z } where r is a collider radius in metres (push { x, z, r } to the island's obstacles when it is knee high or more).
//   rockCluster(sc, H, kit, rng, x, z, o)
//        A boulder with satellites and gravel: o { n (default 4), big (scale of the main rock, default 1.6), spread (m, default 3), gravel (0..1 chance
//        of a pebble patch by each, default 0.5), sink, pale }. Returns the list of { key, s, r, x, z } placed.
//   Every key is a prop of kind 'rock' (shore.js footOf): it is sunk by its footprint and tilted to the slope by Scatter.addOn.
import * as THREE from 'three';
import { TAU, N } from './islands/common.js';
import { Builder, mat, C, lerpC } from './shore.js';

const V3 = THREE.Vector3;
export const ROCK_KITS = { basalt: ['basaltA', 'basaltB'], granite: ['graniteA', 'graniteB'], coral: ['coralA', 'coralB'], limestone: ['limeA', 'limeB'] };

// ───────────────────────── geometry (functions only: shore.js registers them while this module may still be loading) ─────────────────────────
function hullFaces(P) {   // convex hull by brute force (at most about 30 points): [[i, j, k], ...] wound outward
  const n = P.length, c = new V3(); for (const p of P) c.add(p); c.multiplyScalar(1 / n);
  const out = [], e1 = new V3(), e2 = new V3(), nr = new V3();
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    e1.subVectors(P[j], P[i]); e2.subVectors(P[k], P[i]); nr.crossVectors(e1, e2); const l = nr.length(); if (l < 1e-7) continue; nr.multiplyScalar(1 / l);
    const d = nr.dot(P[i]); let pos = 0, neg = 0;
    for (let q = 0; q < n; q++) { const t = nr.dot(P[q]) - d; if (t > 1e-6) pos++; else if (t < -1e-6) neg++; if (pos && neg) break; }
    if (pos && neg) continue;
    if (!pos && !neg) continue;
    if (nr.dot(e1.subVectors(P[i], c)) < 0) out.push([i, k, j]); else out.push([i, j, k]);
  }
  return out;
}
function blobPts(rng, n, rx, ry, rz, rough) {   // n points on a rough ellipsoid, spread by a golden spiral so none is hidden inside the hull
  const P = [], ph = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), a = i * ph + rng() * 0.5, k = 1 + (rng() - 0.5) * 2 * rough;
    P.push(new V3(Math.cos(a) * r * rx * k, y * ry * k, Math.sin(a) * r * rz * k));
  }
  return P;
}
/** Triangles of a rock: hull of pts, each face chipped into three by moving its centre along the normal (chip: share of the edge length). */
function rockTris(P, rng, chip) {
  const F = hullFaces(P), T = [], a = new V3(), b = new V3(), c = new V3(), m = new V3(), nr = new V3();
  for (const [i, j, k] of F) {
    a.copy(P[i]); b.copy(P[j]); c.copy(P[k]);
    if (!chip) { T.push(a.clone(), b.clone(), c.clone()); continue; }
    nr.crossVectors(m.subVectors(b, a), c.clone().sub(a)).normalize();
    const e = (a.distanceTo(b) + b.distanceTo(c) + c.distanceTo(a)) / 3, mm = a.clone().add(b).add(c).multiplyScalar(1 / 3).addScaledVector(nr, chip * e * (rng() - 0.55));
    T.push(a.clone(), b.clone(), mm.clone(), b.clone(), c.clone(), mm.clone(), c.clone(), a.clone(), mm.clone());
  }
  return T;
}
const geoOf = (T) => new THREE.BufferGeometry().setFromPoints(T);

function rockBuilder(seed, o) {   // o: { pts: [[n, rx, ry, rz, rough, chip, x, y, z, rot], ...], col(v, k) }
  const b = new Builder(seed), rng = b.rng;
  for (const q of o.pts) {
    const [n, rx, ry, rz, rough, chip, x, y, z, rot = 0] = q, P = blobPts(rng, n, rx, ry, rz, rough);
    b.add(geoOf(rockTris(P, rng, chip)), mat(x, y, z, 0, rot, 0), o.col, { jitter: o.jitter ?? 0.2 });
  }
  return b;
}
function flatBottom(g, y) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < y) p.setY(i, y); g.computeVertexNormals(); return g; }

/**
 * The far version of a chipped hull set (limeA, limeB): every chipped face is three triangles (a, b, m) (b, c, m) (c, a, m);
 * the far one keeps the face as one triangle (a, b, c) in the mean colour, a third of the triangles, the same outline.
 * (Phase 6 performance pass: drawn beyond about 170 m through shore.js makeLod.)
 */
function unchip(g) {
  const P = g.attributes.position.array, Cc = g.attributes.color.array, n = P.length / 9 / 3;   // groups of 9 vertices = 27 floats
  const pos = new Float32Array(n * 9), col = new Float32Array(n * 9);
  for (let f = 0; f < n; f++) {
    const s = f * 27, o = f * 9;
    for (const [dst, src] of [[0, 0], [3, 3], [6, 12]]) for (let k = 0; k < 3; k++) pos[o + dst + k] = P[s + src + k];   // a = v0, b = v1, c = v4
    for (let k = 0; k < 3; k++) { const m = (Cc[s + k] + Cc[s + 9 + k] + Cc[s + 18 + k]) / 3; col[o + k] = col[o + 3 + k] = col[o + 6 + k] = m; }
  }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(pos, 3)); o.setAttribute('color', new THREE.BufferAttribute(col, 3));
  o.computeVertexNormals(); return o;
}

/** { key: make() } for shore.js (it calls libAdd for each). Keys ending in Lo are far versions (shore.js reads them as makeLod). */
export function rockDefs() {
  const tc = new THREE.Color(), tc2 = new THREE.Color();
  const defs = {};
  // basalt: dark, angular, rusty where weathered; the columns are hexagonal prisms with slanted tops
  defs.basaltA = () => {
    const A = C('#34333a'), B = C('#4d423c'), L = C('#5d5852');
    const b = rockBuilder(301, { pts: [[13, 1.0, 0.72, 0.9, 0.32, 0.1, 0, 0, 0, 0]], jitter: 0.26, col: (v) => lerpC(lerpC(A, B, 0.5 + 0.5 * N(v.x * 2.3, v.z * 2.3 + v.y), tc), L, Math.max(0, v.y) * 0.45, tc2) });
    return flatBottom(b.geometry(), -0.45);
  };
  defs.basaltB = () => {
    const b = new Builder(302), rng = b.rng, A = C('#2f2f35'), B = C('#46403c'), T = C('#585149');
    const cols = [[0, 0], [0.62, 0.0], [0.31, 0.54], [-0.31, 0.54], [-0.62, 0], [-0.31, -0.54], [0.31, -0.54], [0.93, 0.54], [-0.93, -0.54]];
    for (let i = 0; i < 7; i++) {
      const [cx, cz] = cols[i], hgt = 0.35 + rng() * 1.15, r = 0.31, tx = (rng() - 0.5) * 0.5, tz = (rng() - 0.5) * 0.5, ang = rng() * 0.2, ring = [], top = [];
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + ang + 0.52; ring.push([cx + Math.cos(a) * r * (0.96 + 0.08 * rng()), cz + Math.sin(a) * r * (0.96 + 0.08 * rng())]); }
      for (const [x, z] of ring) top.push(new V3(x, hgt + (x - cx) * tx + (z - cz) * tz, z));
      const tri = [], bot = ring.map(([x, z]) => new V3(x, -0.45, z)), mid = new V3(cx, hgt + 0.02, cz);
      for (let k = 0; k < 6; k++) { const k2 = (k + 1) % 6; tri.push(bot[k2], bot[k], top[k2], top[k2], bot[k], top[k]); tri.push(top[k2], top[k], mid); }
      b.add(geoOf(tri), null, (v) => lerpC(lerpC(A, B, 0.5 + 0.5 * N(v.x * 3 + i, v.z * 3), tc), T, Math.max(0, (v.y - 0.1) / 1.4) * 0.4, tc2), { jitter: 0.22 });
    }
    return b.geometry();
  };
  // granite: round boulders, warm grey and pink, a skin of lichen on top
  const graniteCol = (v) => {
    lerpC(C('#a39d96'), C('#b69d93'), 0.5 + 0.5 * N(v.x * 1.7 + 3, v.z * 1.7 - v.y), tc);
    const lich = Math.max(0, N(v.x * 3.1, v.z * 3.1 + 5)) * Math.max(0, v.y - 0.1);
    return tc.lerp(C('#a8ad70'), Math.min(0.7, lich * 1.2)).multiplyScalar(0.92 + 0.1 * (v.y + 0.5));
  };
  defs.graniteA = () => flatBottom(rockBuilder(311, { pts: [[22, 1.0, 0.78, 0.9, 0.12, 0.05, 0, 0, 0, 0]], jitter: 0.14, col: graniteCol }).geometry(), -0.5);
  defs.graniteB = () => flatBottom(rockBuilder(312, { pts: [[22, 1.0, 0.8, 0.92, 0.13, 0.05, -0.1, 0, 0, 0], [16, 0.55, 0.42, 0.5, 0.15, 0.05, 0.85, -0.1, 0.45, 1.2]], jitter: 0.14, col: graniteCol }).geometry(), -0.5);
  // coral rag: pale, pitted, light rubble
  const coralCol = (v) => lerpC(lerpC(C('#e6d9bf'), C('#d3c3a2'), 0.5 + 0.5 * N(v.x * 4 + 1, v.z * 4), tc), C('#f3eadb'), Math.max(0, v.y) * 0.5, tc2).lerp(C('#e8c7b4'), Math.max(0, N(v.z * 2.7, v.x * 2.7 + 9)) * 0.35);
  defs.coralA = () => {
    const pts = []; const r = (() => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
    for (let i = 0; i < 7; i++) { const a = r() * TAU, d = r() * 0.8, s = 0.18 + r() * 0.3; pts.push([8, s * 1.1, s * 0.8, s, 0.3, 0, Math.sin(a) * d, -0.02 + s * 0.5, Math.cos(a) * d, r() * 6]); }
    return flatBottom(rockBuilder(321, { pts, jitter: 0.22, col: coralCol }).geometry(), 0);
  };
  defs.coralB = () => flatBottom(rockBuilder(322, { pts: [[14, 0.8, 0.5, 0.7, 0.25, 0.22, 0, 0, 0, 0]], jitter: 0.24, col: coralCol }).geometry(), -0.3);
  // limestone: beds. Slabs stacked with a little offset, bands of cream and grey, chipped corners
  const limeCol = (bands) => (v) => { const t = Math.floor((v.y + 0.5) / 0.3); return lerpC(C(bands[((t % bands.length) + bands.length) % bands.length]), C('#f1ede0'), Math.max(0, N(v.x * 2, v.z * 2 + t)) * 0.25, tc); };
  defs.limeA = () => {
    const b = new Builder(331), rng = b.rng, col = limeCol(['#d8d2c0', '#c6bfaa', '#e6e1d2']);
    let y = -0.45;
    for (let i = 0; i < 3; i++) {
      const th = 0.32 + rng() * 0.2, w = 0.95 - i * 0.12 + rng() * 0.15, d = 0.8 - i * 0.1 + rng() * 0.15, P = [];
      for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) P.push(new V3(sx * w * (0.82 + 0.3 * rng()), y + sy * th * (0.9 + 0.2 * rng()), sz * d * (0.82 + 0.3 * rng())));
      b.add(geoOf(rockTris(P, rng, 0.08)), mat((rng() - 0.5) * 0.25, 0, (rng() - 0.5) * 0.25, 0, (rng() - 0.5) * 0.4, 0), col, { jitter: 0.12 });
      y += th * 0.98;
    }
    return b.geometry();
  };
  defs.limeB = () => {
    const b = new Builder(332), rng = b.rng, col = limeCol(['#e0dac8', '#cdc6b0']), P = [];
    for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) P.push(new V3(sx * 1.3 * (0.8 + 0.3 * rng()), -0.45 + sy * 0.36 * (0.85 + 0.3 * rng()), sz * 0.85 * (0.8 + 0.3 * rng())));
    b.add(geoOf(rockTris(P, rng, 0.06)), null, col, { jitter: 0.12 });
    const Q = []; for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) Q.push(new V3(sx * 0.6, -0.1 + sy * 0.3, sz * 0.45));
    b.add(geoOf(rockTris(Q, rng, 0.07)), mat(0.35, 0, -0.2, 0, 0.5, 0), col, { jitter: 0.12 });
    for (let i = 0; i < 2; i++) b.add(geoOf(rockTris(blobPts(rng, 8, 0.2, 0.14, 0.17, 0.3), rng, 0.1)), mat(-0.7 + i * 1.2, -0.28, 0.5 - i * 0.9, 0, rng() * 6, 0), C('#38383c'), { jitter: 0.2 });
    return b.geometry();
  };
  defs.limeALo = () => unchip(defs.limeA()); defs.limeBLo = () => unchip(defs.limeB());
  return defs;
}
// the kinds are declared by shore.js when it registers the keys

// ───────────────────────── placing ─────────────────────────
const PALETTE = { basalt: [0.2, 0.1], granite: [0.12, 0.1], coral: [0.1, 0.08], limestone: [0.08, 0.06] };
export function rockKey(kit, rng) { const k = ROCK_KITS[kit]; return k[rng() < 0.66 ? 0 : 1]; }
export function rockTint(kit, rng, pale = 0, out = new THREE.Color()) {
  const [spread, warm] = PALETTE[kit] ?? [0.12, 0.08], b = 1 + (rng() - 0.5) * 2 * spread, w = (rng() - 0.5) * 2 * warm;
  out.setRGB(b * (1 + w), b * (1 + w * 0.2), b * (1 - w)); if (pale) out.lerp(new THREE.Color(1.15, 1.15, 1.12), pale); return out;
}
export function placeRock(sc, H, kit, x, z, rng, o = {}) {
  const key = o.key ?? rockKey(kit, rng), s = o.s ?? 0.5 + Math.pow(rng(), 2.2) * 2.1, sy = (o.flat ?? 0.7 + rng() * 0.5), sx = 1 + rng() * 0.35;
  sc.addOn(H, key, x, z, { ry: o.ry ?? rng() * TAU, s, sx, sy, sz: 1 + rng() * 0.2, c: o.c ?? rockTint(kit, rng, o.pale ?? 0), sink: o.sink, slopeK: o.slopeK, dy: o.dy });
  return { key, s, r: s * 0.95, x, z };
}
export function rockCluster(sc, H, kit, rng, x, z, o = {}) {
  const n = o.n ?? 4, big = o.big ?? 1.6, spread = o.spread ?? 3, out = [];
  out.push(placeRock(sc, H, kit, x, z, rng, { s: big, sink: o.sink, pale: o.pale }));
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU, d = big * 0.9 + rng() * spread, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, s = big * (0.2 + rng() * 0.45);
    out.push(placeRock(sc, H, kit, px, pz, rng, { s, sink: o.sink, pale: o.pale }));
    if (rng() < (o.gravel ?? 0.5)) sc.addOn(H, 'pebbles', px + Math.sin(a + 1) * s * 1.2, pz + Math.cos(a + 1) * s * 1.2, { ry: rng() * TAU, s: 0.8 + rng() * 0.8, c: rockTint(kit, rng, o.pale ?? 0) });
  }
  return out;
}
