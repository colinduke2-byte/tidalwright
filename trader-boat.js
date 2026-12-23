// A small two-masted trading ketch for the sails you meet between the islands (town.js).
// One lofted hull (sheer, tumblehome-free topsides, stripe, antifouling, wet line, planked deck, deckhouse), two cambered
// sails and a jib, each sail on its own pivot so it can swing to leeward, and a lantern pair that glows at night.
// Local frame: +z is forward, +y up, the waterline is y = 0, the boat is about 11.6 m long.
//
// Phase 7 (traders.js): buildFarTrader below is the cheap far version of a real trading ship. It takes the ship builder's
// own numbers for her kind (ship.js RIG[tier]: hull lines, houses, masts, headsails), so the far shape has the hull
// length, mast count and sail plan of the full model that replaces it up close: one draw call (two with her lights), about 700 triangles.
import * as THREE from 'three';
import * as S from './shore.js';
import { makeToonMaterial } from './shared.js';

const V3 = THREE.Vector3, C = (h) => new THREE.Color(h);
export const TRADER = { len: 11.6, zBow: 6.0, zStern: -5.6, beam: 2.1 };

/** Concatenate vertex-coloured geometries (indexed or not) into one, so a ship costs few draw calls. */
function mergeGeos(list) {
  const pos = [], col = [], nor = [], idx = []; let off = 0;
  for (const g of list) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    for (let i = 0; i < n; i++) { for (const [arr, name] of [[pos, 'position'], [col, 'color'], [nor, 'normal']]) { const a = g.attributes[name]; arr.push(a.getX(i), a.getY(i), a.getZ(i)); } }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); else for (let i = 0; i < n; i++) idx.push(off + i);
    off += n; g.dispose();
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); m.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); m.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); m.setIndex(idx);
  return m;
}

