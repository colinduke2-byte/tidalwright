// Tidewright: the relief of the coral chain's great walls (the Blue Edge, Ringwater's windward side): long ledges of reef rock standing out of the
// face in beds, one under another, pale where the light from above falls on their tops, black in the hollow under them, some of them roofs of caves.
// They read from thirty metres off, where the wall was one flat blue. garden.js grows its plates and fans on them, a diver cannot swim through one.
// Between them the face itself is cut into the same beds (the skin, a patch of 24 m to a mesh): a lip and a dark undercut at each, ribs and gullies across them.
//   faceOut(ground, x, z, y, slope) -> how far the skin stands out of the plain face there, m
//   ledgesAt(ground, ix, iz, clear) -> the ledges of one cell (LEDGES.cell wide), pure: [{ x, y, z, tx, tz, ox, oz, w, D, H, cave, seed, c }]
//   pushOut(ground, clear) -> (p, r) => moved   keeps a point out of their rock
//   installLedges(ctx) -> { update, hide, dispose, stats }
import * as THREE from 'three';
import { mulberry, N, sm } from '../../islands/common.js';
import * as S from '../../shore.js';
import { PAT } from '../../coral-look.js';
import { Form, P, materialOf } from './growth.js';
import { nearField, GARDEN } from './garden.js';

export const LEDGES = { cell: 24, reach: 92, fade: 14, cap: { ledge: 70, cave: 30 }, lod: { ledge: [10, 34], cave: [6, 34] }, bed: 8.5, top: -11, deep: 150, skin: 84 };   // m; bed: from one bed of ledges to the next, down the face; skin: how far the cut face is drawn
const TONES = ['#c2a996', '#b9a79a', '#c9b190', '#b39c9c'].map(S.C), UP = new THREE.Vector3(0, 1, 0);

/** How far out the lip stands at u (-1 .. 1 along the ledge), 1 at its deepest: it runs out to nothing at both ends, its deepest part off the middle. */
const lip = (u) => { if (u <= -1 || u >= 1) return 0; const q = u - 0.22 * (1 - u * u); return Math.pow(1 - q * q, 0.85) * (0.86 + 0.1 * Math.sin(u * 5.3 + 0.8) + 0.07 * Math.sin(u * 11 + 2)); };
/** One ledge: a unit wide each way, a unit out, over a face that falls a unit for each unit out. Its rock, its lip, the black hollow under it and the shade it throws down the face, which runs back into the rock. */
function shape(n, cave) {
  const s = new Form(); s.pat = PAT.rock; const col = (i) => { const u = i / n * 2 - 1, d = lip(u), k = Math.min(1, d * 1.6), b = 0.035 * Math.sin(u * 9 + 1) * k, arch = cave ? 0.34 * u * u * k : 0.03 * k;
    return { A: P([u, 0.13 + b, -0.18], 1.0), B: P([u, 0.11 - b, -0.14 + 0.64 * d], 1.35), C: P([u, 0.05 + b, -0.12 + 1.1 * d], 1.45), E: P([u, 0.03 - 0.13 * k - arch + b, -0.12 + 1.05 * d], 0.42), F: P([u, 0.0 - 0.16 * k - arch * 0.6, -0.06 + 0.46 * d], 0.08), K: P([u, -0.14 - 0.24 * k - 0.1 * d, 0.05 + 0.3 * k], cave ? 0.02 : 0.05), L: P([u, -0.24 - 0.3 * k - (cave ? 0.34 : 0.16) * d, 0.16 + 0.3 * k + (cave ? 0.3 : 0.14) * d], cave ? 0.05 : 0.14) }; };
  for (let i = 0; i < n; i++) { const a = col(i), b = col(i + 1); s.part = 1; if (n > 8) { s.quad(b.A, a.A, a.B, b.B); s.quad(b.B, a.B, a.C, b.C); } else s.quad(b.A, a.A, a.C, b.C); s.part = 2; s.quad(b.C, a.C, a.E, b.E); s.part = 3; if (n > 8) { s.quad(b.E, a.E, a.F, b.F); s.quad(b.F, a.F, a.K, b.K); } else s.quad(b.E, a.E, a.K, b.K); s.part = 4; s.quad(b.K, a.K, a.L, b.L); }
  return s.done();
}
let GEO = null; const geos = () => (GEO ??= { ledge: shape(12, false), ledgeFar: shape(8, false), cave: shape(12, true), caveFar: shape(8, true) });

/** The beds dip and wander along the wall. */
const dip = (x, z) => 2.2 * N(x * 0.012 + 5, z * 0.012 - 3);
/** The face is no plain slope: at each bed the rock above stands out as a lip over a hollow, stronger here and weaker there; ribs run down across them. [out, shade] */
const _o = [0, 1];
function cut(x, z, y) {
  const q = (y - dip(x, z)) / LEDGES.bed, b = Math.floor(q), f = q - b, on = sm(-0.45, 0.2, N(x * 0.04 + b * 3.7, z * 0.04 - b * 1.9)), rib = 0.5 + 0.5 * N(x * 0.085 - 4, z * 0.085 + y * 0.012 + 7);
  const lipK = sm(0.72, 0.86, f), top = 1 - sm(0.02, 0.26, f), under = sm(0.34, 0.5, f) * (1 - sm(0.72, 0.84, f));   // (f: 0 on a bed's top, 1 under the lip of the next)
  _o[0] = 0.12 + 1.3 * rib * rib + on * (2.3 * lipK + 2.0 * top); _o[1] = (0.42 + 0.44 * rib) * (1 - 0.9 * on * under) * (1 + 0.8 * on * top) + 0.1 * on * lipK; return _o;
}
export const faceOut = (x, z, y, slope) => sm(0.5, 0.75, slope) * sm(LEDGES.top + 2, LEDGES.top - 5, y) * cut(x, z, y)[0];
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

