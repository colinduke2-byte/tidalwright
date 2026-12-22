// Tidewright farmland from afar (the island head start, December 2026): a very light picture of an island's worked land for its far version, so that
// nothing jumps into being when the near island loads (world.js: 1200 m from the shore coming in, 1300 m going out).
// The ground colours need no help: landPaint is in the island's own colour, which the coarse tiles read too. What the coarse land lacks is all that
// stands on it, so this draws, from the same plan (islands-extra/land-*.js, the format is in farmland.js):
//   buildings   simple blocks under a roof of the right pitch and colour; a ruin is its two gables and low walls
//   walls and hedges   thin raised strips, two faces to a stretch, laid along the ground; rails are not drawn past 700 m near or far
//   orchards, banana plots, hay cocks and the plan's own trees   a few low masses on the crop's own grid, each standing for several
// Everything goes in one mesh, and where the far group already has a mesh of the plain solid look (its trees, its cottage) in that one: no draw call.
// Built once with the far group and freed with it. Each piece is worth the area it shows to the open sea for its triangles: walls hidden behind
// their own hill are left out first, then the smallest things, until the count is inside the allowance (FAR_MAX).
// The far trees and the biggest rocks: shore.js's far fur strews its groves by its own rule, thickest along the rim, and where the near island grows
// its trees elsewhere (Whalebone, Gullhaven, the Tangle Isles) every wood jumped at the swap. islands-extra/far-stands.js holds where the near ones
// really stand, a mass or so a tree, written by tests/land/far-node.mjs --stands (run it again when an island's planting changes: the test says so).
//   farStands(I, H) -> a mesh named 'far-fur' (or null), for farIsland's opts.extra with fur off
//   addFarLand(target, I, H, plan)   target: the far group (or one mesh of it); H: the island's height function. Returns target.
import * as THREE from 'three';
import * as S from './shore.js';
import { BUILD, CROPS, inPoly, edgeDist } from './farmland.js';
import { twinMaterial } from './shared.js';
import { STANDS } from './islands-extra/far-stands.js';
import { clamp } from './islands/common.js';

/** The most triangles an island's far land may cost. */
export const FAR_MAX = { cliffs: 900, other: 500 };
const C = S.C, BYRE = C('#7a6654'), THATCH = C('#b0935a'), PALM = C('#b79a5c'), SHED = C('#6b5a4c'), SLAB = C('#7d7468'), BOARD = C('#9a8468'), TAR = C('#5f564c'), CANE = C('#8f7746'), HOLLOW = C('#4a4034'), RACK = C('#8d7356');
const HEDGE = C('#5a8248'), HEDGE_HI = C('#7da35c');
/** The trees and crops with a shape from afar: crown radius, height of its middle, half its height, colour below and above; share: how many near ones a far one stands for. */
const MASS = {
  'crop-fruit': { r: 1.45, y: 1.9, h: 1.15, lo: C('#4a7f44'), hi: C('#7fae5e') }, 'crop-banana': { r: 1.7, y: 2.2, h: 1.1, lo: C('#55903f'), hi: C('#8fbf5c') },
  'crop-stook': { r: 0.95, y: 0.7, h: 1.1, lo: C('#b39c58'), hi: C('#d9c070'), cone: true },
  windtree: { r: 2.1, y: 3.4, h: 0.9, lo: C('#4a6b40'), hi: C('#6f9150') }, gumbo: { r: 2.6, y: 5.2, h: 1.7, lo: C('#4c7a44'), hi: C('#7aa65a') },
};
const quad = (o, a, b, c, d, k) => { o.push([a, b, c, k], [a, c, d, k]); }, tri = (o, a, b, c, k) => { o.push([a, b, c, k]); }, dim = (c, k) => c.clone().multiplyScalar(k);
/** The look a byre or a shed takes (farmland.js lookOf: by the plan, else by its place). */
const lookOf = (s) => (s.look !== undefined ? s.look % 2 : Math.floor(Math.abs(Math.sin((s.x || 0) * 12.99 + (s.z || 0) * 78.23)) * 4375.85) % 2);