// A boat's hull and her swinging sails in one mesh: one draw call in each pass, where the hull and each sail on its pivot were
// a draw call of their own (five a ketch with her lamps in the main pass and the water's mirror). The same idea as the player's
// sails (ship.js makeSailBatch), for vertex-coloured parts. Each part keeps a pivot (an empty Group beside the batch, in the
// same parent) that is swung, flipped and hidden as before; swingSync copies each part, in its pivot's frame, into the batch.
// It is called from the update path (trimTrader, and by the owner after changing a pivot), and once here after building, never
// from a render hook (three uploads the buffers before those run). A part only moves when its pivot did. A hidden part's
// points all go to its pivot, so it draws nothing. A pivot with a mirror in it (scale.x = -1) gets its triangles' winding
// turned, as three turns the front face of a mirrored mesh, so the double-sided cloth is lit the same side as before.
//   fixed: geometry in the parent's frame; parts: [{ g: pivot Group, geo: geometry in the pivot's frame }].
function swingBatch(fixed, parts, material, name) {
  const counts = [fixed, ...parts.map((p) => p.geo)].map((g) => [g.attributes.position.count, g.index ? g.index.count : g.attributes.position.count]);
  const geo = mergeGeos([fixed, ...parts.map((p) => p.geo)]);
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index.array;
  geo.attributes.position.setUsage(THREE.DynamicDrawUsage); geo.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  let v0 = counts[0][0], i0 = counts[0][1];
  const B = parts.map((p, k) => {
    const [n, ni] = counts[k + 1], q = { g: p.g, v0, n, i0, ni, pos: P.slice(v0 * 3, (v0 + n) * 3), nor: N.slice(v0 * 3, (v0 + n) * 3), idx: I.slice(i0, i0 + ni), key: new Float64Array(16).fill(NaN), on: null, flip: false };
    v0 += n; i0 += ni; return q;
  });
  // a bounding sphere that holds every part however its pivot turns about the vertical or flips across it
  geo.computeBoundingSphere(); const c = geo.boundingSphere.center; let r = geo.boundingSphere.radius;
  { const box = new THREE.Box3().setFromBufferAttribute(new THREE.BufferAttribute(P.subarray(0, counts[0][0] * 3), 3)); box.getCenter(c);
    r = 0; for (let i = 0; i < counts[0][0] * 3; i += 3) r = Math.max(r, Math.hypot(P[i] - c.x, P[i + 1] - c.y, P[i + 2] - c.z));
    for (const q of B) { const g = q.g.position, hz = Math.hypot(g.x - c.x, g.z - c.z);
      for (let i = 0; i < q.pos.length; i += 3) r = Math.max(r, Math.hypot(hz + Math.hypot(q.pos[i], q.pos[i + 2]), g.y + q.pos[i + 1] - c.y)); } }
  geo.boundingSphere.radius = r + 0.05;
  const mesh = new THREE.Mesh(geo, material); mesh.name = name; mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.raycast = () => {};   // nothing aims at it (the pivots' parts are drawn, never picked)
  mesh.userData.swing = B;
  return mesh;
}
const _swN = new THREE.Matrix3();
/** Copy each swinging part of a batch (swingBatch) whose pivot moved, flipped or was shown or hidden since the last copy. */
export function swingSync(mesh) {
  const B = mesh.userData.swing; if (!B) return;
  const geo = mesh.geometry, P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index.array;
  let moved = false, turned = false;
  for (const q of B) {
    const g = q.g; if (g.matrixAutoUpdate) g.updateMatrix();
    const e = g.matrix.elements, on = g.visible;
    let same = on === q.on; for (let k = 0; same && k < 16; k++) same = e[k] === q.key[k];
    if (same) continue;
    q.on = on; q.key.set(e); moved = true;
    const a = q.v0 * 3;
    if (!on) { for (let i = 0; i < q.n * 3; i += 3) { P[a + i] = e[12]; P[a + i + 1] = e[13]; P[a + i + 2] = e[14]; } continue; }
    _swN.getNormalMatrix(g.matrix); const m = _swN.elements, L = q.pos, LN = q.nor;
    for (let i = 0; i < q.n * 3; i += 3) {
      const x = L[i], y = L[i + 1], z = L[i + 2], u = LN[i], v = LN[i + 1], w = LN[i + 2], j = a + i;
      P[j] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[j + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[j + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const nx = m[0] * u + m[3] * v + m[6] * w, ny = m[1] * u + m[4] * v + m[7] * w, nz = m[2] * u + m[5] * v + m[8] * w, l = Math.hypot(nx, ny, nz) || 1;
      N[j] = nx / l; N[j + 1] = ny / l; N[j + 2] = nz / l;
    }
    const flip = g.matrix.determinant() < 0;
    if (flip !== q.flip) {
      q.flip = flip; turned = true;
      for (let t = 0; t < q.ni; t += 3) { I[q.i0 + t] = q.idx[t]; I[q.i0 + t + 1] = q.idx[t + (flip ? 2 : 1)]; I[q.i0 + t + 2] = q.idx[t + (flip ? 1 : 2)]; }
    }
  }
  if (moved) { geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true; }
  if (turned) geo.index.needsUpdate = true;
}

// Half-beam, sheer height and depth at u = 0 (transom) .. 1 (stem).
const half = (u) => TRADER.beam * (u < 0.4 ? 0.8 + 0.2 * Math.sin(Math.PI / 2 * u / 0.4) : Math.pow(Math.max(0.0, Math.cos(Math.PI / 2 * (u - 0.4) / 0.6)), 0.75)) + 0.02;
const sheer = (u) => 0.92 + 0.62 * u * u * u + 0.2 * (1 - u) * (1 - u);
const depth = (u) => 0.62 * Math.sin(Math.PI * (0.06 + 0.9 * u)) ** 0.7 + 0.12;

const lerp = (a, b, t) => a + (b - a) * t;
/** A smooth hull from a boat's own curves. H: { N, zS, zB, rake, rakeS, half(u), sheer(u), depth(u), bul, rows(u) }: rows are [half-breadth, y]
 * from the rail down to the keel, cols one colour between each two. The stem and the stern lean with height (rake, rakeS: m at the rail).
 * Each strip of colour is shaded round with the whole hull's own normals, so she is smooth along and round, and the paint lines stay sharp. */
function loft(H, cols, pos, clr, nor) {
  const R = H.rows(0).length, V = [], at = (i, j, sx) => {
    const u = i / H.N, r = H.rows(u)[j], z = lerp(H.zS, H.zB, u), top = H.sheer(u), k = (r[1] - 0.0) / top, e = u > 0.7 ? ((u - 0.7) / 0.3) ** 2 : 0, f = u < 0.25 ? ((0.25 - u) / 0.25) ** 2 : 0;
    return new V3(sx * r[0], r[1], z + (k - 1) * (H.rake * e - H.rakeS * f)); };
  for (let i = 0; i <= H.N; i++) { V.push([]); for (let j = 0; j < R; j++) V[i].push(at(i, j, 1)); }
  const NN = V.map((r) => r.map(() => new V3())), A = new V3(), B = new V3();
  for (let i = 0; i < H.N; i++) for (let j = 0; j + 1 < R; j++) { A.subVectors(V[i + 1][j + 1], V[i][j]); B.subVectors(V[i + 1][j], V[i][j + 1]); A.cross(B); if (A.x < 0) A.negate(); for (const [p, q] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) NN[p][q].add(A); }
  for (const r of NN) for (const n of r) n.normalize();
  const put = (i, j, sx, c) => { const v = V[i][j], n = NN[i][j]; pos.push(sx * v.x, v.y, v.z); nor.push(sx * n.x, n.y, n.z); clr.push(c.r, c.g, c.b); };
  for (let i = 0; i < H.N; i++) for (let j = 0; j + 1 < R; j++) for (const sx of [1, -1]) {
    const c = cols[j], q = [[i, j], [i, j + 1], [i + 1, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]; if (sx < 0) { q.reverse(); }
    for (const [p, k] of q) put(p, k, sx, c);
  }
  return V;
}
/** Flat-shaded quads and rods into the same lists. */
function sheet(pos, clr, nor) {
  const n = new V3(), e = new V3(), quad = (a, b, c, d, k) => { n.subVectors(b, a).cross(e.subVectors(d, a)).normalize(); for (const v of [a, b, c, a, c, d]) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); clr.push(k.r, k.g, k.b); } };
  const rod = (a, b, r, k, seg = 3, r2 = r) => { const d = new V3().subVectors(b, a).normalize(), x = new V3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), y = new V3().crossVectors(d, x);
    const ring = (o, q, rr) => { const w = q / seg * Math.PI * 2; return { p: new V3().copy(o).addScaledVector(x, rr * Math.cos(w)).addScaledVector(y, rr * Math.sin(w)), n: new V3().addScaledVector(x, Math.cos(w)).addScaledVector(y, Math.sin(w)) }; };
    for (let q = 0; q < seg; q++) { const A = ring(a, q, r), B = ring(a, q + 1, r), D = ring(b, q, r2), E = ring(b, q + 1, r2); for (const v of [A, B, E, A, E, D]) { pos.push(v.p.x, v.p.y, v.p.z); nor.push(v.n.x, v.n.y, v.n.z); clr.push(k.r, k.g, k.b); } } };
  return { quad, rod };
}
/** Bulwarks inside, their cap rail and the planked deck, along the top of a loft's own points V. drop: the deck below the rail, m. */
function topsides(K, V, col, drop, capW = 0.13) {
  const N = V.length - 1, P = (i, sx, dx, dy) => { const v = V[i][0]; return new V3(sx * Math.max(0.004, v.x + dx), v.y + dy, v.z); };
  // the foot of the bulwark: on the hull's own side at the deck's height, a plank's thickness in (a hull that tucks in or rakes there takes it with her)
  const F = V.map((v) => { const y = v[0].y - drop; let j = 0; while (j + 2 < v.length && v[j + 1].y > y) j++; const k = (v[j].y - y) / (v[j].y - v[j + 1].y); return new V3(Math.max(0.004, Math.min(v[0].x, lerp(v[j].x, v[j + 1].x, k)) - capW * 0.8), y, lerp(v[j].z, v[j + 1].z, k)); });
  for (let i = 0; i < N; i++) {
    for (const sx of [1, -1]) {
      const f = (k) => new V3(sx * F[k].x, F[k].y, F[k].z), q = (a, b, c, d, k) => (sx > 0 ? K.quad(a, b, c, d, k) : K.quad(d, c, b, a, k)), I = -capW * 0.8, o = capW * 0.35;
      q(P(i, sx, I, 0.03), P(i, sx, o, 0.03), P(i + 1, sx, o, 0.03), P(i + 1, sx, I, 0.03), col.rail);
      q(P(i, sx, o, 0.03), P(i, sx, o, -0.05), P(i + 1, sx, o, -0.05), P(i + 1, sx, o, 0.03), col.rail);
      q(f(i), P(i, sx, I, 0.03), P(i + 1, sx, I, 0.03), f(i + 1), col.inner);
    }
    const { x: xa, y: ya, z: za } = F[i], { x: xb, y: yb, z: zb } = F[i + 1];
    for (const [x0, x1, k] of [[-1, -0.5, col.deck], [-0.5, 0, col.deck2], [0, 0.5, col.deck], [0.5, 1, col.deck2]]) K.quad(new V3(x0 * xa, ya, za), new V3(x0 * xb, yb, zb), new V3(x1 * xb, yb, zb), new V3(x1 * xa, ya, za), k);
  }
}
const asGeo = (pos, clr, nor) => { const g = new THREE.BufferGeometry(); for (const [n, a] of [['position', pos], ['color', clr], ['normal', nor]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); return g; };

const BUL = 0.24;   // m: the ketch's rail above her deck
const KETCH = { N: 12, zS: TRADER.zStern, zB: TRADER.zBow, rake: 0.75, rakeS: 0.45, half, sheer: (u) => sheer(u) + BUL - 0.04,
  rows: (u) => { const w = half(u), t = sheer(u) + BUL - 0.04, d = depth(u), y = (k) => lerp(0.05, t, k); return [[w, t], [w * 1.03, y(0.78)], [w * 1.03, y(0.64)], [w * 0.97, 0.05], [w * 0.92, -0.1], [w * 0.66, -d * 0.62], [0.0, -d]]; } };
function hullGeometry(col) {
  const pos = [], clr = [], nor = [], K = sheet(pos, clr, nor), b = new S.Builder(3), cols = [col.top, col.stripe, col.top, col.wet, col.bottom, col.bottom];
  const V = loft(KETCH, cols, pos, clr, nor); topsides(K, V, col, BUL);
  const m = (v) => new V3(-v.x, v.y, v.z), T = V[0]; for (let j = 0; j < 6; j++) K.quad(T[j], m(T[j]), m(T[j + 1]), T[j + 1], cols[j]);   // the transom, raked with the stern
  K.quad(new V3(T[0].x, T[0].y, T[0].z + 0.02), new V3(T[0].x, T[0].y - BUL, T[0].z + 0.02), new V3(-T[0].x, T[0].y - BUL, T[0].z + 0.02), new V3(-T[0].x, T[0].y, T[0].z + 0.02), col.inner);
  K.rod(new V3(T[0].x, T[0].y, T[0].z), new V3(-T[0].x, T[0].y, T[0].z), 0.06, col.rail, 4);
  { const st = V[KETCH.N]; for (let j = 0; j < 5; j++) K.rod(st[j], st[j + 1], 0.05, col.rail, 4); }   // the stem post
  // the house: raised sides with three lights, a cambered roof with a varnished edge, a companion hatch; the cargo hatch under its cover
  const y0 = sheer(0.5) - 0.06, hz0 = -2.15, hz1 = 0.4, hw = 0.75, ht = 0.62, X = (x, y, z) => new V3(x, y0 + y, z);
  for (const s of [1, -1]) { const q = (a, c, d, e, k) => (s > 0 ? K.quad(a, c, d, e, k) : K.quad(e, d, c, a, k)); q(X(s * hw, 0, hz1), X(s * hw, 0, hz0), X(s * hw * 0.94, ht, hz0), X(s * hw * 0.94, ht, hz1), col.house);
    for (const z of [-1.7, -0.9, -0.1]) q(X(s * (hw * 0.975 + 0.012), 0.24, z + 0.2), X(s * (hw * 0.975 + 0.012), 0.24, z - 0.2), X(s * (hw * 0.95 + 0.012), 0.46, z - 0.2), X(s * (hw * 0.95 + 0.012), 0.46, z + 0.2), col.glass);
    q(X(s * 0.8, ht, hz1 + 0.07), X(s * 0.8, ht, hz0 - 0.07), X(0, ht + 0.12, hz0 - 0.07), X(0, ht + 0.12, hz1 + 0.07), col.roof); q(X(s * 0.8, ht - 0.07, hz1 + 0.07), X(s * 0.8, ht - 0.07, hz0 - 0.07), X(s * 0.8, ht, hz0 - 0.07), X(s * 0.8, ht, hz1 + 0.07), col.rail); }
  for (const [z, f] of [[hz1, 1], [hz0, -1]]) { const q = (a, c, d, e, k) => (f > 0 ? K.quad(a, c, d, e, k) : K.quad(e, d, c, a, k)); q(X(-hw, 0, z), X(hw, 0, z), X(hw * 0.94, ht, z), X(-hw * 0.94, ht, z), col.house); q(X(-0.8, ht - 0.07, z + f * 0.07), X(0.8, ht - 0.07, z + f * 0.07), X(0.8, ht + 0.03, z + f * 0.07), X(-0.8, ht + 0.03, z + f * 0.07), col.rail); }
  b.add(S.unitBox, S.mat(0, y0 + 0.36, hz0 - 0.02, 0, 0, 0, 0.52, 0.62, 0.06), col.rail); b.add(S.unitBox, S.mat(0, y0 + ht + 0.14, hz0 + 0.42, 0, 0, 0, 0.6, 0.1, 0.8), col.rail);
  b.add(S.unitBox, S.mat(0, sheer(0.65) + 0.08, 2.6, 0, 0, 0, 1.0, 0.24, 1.0), col.rail); b.add(S.unitBox, S.mat(0, sheer(0.65) + 0.21, 2.6, 0, 0, 0, 0.9, 0.05, 0.9), col.cover);
  // her tiller on the rudder head, the rudder below it, the bowsprit
  const yt = V[0][0].y; K.rod(new V3(0, yt + 0.12, T[0].z + 0.1), new V3(0, yt + 0.26, T[0].z + 1.35), 0.05, col.mast, 5, 0.035); b.add(S.unitBox, S.mat(0, 0.45, T[3].z - 0.2, 0.12, 0, 0, 0.07, 1.75, 0.34), col.rail);
  K.rod(new V3(0, sheer(1) + 0.22, 4.2), new V3(0, sheer(1) + 0.62, 7.7), 0.1, col.spar, 7, 0.055);
  return { hull: asGeo(pos, clr, nor), fit: b.geometry(false) };
}

// A cambered triangular or quadrilateral sail in the plane x = 0 (bulge toward -x), points (y, z) tack, head, peak, clew.
function sailGeometry(pts, camber, rows, colA, colB) {
  const [tack, head, clew, peak = head] = pts, cols = 6, pos = [], idx = [], colr = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const s = r / rows, t = c / cols;                              // s up the luff, t along the foot toward the clew
    const luffY = tack[0] + (head[0] - tack[0]) * s, luffZ = tack[1] + (head[1] - tack[1]) * s;
    const leechY = clew[0] + (peak[0] - clew[0]) * s, leechZ = clew[1] + (peak[1] - clew[1]) * s;
    const y = luffY + (leechY - luffY) * t, z = luffZ + (leechZ - luffZ) * t;
    const x = -camber * Math.sin(Math.PI * (pts[3] ? 0.25 + 0.6 * s : Math.min(1, s * 0.9 + 0.1))) * Math.sin(Math.PI * t) * (1 - 0.35 * s);
    pos.push(x, y, z); const k = (r % 2 ? colA : colB); colr.push(k.r, k.g, k.b);
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b2 = a + 1, d = a + cols + 1, e = d + 1; idx.push(a, b2, d, b2, e, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Build one ketch: { root, pivots: [{ g, z }], hull, lamps } in the colours of the ship (canvas and hull as hex strings).
 * hull is the one mesh of her hull and sails: after changing a pivot outside trimTrader, call swingSync(hull). */
export function buildTrader(canvasHex, hullHex, seed = 1) { const it = traderSteps(canvasHex, hullHex, seed); let s; do { s = it.next(); } while (!s.done); return s.value; }
/** buildTrader a part at a time (the first is about 20 ms in one go): the same boat. */
export function* traderSteps(canvasHex, hullHex, seed = 1) {
  const hullC = C(hullHex), cv = C(canvasHex);
  const col = {
    top: hullC.clone(), stripe: C('#e9dcb8'), wet: hullC.clone().multiplyScalar(0.55).lerp(C('#f4f1e8'), 0.35), bottom: C('#3a2b25'),
    deck: C('#a98657'), deck2: C('#977547'), rail: C('#5a3d27'), house: C('#d9cfb8'), glass: C('#35505a'), mast: C('#8a6238'), spar: C('#b98a4f'), inner: C('#c8b48c'), roof: C('#7d9184'), cover: C('#6f7a5c'), rope: C('#3c342b'),
  };
  const root = new THREE.Group(); root.name = 'trader';
  const HG = hullGeometry(col); yield;
  const masts = [{ z: 1.7, h: 8.4 }, { z: -2.9, h: 7.2 }];
  const rp = [], rc = [], rn = [], K = sheet(rp, rc, rn), y5 = sheer(0.5) - 0.05;
  for (const m of masts) {   // pole masts with white heads, two shrouds a side to the rail, spreaders' height bands
    K.rod(new V3(0, y5, m.z), new V3(0, y5 + m.h * 0.86, m.z), 0.095, col.spar, 7, 0.07); K.rod(new V3(0, y5 + m.h * 0.86, m.z), new V3(0, y5 + m.h, m.z), 0.066, col.stripe, 6, 0.045);
    const u = (m.z - TRADER.zStern) / (TRADER.zBow - TRADER.zStern), w = half(u) * 1.02, yr = sheer(u) + BUL - 0.03;
    for (const sx of [1, -1]) for (const dz of [0.12, -0.32]) K.rod(new V3(sx * w, yr, m.z + dz), new V3(sx * 0.05, y5 + m.h * 0.86, m.z), 0.014, col.rope);
  }
  K.rod(new V3(0.5, sheer(0) + BUL - 0.1, -5.55), new V3(0.5, sheer(0) + BUL + 0.54, -5.55), 0.03, col.rail, 4);   // the stern lantern's post; the side lights hang in the fore shrouds
  const tip = new V3(0, sheer(1) + 0.6, 7.6); K.rod(tip, new V3(0, y5 + masts[0].h * 0.95, masts[0].z), 0.013, col.rope); K.rod(tip, new V3(0, 0.25, 5.25), 0.016, col.rope); K.rod(new V3(0, y5 + masts[0].h * 0.97, masts[0].z), new V3(0, y5 + masts[1].h * 0.97, masts[1].z), 0.012, col.rope);
  yield;
  const canvas = cv.clone().multiplyScalar(0.97), seam = cv.clone().multiplyScalar(0.9);
  const pivots = [], parts = [];
  const sails = [[masts[0], 0.5, -3.7], [masts[1], 0.42, -2.9]];
  for (const [m, camb, aft] of sails) {   // gaff sails: a boom and a gaff in one with the cloth, so they swing as one
    const g = new THREE.Group(); g.position.set(0, sheer(0.5), m.z);
    const p = [], c = [], n = [], G = sheet(p, c, n), th = m.h * 0.66, pk = [m.h * 0.86, aft * 0.72];
    G.rod(new V3(0, 1.2, -0.1), new V3(0, 1.32, aft - 0.15), 0.06, col.spar, 6, 0.045); G.rod(new V3(0, th, -0.08), new V3(0, pk[0] + 0.06, pk[1] - 0.12), 0.05, col.spar, 6, 0.035);
    parts.push({ g, geo: mergeGeos([sailGeometry([[1.28, -0.12], [th - 0.05, -0.12], [1.4, aft], [pk[0] - 0.03, pk[1]]], camb, 7, canvas, seam), asGeo(p, c, n)]) });
    root.add(g); pivots.push({ g, z: m.z }); yield;
  }
  // jib: its own pivot at the stem end of the forestay
  { const g = new THREE.Group(); g.position.set(0, sheer(0.5), 5.3);
    parts.push({ g, geo: sailGeometry([[0.75, 1.95], [6.7, -2.9], [1.05, -2.3]], 0.4, 6, canvas, seam) }); root.add(g); pivots.push({ g, z: 5.3, jib: true }); }
  yield;
  // the hull, her fittings and masts, and the three sails with their booms: one mesh (swingBatch). The pivots stay as empty
  // Groups that trimTrader swings (and a rescue hides, then calls swingSync); swingSync copies them in.
  const hull = swingBatch(mergeGeos([HG.hull, HG.fit, asGeo(rp, rc, rn)]), parts, S.mats().solid2, 'trader-boat'); root.add(hull); swingSync(hull);
  // lanterns: masthead and stern, dark by day and warm at night
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x120d08, toneMapped: false });
  const lb = [];
  for (const [x, y, z] of [[0, sheer(0.5) + masts[0].h + 0.2, masts[0].z], [0.5, sheer(0) + BUL + 0.62, -5.55], [half(0.63) * 0.86, sheer(0.5) + 1.25, 1.72], [-half(0.63) * 0.86, sheer(0.5) + 1.25, 1.72]]) lb.push(new THREE.SphereGeometry(0.11, 6, 5).translate(x, y, z));
  const lg = new THREE.BufferGeometry(); { const pp = [], ii = []; let o = 0; for (const g of lb) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) pp.push(p.getX(i), p.getY(i), p.getZ(i)); for (let i = 0; i < g.index.count; i++) ii.push(g.index.getX(i) + o); o += p.count; g.dispose(); } lg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); lg.setIndex(ii); }
  const lamps = new THREE.Mesh(lg, lampMat); lamps.castShadow = false; root.add(lamps);
  return { root, pivots, lampMat, hull };
}