/** One patch of the cut face, or null where there is none: a grid a little closer down the fall than along it. World coordinates, so that patches meet. */
function skinOf(ground, ix, iz, clear) {
  const L = LEDGES.cell, x0 = ix * L, z0 = iz * L, e = 3, g0 = ground(x0 + L / 2, z0 + L / 2); if (!Number.isFinite(g0) || g0 > LEDGES.top + 14 || g0 < -LEDGES.deep || clear && clear(x0 + L / 2, z0 + L / 2)) return null;
  const sx = (ground(x0 + L, z0 + L / 2) - ground(x0, z0 + L / 2)) / L, sz = (ground(x0 + L / 2, z0 + L) - ground(x0 + L / 2, z0)) / L; if (Math.hypot(sx, sz) < 0.4) return null;
  const alongZ = Math.abs(sx) > Math.abs(sz), A = 20, B = 8, W = (B + 3), H = new Float32Array((A + 3) * W), at = (i, j) => (alongZ ? [x0 + i / A * L, z0 + j / B * L] : [x0 + j / B * L, z0 + i / A * L]);
  for (let i = -1; i <= A + 1; i++) for (let j = -1; j <= B + 1; j++) { const [x, z] = at(i, j); H[(i + 1) * W + j + 1] = ground(x, z); }
  const n = (A + 1) * (B + 1), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), ak = new Float32Array(n * 3); let any = 0;
  for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) {
    const o = (i * (B + 1) + j) * 3, [x, z] = at(i, j), h = (a, b) => H[(i + 1 + a) * W + j + 1 + b], y = h(0, 0), di = (h(1, 0) - h(-1, 0)) * A / L / 2, dj = (h(0, 1) - h(0, -1)) * B / L / 2, gx = alongZ ? di : dj, gz = alongZ ? dj : di, sl = Math.hypot(gx, gz) || 1e-6, k = sm(0.5, 0.75, sl) * sm(LEDGES.top + 2, LEDGES.top - 5, y), c = cut(x, z, y), out = k > 0 ? k * c[0] : -0.6, q = out / Math.hypot(1, sl); if (k > 0.05) any++;
    pos[o] = x - gx * q; pos[o + 1] = y + q; pos[o + 2] = z - gz * q; const T = TONES[(N(x * 0.02, z * 0.02) > 0 ? 1 : 0) + (N(x * 0.031 + 9, z * 0.031) > 0 ? 2 : 0)], w = 1 + 0.6 * sm(20, 60, -y); const sh = 0.95 + (c[1] - 0.95) * k; col[o] = T.r * sh * w; col[o + 1] = T.g * sh; col[o + 2] = T.b * sh; ak[o] = PAT.rock;
  }
  if (!any) return null; const ixs = new Uint16Array(A * B * 6); let m = 0; for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = i * (B + 1) + j, b = a + 1, c = a + B + 1, d = c + 1; ixs.set(alongZ ? [a, b, d, a, d, c] : [a, d, b, a, c, d], m); m += 6; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aK', new THREE.BufferAttribute(ak, 3)); g.setIndex(new THREE.BufferAttribute(ixs, 1)); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
/** The cut face round the camera: a patch a frame, the nearest first. */
function skins(scene, ground, clear) {
  const cells = new Map(), root = new THREE.Group(), L = LEDGES.cell, one = new THREE.Matrix4(), white = new THREE.Color(1, 1, 1), stats = { patches: 0, tris: 0 }; root.name = 'coral-face'; scene.add(root);
  const drop = (k, m) => { if (m) { root.remove(m); m.geometry.dispose(); m.dispose(); } cells.delete(k); };
  return { root, stats,
    update(p) {
      const n = Math.ceil(LEDGES.skin / L), ix = Math.floor(p.x / L), iz = Math.floor(p.z / L); let made = false; stats.patches = 0;
      for (let r = 0; r <= n && !made; r++) for (let a = -r; a <= r && !made; a++) for (let b = -r; b <= r && !made; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const k = (ix + a) * 100003 + iz + b; if (cells.has(k)) continue; const g = skinOf(ground, ix + a, iz + b, clear); if (!g) { cells.set(k, null); continue; } const m = new THREE.InstancedMesh(g, materialOf('head'), 1); m.setMatrixAt(0, one); m.setColorAt(0, white); m.boundingSphere = g.boundingSphere; m.name = 'coral-face-patch'; m.receiveShadow = false; m.userData.c = [ix + a, iz + b]; root.add(m); cells.set(k, m); made = true; }
      if (cells.size > 260) for (const [k, m] of cells) { if (!m) { cells.delete(k); continue; } const c = m.userData.c; if (Math.abs(c[0] - ix) > n + 1 || Math.abs(c[1] - iz) > n + 1) drop(k, m); }
      for (const m of cells.values()) if (m) { const S = m.geometry.boundingSphere; m.visible = S.center.distanceTo(p) - S.radius < LEDGES.skin; if (m.visible) stats.patches++; }
    },
    dispose() { for (const [k, m] of [...cells]) drop(k, m); scene.remove(root); } };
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
