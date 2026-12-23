// Tidewright: what lives on the hard ground under the north's cold water, seen on a dive: boulders with a pink crust, and on them soft corals
// (dead man's fingers), dahlia anemones, green urchins and starfish, with oarweed and red weed where the light reaches. Dressing only: nothing here
// can be caught, taken or bumped. It is the same scene everywhere hard: the walls' foot, the Sill, the skerries, round the Kenwyn; the
// kelp forest (kelp.js) has its own floor and gets only the small life. Nothing is drawn or worked out unless the camera is under water.
//   installFloor(ctx) -> { update, hide, dispose, stats }   a region system (systems.js)
//   floorPlan(ground, ix, iz, kelp)  -> the things of one cell (pure: the same on every visit and for everyone)
import { SEA } from '../../sealevel.js';   // the tide: SEA.y, the level of the sea now
import * as THREE from 'three';
import { makeToonMaterial, twinMaterial, SHARED } from '../../shared.js';
import { mulberry, N, sm, TAU } from '../../islands/common.js';
import * as S from '../../shore.js';

export const FLOOR = { cell: 11, reach: 44, fade: 9, cap: { rock: 105, weed: 120, red: 85, hand: 170, dahlia: 85, urchin: 45, star: 45 }, deep: 70 };
const C = S.C, V = THREE.Vector3;

// ---- the shapes (one unit each, foot at the origin, y up), vertex-coloured -------------------------------------------------------
class Shape {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, ca, cb = ca, cc = cb) { for (const [q, k] of [[a, ca], [b, cb], [c, cc]]) { this.p.push(q[0], q[1], q[2]); this.c.push(k.r, k.g, k.b); } }
  /** A lathe-like tube through rings [{ y, r, x, z, c }], closed at the top. */
  tube(rings, n) {
    const at = (R, i) => { const a = (i / n) * TAU; return [(R.x || 0) + Math.sin(a) * R.r, R.y, (R.z || 0) + Math.cos(a) * R.r]; };
    for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) { const A = rings[k], B = rings[k + 1], a = at(A, i), b = at(A, i + 1), c = at(B, i + 1), d = at(B, i); if (A.r > 0) this.tri(a, b, c, A.c, A.c, B.c); if (B.r > 0) this.tri(a, c, d, A.c, B.c, B.c); }
  }
  done(normalUp = false) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals();
    if (normalUp) { const q = g.attributes.normal; for (let i = 0; i < q.count; i++) q.setXYZ(i, 0, 1, 0); } return g; }
}
function rockShape() {   // a split boulder, flat on its joints, its upper faces crusted pink
  const g0 = new THREE.IcosahedronGeometry(1, 1), q = g0.attributes.position, s = new Shape(), cuts = [[0.2, 1, 0.1, 0.62], [1, 0.25, 0.3, 0.74], [-0.8, 0.3, 0.7, 0.78], [-0.3, 0.2, -1, 0.72], [0.7, -0.1, -0.8, 0.82]].map(([x, y, z, d]) => ({ n: new V(x, y, z).normalize(), d }));
  const v = new V(), pt = (i) => { v.fromBufferAttribute(q, i); const k = 1 + 0.12 * N(v.x * 2.1 + 3, v.z * 2.3 + v.y * 1.7); v.multiplyScalar(k); for (const c of cuts) { const o = v.dot(c.n) - c.d; if (o > 0) v.addScaledVector(c.n, -o); } return [v.x, v.y * 0.8 + 0.12, v.z]; };
  const dark = C('#33383a'), mid = C('#565c5c'), crust = C('#7c525f'), pale = C('#646a68');
  for (let i = 0; i < q.count; i += 3) { const a = pt(i), b = pt(i + 1), c = pt(i + 2), y = (a[1] + b[1] + c[1]) / 3, r = N((a[0] + b[0] + c[0]) * 0.55 + 7, (a[2] + b[2] + c[2]) * 0.55 + y), k = y < 0.05 ? dark : y > 0.2 && r > 0.12 ? crust : r < -0.2 ? pale : mid; s.tri(a, b, c, k); }   // (the crust in patches over neighbouring faces)
  g0.dispose(); return s.done();
}
const blade = (s, a, len, w, bend, lo, hi, seg = 4, y0 = 0) => {   // one ribbon leaning out from the foot, both faces by the material
  let L = null; for (let i = 0; i <= seg; i++) { const t = i / seg, r = bend * t * t * len, y = y0 + len * (t - 0.28 * bend * t * t), ww = w * (0.35 + 1.5 * t * (1 - t) * 1.8) * (i === seg ? 0.15 : 1), c = lo.clone().lerp(hi, t);
    const cx = Math.sin(a) * r, cz = Math.cos(a) * r, ux = Math.cos(a) * ww, uz = -Math.sin(a) * ww, P = [[cx - ux, y, cz - uz], [cx + ux, y, cz + uz], c]; if (L) { s.tri(L[0], L[1], P[1], L[2], L[2], c); s.tri(L[0], P[1], P[0], L[2], c, c); } L = P; } };