/** One building as a block: triangles [a, b, c, colour] in world metres. Sizes and heights are those of BUILD's own models. */
function block(s, H, pal) {
  const D = BUILD[s.kind]; if (!D) return [];
  const [w, d] = s.size || D.size, ry = s.ry || 0, c = Math.cos(ry), n = Math.sin(ry), out = [], x = w / 2, z = d / 2; let hi = -Infinity;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) hi = Math.max(hi, H(s.x + i * x * c + j * z * n, s.z - i * x * n + j * z * c) ?? 0);   // the floor, as landDress sets it
  const y0 = hi + (s.dy ?? 0.04), P = (lx, y, lz) => [s.x + lx * c + lz * n, y0 + y, s.z - lx * n + lz * c];
  const box = (bx, bz, y, k, back = y, foot = -1.2) => {   // four walls; back: the height at the back (-z)
    quad(out, P(-bx, foot, bz), P(bx, foot, bz), P(bx, y, bz), P(-bx, y, bz), k); quad(out, P(bx, foot, -bz), P(-bx, foot, -bz), P(-bx, back, -bz), P(bx, back, -bz), k);
    quad(out, P(bx, foot, bz), P(bx, foot, -bz), P(bx, back, -bz), P(bx, y, bz), k); quad(out, P(-bx, foot, -bz), P(-bx, foot, bz), P(-bx, y, bz), P(-bx, back, -bz), k);
  };
  const gable = (y, rise, over, roof, end) => {   // two slopes, eaves out and down by the overhang, and the gable ends
    const X = x + over, Z = z + over, e = y - over * rise / z + 0.12, r = y + rise + 0.18;
    quad(out, P(-X, e, Z), P(X, e, Z), P(X, r, 0), P(-X, r, 0), roof); quad(out, P(X, e, -Z), P(-X, e, -Z), P(-X, r, 0), P(X, r, 0), roof);
    if (end) { tri(out, P(x, y, z), P(x, y, -z), P(x, y + rise, 0), end); tri(out, P(-x, y, -z), P(-x, y, z), P(-x, y + rise, 0), end); }
  };
  const mono = (yb, yf, over, roof) => { const k = (yf - yb) / d, X = x + over, Z = z + over; quad(out, P(-X, yf + k * over + 0.1, Z), P(X, yf + k * over + 0.1, Z), P(X, yb - k * over + 0.1, -Z), P(-X, yb - k * over + 0.1, -Z), roof); };
  const stone = dim(pal, 0.86), look = lookOf(s);
  if (s.kind === 'byre') { const l = s.roof && s.look === undefined ? 0 : look; box(x, z, 2.3, stone); gable(2.3, l ? 1.95 : 1.7, l ? 0.42 : 0.3, dim(s.roof ? C(s.roof) : l ? THATCH : BYRE, 0.95), stone); }
  else if (s.kind === 'shed') { const k = dim(s.wall ? C(s.wall) : look ? TAR : BOARD, 0.95); if (look) { box(x, z, 2.35, k, 1.95); mono(1.95, 2.35, 0.24, s.roof ? C(s.roof) : SLAB); } else { box(x, z, 2.1, k); gable(2.1, 0.95, 0.27, dim(s.roof ? C(s.roof) : SHED, 0.95), dim(k, 0.95)); } }
  else if (s.kind === 'shelter') { box(x, z, 2.2, stone, 1.7); mono(1.73, 2.23, 0.26, s.roof ? C(s.roof) : C('#8a7458')); }
  else if (s.kind === 'thatch') { box(x - 0.1, z - 0.1, 2.0, CANE, 2.0, -0.3); gable(2.1, 1.35, 0.5, dim(s.roof ? C(s.roof) : PALM, 0.95), HOLLOW); }
  else if (s.kind === 'well') { box(0.85, 0.6, 1.86, dim(stone, 0.7)); gable(1.86, 0.52, 0.2, dim(s.roof ? C(s.roof) : BYRE, 0.95), null); }
  else if (s.kind === 'dryrack') { quad(out, P(-x, 1.05, 0), P(x, 1.05, 0), P(x, 1.75, 0), P(-x, 1.75, 0), RACK); quad(out, P(x, 1.05, 0), P(-x, 1.05, 0), P(-x, 1.75, 0), P(x, 1.75, 0), RACK); }
  else if (s.kind === 'kiln') { const m = 6, q = (k, y, r) => P(Math.sin(k / m * Math.PI * 2) * r, y, Math.cos(k / m * Math.PI * 2) * r); for (let k = 0; k < m; k++) { quad(out, q(k, -1.2, 2.2), q(k + 1, -1.2, 2.2), q(k + 1, 2.85, 1.85), q(k, 2.85, 1.85), stone); if (k > 1) tri(out, q(0, 2.85, 1.85), q(k - 1, 2.85, 1.85), q(k, 2.85, 1.85), HOLLOW); } }
  else if (s.kind === 'ruin') {   // the two gables stand; the side walls are down to about 1.2 m, and it is open to the sky
    box(x, z, 1.25, stone); for (const [sx, top] of [[1, 2.4], [-1, 3.2]]) { const a = P(sx * x, 1.2, z), b = P(sx * x, 1.2, -z), t = P(sx * x, top, sx > 0 ? -0.5 : 0); tri(out, a, b, t, stone); tri(out, b, a, t, stone); }
  }
  return out;
}