// ───────────────────────── the harbour tug (tow.js) ─────────────────────────
const TUGH = { N: 20, zS: -6.5, zB: 6.5, rake: 0.55, rakeS: 0.5 };
{ const w = (u) => 2.2 * (u < 0.3 ? 0.2 + 0.8 * Math.sqrt(1 - (1 - u / 0.3) ** 2.4) : u < 0.62 ? 1 : Math.max(0, Math.cos(Math.PI / 2 * (u - 0.62) / 0.38)) ** 0.62) + 0.02, t = (u) => 1.42 + 1.25 * Math.max(0, u - 0.35) ** 1.7 / 0.65 ** 1.7 + 0.22 * (1 - Math.min(1, u / 0.35)) ** 2, d = (u) => 0.15 + 0.95 * Math.sin(Math.PI * (0.08 + 0.88 * u)) ** 0.6;
  TUGH.half = w; TUGH.sheer = t; TUGH.rows = (u) => { const W = w(u), T = t(u), D = d(u), y = (k) => lerp(0.22, T, k), n = u > 0.62 ? 1 - 0.28 * ((u - 0.62) / 0.38) : u < 0.25 ? 1 - 0.4 * (0.25 - u) / 0.25 : 1; return [[W, T], [W * 1.01, y(0.82)], [W * (0.5 + 0.5 * n), y(0.4)], [W * 0.98 * n, 0.22], [W * 0.95 * n, 0.08], [W * 0.68 * n, -D * 0.6], [0, -D]]; }; }