function weedShape() { const s = new Shape(), lo = C('#5a4622'), hi = C('#a8863a'); s.tube([{ y: 0, r: 0.035, c: lo }, { y: 0.34, r: 0.02, c: lo }], 4); for (let i = 0; i < 6; i++) blade(s, i * 1.05 + 0.3, 0.62 + 0.12 * (i % 3), 0.075, 0.5 + 0.1 * (i % 2), lo, hi, 4, 0.3); return s.done(true); }
function redShape() { const s = new Shape(), lo = C('#5c2230'), hi = C('#b0505a'); for (let i = 0; i < 8; i++) blade(s, i * 0.79, 0.7 + 0.3 * Math.abs(Math.sin(i * 7.1)), 0.09, 0.4 + 0.35 * Math.abs(Math.sin(i * 3.3)), lo, hi, 2); return s.done(true); }
function handShape() {   // dead man's fingers: a thick foot and soft blunt lobes, fuzzy pale tips
  const s = new Shape(), lo = C('#b9a58e'), hi = C('#f4ead8'); s.tube([{ y: 0, r: 0.3, c: lo }, { y: 0.22, r: 0.26, c: lo }, { y: 0.4, r: 0.1, c: lo }, { y: 0.42, r: 0, c: lo }], 6);
  for (const [x, z, h, r] of [[0.02, 0.03, 1, 0.13], [0.2, 0.05, 0.78, 0.11], [-0.18, 0.08, 0.84, 0.115], [0.03, -0.2, 0.7, 0.1], [-0.12, -0.14, 0.58, 0.09]]) s.tube([{ y: 0.15, r: r * 0.8, x: x * 0.6, z: z * 0.6, c: lo }, { y: h * 0.7, r, x: x * 1.3, z: z * 1.3, c: hi }, { y: h * 0.93, r: r * 0.8, x: x * 1.5, z: z * 1.5, c: hi }, { y: h, r: 0, x: x * 1.5, z: z * 1.5, c: hi }], 5);
  return s.done();
}
function dahliaShape() {   // a dahlia anemone: a squat column, a broad disc and two rows of stubby banded tentacles
  const s = new Shape(), col = C('#7a3a34'), disc = C('#c8785a'), t0 = C('#d9705a'), t1 = C('#f6dccb'); s.tube([{ y: 0, r: 0.4, c: col }, { y: 0.3, r: 0.36, c: col }, { y: 0.36, r: 0.42, c: disc }, { y: 0.32, r: 0, c: disc }], 9);
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 12; i++) { const a = (i + ring * 0.5) / 12 * TAU, r0 = ring ? 0.27 : 0.4, r1 = ring ? 0.42 : 0.82, y1 = ring ? 0.72 : 0.52, w = 0.055, x = Math.sin(a), z = Math.cos(a), ux = z * w, uz = -x * w, top = [x * r1, y1, z * r1];
    const A = [x * r0 - ux, 0.33, z * r0 - uz], B = [x * r0 + ux, 0.33, z * r0 + uz], D = [x * (r0 + 0.02), 0.45, z * (r0 + 0.02)]; s.tri(A, B, top, t0, t0, t1); s.tri(B, D, top, t0, t0, t1); s.tri(D, A, top, t0, t0, t1); }
  return s.done();
}
function urchinShape() { const s = new Shape(), body = C('#5e7434'), tip = C('#a9b878'); s.tube([{ y: 0, r: 0.5, c: body }, { y: 0.32, r: 0.62, c: body }, { y: 0.6, r: 0.4, c: body }, { y: 0.7, r: 0, c: body }], 8);
  for (let i = 0; i < 34; i++) { const u = (i + 0.5) / 34, e = Math.asin(1 - 0.95 * u), a = i * 2.39996, x = Math.cos(e) * Math.sin(a), y = Math.sin(e), z = Math.cos(e) * Math.cos(a), w = 0.045, b = [x * 0.55, 0.12 + y * 0.52, z * 0.55]; s.tri([b[0] - z * w, b[1], b[2] + x * w], [b[0] + z * w, b[1], b[2] - x * w], [x * 1.02, 0.16 + y * 0.98, z * 1.02], body, body, tip); }
  return s.done(); }
