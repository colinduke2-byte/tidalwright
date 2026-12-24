// Tidewright: the relief of the coral chain's great walls (the Blue Edge, Ringwater's windward side): long ledges of reef rock standing out of the
// face in beds, one under another, pale where the light from above falls on their tops, black in the hollow under them, some of them roofs of caves.
// They read from thirty metres off, where the wall was one flat blue. garden.js grows its plates and fans on them, a diver cannot swim through one.
// Between them the face itself is cut into the same beds (the skin, a patch of 24 m to a mesh): a lip and a dark undercut at each, ribs and gullies across them,
// and close to a diver what is broken in it: steps that come and go, cracks that run down the face, hollows, lumps. How well a place suits what grows there
// goes to the shader with it (aK.y), so that the crusts lie on the lips and leave the hollows bare. wallgrowth.js plants on the same surface (faceCell).
//   faceOut(ground, x, z, y, slope) -> how far the skin stands out of the plain face there, m
//   faceCell(ground, ix, iz, clear) -> the cut face of one cell: { spot(x, z, out) }, or null where there is none
//   ledgesAt(ground, ix, iz, clear) -> the ledges of one cell (LEDGES.cell wide), pure: [{ x, y, z, tx, tz, ox, oz, w, D, H, cave, seed, c }]
//   pushOut(ground, clear) -> (p, r) => moved   keeps a point out of their rock
//   installLedges(ctx) -> { update, hide, dispose, stats }
import * as THREE from 'three';
import { mulberry, N, sm } from '../../islands/common.js';
import * as S from '../../shore.js';
import { PAT } from '../../coral-look.js';
import { Form, P, materialOf } from './growth.js';
import { nearField, GARDEN } from './garden.js';

export const LEDGES = { cell: 24, reach: 92, fade: 14, cap: { ledge: 70, cave: 30 }, lod: { ledge: [10, 34], cave: [6, 34] }, bed: 8.5, top: -11, deep: 150, skin: 84, near: [34, 42] };   // m; bed: from one bed of ledges to the next, down the face; skin: how far the cut face is drawn; near: how near a patch comes before its fine cut is drawn, and how far it goes before that is dropped
const TONES = ['#c2a996', '#b9a79a', '#c9b190', '#b39c9c'].map(S.C), UP = new THREE.Vector3(0, 1, 0);

/** How far out the lip stands at u (-1 .. 1 along the ledge), 1 at its deepest: it runs out to nothing at both ends, its deepest part off the middle. */
const lip = (u) => { if (u <= -1 || u >= 1) return 0; const q = u - 0.22 * (1 - u * u); return Math.pow(1 - q * q, 0.85) * (0.86 + 0.1 * Math.sin(u * 5.3 + 0.8) + 0.07 * Math.sin(u * 11 + 2) - 0.2 * Math.max(0, Math.sin(u * 16.5 + 1.1) * Math.sin(u * 6.1 + 0.4))); };   // (notched where a piece has broken off)
/** One ledge: a unit wide each way, a unit out, over a face that falls a unit for each unit out. Its rock, its lip, the black hollow under it and the shade it throws down the face, which runs back into the rock. */
function shape(n, cave) {
  const s = new Form(); s.pat = PAT.rock; const g = (p, u) => { p.u = u; p.v = 1; return p; }, col = (i) => { const u = i / n * 2 - 1, d = lip(u), k = Math.min(1, d * 1.6), b = (0.035 * Math.sin(u * 9 + 1) + 0.03 * Math.sin(u * 23 + 2)) * k, j = 0.05 * Math.sin(u * 19 + 0.5) * k, arch = cave ? 0.34 * u * u * k : 0.03 * k;
    return { A: g(P([u, 0.13 + b, -0.18], 0.8), 0.55), B: g(P([u, 0.11 - b + j, -0.14 + 0.64 * d], 1.2), 0.75), C: g(P([u, 0.05 + b, -0.12 + 1.1 * d], 1.45), 1), D: g(P([u, 0.02 - 0.06 * k + b - j, -0.12 + (1.12 + 0.5 * j) * d], 0.95), 0.8), E: g(P([u, 0.03 - 0.15 * k - arch + b, -0.12 + 1.0 * d], 0.4), 0.45), F: g(P([u, 0.0 - 0.16 * k - arch * 0.6 + j, -0.06 + 0.46 * d], 0.08), 0.1), K: g(P([u, -0.14 - 0.24 * k - 0.1 * d, 0.05 + 0.3 * k], cave ? 0.02 : 0.05), 0.05), L: g(P([u, -0.24 - 0.3 * k - (cave ? 0.34 : 0.16) * d, 0.16 + 0.3 * k + (cave ? 0.3 : 0.14) * d], cave ? 0.05 : 0.14), 0.3) }; };
  for (let i = 0; i < n; i++) { const a = col(i), b = col(i + 1), q = (...K) => { for (let h = 0; h + 1 < K.length; h++) s.quad(b[K[h]], a[K[h]], a[K[h + 1]], b[K[h + 1]]); }; s.part = 1; if (n > 16) q('A', 'B', 'C'); else q('A', 'C'); if (n > 16) q('C', 'D', 'E'); else q('C', 'E'); s.part = 3; if (n > 16) q('E', 'F', 'K'); else q('E', 'K'); s.part = 4; q('K', 'L'); }
  return s.done();
}
let GEO = null; const geos = () => (GEO ??= { ledge: shape(26, false), ledgeFar: shape(14, false), cave: shape(26, true), caveFar: shape(14, true) });