/**
 * Everything of the plan worth seeing from afar, as triangles [a, b, c, colour] with colour a Color or, for a shaded one, three of them.
 * o.max: the allowance; o.pieces: an array that gets one record a piece kept ({ kind, x, z, n: triangles, ends }), for tests.
 */
export function farLandTris(I, H, plan, o = {}) {
  const max = o.max ?? FAR_MAX[I.id] ?? FAR_MAX.other, out = [], cand = [], stones = (plan.stone || ['#d8d4c8']).map((c) => C(c)), pal = stones.reduce((a, c) => a.add(c), new THREE.Color(0, 0, 0)).multiplyScalar(1 / stones.length);
  const h = (x, z) => H(x, z) ?? 0;
  /** Is a point y m up at (x, z) in sight of a boat well off on the bearing (sx, sz)? The line of sight falls to deck height 1500 m out. */
  const seen = (x, y, z, sx, sz) => { const k = (y - 4) / 1500; for (let i = 0; i < REACH.length; i++) { const s = REACH[i]; if ((H(x + sx * s, z + sz * s) ?? -9) > y - k * s) return false; } return true; };
  const worth = (x, y, z, ux, uz, len, tall) => {   // the area it shows, summed over eight bearings; twice as much where it stands against the sky
    const v = VIS; for (let i = 0; i < 8; i++) v[i] = seen(x, y, z, DIR[i][0], DIR[i][1]) ? 1 : 0;
    let a = 0; for (let i = 0; i < 8; i++) if (v[i]) a += (ux || uz ? Math.abs(ux * DIR[i][1] - uz * DIR[i][0]) : 1) * (1 + v[(i + 4) % 8]); return a * len * tall;
  };
  for (const s of plan.buildings || []) { const t = block(s, H, pal); if (t.length) { out.push(...t); o.pieces?.push({ kind: s.kind, x: s.x, z: s.z, n: t.length }); } }   // always: they are what says that people live here
  // boundaries: each side once, in stretches that keep within 0.35 m of the ground
  const done = new Set();
  for (const f of plan.fields || []) f.pts.forEach((a, e) => {
    const b = f.pts[(e + 1) % f.pts.length], kind = Array.isArray(f.edge) ? f.edge[e] : f.edge; if (kind !== 'wall' && kind !== 'hedge') return;
    const key = [a, b].map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).sort().join('|'); if (done.has(key)) return; done.add(key);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 2) return; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, n = Math.max(1, Math.round(L / 3)), ys = []; for (let i = 0; i <= n; i++) ys.push(h(a[0] + ux * L * i / n, a[1] + uz * L * i / n));
    const wide = (f.gates || []).filter((g) => g.e === e && (g.w || 3) >= 6).map((g) => [g.t * L - g.w / 2, g.t * L + g.w / 2]);   // only an opening wide enough to see from there
    for (let i = 0; i < n;) {
      let j = i + 1; for (let q = i + 2; q <= n && (q - i) * L / n <= 27; q++) { let ok = true; for (let m = i + 1; m < q; m++) if (Math.abs(ys[i] + (ys[q] - ys[i]) * (m - i) / (q - i) - ys[m]) > 0.35) { ok = false; break; } if (!ok) break; j = q; }
      const s0 = L * i / n, s1 = L * j / n, sm = (s0 + s1) / 2, x = a[0] + ux * sm, z = a[1] + uz * sm, hedge = kind === 'hedge', tall = hedge ? 1.32 : 1 - 0.45 * clamp(((f.tumble ?? 0.04) - 0.12) * 1.5, 0, 1); let area = tall;
      for (const w of wide) if (sm > w[0] && sm < w[1]) area = 0;
      if (area) cand.push({ v: worth(x, (ys[i] + ys[j]) / 2 + tall, z, ux, uz, s1 - s0, tall) / 4, kind, x, z, tall, ends: [[a[0] + ux * s0, ys[i], a[1] + uz * s0], [a[0] + ux * s1, ys[j], a[1] + uz * s1]], nx: uz, nz: -ux });
      i = j;
    }
  });
  // the masses: a crop's own grid (farmland.js buildField's, without its jitter) thinned to one in `share`, that much wider
  const mass = (key, x, z, s, share) => { const M = MASS[key], y = h(x, z), k = s * Math.sqrt(Math.min(share, 2.2)), n = M.cone ? 4 : 8; cand.push({ v: worth(x, y + (M.y + M.h) * s, z, 0, 0, M.r * k * 2, M.h * s * 1.4) / n, kind: key, x, z, y, k, s, M, n }); };
  for (const f of plan.fields || []) {
    const cr = CROPS[f.crop]; if (!cr || !MASS[cr.key]) continue;
    const a = f.rows ?? 0, dx = Math.sin(a), dz = Math.cos(a), xs = f.pts.map((p) => p[0]), zs = f.pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.hypot(x1 - x0, z1 - z0) / 2, row = f.row || cr.row, step = f.step || cr.step, margin = f.margin ?? 2.2, at = [], keep = [...(plan.buildings || []).map((b) => [b.x, b.z, 4.5]), ...(f.gates || []).map((g) => { const p = f.pts[g.e], q = f.pts[(g.e + 1) % f.pts.length]; return [p[0] + (q[0] - p[0]) * g.t, p[1] + (q[1] - p[1]) * g.t, 3.4]; })];   // keep: no tree there near, so none here
    for (let u = -R; u <= R; u += row) for (let v = -R; v <= R; v += step) { const x = cx + dz * u + dx * v, z = cz - dx * u + dz * v; if (inPoly(f.pts, x, z) && edgeDist(f.pts, x, z) >= margin && !keep.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2])) at.push([x, z]); }
    const share = Math.max(1, Math.min(row, step) < 4 ? 3 : 1.7), want = Math.max(1, Math.round(at.length / share)); for (let i = 0; i < want; i++) { const [x, z] = at[Math.floor((i + 0.5) * at.length / want)]; mass(cr.key, x, z, (cr.size[0] + cr.size[1]) / 2, share); }
  }
  if (!STANDS[I.id]) for (const p of plan.props || []) if (MASS[p.key]) mass(p.key, p.x, p.z, p.s || 1, 1);
  cand.sort((a, b) => b.v - a.v);
  for (const q of cand) {
    const n = q.ends ? 4 : q.n; if (q.v <= 0 || out.length + n > max) continue; o.pieces?.push({ kind: q.kind, x: q.x, z: q.z, n, ends: q.ends });
    if (q.ends) {   // two faces leaning together, so it has a top light and no gap at a bend
      const [a, b] = q.ends, hedge = q.kind === 'hedge', w = hedge ? 0.6 : 0.36, lo = hedge ? HEDGE : dim(stones[(Math.abs(Math.round(q.x + q.z)) % stones.length)], 0.82), P = (p, s, y) => [p[0] + q.nx * s, p[1] + y, p[2] + q.nz * s], k = hedge ? [HEDGE, HEDGE_HI] : [lo, lo];
      const A = P(a, w, -0.45), B = P(b, w, -0.45), D = P(a, -w, -0.45), E = P(b, -w, -0.45), T = P(a, 0, q.tall), U = P(b, 0, q.tall); out.push([B, A, T, [k[0], k[0], k[1]]], [B, T, U, [k[0], k[1], k[1]]], [D, E, U, [k[0], k[0], k[1]]], [D, U, T, [k[0], k[1], k[1]]]);
    } else {
      const { M } = q, a0 = (q.x * 1.3 + q.z) % 1.57, m = 4, p = (i, y, r) => [q.x + Math.sin(a0 + i / m * Math.PI * 2) * r, q.y + y, q.z + Math.cos(a0 + i / m * Math.PI * 2) * r], r = M.r * q.k, mid = M.cone ? -0.2 : M.y * q.s, top = (M.y + M.h) * q.s, foot = (M.y - M.h) * q.s;
      for (let i = 0; i < m; i++) { out.push([p(i, mid, r), p(i + 1, mid, r), [q.x, q.y + top, q.z], [M.lo, M.lo, M.hi]]); if (!M.cone) out.push([p(i + 1, mid, r), p(i, mid, r), [q.x, q.y + foot, q.z], M.lo]); }
    }
  }
  return out;
}
const VIS = new Uint8Array(8), REACH = [4, 10, 22, 42, 75, 125, 200, 320], DIR = Array.from({ length: 8 }, (_, i) => [Math.sin((i + 0.5) * Math.PI / 4), Math.cos((i + 0.5) * Math.PI / 4)]);