function starShape() { const s = new Shape(), top = C('#c8693a'), rim = C('#8e4426'), mid = [0, 0.17, 0]; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, b = a + TAU / 10, d = a - TAU / 10, bend = 0.12 * Math.sin(i * 2.3), T = [Math.sin(a + bend), 0.03, Math.cos(a + bend)], M = [Math.sin(a) * 0.5, 0.13, Math.cos(a) * 0.5], p = [Math.sin(b) * 0.27, 0.02, Math.cos(b) * 0.27], q = [Math.sin(d) * 0.27, 0.02, Math.cos(d) * 0.27];
  s.tri(q, M, mid, rim, top, top); s.tri(M, p, mid, top, rim, top); s.tri(q, T, M, rim, rim, top); s.tri(T, p, M, rim, rim, top); } return s.done(); }
function plumeShape() {   // a plumose anemone: a tall smooth trunk and a full frilled crown, the flower of every northern wreck
  const s = new Shape(), lo = C('#b9ab98'), mid = C('#e6dccb'), hi = C('#fbf6ea'); s.tube([{ y: 0, r: 0.3, c: lo }, { y: 0.1, r: 0.19, c: lo }, { y: 0.62, r: 0.17, c: mid }, { y: 0.72, r: 0.26, c: mid }], 7);
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, x = Math.sin(a) * 0.24, z = Math.cos(a) * 0.24; s.tube([{ y: 0.64, r: 0.05, x: x * 0.5, z: z * 0.5, c: mid }, { y: 0.8, r: 0.17, x: x * 1.25, z: z * 1.25, c: hi }, { y: 0.95, r: 0.13, x: x * 1.15, z: z * 1.15, c: hi }, { y: 1.0, r: 0, x: x * 1.05, z: z * 1.05, c: hi }], 5); }
  s.tube([{ y: 0.8, r: 0.16, c: hi }, { y: 1.0, r: 0.15, c: hi }, { y: 1.08, r: 0, c: hi }], 5); return s.done();
}
const SHAPES = { rock: rockShape, weed: weedShape, red: redShape, hand: handShape, dahlia: dahliaShape, urchin: urchinShape, star: starShape };   // (the floor's; the wreck's plume is made in dressWreck)
let PLUME = null;
let GEO = null, SWAY = null; const geos = () => (GEO ??= Object.fromEntries(Object.entries(SHAPES).map(([k, f]) => [k, f()])));
/** The weed's material: the surge rocks it, more toward the tips. */
function sway() {
  return (SWAY ??= makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'north-weed', onShader: (sh) => { sh.uniforms.uNwT = SHARED.time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uNwT;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { float nwP = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.27, nwK = position.y * position.y; transformed.x += nwK * (0.17 * sin(uNwT * 0.9 + nwP) + 0.05 * sin(uNwT * 2.3 + nwP * 3.0)); transformed.z += nwK * 0.11 * sin(uNwT * 0.7 + nwP * 1.7); }
      #endif`); } }));
}
const matOf = (k) => (k === 'weed' || k === 'red' ? sway() : twinMaterial(S.mats().solid, 'icol'));
let WARM = null;
/** For the package's warm list: the weed's program, linked at sea. */
export function floorWarm() { if (!WARM) { WARM = new THREE.InstancedMesh(geos().red, sway(), 1); WARM.setColorAt(0, C('#ffffff')); WARM.name = 'north-floor-warm'; } return [WARM]; }

// ---- where things are ------------------------------------------------------------------------------------------------------------
const TINTS = { hand: ['#ffffff', '#ffb27a', '#ffffff', '#f2d6b8'], dahlia: ['#ffffff', '#e8a0a8', '#d8c0a0', '#c06a78'], star: ['#ffffff', '#c890b0', '#e8c090'], urchin: ['#ffffff', '#d8e0c0'], red: ['#ffffff', '#d8a0a0'], weed: ['#ffffff', '#c8c8a0'], rock: ['#ffffff', '#d8dcdc', '#b8b8b4'] };
const UP = new V(0, 1, 0), _n = new V(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new V(), _p = new V(), _m = new THREE.Matrix4(), _v = new V();
let TOPS = null;   // where on the unit boulder an animal can sit: upper faces' middles and normals
function tops() { if (TOPS) return TOPS; TOPS = []; const g = geos().rock, p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i += 3) { const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3; if (n.getY(i) > 0.1 && y > 0.1) TOPS.push({ x: (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y, z: (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, nx: n.getX(i), ny: n.getY(i), nz: n.getZ(i) }); } return TOPS; }
const seedOf = (ix, iz) => (Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ 0x3f0e1) >>> 0;
/** One cell's things: [{ k, m (Matrix4), c (Color) }]. ground(x, z): the floor's height. kelp(x, z): 0..1, inside the kelp forest. */
export function floorPlan(ground, ix, iz, kelp = () => 0) {
  const out = [], L = FLOOR.cell, r = mulberry(seedOf(ix, iz)), put = (k, x, y, z, n, ry, sx, sy = sx, sz = sx) => { _q.setFromUnitVectors(UP, n).multiply(_r.setFromAxisAngle(UP, ry)); const c = C(TINTS[k][Math.floor(r() * TINTS[k].length)]).multiplyScalar(0.82 + 0.36 * r()); out.push({ k, x, y, z, m: new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)), c }); };
  const cx = (ix + 0.5) * L, cz = (iz + 0.5) * L, g0 = ground(cx, cz); if (!Number.isFinite(g0)) return out;
  const slope = Math.hypot(ground(cx + 3, cz) - ground(cx - 3, cz), ground(cx, cz + 3) - ground(cx, cz - 3)) / 6, kf = kelp(cx, cz), span = slope * L * 0.6, face = Math.min(3, Math.hypot(1, slope));
  if (g0 - span > -1.6 || g0 + span < -FLOOR.deep) return out;   // (face: a cell of a wall has that much more rock than one of the flat)
  const hard = Math.min(1, sm(0.12, 0.45, slope) + sm(-0.05, 0.4, N(cx * 0.021 + 5.1, cz * 0.021 - 2.7)) * 0.85 + 0.45 * sm(0.14, 0.4, N(cx * 0.047 - 9.3, cz * 0.047 + 4.4)) + 0.06), nR = Math.round((0.7 + 4.4 * hard) * (0.5 + r()) * (1 - 0.7 * kf));
  const nrm = (x, z) => _n.set(ground(x - 0.6, z) - ground(x + 0.6, z), 1.2, ground(x, z - 0.6) - ground(x, z + 0.6)).normalize().clone();
  const animal = (x, y, z, n, big = 1) => { const lit = sm(-22, -9, y), q = r(); if (q < 0.34 * lit) put('red', x, y, z, n, r() * TAU, 0.3 + 0.28 * r()); else if (q < 0.62) put('hand', x, y, z, n, r() * TAU, (0.22 + 0.24 * r()) * big); else if (q < 0.84) put('dahlia', x, y, z, n, r() * TAU, (0.17 + 0.17 * r()) * big); else if (q < 0.95) put('urchin', x, y, z, n, r() * TAU, 0.1 + 0.07 * r()); else put('star', x, y, z, n, r() * TAU, 0.19 + 0.14 * r()); };
  for (let i = 0; i < nR; i++) {
    const x = (ix + r()) * L, z = (iz + r()) * L, y = ground(x, z); if (!(y < -1.8)) continue;
    const n = nrm(x, z), big = Math.pow(r(), 2.2), R = 0.32 + 1.35 * big, ry = r() * TAU, sy = R * (0.65 + 0.4 * r()), sx = R * (0.9 + 0.5 * r()); n.lerp(UP, 0.5).normalize(); put('rock', x, y - R * 0.16, z, n, ry, sx, sy, R);
    const M = out[out.length - 1].m.clone(), T = tops(), many = Math.round((2.5 + 5 * r()) * (0.6 + R)); let at = (r() * T.length) | 0;
    for (let j = 0; j < many; j++) { at = (at + 1 + ((r() * 5) | 0)) % T.length; const t = T[at]; _v.set(t.x, t.y, t.z).applyMatrix4(M); const nn = new V(t.nx / sx, t.ny / sy, t.nz / R).applyQuaternion(_q.setFromRotationMatrix(new THREE.Matrix4().extractRotation(M))).normalize(); animal(_v.x, _v.y - 0.01, _v.z, nn, 1); }
    if (y > -15 && r() < 0.6 * (1 - kf)) { const t = T[(r() * T.length) | 0]; _v.set(t.x, t.y, t.z).applyMatrix4(M); put('weed', _v.x, _v.y - 0.02, _v.z, UP, r() * TAU, 0.9 + 0.9 * r()); }
  }
  // a steep wall breaks into ledges: long flat blocks standing out of it along its own line, each with its crowd on top
  const st = sm(0.4, 0.8, slope), nL = Math.round(st * (1.1 + 1.4 * r()) * face);
  for (let i = 0; i < nL; i++) {
    const x = (ix + r()) * L, z = (iz + r()) * L, y = ground(x, z); if (!(y < -2.4)) continue;
    const n = nrm(x, z), ry = Math.atan2(n.x, n.z), W = 1.5 + 2.6 * r() * r(), D = 0.8 + 0.7 * r(), H = 0.38 + 0.4 * r(); put('rock', x, y - H * 0.3, z, UP, ry + 0.3 * (r() - 0.5), W, H, D);
    const M = out[out.length - 1].m.clone(), T = tops().filter((t) => t.ny > 0.45 && t.z > -0.35), many = Math.round(W * (2.2 + 2.4 * r())), one = r() < 0.7 ? (r() < 0.62 ? 'hand' : 'dahlia') : null, tone = one ? Math.floor(r() * TINTS[one].length) : 0;
    for (let j = 0; j < many; j++) { const t = T[(r() * T.length) | 0]; _v.set(t.x + 0.2 * (r() - 0.5), t.y, t.z + 0.2 * (r() - 0.5)).applyMatrix4(M); if (one && r() < 0.8) { put(one, _v.x, _v.y - 0.03, _v.z, UP, r() * TAU, (one === 'hand' ? 0.4 + 0.34 * r() : 0.3 + 0.2 * r())); out[out.length - 1].c.set(TINTS[one][tone]); } else animal(_v.x, _v.y - 0.02, _v.z, UP, 1.25); }
  }
  const nG = Math.round((2 + 11 * hard * (0.4 + 0.6 * r()) + 2 * r() - 5 * hard * sm(0.45, 0.9, slope)) * face);   // and on the ground itself: weed and red tufts on hard ground, starfish and urchins on any
  for (let i = 0; i < nG; i++) { const x = (ix + r()) * L, z = (iz + r()) * L, y = ground(x, z); if (!(y < -1.8)) continue; const n = nrm(x, z);
    if (r() < 0.25 + 0.6 * hard) { if (y > -15 && r() < 0.5 * (1 - kf)) put('weed', x, y - 0.03, z, UP, r() * TAU, 0.8 + 0.8 * r()); else animal(x, y - 0.01, z, n); } else put(r() < 0.6 ? 'star' : 'urchin', x, y, z, n, r() * TAU, r() < 0.5 ? 0.2 : 0.14); }
  // the walls carry colonies: soft corals or anemones in a crowd, big enough to read across the water, and higher up a stand of weed
  const nC = Math.round(st * (1.6 + 1.6 * r()) * face);
  for (let i = 0; i < nC; i++) {
    const X = (ix + r()) * L, Z = (iz + r()) * L, Y = ground(X, Z), q = r(), k = Y > -13 && q < 0.4 * (1 - kf) ? 'weed' : q < 0.8 ? 'hand' : 'dahlia', rad = 1 + 1.1 * r(), m = 5 + Math.floor(r() * 5), tone = Math.floor(r() * TINTS[k].length);
    for (let j = 0; j < m; j++) { const a = j * 2.39996 + r(), d = rad * Math.sqrt((j + 0.5) / m), x = X + Math.sin(a) * d, z = Z + Math.cos(a) * d, y = ground(x, z); if (!(y < -1.8)) continue; const n = nrm(x, z), e = 1.15 - 0.45 * d / rad;
      put(k, x, y - 0.02, z, k === 'weed' ? n.lerp(UP, 0.7).normalize() : n, r() * TAU, k === 'weed' ? (1 + 0.7 * r()) * e : k === 'hand' ? (0.46 + 0.32 * r()) * e : (0.34 + 0.18 * r()) * e); out[out.length - 1].c.set(TINTS[k][tone]); }
  }
  return out;
}

/**
 * The growth of a wreck in this water: where zones.js would set a reef's fans, sponges and crusts, soft corals, plumose anemones and pink, white
 * and rust crusts sit instead, a crowd to each. w: zones.js's wreck, just built (onWreck 'in'); its own growth meshes are taken away.
 */
export function dressWreck(w) {
  if (!w || w.id !== 'north-trawler' || !w.group || !w.growth || w.coldGrowth) return null;
  const r = mulberry((w.seed || 1) * 13 + 5), lists = { hand: [], plume: [], dahlia: [], crust: [] }, col = new THREE.Color(), pos = new V(), q = new THREE.Quaternion(), sc = new V(), m = new THREE.Matrix4();
  const put = (k, x, y, z, s, sy, pal, lean = 0.3) => { q.setFromEuler(new THREE.Euler((r() - 0.5) * lean, r() * TAU, (r() - 0.5) * lean)); lists[k].push([new THREE.Matrix4().compose(new V(x, y, z), q, new V(s, sy, s)), C(pal[(r() * pal.length) | 0]).multiplyScalar(0.9 + 0.3 * r())]); };
  for (const im of w.growth) { const kind = im.name.slice(im.name.lastIndexOf('-') + 1);
    for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); m.decompose(pos, q, sc);
      if (kind === 'encrust') { lists.crust.push([m.clone(), C(['#a85c70', '#c9a08c', '#b0552e', '#d8cdb8', '#8c4258'][(r() * 5) | 0])]); if (r() < 0.4) put('hand', pos.x, pos.y + 0.02, pos.z, 0.3 + 0.25 * r(), 0.3 + 0.2 * r(), TINTS.hand); continue; }
      const k = kind === 'fan' ? 'plume' : r() < 0.7 ? 'hand' : 'dahlia', n = k === 'dahlia' ? 1 : 3 + ((r() * 3) | 0), tone = k === 'plume' ? [r() < 0.6 ? '#ffffff' : r() < 0.6 ? '#f0a860' : '#b98a6a'] : k === 'hand' ? [TINTS.hand[(r() * 4) | 0]] : TINTS.dahlia;
      for (let j = 0; j < n; j++) { const a = j * 2.4 + r(), d = j ? 0.2 + 0.16 * j * r() : 0, s = k === 'plume' ? 0.5 + 0.55 * r() : 0.4 + 0.3 * r(); put(k, pos.x + Math.sin(a) * d, pos.y - (j ? 0.05 : 0), pos.z + Math.cos(a) * d, k === 'plume' ? s * 0.8 : s, s, tone); } } }
  const crustGeo = w.growth.find((im) => /encrust$/.test(im.name))?.geometry; for (const im of w.growth) { w.group.remove(im); im.dispose(); } w.growth = []; let tris = 0;
  for (const [k, L] of Object.entries(lists)) { const g = k === 'crust' ? crustGeo : k === 'plume' ? (PLUME ??= plumeShape()) : geos()[k]; if (!L.length || !g) continue;
    const im = new THREE.InstancedMesh(g, matOf(k), L.length); im.name = 'north-wreck-' + k; L.forEach(([M, c], i) => { im.setMatrixAt(i, M); im.setColorAt(i, col.copy(c)); }); im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere(); w.group.add(im); w.growth.push(im); tris += L.length * (g.index ? g.index.count : g.attributes.position.count) / 3; }
  w.coldGrowth = true; return { tris, n: Object.fromEntries(Object.entries(lists).map(([k, L]) => [k, L.length])) };
}