/** The beds dip and wander along the wall. */
const dip = (x, z) => 2.2 * N(x * 0.012 + 5, z * 0.012 - 3);
/** The face is no plain slope: at each bed the rock above stands out as a lip over a hollow, stronger here and weaker there; ribs run down across them. [out, shade] */
const _o = [0, 1];
function cut(x, z, y) {
  const q = (y - dip(x, z)) / LEDGES.bed, b = Math.floor(q), f = q - b, on = sm(-0.45, 0.2, N(x * 0.04 + b * 3.7, z * 0.04 - b * 1.9)), rib = 0.5 + 0.5 * N(x * 0.085 - 4, z * 0.085 + y * 0.012 + 7);
  const lipK = sm(0.72, 0.86, f), top = 1 - sm(0.02, 0.26, f), under = sm(0.34, 0.5, f) * (1 - sm(0.72, 0.84, f));   // (f: 0 on a bed's top, 1 under the lip of the next)
  _o[0] = 0.12 + 1.3 * rib * rib + on * (2.3 * lipK + 2.0 * top); _o[1] = (0.42 + 0.44 * rib) * (1 - 0.9 * on * under) * (1 + 0.8 * on * top) + 0.1 * on * lipK; return _o;
}
/** The same with what is broken in it. [out, shade, grow]: grow 0 in a crack or under a lip .. 1 out on an edge in the light and the current. */
const _r = [0, 1, 0.5], hash = (a, b) => { const q = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return q - Math.floor(q); };
function relief(x, z, y) {
  const c = cut(x, z, y), big = c[0], sh = c[1], q0 = (y - dip(x, z)) / LEDGES.bed, f0 = q0 - Math.floor(q0);
  // steps: small beds two to three metres apart, broken off along the wall, sharp under and worn on top
  const q = (y - 0.6 * dip(x, z) + 0.9 * N(x * 0.09 + 2, z * 0.09)) / 2.6, b = Math.floor(q), f = q - b, on = sm(-0.3, 0.2, N(x * 0.12 + b * 5.1, z * 0.12 - b * 2.7)), step = on * sm(0.4, 0.54, f) * (1 - sm(0.64, 1, f)), cove = on * sm(0.06, 0.26, f) * (1 - sm(0.34, 0.47, f));
  const w = 0.35 * N(x * 0.5, z * 0.5 + 4), n = Math.abs(N(x * 0.2 + w * 1.1 + 11, z * 0.2 + y * 0.015 + 0.16 * N(x * 1.3 - 5, z * 1.3))), crack = (1 - sm(0.02, 0.13, n)) * sm(-0.15, 0.25, N(x * 0.055 - 8, z * 0.055 + y * 0.03));   // cracks: they run down the face, wandering, and heal
  let pit = 0; const P0 = 4.4, ix = Math.floor(x / P0), iz = Math.floor(z / P0); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const h = hash(ix + i, iz + j); if (h > 0.5) continue; const dx = (ix + i + 0.2 + 1.2 * h) * P0 - x, dz = (iz + j + 0.2 + 0.6 * hash(iz + j, ix + i + 9)) * P0 - z, R = 0.55 + 0.9 * h + 0.3 * w; pit = Math.max(pit, 1 - sm(R * 0.45, R, Math.sqrt(dx * dx + dz * dz))); }   // hollows
  const lump = N(x * 0.83 + 1, z * 0.83 + y * 0.2), knob = N(x * 1.9, z * 1.9 + y * 0.6);
  const o = big + 0.75 + 0.95 * step - 0.35 * cove - 1.3 * crack - 1.4 * pit + 0.3 * lump + 0.13 * knob; _r[0] = o > 1.1 ? o : 0.55 + 0.55 * Math.exp((o - 1.1) / 0.55);   // (never as deep as the plain ground behind it)
  _r[1] = sh * (1 - 0.62 * cove) * (1 - 0.78 * crack) * (1 - 0.9 * pit) * (1 + 0.5 * step) * (0.92 + 0.22 * lump);
  _r[2] = Math.max(0, Math.min(1, 0.4 + 0.42 * step + 0.4 * sm(0.72, 0.9, f0) + 0.24 * (1 - sm(0.02, 0.2, f0)) - 0.42 * sm(0.36, 0.5, f0) * (1 - sm(0.68, 0.8, f0)) - 0.5 * cove - 0.6 * crack - 0.7 * pit + 0.22 * lump)); return _r;
}
const wallK = (slope, y) => sm(0.5, 0.75, slope) * sm(LEDGES.top + 2, LEDGES.top - 5, y);
export const faceOut = (x, z, y, slope) => { const k = wallK(slope, y); return k > 0 ? k * relief(x, z, y)[0] : 0; };
const KEPT = new WeakMap(), NONE = [];
export function ledgesAt(ground, ix, iz, clear = null) {
  let M = KEPT.get(ground); if (!M) KEPT.set(ground, M = new Map()); const key = ix * 100003 + iz; let out = M.get(key); if (out) return out; if (M.size > 400) M.clear();
  const L = LEDGES.cell, cx = (ix + 0.5) * L, cz = (iz + 0.5) * L, g0 = ground(cx, cz); out = NONE;
  if (Number.isFinite(g0) && g0 < LEDGES.top + 6 && g0 > -LEDGES.deep - 20 && !(clear && clear(cx, cz))) {
    const lean = (x, z, e) => [(ground(x + e, z) - ground(x - e, z)) / (2 * e), (ground(x, z + e) - ground(x, z - e)) / (2 * e)], a = lean(cx, cz, 9);
    if (Math.hypot(a[0], a[1]) > 0.42) { out = []; const r = mulberry((Math.imul(ix, 92837111) ^ Math.imul(iz, 689287499) ^ 0x1ed6e) >>> 0);
      for (let i = 0; i < 5; i++) {
        let x = (ix + r()) * L, z = (iz + r()) * L; const q = r(), w = 4 + 8.5 * r() * r(), D0 = 2.1 + 2.4 * r(), cave = r() < 0.3, seed = (r() * 1e9) | 0, tone = (r() * 4) | 0; let y = ground(x, z); if (q > 0.86) continue;
        let g = lean(x, z, 3), sl = Math.hypot(g[0], g[1]); if (sl < 0.62) continue;
        // it slides along the fall of the face to the nearest bed (the beds dip and wander a little along the wall)
        const bed = LEDGES.bed, off = dip(x, z), y1 = Math.round((y - off) / bed) * bed + off, k = (y1 - y) / (sl * sl); x += g[0] * k; z += g[1] * k; y = ground(x, z); if (Math.abs(y - y1) > 2.5 || y > LEDGES.top || y < -LEDGES.deep || clear && clear(x, z)) continue;
        g = lean(x, z, 3); sl = Math.hypot(g[0], g[1]); if (sl < 0.55) continue; const ox = -g[0] / sl, oz = -g[1] / sl, D = Math.min(D0 * (cave ? 1.15 : 1), 6.4 / Math.max(1, sl)), H = Math.min(D * sl, 7);
        if (out.some((b) => Math.abs(b.y - y) < 4 && Math.hypot(b.x - x, b.z - z) < (b.w + w) * 0.55)) continue;
        out.push({ x, y, z, tx: oz, tz: -ox, ox, oz, w, D, H, cave, seed, c: TONES[tone].clone().multiplyScalar(0.92 + 0.2 * r()) });
      } }
  }
  M.set(key, out); return out;
}
/** Where on its top a thing may stand: u along it (-1 .. 1), v out (0 at the face .. 1 at the lip). */
export function onLedge(l, u, v) { const o = (-0.1 + 1.1 * lip(u) * v) * l.D; return [l.x + l.tx * u * l.w + l.ox * o, l.y + 0.08 * l.H, l.z + l.tz * u * l.w + l.oz * o]; }