/** The harbour tug: { g, lampMat }. 13 m, bow +z: a black hull with a rope pudding on her bow and tyres down her sides, a white casing with a varnished
 * wheelhouse, a red funnel with a black top, a mast with her towing lights, the tow bitts and their arch. One draw call, and one for her lights. */
export function buildTug() {
  const g = new THREE.Group(); g.name = 'harbour-tug';
  const c = { black: C('#23282b'), line: C('#e9dcb8'), red: C('#8e3027'), rail: C('#6d4427'), inner: C('#b9502f'), deck: C('#8d7350'), deck2: C('#7e6746'), white: C('#ece6d8'), wood: C('#8c5429'), roof: C('#c9c3b2'), rope: C('#c2a673'), tyre: C('#2b2b2b'), fun: C('#b8322a'), iron: C('#3a4044'), ring: C('#e2622f'), brass: C('#c99a3c') };
  const pos = [], clr = [], nor = [], K = sheet(pos, clr, nor), P = (x, y, z) => new V3(x, y, z), mir = (v) => new V3(-v.x, v.y, v.z), gl = [];
  const V = loft(TUGH, [c.line, c.black, c.black, c.line, c.red, c.red], pos, clr, nor); topsides(K, V, c, 0.62, 0.16);
  for (let j = 0; j < 6; j++) K.quad(V[0][j], mir(V[0][j]), mir(V[0][j + 1]), V[0][j + 1], [c.line, c.black, c.black, c.line, c.red, c.red][j]);
  { const a = V[0][0], q = P(0, 0, 0.03); { const e = V[0][2], w = Math.min(a.x, e.x) - 0.06; K.quad(P(a.x, a.y, a.z + q.z), P(w, a.y - 0.62, e.z + 0.12), P(-w, a.y - 0.62, e.z + 0.12), P(-a.x, a.y, a.z + q.z), c.inner); } K.rod(a, mir(a), 0.09, c.rail, 5); }
  for (const f of [(v) => v, mir]) {
    for (let i = 0; i < TUGH.N; i++) { const o = (v, r) => f(P(v.x + r, lerp(v.y, V[i][2].y, 0), v.z)); if (i < 15) K.rod(o(V[i][1], 0.03), o(V[i + 1][1], 0.03), 0.08, c.rail, 5); }   // the rubbing strake
    for (let i = 15; i < TUGH.N; i++) for (const [j, r] of [[1, 0.2], [2, 0.15]]) { const a = V[i][j], b = V[i + 1][j]; K.rod(f(P(a.x + 0.05, a.y, a.z + 0.04)), f(P(b.x + 0.05, b.y, b.z + 0.1)), r * (0.55 + 0.45 * (i - 15) / 5), c.rope, 7, r * (0.55 + 0.45 * (i - 14) / 5)); }   // the pudding: old rope laid round her bow
  }
  const tb = new S.Builder(4), tyre = new THREE.TorusGeometry(0.29, 0.11, 5, 10), deckAt = (z) => TUGH.sheer((z + 6.5) / 13) - 0.62;
  for (const z of [-3.6, -1.2, 1.2]) for (const sx of [1, -1]) { const u = (z + 6.5) / 13, x = TUGH.rows(u)[2][0] + 0.13; tb.add(tyre, S.mat(sx * x, 0.86, z, 0, Math.PI / 2, 0, 1, 1, 1), c.tyre); K.rod(P(sx * (x + 0.02), 1.12, z), P(sx * (TUGH.half(u) + 0.06), TUGH.sheer(u) + 0.02, z), 0.02, c.rope); }
  // a box of a house between z0 and z1, w0 wide at its foot and w1 at its head, with lights let into it
  const house = (z0, z1, w0, w1, y0, y1, col, win, lean = 0) => {
    const q = [P(w0, y0, z1), P(w0, y0, z0), P(w1, y1, z0), P(w1, y1, z1 - lean)], side = (a, b, d, e, n) => { K.quad(a, b, d, e, col); for (let i = 0; i < n; i++) { const p = (s, t) => P(0, 0, 0).copy(a).lerp(b, s).lerp(P(0, 0, 0).copy(e).lerp(d, s), t), s0 = (i + 0.14) / n, s1 = (i + 0.86) / n, o = P(0, 0, 0).subVectors(b, a).cross(P(0, 0, 0).subVectors(e, a)).normalize().multiplyScalar(0.015); gl.push([p(s0, win[2]), p(s1, win[2]), p(s1, win[3]), p(s0, win[3])].map((v) => v.add(o))); } };
    side(q[0], q[1], q[2], q[3], win[0]); side(mir(q[1]), mir(q[0]), mir(q[3]), mir(q[2]), win[0]); side(mir(q[0]), q[0], q[3], mir(q[3]), win[1]); side(q[1], mir(q[1]), mir(q[2]), q[2], win[4] || 0);
  };
  const roof = (z0, z1, w, y, h, col, edge) => { for (const f of [1, -1]) { const q = (a, b, d, e, k) => (f > 0 ? K.quad(a, b, d, e, k) : K.quad(e, d, b, a, k)); q(P(f * w, y + 0.08, z1), P(f * w, y + 0.08, z0), P(0, y + 0.08 + h, z0), P(0, y + 0.08 + h, z1), col); q(P(f * w, y, z1), P(f * w, y, z0), P(f * w, y + 0.08, z0), P(f * w, y + 0.08, z1), edge); q(P(0, y, z1), P(f * w, y, z1), P(f * w, y + 0.08, z1), P(0, y + 0.08 + h, z1), edge); q(P(f * w, y, z0), P(0, y, z0), P(0, y + 0.08 + h, z0), P(f * w, y + 0.08, z0), edge); } };
  const D = deckAt(0) - 0.05; house(-2.7, 2.6, 1.22, 1.18, D, D + 1.28, c.white, [5, 0, 0.45, 0.76]); roof(-2.85, 2.75, 1.3, D + 1.28, 0.05, c.roof, c.rail);
  const W = D + 1.4; house(0.35, 2.35, 1.08, 1.02, W, W + 1.52, c.wood, [2, 3, 0.48, 0.86, 2], 0.0); roof(0.1, 2.7, 1.22, W + 1.52, 0.1, c.white, c.white);
  // the funnel, raked; its band and black top; the steam whistle
  const F = (t) => P(0, W + 2.35 * t, -1.0 - 0.28 * t); K.rod(F(0), F(0.62), 0.5, c.fun, 12, 0.47); K.rod(F(0.62), F(0.74), 0.475, c.line, 12); K.rod(F(0.74), F(1), 0.48, c.iron, 12, 0.5); K.rod(F(1), F(0.8), 0.44, c.black, 12, 0.3); K.rod(P(0, W + 0.4, -0.48), P(0, W + 2.0, -0.62), 0.04, c.brass, 5);
  // her mast on the wheelhouse roof with two lights, the stays; ventilators each side of the funnel
  K.rod(P(0, W + 1.65, 0.7), P(0, W + 4.3, 0.55), 0.07, c.rail, 6, 0.04); K.rod(P(-0.5, W + 3.4, 0.6), P(0.5, W + 3.4, 0.6), 0.03, c.rail, 4); for (const sx of [1, -1]) K.rod(P(0, W + 4.1, 0.56), P(sx * 1.2, W + 0.05, -2.4), 0.012, c.iron);
  for (const sx of [1, -1]) { K.rod(P(sx * 0.82, W, -2.1), P(sx * 0.82, W + 0.62, -2.1), 0.1, c.white, 7); tb.add(new THREE.CylinderGeometry(0.21, 0.09, 0.3, 8, 1, true), S.mat(sx * 0.82, W + 0.68, -1.98, 1.25, 0, 0, 1, 1, 1), c.white, { double: true }); tb.add(new THREE.TorusGeometry(0.25, 0.065, 5, 10), S.mat(sx * 1.24, D + 0.8, -2.32, 0, Math.PI / 2, 0, 1, 1, 1), c.ring); }
  // the towing gear on her after deck: an arch over it, the hook's bitts, a coil of the line; a pair of bitts forward and the anchor windlass
  const ah = deckAt(-4.2); for (const sx of [1, -1]) { K.rod(P(sx * 1.6, ah, -3.7), P(sx * 1.35, ah + 1.35, -3.7), 0.06, c.iron, 5); K.rod(P(sx * 0.28, ah, -4.6), P(sx * 0.28, ah + 0.75, -4.6), 0.12, c.iron, 7); K.rod(P(sx * 0.3, deckAt(4.4), 4.2), P(sx * 0.3, deckAt(4.4) + 0.65, 4.2), 0.1, c.iron, 7); }
  K.rod(P(-1.35, ah + 1.35, -3.7), P(1.35, ah + 1.35, -3.7), 0.06, c.iron, 5); K.rod(P(-0.5, ah + 0.55, -4.6), P(0.5, ah + 0.55, -4.6), 0.07, c.iron, 6); for (const [r, y] of [[0.36, 0.05], [0.27, 0.13]]) tb.add(new THREE.TorusGeometry(r, 0.06, 4, 10), S.mat(0.62, ah + y, -5.25, Math.PI / 2, 0, 0, 1, 1, 1), c.rope); K.rod(P(-0.45, deckAt(3.4) + 0.35, 3.4), P(0.45, deckAt(3.4) + 0.35, 3.4), 0.17, c.iron, 8);
  const hull = new THREE.Mesh(mergeGeos([asGeo(pos, clr, nor), tb.geometry(false)]), makeToonMaterial({ vertexColors: true, key: 'tow-tug', side: THREE.DoubleSide })); hull.name = 'harbour-tug-hull'; hull.castShadow = true; hull.receiveShadow = true; g.add(hull);
  // her windows and lights: dark glass by day, lamplight after dark (tugLights)
  const lp = [], lc = [], ln = [], L = sheet(lp, lc, ln), one = C('#ffffff'); for (const q of gl) L.quad(...q, one); for (const y of [2.6, 3.7]) L.rod(P(0, W + y, 0.66), P(0, W + y + 0.17, 0.66), 0.075, one, 6);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x35505a, toneMapped: false }), lights = new THREE.Mesh(asGeo(lp, lc, ln), lampMat); lights.name = 'harbour-tug-lights'; g.add(lights);
  return { g, lampMat };
}
/** night 0 .. 1: her windows go from dark glass to lamplight. */
export function tugLights(T, night) { T.lampMat.color.setRGB(lerp(0.036, 1.7, night), lerp(0.08, 1.15, night), lerp(0.1, 0.5, night)); }