export function installFloor(ctx = {}) {
  const { scene = null, camera = null, world = null, kelpAt = () => 0 } = ctx, none = { update() {}, hide() {}, dispose() {}, stats: {} };
  if (!scene || !camera || !world || typeof world.groundAt !== 'function') return none;
  const offWreck = ctx.zones?.onWreck?.((w, ev) => { if (ev === 'in') { w.coldGrowth = false; dressWreck(w); } });
  const ground = (x, z) => world.groundAt(x, z), F = FLOOR, cells = new Map(), stats = { cells: 0, shown: 0, tris: 0, on: false };
  let ims = null, group = null, hidden = false, lx = NaN, lz = NaN, dirty = false;
  function make() { group = new THREE.Group(); group.name = 'north-floor'; ims = {}; for (const k of Object.keys(SHAPES)) { const im = new THREE.InstancedMesh(geos()[k], matOf(k), F.cap[k]); im.name = 'north-floor-' + k; im.setColorAt(0, C('#ffffff')); im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; ims[k] = im; group.add(im); } scene.add(group); }
  function fill(x, z) {   // the nearest things of each kind, small at the edge of sight so none pops in
    const near = {}; for (const k in ims) near[k] = [];
    for (const c of cells.values()) for (const o of c) { const d = Math.hypot(o.x - x, o.z - z); if (d < F.reach) near[o.k].push([d, o]); }
    stats.shown = stats.tris = 0;
    for (const k in ims) { const im = ims[k], L = near[k], max = F.cap[k]; let edge = F.reach; if (L.length > max) { L.sort((a, b) => a[0] - b[0]); edge = L[max][0]; L.length = max; }
      for (let i = 0; i < L.length; i++) { const [d, o] = L[i], s = 1 - sm(edge - Math.min(F.fade, edge * 0.22), edge, d); _m.copy(o.m); if (s < 1) _m.scale(_s.set(s, s, s)); im.setMatrixAt(i, _m); im.setColorAt(i, o.c); }
      im.count = L.length; im.visible = L.length > 0; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; stats.shown += L.length; stats.tris += L.length * im.geometry.attributes.position.count / 3; }
  }
  return {
    stats,
    update() {
      const p = camera.position, on = !hidden && p.y < SEA.y + 0.2 && ground(p.x, p.z) < -1; stats.on = on;
      if (!on) { if (group) group.visible = false; return; }
      if (!group) make(); group.visible = true;
      const L = F.cell, n = Math.ceil(F.reach / L), ix = Math.floor(p.x / L), iz = Math.floor(p.z / L); let left = 2;   // (up to two cells a frame, nearest first)
      for (let r = 0; r <= n && left > 0; r++) for (let a = -r; a <= r && left > 0; a++) for (let b = -r; b <= r && left > 0; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const k = (ix + a) + ',' + (iz + b); if (cells.has(k)) continue; cells.set(k, floorPlan(ground, ix + a, iz + b, kelpAt)); left--; dirty = true; }
      if (cells.size > 220) for (const k of cells.keys()) { const [a, b] = k.split(','); if (Math.abs(a - ix) > n + 2 || Math.abs(b - iz) > n + 2) cells.delete(k); }
      if (dirty && left > 0 || !(Math.hypot(p.x - lx, p.z - lz) < 2)) { fill(p.x, p.z); lx = p.x; lz = p.z; dirty = left <= 0; }
      stats.cells = cells.size;
    },
    hide(v = true) { hidden = !!v; if (hidden && group) group.visible = false; },
    dispose() { offWreck?.(); if (group) { scene.remove(group); for (const k in ims) ims[k].dispose(); group = ims = null; } cells.clear(); },
  };
}