// ---- the cut face of one cell: the ground's height on a coarse grid, read smoothly between, and the relief laid out from it. The skin and what grows on it stand on this one surface.
const SOUND = new Float64Array(25), FACES = new WeakMap(), GA = 20, GB = 10, GW = GB + 3;
const cubic = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
export function faceCell(ground, ix, iz, clear = null) {
  let M = FACES.get(ground); if (!M) FACES.set(ground, M = new Map()); const key = ix * 100003 + iz; let F = M.get(key); if (F !== undefined) return F; if (M.size > 300) M.clear();
  M.set(key, F = null); const L = LEDGES.cell, x0 = ix * L, z0 = iz * L, g0 = ground(x0 + L / 2, z0 + L / 2); if (!Number.isFinite(g0) || g0 > LEDGES.top + 14 || g0 < -LEDGES.deep || clear && clear(x0 + L / 2, z0 + L / 2)) return null;
  // (is any part of it a face? Asked by its mean slope, a cell half on the wall and half on the sand had no rock at all: the skin of the next one
  // ended there in a straight line 24 m long, and the corals of the round Manta Rock stood on rock that was not there)
  let sx = 0, sz = 0, steep = 0; const h = SOUND; for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { const g = h[i * 5 + j] = ground(x0 + i / 4 * L, z0 + j / 4 * L), a = i ? Math.abs(g - h[i * 5 + j - 5]) * 4 / L : 0, b = j ? Math.abs(g - h[i * 5 + j - 1]) * 4 / L : 0; sx += a; sz += b; steep = Math.max(steep, a, b, Math.hypot(a, b) * 0.95); } if (steep < 0.5) return null;
  const alongZ = sx > sz, H = new Float32Array((GA + 3) * GW);
  for (let i = -1; i <= GA + 1; i++) for (let j = -1; j <= GB + 1; j++) H[(i + 1) * GW + j + 1] = alongZ ? ground(x0 + i / GA * L, z0 + j / GB * L) : ground(x0 + j / GB * L, z0 + i / GA * L);
  const row = (i, j, t) => { const o = i * GW + j; return cubic(H[o - 1 + (j < 1)], H[o], H[o + 1], H[o + 2 - (j + 2 >= GW)], t); };
  /** The ground's own height and lean at a place in the cell. */
  const base = (x, z, o) => {
    const u = (alongZ ? x - x0 : z - z0) / L * GA, v = (alongZ ? z - z0 : x - x0) / L * GB, i = Math.max(0, Math.min(GA - 1, Math.floor(u))), j = Math.max(0, Math.min(GB - 1, Math.floor(v))), s = u - i, t = v - j;
    const a = row(i, j + 1, t), b = row(i + 1, j + 1, t), c = row(i + 2, j + 1, t), d = row(Math.min(GA + 2, i + 3), j + 1, t), e = (i + 1) * GW + j + 1, gu = (0.5 * (c - a) * (1 - s) + 0.5 * (d - b) * s) * GA / L, gv = ((H[e + 1] - H[e]) * (1 - s) + (H[e + GW + 1] - H[e + GW]) * s) * GB / L;
    o.y0 = cubic(a, b, c, d, s); o.gx = alongZ ? gu : gv; o.gz = alongZ ? gv : gu; o.sl = Math.hypot(o.gx, o.gz); return o; };
  /** The rock's surface over (x, z) of the plain face: its place (x, y, z), which way the plain face looks (nx, ny, nz), how far it stands out, shade, grow, k (0: not a face). */
  const spot = (x, z, o, fine = true) => { base(x, z, o); const k = o.k = wallK(o.sl, o.y0), w = Math.hypot(1, o.sl), r = fine ? relief(x, z, o.y0) : null, c = fine ? null : cut(x, z, o.y0); let e = 1; o.out = k > 0 ? (e = sm(0, 0.35, k + 0.16 * N(x * 0.33 + 7, z * 0.33) + 0.1 * N(x * 1.1, z * 1.1 - 4)), e * k * (fine ? r[0] : c[0] + 0.7) - 0.6 * (1 - e)) : -0.6; o.shade = 0.95 + ((fine ? r[1] : c[1]) - 0.95) * k; o.grow = fine ? 0.5 + (r[2] - 0.5) * k : 0.5 + (c[1] - 0.6) * 0.5 * k; o.nx = -o.gx / w; o.ny = 1 / w; o.nz = -o.gz / w; o.x0 = x; o.z0 = z; o.x = x + o.nx * o.out; o.y = o.y0 + o.ny * o.out; o.z = z + o.nz * o.out; return o; };
  M.set(key, F = { ix, iz, x0, z0, alongZ, base, spot }); return F;
}
/** One patch of the cut face, a grid closer down the fall than along it, with a hem turned in behind its edges (so that a fine patch may lie beside a plain one). In slices: a generator of a geometry, or of null. */
const PLAIN = [24, 12], FINE = [88, 48], _t = {};
function* skinOf(F, [A, B]) {
  const L = LEDGES.cell, fine = A > 40, at = (i, j) => (F.alongZ ? [F.x0 + i / A * L, F.z0 + j / B * L] : [F.x0 + j / B * L, F.z0 + i / A * L]), W = B + 3, n = (A + 3) * W, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), ak = new Float32Array(n * 3); let any = 0;
  for (let i = -1; i <= A + 1; i++) { for (let j = -1; j <= B + 1; j++) {
    const o = ((i + 1) * W + j + 1) * 3, hem = i < 0 || j < 0 || i > A || j > B, [x, z] = at(Math.max(0, Math.min(A, i)), Math.max(0, Math.min(B, j))), q = F.spot(x, z, _t, fine), h = hem ? 1.4 : 0; if (q.k > 0.05) any++;
    pos[o] = q.x - q.nx * h; pos[o + 1] = q.y - q.ny * h; pos[o + 2] = q.z - q.nz * h; const T = TONES[(N(x * 0.02, z * 0.02) > 0 ? 1 : 0) + (N(x * 0.031 + 9, z * 0.031) > 0 ? 2 : 0)], w = 1 + 0.6 * sm(20, 60, -q.y0), sh = hem ? q.shade * 0.5 : q.shade; col[o] = T.r * sh * w; col[o + 1] = T.g * sh; col[o + 2] = T.b * sh; ak[o] = PAT.rock; ak[o + 1] = q.grow; ak[o + 2] = 1;
  } if (fine && i % 12 === 11) yield; }
  if (!any) return null; const ixs = new Uint16Array((A + 2) * (B + 2) * 6); let m = 0; for (let i = 0; i < A + 2; i++) for (let j = 0; j < B + 2; j++) { const a = i * W + j, b = a + 1, c = a + W, d = c + 1; if (F.alongZ) { ixs[m] = a; ixs[m + 1] = b; ixs[m + 2] = d; ixs[m + 3] = a; ixs[m + 4] = d; ixs[m + 5] = c; } else { ixs[m] = a; ixs[m + 1] = d; ixs[m + 2] = b; ixs[m + 3] = a; ixs[m + 4] = c; ixs[m + 5] = d; } m += 6; }
  if (fine) yield; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aK', new THREE.BufferAttribute(ak, 3)); g.setIndex(new THREE.BufferAttribute(ixs, 1)); g.computeVertexNormals();
  // (the light on an edge comes from the rock's own plane, not from the hem behind it)
  const q = g.attributes.normal.array, rim = (o, p) => { q[o * 3] = q[p * 3]; q[o * 3 + 1] = q[p * 3 + 1]; q[o * 3 + 2] = q[p * 3 + 2]; }; for (let j = 0; j < W; j++) { rim(W + j, 2 * W + j); rim((A + 1) * W + j, A * W + j); } for (let i = 0; i < A + 3; i++) { rim(i * W + 1, i * W + 2); rim(i * W + B + 1, i * W + B); }
  g.computeBoundingSphere(); return g;
}
/** The cut face round the camera: a plain patch a frame, the nearest first, then the fine cut of those close by, a slice a frame. */
function skins(scene, ground, clear) {
  const cells = new Map(), root = new THREE.Group(), L = LEDGES.cell, one = new THREE.Matrix4(), white = new THREE.Color(1, 1, 1), stats = { patches: 0, fine: 0, tris: 0, ms: 0 }; root.name = 'coral-face'; scene.add(root); let job = null;
  const drop = (c, k) => { const m = c[k]; if (m) { root.remove(m); m.geometry.dispose(); m.dispose(); } c[k] = null; };
  const mesh = (g) => { const m = new THREE.InstancedMesh(g, materialOf('head'), 1); m.setMatrixAt(0, one); m.setColorAt(0, white); m.boundingSphere = g.boundingSphere; m.name = 'coral-face-patch'; m.receiveShadow = false; root.add(m); return m; };
  const run = (F, d) => { const j = skinOf(F, d); for (;;) { const r = j.next(); if (r.done) return r.value; } };
  return { root, stats,
    update(p) {
      const n = Math.ceil(LEDGES.skin / L), ix = Math.floor(p.x / L), iz = Math.floor(p.z / L), t0 = performance.now(); let made = false, looked = 0; stats.patches = stats.fine = stats.tris = 0;
      for (let r = 0; r <= n && !made; r++) for (let a = -r; a <= r && !made; a++) for (let b = -r; b <= r && !made; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const k = (ix + a) * 100003 + iz + b; if (cells.has(k)) continue; if (looked++ > 11) { made = true; break; } const F = faceCell(ground, ix + a, iz + b, clear), g = F && run(F, PLAIN); cells.set(k, g ? { F, plain: mesh(g), fine: null, d: 0 } : null); if (F) made = true; }
      if (cells.size > 260) for (const [k, c] of cells) { if (!c) { cells.delete(k); continue; } if (Math.abs(c.F.ix - ix) > n + 1 || Math.abs(c.F.iz - iz) > n + 1) { if (job?.c === c) job = null; drop(c, 'plain'); drop(c, 'fine'); cells.delete(k); } }
      let want = null;
      for (const c of cells.values()) if (c) { const S = c.plain.geometry.boundingSphere; c.d = S.center.distanceTo(p) - S.radius; if (c.d > LEDGES.near[1] - S.radius * 0.5) drop(c, 'fine'); else if (!c.fine && c.d < LEDGES.near[0] - S.radius * 0.5 && !(want && want.d < c.d)) want = c;
        const see = c.d < LEDGES.skin; if (c.fine) c.fine.visible = see; c.plain.visible = see && !c.fine; if (see) { stats.patches++; const m = c.fine || c.plain; if (c.fine) stats.fine++; stats.tris += m.geometry.index.count / 3; } }
      if (!made && (job || want)) { job ??= { c: want, g: skinOf(want.F, FINE) }; const r = job.g.next(); if (r.done) { const c = job.c; job = null; if (r.value) { c.fine = mesh(r.value); c.plain.visible = false; } } }
      stats.ms = Math.max(stats.ms, performance.now() - t0);
    },
    dispose() { job = null; for (const c of cells.values()) if (c) { drop(c, 'plain'); drop(c, 'fine'); } cells.clear(); scene.remove(root); } };
}