/** Swing the sails for a wind off the bow (twa, rad, + = from port) and heel; returns nothing. */
export function trimTrader(T, twa, wind, night) {
  const A = Math.abs(twa), side = twa >= 0 ? 1 : -1;
  const ang = A < 0.7 ? 0.04 : Math.min(1.3, 0.12 + (A - 0.7) * 0.5);   // close-hauled: sheeted in; running: swung right out
  for (const p of T.pivots) {
    const a = p.jib ? Math.min(1.1, ang * 1.3) : ang;
    p.g.rotation.y = side * a; p.g.scale.x = side;
  }
  swingSync(T.hull);
  T.lampMat.color.setRGB(0.07 + 1.9 * night, 0.05 + 1.35 * night, 0.03 + 0.55 * night);
}

// Phase 11 (3.4): the ketch met on a voyage (encounters.js, the open-sea table).
/** Becalmed: no wind in her sails, so they hang amidships and slat slowly as she rolls on the swell. t: seconds. */
export function becalmTrader(T, t, night = 0) {
  for (let i = 0; i < T.pivots.length; i++) {
    const p = T.pivots[i], a = 0.07 * Math.sin(t * 0.55 + i * 1.9) + 0.03 * Math.sin(t * 1.3 + i);
    p.g.rotation.y = a; p.g.scale.x = 1;
  }
  swingSync(T.hull);
  T.lampMat.color.setRGB(0.07 + 1.9 * night, 0.05 + 1.35 * night, 0.03 + 0.55 * night);
}
/** A derelict: her sails and booms gone (each pivot hidden, so the batch draws none of them), lamps dark. */
export function dismastTrader(T) {
  for (const p of T.pivots) p.g.visible = false;
  swingSync(T.hull);
  T.lampMat.color.setRGB(0.03, 0.025, 0.02);
}