/** Flat-shaded position, normal and colour arrays of a triangle list. */
function arraysOf(t) {
  const n = t.length * 3, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), u = new THREE.Vector3(), v = new THREE.Vector3();
  t.forEach(([a, b, c, k], i) => {
    u.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(v.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize();
    [a, b, c].forEach((p, j) => { const q = (i * 3 + j) * 3, cl = Array.isArray(k) ? k[j] : k; pos.set(p, q); nor[q] = u.x; nor[q + 1] = u.y; nor[q + 2] = u.z; col[q] = cl.r; col[q + 1] = cl.g; col[q + 2] = cl.b; });
  });
  return { position: pos, normal: nor, color: col };
}
const meshOf = (own, name) => { const g = new THREE.BufferGeometry(); for (const k in own) g.setAttribute(k, new THREE.BufferAttribute(own[k], 3)); const m = new THREE.Mesh(g, twinMaterial(S.mats().solid, 'plain')); m.name = name; m.updateMatrix(); m.matrixAutoUpdate = false; m.userData.staticMatrix = true; return m; };

/** The shapes of the stands: rings from the foot up, [share of the height, share of the radius], and a top; n sides; tree: counts as one. */
export const STAND = {
  wind: { rings: [[0.62, 0.95]], foot: 0.43, n: 5, tree: true }, gumbo: { rings: [[0.58, 0.88]], foot: 0.46, n: 5, tree: true }, bush: { rings: [[0.35, 1]], foot: 0, n: 5, tree: true },
  canopy: { rings: [[0.66, 0.95]], foot: 0.54, n: 5, tree: true }, palm: { rings: [[0.84, 0.95]], foot: 0.76, n: 5, tree: true }, shrub: { rings: [[0, 0.85], [0.6, 0.85]], foot: null, n: 4 },   // (Emberpeak's)
  mangrove: { rings: [[0.14, 0.8], [0.62, 0.95]], foot: null, n: 5, k: 1.12, tree: true }, rock: { rings: [[-0.2, 1.05], [0.55, 0.78]], foot: null, n: 5 },
};
/** The island's far trees and rocks where the near ones stand (islands-extra/far-stands.js), in one mesh. */
export function farStands(I, H) {
  const D = STANDS[I.id]; if (!D) return null;
  const t = []; let trees = 0;
  for (const kind in D) {
    const [hex, list] = D[kind], M = STAND[kind], base = dim(C(hex), M.k ?? 1), n = M.n;
    for (let i = 0; i < list.length; i += 4) {
      const x = I.x + list[i], z = I.z + list[i + 1], r = list[i + 2] / 2, h = list[i + 3] / 2, y = H(x, z) ?? 0, v = 0.9 + 0.2 * ((i * 0.1545) % 1), lo = dim(base, 0.84 * v), hi = dim(base, 1.16 * v), a0 = i * 0.7, top = [x, y + h, z];   // (tops are heights over the ground, r and h in half metres)
      const p = (k, [sy, sr]) => { const a = a0 + k / n * Math.PI * 2, w = r * sr * (0.9 + 0.2 * ((k * 0.618 + i * 0.31) % 1)); return [x + Math.sin(a) * w, y + h * sy, z + Math.cos(a) * w]; }, R = M.rings;
      for (let k = 0; k < n; k++) {
        const q = (k + 1) % n, up = R[R.length - 1];
        if (M.foot !== null) t.push([p(q, R[0]), p(k, R[0]), [x, y + h * M.foot, z], lo]);
        if (R[1]) { quad(t, p(k, R[0]), p(q, R[0]), p(q, R[1]), p(k, R[1]), dim(base, v)); }
        t.push([p(k, up), p(q, up), top, [dim(base, v), dim(base, v), hi]]);
      }
      if (M.tree) trees++;
    }
  }
  const m = meshOf(arraysOf(t), 'far-fur'); m.userData.trees = trees; return m;
}