const _x = new THREE.Vector3(), _z = new THREE.Vector3(), _s = new THREE.Vector3();
function things(ground, ix, iz, clear) {
  return ledgesAt(ground, ix, iz, clear).map((l) => { const m = new THREE.Matrix4().makeBasis(_x.set(l.tx, 0, l.tz), UP, _z.set(l.ox, 0, l.oz)); m.scale(_s.set(l.w, l.H, l.D)); m.setPosition(l.x, l.y, l.z); const c = l.c.clone(), w = sm(20, 60, -l.y); c.r *= 1 + 0.9 * w; c.g *= 1 + 0.35 * w; return { k: l.cave ? 'cave' : 'ledge', x: l.x, y: l.y, z: l.z, s: 0, m, c }; });
}
/** Pushes p out of the slabs near it, by the shortest way: over, under or off the lip. */
export function pushOut(ground, clear) {
  const L = LEDGES.cell;
  return (p, r = 0.45) => {
    if (!(p.y < LEDGES.top + 3) || p.y < -LEDGES.deep - 5) return false; let hit = false;
    for (let a = Math.floor((p.x - 13) / L), a1 = Math.floor((p.x + 13) / L); a <= a1; a++) for (let b = Math.floor((p.z - 13) / L), b1 = Math.floor((p.z + 13) / L); b <= b1; b++) for (const l of ledgesAt(ground, a, b, clear)) {
      const dx = p.x - l.x, dz = p.z - l.z, u = (dx * l.tx + dz * l.tz) / l.w; if (u < -0.97 || u > 0.97) continue;
      const o = dx * l.ox + dz * l.oz, front = (-0.12 + 1.1 * lip(u)) * l.D + r, top = 0.12 * l.H + r, low = -(0.13 + (l.cave ? 0.34 : 0.05) * u * u) * l.H - r, h = p.y - l.y; if (o > front || h > top || h < low || o < -l.D * 0.4) continue;
      hit = true; const up = top - h, dn = h - low, fr = front - o; if (fr < up && fr < dn) { p.x += l.ox * fr; p.z += l.oz * fr; } else if (up <= dn) p.y += up; else p.y -= dn;
    }
    const g = ground(p.x, p.z); if (p.y - g > 6 + r) return hit; const e = 1.5, gx = (ground(p.x + e, p.z) - ground(p.x - e, p.z)) / (2 * e), gz = (ground(p.x, p.z + e) - ground(p.x, p.z - e)) / (2 * e), sl = Math.hypot(gx, gz); if (sl < 0.5) return hit;
    const over = (p.y - g) / Math.hypot(1, sl), need = faceOut(p.x, p.z, p.y, sl) + r * 0.6; if (over < need) { const q = (need - over) / Math.hypot(1, sl); p.x -= gx * q; p.y += q; p.z -= gz * q; hit = true; }   // (off the cut face)
    return hit;
  };
}
export function installLedges(ctx = {}) {
  const { scene = null, camera = null, world = null, clear = null } = ctx; if (!scene || !camera || !world || typeof world.groundAt !== 'function') return { update() {}, hide() {}, dispose() {}, stats: {} };
  const ground = (x, z) => world.groundAt(x, z), under = { reach: LEDGES.reach, k: 1 };
  const solid = pushOut(ground, clear), before = world.reefCollide; let live = true; world.reefCollide = (p, r) => { const a = before ? before(p, r) : false, b = live && !GARDEN.indoors() ? solid(p, r) : false; return a || b; };
  const F = nearField(ctx, { ...LEDGES, name: 'coral-ledges', geos, matOf: () => materialOf('head'), plan: (ix, iz) => things(ground, ix, iz, clear), state: (p) => (p.y < 0.2 && !GARDEN.indoors() && ground(p.x, p.z) < -14 ? under : null) });
  let skin = null, off = false;
  return { ...F, face: () => skin, update(dt) { F.update(dt); const p = camera.position, on = !off && F.stats.on; if (on && !skin) skin = skins(scene, ground, clear); if (skin) { skin.root.visible = on; if (on) { skin.update(p); } } },
    hide(v = true) { off = !!v; F.hide(v); if (off && skin) skin.root.visible = false; }, dispose() { live = false; if (before) world.reefCollide = before; F.dispose(); if (skin) skin.dispose(); skin = null; } };
}