// ───────────────────────── Phase 7: the far version of a trading ship ─────────────────────────
// Numbers of the far model, in one place.
export const FAR = {
  swing: 0.5,          // rad: how far the baked sails are eased to leeward
  boomLen: 3.5,        // m: the ship builder's unit boom (ship.js BOOM_LEN), times a mast's scale
  peak: 0.95,          // rad: a gaff's angle above the horizontal
  lampR: 0.16,         // m: a far running light (larger than life, so it shows at a few hundred metres)
  glow: [1.0, 0.82, 0.5],   // warm white of the oil lamps and the cabin windows
};
const lerpAt = (Z, Y, z) => { const n = Z.length; if (z <= Z[0]) return Y[0]; for (let i = 1; i < n; i++) if (z <= Z[i]) return Y[i - 1] + (Y[i] - Y[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1]); return Y[n - 1]; };
let farLampMat = null;
/** The one material of every far ship's lights (their vertex colours times its colour: traders.js sets it by the night). */
export function farLampMaterial() { return farLampMat || (farLampMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })); }

// A sail as a grid between four corners (tack, throat, peak, clew as Vector3; a triangle has throat === peak), bellied toward -x.
function farSail(pos, clr, idx, c, camber, colA, colB, rows = 4, cols = 4, stripes = 0) {
  const [T, H, P, K] = c, o = pos.length / 3;
  for (let r = 0; r <= rows; r++) for (let q = 0; q <= cols; q++) {
    const s = r / rows, t = q / cols;
    const lx = T.x + (H.x - T.x) * s, ly = T.y + (H.y - T.y) * s, lz = T.z + (H.z - T.z) * s;
    const ex = K.x + (P.x - K.x) * s, ey = K.y + (P.y - K.y) * s, ez = K.z + (P.z - K.z) * s;
    const b = camber * Math.sin(Math.PI * t) * Math.sin(Math.PI * Math.min(1, 0.12 + 0.8 * s));
    pos.push(lx + (ex - lx) * t - b, ly + (ey - ly) * t, lz + (ez - lz) * t);
    const k = stripes ? (r % 2 ? colA : colB) : (q % 2 ? colA : colB); clr.push(k.r, k.g, k.b);
  }
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) { const a = o + r * (cols + 1) + q, b = a + 1, d = a + cols + 1, e = d + 1; idx.push(a, b, d, b, e, d); }
}