/** Add the plan's far look to an island's far group (or to one mesh of it), in a mesh that is there already where one will take it. */
export function addFarLand(target, I, H, plan, o = {}) {
  const t = farLandTris(I, H, plan, o); if (!t.length) return target;
  const own = arraysOf(t), n = t.length * 3;
  let host = target.isMesh ? target : null; if (!host) for (const m of target.children) if (HOSTS.has(m.name) && m.isMesh && !m.isInstancedMesh && ['position', 'normal', 'color'].every((k) => m.geometry.attributes[k])) { host = m; break; }
  let base = 0;
  if (host) { const g = new THREE.BufferGeometry(), old = host.geometry, flat = old.index ? old.toNonIndexed() : old; base = flat.attributes.position.count; for (const k in own) { const A = new Float32Array((base + n) * 3); A.set(flat.attributes[k].array.subarray(0, base * 3)); A.set(own[k], base * 3); g.setAttribute(k, new THREE.BufferAttribute(A, 3)); } if (flat !== old) flat.dispose(); old.dispose(); host.geometry = g; }
  else { host = meshOf(own, 'far-farm'); target.add(host); }
  host.userData.land = { from: base, count: n };   // where the land's own vertices are, for tests
  if (target.userData.tris) target.userData.tris += t.length;
  return target;
}
/** Far meshes of the plain solid look that can carry the land too. */
const HOSTS = new Set(['far-fur', 'far-props', 'far-keeper', 'far-skeleton', 'far-arches', 'far-stacks']);