/**
 * Build the far version of one trading ship. G: her ship.js RIG entry (lines, houses, masts, heads, sprit, bow).
 * look: { hull, stripe, bottom, canvas } as hex strings. Frame: the ship builder's (+z bow, +x port, the stern at z = -3.3).
 * Returns { root, hull, sails, lamps, triangles }. The sails are baked eased to starboard (-x): flip sails.scale.x for the other tack
 * (or hide sails), then call swingSync(hull): hull is the one mesh of her hull and sails.
 */
export function buildFarTrader(G, look = {}, seed = 1) {
  const L = G.lines, n = L.Z.length, bul = L.bul || 0.07;
  const hullC = C(look.hull || '#6a4a36'), cv = C(look.canvas || '#f1e7d2');
  const col = { top: hullC, stripe: C(look.stripe || '#e9dcb8'), wet: hullC.clone().multiplyScalar(0.55).lerp(C('#f4f1e8'), 0.35), bottom: C(look.bottom || '#3a2b25'),
    deck: C('#a98657'), deck2: C('#977547'), rail: C('#5a3d27'), house: C('#d9cfb8'), mast: C('#6b4c32') };
  const root = new THREE.Group(); root.name = 'trader-far';
  // the hull, lofted through the ship builder's stations (two sub-stations between each pair, so the sheer runs fair)
  const st = [];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < (i === n - 2 ? 3 : 2); k++) {
    const z = L.Z[i] + (L.Z[i + 1] - L.Z[i]) * k / 2, w = Math.max(0.02, lerpAt(L.Z, L.B, z)), t = lerpAt(L.Z, L.S, z), d = Math.min(-0.02, lerpAt(L.Z, L.K, z));
    st.push({ z, w, t, r: [[w, t], [w * 1.01, t - 0.16], [w * 1.01, t - 0.3], [w * 0.97, 0.05], [w * 0.9, -0.1], [w * 0.6, d * 0.62], [0, d]] });
  }
  const pos = [], clr = [], cols = [col.top, col.stripe, col.top, col.wet, col.bottom, col.bottom];
  const quad = (a, c, d, e, k) => { for (const v of [a, d, c, c, d, e]) { pos.push(v.x, v.y, v.z); clr.push(k.r, k.g, k.b); } };
  const P = (s, j, sx) => new V3(sx * s.r[j][0], s.r[j][1], s.z);
  for (let i = 0; i + 1 < st.length; i++) for (let j = 0; j < 6; j++) for (const sx of [1, -1]) {
    const A = st[i], B = st[i + 1], a = P(A, j, sx), c = P(A, j + 1, sx), d = P(B, j, sx), e = P(B, j + 1, sx);
    if (sx > 0) quad(a, c, d, e, cols[j]); else quad(a, d, c, e, cols[j]);
  }
  for (let j = 0; j < 6; j++) { const s = st[0]; quad(P(s, j, 1), P(s, j, -1), P(s, j + 1, 1), P(s, j + 1, -1), cols[j]); }   // the transom
  for (let i = 0; i + 1 < st.length; i++) {   // the deck, a little below the rail
    const A = st[i], B = st[i + 1], ya = A.t - bul - 0.02, yb = B.t - bul - 0.02, wa = A.w * 0.95, wb = B.w * 0.95;
    quad(new V3(-wa, ya, A.z), new V3(wa, ya, A.z), new V3(-wb, yb, B.z), new V3(wb, yb, B.z), i % 2 ? col.deck : col.deck2);
  }
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3)); hg.computeVertexNormals();
  const deckY = (z) => lerpAt(L.Z, L.S, z) - bul;
  const b = new S.Builder(seed), lamps = [], glow = new THREE.Color(...FAR.glow);
  const lamp = (x, y, z, c, r = FAR.lampR) => { const g = new THREE.OctahedronGeometry(r, 0).translate(x, y, z), k = []; for (let i = 0; i < g.attributes.position.count; i++) k.push(c.r, c.g, c.b); g.setAttribute('color', new THREE.Float32BufferAttribute(k, 3)); lamps.push(g); };
  const pane = (x, y, z, w, h) => { const g = new THREE.PlaneGeometry(w, h).rotateY(x > 0 ? Math.PI / 2 : -Math.PI / 2).translate(x, y, z).toNonIndexed(), k = []; for (let i = 0; i < g.attributes.position.count; i++) k.push(glow.r, glow.g, glow.b); g.setAttribute('color', new THREE.Float32BufferAttribute(k, 3)); lamps.push(g); };
  // deckhouses with a darker roof, and their windows (lit at night)
  for (const h of G.houses || []) {
    const zc = (h.z0 + h.z1) / 2, y0 = deckY(zc), len = h.z1 - h.z0;
    b.add(S.unitBox, S.mat(0, y0 + h.h / 2, zc, 0, 0, 0, 2 * h.w, h.h, len), col.house);
    b.add(S.unitBox, S.mat(0, y0 + h.h + 0.03, zc, 0, 0, 0, 2 * h.w + 0.1, 0.06, len + 0.1), col.rail);
    if (h.h >= 0.4) for (const sx of [1, -1]) for (const f of len > 1.6 ? [0.28, 0.72] : [0.5]) pane(sx * (h.w + 0.012), y0 + h.h * 0.62, h.z0 + len * f, Math.min(0.5, len * 0.3), h.h * 0.34);
  }
  // masts (raked as built), the bowsprit
  let fore = G.masts[0], tall = G.masts[0];
  for (const m of G.masts) {
    const y0 = deckY(m.z), top = m.top ?? y0 + 8, tz = m.topZ ?? m.z, r = (m.r ?? 0.09 * Math.sqrt(m.s || 1)) * 1.15;
    b.add(S.unitCyl, S.mat(0, y0, m.z, Math.atan2(tz - m.z, top - y0), 0, 0, r, Math.hypot(top - y0, tz - m.z), r), col.mast);
    if (m.z > fore.z) fore = m; if ((m.top ?? 0) > (tall.top ?? 0)) tall = m;
  }
  const bowY = lerpAt(L.Z, L.S, G.bow - 0.3);
  if (G.sprit > 0.3) b.add(S.unitCyl, S.mat(0, bowY + 0.02, G.bow - 0.5, 1.45, 0, 0, 0.07, G.sprit + 0.5, 0.07), col.mast);
  const hullGeo = mergeGeos([hg, b.geometry(false)]);
  // sails: one mesh, every sail eased to starboard about its own mast or stay
  const sp = [], sc = [], si = [], canvas = cv.clone().multiplyScalar(0.97), seam = cv.clone().multiplyScalar(0.9), batten = cv.clone().multiplyScalar(0.72);
  const sw = Math.sin(FAR.swing), cw = Math.cos(FAR.swing);
  const swing = (y, z, zm) => new V3((z - zm) * sw, y, zm + (z - zm) * cw);   // a point of a sail in the centre plane, swung about the vertical through z = zm
  const sb = new S.Builder(seed + 3);
  for (const m of G.masts) {
    const zm = m.z, y = m.y ?? 2;
    let c, boom;
    if (m.gaff) {   // a gaff, lug or junk sail: four corners
      const f = m.lug ? m.lug * m.boom * 1.4 : 0, up = m.lug ? 0.7 : Math.sin(FAR.peak), aft = m.lug ? 0.72 : Math.cos(FAR.peak);
      boom = m.boom; c = [swing(y, zm + f, zm), swing(y + m.luff, zm + f * 1.2, zm), swing(y + m.luff + m.gaff * up, zm + f - m.gaff * aft, zm), swing(y, zm + f - m.boom, zm)];
    } else {
      boom = FAR.boomLen * (m.s || 1); const head = swing((m.top ?? y + 7) - 0.4, zm - 0.05, zm);
      c = [swing(y + 0.12, zm - 0.08, zm), head, head, swing(y + 0.1, zm - boom + 0.1, zm)];
    }
    farSail(sp, sc, si, c, 0.1 * boom, canvas, m.junk ? batten : seam, m.junk ? 6 : 4, 4, m.junk ? 1 : 0);
    const k0 = swing(y, zm + 0.1, zm), k1 = swing(y, zm - boom, zm);
    sb.add(S.unitBox, S.mat((k0.x + k1.x) / 2, y - 0.02, (k0.z + k1.z) / 2, 0, -FAR.swing, 0, 0.09, 0.09, boom + 0.1), col.mast);
  }
  const nh = (G.heads || []).length;
  for (let k = 0; k < nh; k++) {   // headsails: from the stem or the bowsprit to the foremast, the clew eased to starboard
    const tz = G.bow - 0.25 + (G.sprit || 0) * (k + 1) / nh, ty = bowY + 0.2 + 0.25 * (k + 1) / nh, hy = (fore.top ?? 9) - 0.9 - 1.1 * (nh - 1 - k), hz = (fore.topZ ?? fore.z) + 0.12;
    const R = (tz - fore.z) * 0.92, T = new V3(0, ty, tz), H = new V3(0, hy, hz);
    farSail(sp, sc, si, [T, H, H, new V3(-R * Math.sin(FAR.swing * 1.1), ty + 0.5, tz - R * Math.cos(FAR.swing * 1.1))], 0.09 * R, k % 2 ? seam : canvas, seam, 4, 3);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3)); sg.setIndex(si); sg.computeVertexNormals();
  // the hull and the sails in one mesh (swingBatch): sails is the sails' pivot, an empty Group the owner flips (scale.x) and
  // hides as before, then calls swingSync(hull)
  const sails = new THREE.Group(); sails.name = 'trader-far-sails'; root.add(sails);
  const hull = swingBatch(hullGeo, [{ g: sails, geo: mergeGeos([sg, sb.geometry(false)]) }], S.mats().solid2, 'trader-far-hull'); root.add(hull); swingSync(hull);
  // running lights: masthead and stern (white), port (red) and starboard (green) on the first house, or at the rail
  const h0 = (G.houses || [])[0], lz = h0 ? h0.z1 - 0.2 : 1, lx = h0 ? h0.w + 0.06 : lerpAt(L.Z, L.B, lz), ly = h0 ? deckY(lz) + h0.h + 0.1 : lerpAt(L.Z, L.S, lz) + 0.1;
  lamp(0, (tall.top ?? 9) + 0.2, tall.topZ ?? tall.z, glow); lamp(0, lerpAt(L.Z, L.S, -3.1) + 0.9, -3.05, glow);
  lamp(lx, ly, lz, new THREE.Color(1, 0.16, 0.12)); lamp(-lx, ly, lz, new THREE.Color(0.14, 0.95, 0.4));
  const lg = new THREE.BufferGeometry(); { const pp = [], kk = []; for (const g of lamps) { pp.push(...g.attributes.position.array); kk.push(...g.attributes.color.array); g.dispose(); } lg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(kk, 3)); }
  const lampMesh = new THREE.Mesh(lg, farLampMaterial()); lampMesh.name = 'trader-far-lamps'; lampMesh.castShadow = false; lampMesh.visible = false; root.add(lampMesh);
  const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  return { root, hull, sails, lamps: lampMesh, triangles: tri(hull.geometry) + tri(lg) };
}
