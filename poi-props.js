// Props for the underwater places (discoveries.js): one Batch per place merges every prop into a single vertex-coloured
// mesh on the shared rock material (one draw call), so a whole site costs one or two draw calls. Shapes are simple and
// chunky to match the toon style: chests, amphorae, bottles, coins, stone tablets, columns, anchors, a seaplane, clams,
// oysters, a diving bell. Small effects (light shafts, glowing specks, faint carvings, glints) are separate meshes.
import * as THREE from 'three';
import { rockMaterial } from './poi-sdf.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
const colCache = new Map();
export function C(hex) { let c = colCache.get(hex); if (!c) { c = new THREE.Color(hex); colCache.set(hex, c); } return c; }

// Geometry templates (built once, shared)
const T = {};
function tmpl(name, make) { return T[name] || (T[name] = make()); }

export class Batch {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; this.light = null; }
  /** Add geometry g at (x, y, z) with rotation (rx, ry, rz) (XYZ Euler), scale (sx, sy, sz) and colour (hex or THREE.Color).
   *  jitter (0..1) varies the colour a little per vertex so flat props do not look plastic. */
  add(g, x, y, z, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, color = '#888888', jitter = 0.06, order = 'XYZ' } = {}) {
    _e.set(rx, ry, rz, order); _q.setFromEuler(_e); _s.set(sx, sy, sz); _p.set(x, y, z);
    _m.compose(_p, _q, _s); _nm.getNormalMatrix(_m);
    const P = g.attributes.position, N = g.attributes.normal, base = this.pos.length / 3, c = typeof color === 'string' ? C(color) : color;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(_m); this.pos.push(_v.x, _v.y, _v.z);
      _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize(); this.nor.push(_n.x, _n.y, _n.z);
      const j = 1 + jitter * (((i * 2654435761) >>> 0) / 4294967296 - 0.5) * 2;
      this.col.push(c.r * j, c.g * j, c.b * j);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
    return this;
  }
  get tris() { return this.idx.length / 3; }
  /** Merge into one mesh. lightAt(x, y, z) -> 0..1 darkens props inside caves (default: open water). */
  mesh(lightAt = null, L = null) {
    const n = this.pos.length / 3;
    if (!L) { L = new Float32Array(n); for (let i = 0; i < n; i++) L[i] = lightAt ? 0.12 + 0.88 * lightAt(this.pos[i * 3], this.pos[i * 3 + 1] + 0.3, this.pos[i * 3 + 2]) : 1; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aLight', new THREE.BufferAttribute(L, 1));
    g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, rockMaterial()); m.matrixAutoUpdate = false; m.updateMatrix();
    m.castShadow = false; m.receiveShadow = true;
    return m;
  }
  /** mesh(), spread over frames: a generator that yields while clock.over() (the per-vertex cave light is the slow part). */
  *meshGen(lightAt, clock) {
    const n = this.pos.length / 3, L = new Float32Array(n);
    for (let i = 0; i < n; i++) { L[i] = 0.12 + 0.88 * lightAt(this.pos[i * 3], this.pos[i * 3 + 1] + 0.3, this.pos[i * 3 + 2]); if ((i & 255) === 255 && clock.over()) yield; }
    if (clock.over()) yield;
    return this.mesh(null, L);
  }
}

// ---------- templates ----------
const box = () => tmpl('box', () => new THREE.BoxGeometry(1, 1, 1));
const cyl = (seg = 10) => tmpl('cyl' + seg, () => new THREE.CylinderGeometry(0.5, 0.5, 1, seg));
const cone = (seg = 8) => tmpl('cone' + seg, () => new THREE.ConeGeometry(0.5, 1, seg));
const sph = (seg = 8) => tmpl('sph' + seg, () => new THREE.SphereGeometry(0.5, seg, Math.max(4, seg * 0.75 | 0)));
const ico = () => tmpl('ico', () => new THREE.IcosahedronGeometry(0.5, 0));
const ico1 = () => tmpl('ico1', () => new THREE.IcosahedronGeometry(0.5, 1));
const torus = () => tmpl('torus', () => new THREE.TorusGeometry(0.5, 0.14, 5, 10));
const torusLo = () => tmpl('torusLo', () => new THREE.TorusGeometry(0.5, 0.16, 3, 6));
const halfCyl = () => tmpl('halfcyl', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, false, 0, Math.PI));
const amphoraG = () => tmpl('amph', () => new THREE.LatheGeometry([[0, -0.5], [0.07, -0.48], [0.16, -0.32], [0.23, -0.05], [0.22, 0.12], [0.13, 0.27], [0.07, 0.34], [0.07, 0.45], [0.1, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 10));
const bottleG = () => tmpl('bottle', () => new THREE.LatheGeometry([[0, -0.5], [0.13, -0.48], [0.14, 0.08], [0.1, 0.2], [0.045, 0.28], [0.045, 0.46], [0.06, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 9));
const gobletG = () => tmpl('goblet', () => new THREE.LatheGeometry([[0, -0.5], [0.3, -0.48], [0.28, -0.42], [0.06, -0.36], [0.05, -0.05], [0.12, 0.05], [0.3, 0.3], [0.33, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 12));
const bellG = () => tmpl('bell', () => new THREE.LatheGeometry([[1.25, 0.0], [1.34, 0.06], [1.3, 0.5], [1.18, 1.3], [1.02, 1.95], [0.7, 2.35], [0.0, 2.48], [0.0, 2.36], [0.62, 2.22], [0.9, 1.88], [1.06, 1.3], [1.16, 0.5], [1.18, 0.06], [1.25, 0.0]].map(([x, y]) => new THREE.Vector2(x, y)), 18));
const shellG = () => tmpl('shell', () => {
  // half of a giant clam: a ribbed bowl, rim wavy along the opening
  const g = new THREE.SphereGeometry(0.5, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), rim = 1 - y / 0.5;
    const k = 1 + 0.12 * Math.cos(a * 5) * rim;
    p.setXYZ(i, x * k, y * 0.75 + 0.05 * Math.cos(a * 5) * rim * rim, z * k * 0.62);
  }
  g.computeVertexNormals(); return g;
});

export const boxG = () => box(), cylG = () => cyl(10), coneG = () => cone(8), sphG = () => sph(10);

// ---------- props ----------
export function chest(b, x, y, z, ry = 0, s = 1, crust = true) {
  const W = '#6a4529', D = '#3f2817', I = '#5b5d61';
  b.add(box(), x, y + 0.28 * s, z, { ry, sx: 1.0 * s, sy: 0.56 * s, sz: 0.62 * s, color: W });
  b.add(halfCyl(), x, y + 0.56 * s, z, { ry, rz: Math.PI / 2, order: 'YXZ', sx: 0.62 * s, sy: 1.0 * s, sz: 0.31 * s, color: D });
  for (const u of [-0.35, 0.35]) { const ox = Math.cos(ry) * u * s, oz = -Math.sin(ry) * u * s; b.add(box(), x + ox, y + 0.45 * s, z + oz, { ry, sx: 0.07 * s, sy: 0.95 * s, sz: 0.66 * s, color: I }); }
  b.add(box(), x + Math.sin(ry) * 0.32 * s, y + 0.48 * s, z + Math.cos(ry) * 0.32 * s, { ry, sx: 0.14 * s, sy: 0.18 * s, sz: 0.06 * s, color: '#c9a64a' });
  if (crust) for (let i = 0; i < 4; i++) b.add(ico(), x + Math.cos(ry + i * 1.7) * 0.4 * s, y + (0.62 + 0.1 * (i % 2)) * s, z + Math.sin(ry + i * 1.3) * 0.2 * s, { sx: 0.16 * s, sy: 0.12 * s, sz: 0.16 * s, color: ['#d0766f', '#a87cc7', '#d9a75a', '#7bb29a'][i] });
}
export function amphora(b, x, y, z, ry = 0, lying = true, s = 1, color = '#b0603a') {
  const rz = lying ? Math.PI / 2 - 0.1 : 0, cy = lying ? y + 0.22 * s : y + 0.5 * s;
  b.add(amphoraG(), x, cy, z, { ry, rz, order: 'YZX', sx: s, sy: s, sz: s, color });
  for (const sd of [-1, 1]) {
    const lx = lying ? 0.26 * s : 0.13 * s * sd, ly = lying ? 0.13 * s * sd : 0.3 * s;
    const ox = Math.cos(ry) * (lying ? lx : lx), oz = -Math.sin(ry) * (lying ? lx : lx);
    b.add(torus(), x + ox, cy + (lying ? 0.02 * s : ly), z + oz + (lying ? ly * 0.0 : 0), { ry: ry + (lying ? 0 : Math.PI / 2), rx: lying ? Math.PI / 2 : 0, sx: 0.16 * s, sy: 0.2 * s, sz: 0.16 * s, color });
  }
}
export function bottle(b, x, y, z, ry = 0, s = 0.36) {
  b.add(bottleG(), x, y + 0.13 * s / 0.36 * 0.36, z, { ry, rz: Math.PI / 2 - 0.15, order: 'YZX', sx: s, sy: s, sz: s, color: '#4f8f6a', jitter: 0.02 });
  b.add(cyl(6), x + Math.cos(ry) * 0.17 * s / 0.36, y + 0.16, z - Math.sin(ry) * 0.17 * s / 0.36, { ry, rz: Math.PI / 2, order: 'YZX', sx: 0.05, sy: 0.06, sz: 0.05, color: '#b88c5a' });
  b.add(box(), x - Math.cos(ry) * 0.02, y + 0.13, z + Math.sin(ry) * 0.02, { ry, sx: 0.16, sy: 0.05, sz: 0.06, color: '#efe6cf' });   // the rolled note inside
}
export function coins(b, x, y, z, n = 9, spread = 0.35, rng = Math.random) {
  for (let i = 0; i < n; i++) {
    const a = rng() * 6.28, r = rng() * spread;
    b.add(cyl(8), x + Math.cos(a) * r, y + 0.02 + (i % 3) * 0.02, z + Math.sin(a) * r, { rx: (rng() - 0.5) * 0.5, rz: (rng() - 0.5) * 0.5, sx: 0.09, sy: 0.018, sz: 0.09, color: i % 4 ? '#d8b04a' : '#a9b3b8', jitter: 0.1 });
  }
}
/** Stone tablet with three suns; `filled` (1..3) says which one is cut deep. */
export function tablet(b, x, y, z, ry = 0, filled = 1) {
  b.add(box(), x, y + 0.04, z, { ry, rx: -0.12, sx: 0.55, sy: 0.08, sz: 0.4, color: '#8d8a7c' });
  for (let k = 0; k < 3; k++) {
    const u = (k - 1) * 0.16, ox = Math.cos(ry) * u, oz = -Math.sin(ry) * u;
    b.add(cyl(10), x + ox, y + 0.085, z + oz, { ry, sx: 0.1, sy: 0.02, sz: 0.1, color: k + 1 === filled ? '#e6b856' : '#a9a493' });
  }
}
export function pearlShell(b, x, y, z, ry = 0, pearl = '#f3eee6', s = 1) {
  b.add(shellG(), x, y + 0.02, z, { ry, sx: 0.36 * s, sy: 0.3 * s, sz: 0.36 * s, rx: Math.PI, color: '#7d7468' });
  b.add(shellG(), x - Math.sin(ry) * 0.08 * s, y + 0.06 * s, z - Math.cos(ry) * 0.08 * s, { ry, rx: -0.9, sx: 0.36 * s, sy: 0.3 * s, sz: 0.36 * s, color: '#8e8476' });
  b.add(sph(8), x, y + 0.08 * s, z, { sx: 0.09 * s, sy: 0.09 * s, sz: 0.09 * s, color: pearl, jitter: 0 });
}
export function oyster(b, x, y, z, ry, s = 1) {
  b.add(sph(6), x, y + 0.03 * s, z, { ry, sx: 0.32 * s, sy: 0.09 * s, sz: 0.24 * s, color: '#6f6a5c' });
  b.add(sph(6), x, y + 0.08 * s, z, { ry, rx: 0.15, sx: 0.28 * s, sy: 0.06 * s, sz: 0.21 * s, color: '#8a8270' });
}
export function goblet(b, x, y, z, s = 0.28) { b.add(gobletG(), x, y + 0.5 * s, z, { sx: s, sy: s, sz: s, color: '#c9ced2', jitter: 0.02 }); }
export function compassProp(b, x, y, z, ry = 0) {
  b.add(cyl(14), x, y + 0.04, z, { ry, sx: 0.32, sy: 0.08, sz: 0.32, color: '#b8893a' });
  b.add(cyl(14), x, y + 0.085, z, { ry, sx: 0.26, sy: 0.01, sz: 0.26, color: '#e9e2c9' });
  b.add(box(), x, y + 0.095, z, { ry, sx: 0.03, sy: 0.01, sz: 0.22, color: '#b33a2a' });
}
export function idol(b, x, y, z, ry = 0) {
  const G = '#e0ae45';
  b.add(cyl(8), x, y + 0.12, z, { ry, sx: 0.36, sy: 0.24, sz: 0.36, color: '#5c5248' });
  b.add(cyl(8), x, y + 0.5, z, { ry, sx: 0.22, sy: 0.5, sz: 0.18, color: G });
  b.add(sph(10), x, y + 0.88, z, { sx: 0.26, sy: 0.3, sz: 0.24, color: G });
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; b.add(cone(5), x + Math.cos(a) * Math.cos(ry) * 0.26, y + 0.88 + Math.sin(a) * 0.26, z - Math.cos(a) * Math.sin(ry) * 0.26, { ry, rz: a - Math.PI / 2, order: 'YXZ', sx: 0.07, sy: 0.16, sz: 0.04, color: G }); }
  b.add(box(), x + Math.sin(ry) * 0.12, y + 0.9, z + Math.cos(ry) * 0.12, { ry, sx: 0.16, sy: 0.04, sz: 0.04, color: '#3a2a1a' });
}
export function lantern(b, x, y, z, ry = 0) {
  b.add(cyl(6), x, y + 0.2, z, { ry, sx: 0.22, sy: 0.34, sz: 0.22, color: '#6b6f72' });
  b.add(cone(6), x, y + 0.45, z, { ry, sx: 0.26, sy: 0.16, sz: 0.26, color: '#4b4f52' });
  b.add(torus(), x, y + 0.58, z, { ry, sx: 0.12, sy: 0.12, sz: 0.12, color: '#4b4f52' });
}
export function obsidian(b, x, y, z, ry = 0) { b.add(ico(), x, y + 0.08, z, { ry, sx: 0.32, sy: 0.14, sz: 0.2, color: '#2a2233', jitter: 0.2 }); }

/** Column: radius r, height h. fallen: lying along heading ry. broken top when standing and `broken`. */
export function column(b, x, y, z, ry, r, h, { fallen = false, broken = false, color = '#a9a08e' } = {}) {
  const drums = Math.max(1, Math.round(h / (r * 2.4)));
  for (let k = 0; k < drums; k++) {
    const hh = h / drums, off = (k + 0.5) * hh, tw = (k * 0.37) % 0.2;
    if (fallen) {
      const gap = k * 0.06;
      b.add(cyl(10), x + Math.sin(ry) * (off + gap), y + r * 0.92, z + Math.cos(ry) * (off + gap), { ry, rx: Math.PI / 2, order: 'YXZ', sx: r * 2, sy: hh * 0.98, sz: r * 2, color, jitter: 0.08 });
    } else b.add(cyl(10), x, y + off, z, { ry: ry + tw, sx: r * 2 * (1 - 0.04 * k), sy: hh * 0.98, sz: r * 2 * (1 - 0.04 * k), color, jitter: 0.08 });
  }
  if (!fallen && !broken) { b.add(box(), x, y + h + r * 0.3, z, { ry, sx: r * 2.8, sy: r * 0.6, sz: r * 2.8, color }); }
  if (!fallen) b.add(box(), x, y + r * 0.2, z, { ry, sx: r * 2.6, sy: r * 0.4, sz: r * 2.6, color });
  if (broken && !fallen) b.add(ico(), x, y + h, z, { ry, sx: r * 1.9, sy: r * 0.7, sz: r * 1.9, color });
}

/** Admiralty anchor lying on its side, or a stone anchor (kind 'stone'). crust: [shank and ring, stock and flukes] colours
 *  for an iron anchor long on the seabed, grown over and dusted with sand (null: bare rusty iron). */
export function anchor(b, x, y, z, ry, s = 1, kind = 'iron', tilt = 0.25, crust = null) {
  if (kind === 'stone') {
    b.add(box(), x, y + 0.18 * s, z, { ry, rz: tilt * 0.4, sx: 0.9 * s, sy: 0.32 * s, sz: 0.7 * s, color: '#7d776b', jitter: 0.15 });
    b.add(torus(), x, y + 0.38 * s, z, { ry, rx: Math.PI / 2, sx: 0.26 * s, sy: 0.26 * s, sz: 0.26 * s, color: '#5f5a50' });
    return;
  }
  const R = crust ? crust[0] : '#5a4438', R2 = crust ? crust[1] : '#6e5040';
  const fx = Math.sin(ry), fz = Math.cos(ry);
  b.add(cyl(6), x, y + 0.2 * s, z, { ry, rx: Math.PI / 2, rz: tilt, order: 'YXZ', sx: 0.16 * s, sy: 2.4 * s, sz: 0.16 * s, color: R });             // shank
  b.add(cyl(6), x + fx * 1.05 * s, y + 0.35 * s, z + fz * 1.05 * s, { ry: ry + Math.PI / 2, rx: Math.PI / 2, rz: 1.2, order: 'YXZ', sx: 0.11 * s, sy: 1.9 * s, sz: 0.11 * s, color: R2 });   // stock
  b.add(torus(), x + fx * 1.3 * s, y + 0.25 * s, z + fz * 1.3 * s, { ry, sx: 0.32 * s, sy: 0.32 * s, sz: 0.32 * s, color: R });
  for (const sd of [-1, 1]) {   // arms and flukes
    const px = x - fx * 1.05 * s + Math.cos(ry) * sd * 0.42 * s, pz = z - fz * 1.05 * s - Math.sin(ry) * sd * 0.42 * s;
    b.add(cyl(6), (px + x - fx * 1.2 * s) / 2, y + 0.18 * s, (pz + z - fz * 1.2 * s) / 2, { ry: ry + sd * 0.9, rx: Math.PI / 2, order: 'YXZ', sx: 0.15 * s, sy: 0.95 * s, sz: 0.15 * s, color: R });
    b.add(cone(4), px + fx * 0.2 * s, y + 0.18 * s + sd * 0.0, pz + fz * 0.2 * s, { ry: ry + sd * 0.4, rx: Math.PI / 2, order: 'YXZ', sx: 0.42 * s, sy: 0.55 * s, sz: 0.12 * s, color: R2 });
  }
}
export function chain(b, x0, y0, z0, x1, y1, z1, link = 0.24, color = '#4a3c35') {
  const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0), n = Math.max(1, Math.floor(L / link));
  const ry = Math.atan2(x1 - x0, z1 - z0), rx = Math.atan2(Math.hypot(x1 - x0, z1 - z0), y1 - y0);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    b.add(torusLo(), x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t, { ry, rx, rz: (i % 2) * Math.PI / 2, order: 'YXZ', sx: link * 0.75, sy: link, sz: link * 0.75, color, jitter: 0.12 });
  }
}
/** Coral clump: a few blobs and branches in reef colours. */
export function coral(b, x, y, z, s, rng, palette = ['#d9707e', '#e8a05a', '#9b72c4', '#6fb59c', '#e5d27a']) {
  const n = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i++) {
    const c = palette[Math.floor(rng() * palette.length)], a = rng() * 6.28, r = rng() * 0.5 * s;
    if (rng() < 0.5) b.add(ico1(), x + Math.cos(a) * r, y + 0.25 * s, z + Math.sin(a) * r, { sx: s * (0.5 + rng() * 0.4), sy: s * (0.35 + rng() * 0.3), sz: s * (0.5 + rng() * 0.4), color: c, jitter: 0.15 });
    else for (let k = 0; k < 3; k++) b.add(cone(5), x + Math.cos(a + k * 2) * r * 0.6, y + 0.35 * s, z + Math.sin(a + k * 2) * r * 0.6, { rx: (rng() - 0.5) * 0.8, rz: (rng() - 0.5) * 0.8, sx: 0.14 * s, sy: 0.8 * s, sz: 0.14 * s, color: c, jitter: 0.1 });
  }
}
export function rocks(b, x, y, z, s, rng, color = '#77756e') {
  for (let i = 0; i < 3; i++) b.add(ico(), x + (rng() - 0.5) * s, y + 0.1 * s, z + (rng() - 0.5) * s, { ry: rng() * 6, sx: s * (0.4 + rng() * 0.5), sy: s * (0.25 + rng() * 0.3), sz: s * (0.4 + rng() * 0.5), color, jitter: 0.12 });
}
/** Giant clam sitting hinge-down, two fluted shells parted at the top and the bright mantle between their lips.
 *  The top of the mantle is at y + 0.66 * s (where a pearl would sit). */
export function clam(b, x, y, z, ry, s, rng, open = 0.4) {
  const mant = ['#2f7cf0', '#7a43e0', '#12c4a0', '#b23fd6', '#18a6e8'][Math.floor(rng() * 5)];
  const tilt = 0.12 + open * 0.3, cx = Math.cos(ry), cz = -Math.sin(ry);
  for (const sd of [-1, 1]) {
    b.add(shellG(), x + cx * sd * 0.05 * s, y + 0.26 * s, z + cz * sd * 0.05 * s, { ry, rz: sd * (Math.PI / 2 - tilt), order: 'YXZ', sx: s, sy: s * 0.95, sz: s, color: sd < 0 ? '#d4cbb4' : '#c9bfa6' });
  }
  b.add(sph(10), x, y + 0.6 * s, z, { ry, sx: s * (0.16 + open * 0.22), sy: s * 0.12, sz: s * 0.56, color: mant, jitter: 0.25 });   // the mantle
  b.add(sph(8), x, y + 0.64 * s, z, { ry, sx: s * 0.05, sy: s * 0.05, sz: s * 0.08, color: '#1b2730', jitter: 0 });                // its siphon
}
/** The coral-grown seaplane, nose down a little, one float torn off. */
export function seaplane(b, x, y, z, ry, rng) {
  const P = '#c7c09f', P2 = '#8c8a72', fx = Math.sin(ry), fz = Math.cos(ry), sx = Math.cos(ry), sz = -Math.sin(ry);
  const at = (f, s, h) => [x + fx * f + sx * s, y + h, z + fz * f + sz * s];
  let p = at(0, 0, 1.7); b.add(cyl(10), ...p, { ry, rx: Math.PI / 2 - 0.06, order: 'YXZ', sx: 1.3, sy: 6.4, sz: 1.4, color: P });           // fuselage
  p = at(3.6, 0, 1.55); b.add(cone(10), ...p, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 1.25, sy: 1.1, sz: 1.3, color: P2 });                 // nose
  p = at(-4.2, 0, 1.95); b.add(cone(8), ...p, { ry, rx: -Math.PI / 2 - 0.08, order: 'YXZ', sx: 1.2, sy: 2.4, sz: 1.1, color: P });            // tail cone
  p = at(-5.0, 0, 2.6); b.add(box(), ...p, { ry, sx: 0.12, sy: 1.5, sz: 1.2, color: P2 });                                                   // fin
  p = at(-5.0, 0, 2.05); b.add(box(), ...p, { ry, rz: 0.05, sx: 3.2, sy: 0.1, sz: 1.0, color: P2 });                                         // tailplane
  p = at(0.6, 0, 2.55); b.add(box(), ...p, { ry, rz: 0.06, sx: 11.5, sy: 0.18, sz: 1.9, color: P });                                       // wing
  p = at(1.4, 0, 2.35); b.add(box(), ...p, { ry, sx: 0.9, sy: 0.5, sz: 1.0, color: '#4a6670' });                                           // cockpit glass, fogged
  p = at(4.25, 0, 1.55); b.add(box(), ...p, { ry, rz: 0.5, sx: 2.4, sy: 0.18, sz: 0.08, color: '#4e4a44' });                              // prop blade
  p = at(4.25, 0, 1.55); b.add(box(), ...p, { ry, rz: 2.1, sx: 2.0, sy: 0.18, sz: 0.08, color: '#4e4a44' });
  for (const sd of [-1, 1]) {
    p = at(0.4, sd * 1.7, 0.45); if (sd < 0) b.add(cyl(8), ...p, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.6, sy: 4.6, sz: 0.55, color: P2 });   // one float
    p = at(0.4, sd * 1.7, 1.25); if (sd < 0) b.add(box(), ...p, { ry, rz: sd * 0.2, sx: 0.12, sy: 1.4, sz: 0.12, color: P2 });
    else { p = at(1.2, 3.2, 0.25); b.add(cyl(8), ...p, { ry: ry + 0.9, rx: Math.PI / 2 + 0.1, order: 'YXZ', sx: 0.6, sy: 4.2, sz: 0.55, color: P2 }); }
  }
  // coral and sponges growing all over her
  for (let i = 0; i < 26; i++) {
    const f = (rng() - 0.5) * 9, s = (rng() - 0.5) * (Math.abs(f) < 2 ? 11 : 1.6), hTop = Math.abs(s) > 1 ? 2.75 : 2.4;
    coral(b, ...at(f, s, hTop - 0.25), 0.4 + rng() * 0.5, rng);
  }
  for (let i = 0; i < 10; i++) rocks(b, ...at((rng() - 0.5) * 12, (rng() - 0.5) * 10, -0.1), 0.9, rng, '#a9a28c');
}

/** The diving bell: verdigris bronze on three legs, a porthole, and the chain up to the buoy. Returns its key heights. */
export function divingBell(b, x, gy, z, ry) {
  const yb = gy + 1.35;
  b.add(bellG(), x, yb, z, { ry, color: '#4f8a78', jitter: 0.1 });
  b.add(torus(), x, yb + 2.55, z, { ry, rx: Math.PI / 2, sx: 0.5, sy: 0.5, sz: 0.5, color: '#3d6b5d' });
  for (let k = 0; k < 3; k++) {
    const a = ry + k * Math.PI * 2 / 3, lx = x + Math.cos(a) * 1.05, lz = z + Math.sin(a) * 1.05;
    b.add(cyl(6), lx, gy + 0.68, lz, { rz: 0.15 * Math.cos(a), rx: -0.15 * Math.sin(a), sx: 0.16, sy: 1.5, sz: 0.16, color: '#3d4a44' });
  }
  b.add(cyl(12), x + Math.sin(ry) * 1.12, yb + 1.25, z + Math.cos(ry) * 1.12, { ry, rx: Math.PI / 2 - 0.18, order: 'YXZ', sx: 0.6, sy: 0.08, sz: 0.6, color: '#b48a3c' });   // porthole rim
  b.add(cyl(12), x + Math.sin(ry) * 1.15, yb + 1.25, z + Math.cos(ry) * 1.15, { ry, rx: Math.PI / 2 - 0.18, order: 'YXZ', sx: 0.44, sy: 0.06, sz: 0.44, color: '#2c4c58' });
  return { yb, air: yb + 0.75, top: yb + 2.3 };
}

/** Low tables of the temple: one box, local to the temple frame (ox, oz from the centre, ry). Returns the SDF box. */
export function slab(b, cx, cz, ry, ox, oy, oz, hx, hy, hz, color = '#9a927f') {
  const c = Math.cos(ry), s = Math.sin(ry);
  const x = cx + ox * c + oz * s, z = cz - ox * s + oz * c;
  b.add(box(), x, oy, z, { ry, sx: hx * 2, sy: hy * 2, sz: hz * 2, color, jitter: 0.07 });
  return { x, y: oy, z, hx, hy, hz, ry };
}

// ---------- effects ----------
/** A soft cone of light from (x, yTop, z) down to yBottom. Additive, no depth write. */
export function lightShaft(x, yTop, z, yBottom, rTop, rBottom, color = '#dff6ff', strength = 0.35) {
  const h = yTop - yBottom;
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, 16, 1, true);
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color(color) }, uK: { value: strength }, uDry: { value: yTop > -0.2 ? 1 : 0 } },   // (a shaft that ends under water is seen from under water only: drawn over the sea, it was a white piece of glass on the waves)
    vertexShader: 'uniform float uDry; varying float vSee; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vSee = max(uDry, 1.0 - smoothstep(-0.2, 0.3, cameraPosition.y)); vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float uTime; uniform vec3 uCol; uniform float uK; varying float vSee; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float rim = pow(abs(dot(vN, vV)), 1.5); float fall = smoothstep(0.0, 0.35, vUv.y) * (0.55 + 0.45 * vUv.y); float flick = 0.8 + 0.2 * sin(uTime * 1.3 + vUv.x * 18.0) * sin(uTime * 0.7 - vUv.x * 11.0); gl_FragColor = vec4(uCol * uK * rim * fall * flick * vSee, 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const mesh = new THREE.Mesh(g, m); mesh.position.set(x, yBottom + h / 2, z); mesh.renderOrder = 5;
  mesh.userData.tick = (t) => { m.uniforms.uTime.value = t; };
  return mesh;
}
/** Glowing points (bioluminescence, glints). pts: flat [x, y, z, ...]. */
export function glowPoints(pts, color = '#7dffe0', size = 0.22, pulse = 1) {
  const n = pts.length / 3, ph = new Float32Array(n);
  for (let i = 0; i < n; i++) ph[i] = ((i * 2654435761) >>> 0) / 4294967296 * 6.28;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color(color) }, uSize: { value: size }, uPulse: { value: pulse }, uScale: { value: 600 } },
    vertexShader: 'attribute float aPh; uniform float uTime; uniform float uSize; uniform float uPulse; uniform float uScale; varying float vA; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vA = mix(1.0, 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.7 + aPh * 3.0)), uPulse); gl_PointSize = uSize * uScale / max(0.5, -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard; float a = smoothstep(0.5, 0.0, r); gl_FragColor = vec4(uCol * a * a * vA, 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 6;
  p.userData.tick = (t) => { m.uniforms.uTime.value = t; };
  return p;
}
/** Faint carved glyph panels (suns, waves, spirals) on a canvas texture; additive and slowly breathing. */
let GLYPH_TEX = null;
function glyphTexture() {
  if (GLYPH_TEX) return GLYPH_TEX;
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
  const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#fff'; g.lineWidth = 3; g.lineCap = 'round';
  const sun = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 6.28); g.stroke(); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3); g.lineTo(x + Math.cos(a) * r * 1.75, y + Math.sin(a) * r * 1.75); g.stroke(); } };
  const wave = (x, y, w) => { g.beginPath(); for (let i = 0; i <= 24; i++) { const u = i / 24; g.lineTo(x + u * w, y + Math.sin(u * 12.6) * 6); } g.stroke(); };
  const spiral = (x, y, r) => { g.beginPath(); for (let i = 0; i <= 60; i++) { const a = i * 0.32, rr = r * i / 60; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.stroke(); };
  sun(40, 44, 14); sun(128, 44, 14); sun(216, 44, 14);
  wave(14, 96, 70); spiral(128, 96, 22); wave(172, 96, 70);
  g.strokeRect(4, 4, 248, 120);
  GLYPH_TEX = new THREE.CanvasTexture(cv); GLYPH_TEX.colorSpace = THREE.SRGBColorSpace;
  return GLYPH_TEX;
}
export function glyphPanels(panels, color = '#9fe7ff') {
  // panels: [{ x, y, z, ry, w, h }]
  const geos = [];
  for (const P of panels) {
    const g = new THREE.PlaneGeometry(P.w, P.h); g.rotateY(P.ry); g.translate(P.x, P.y, P.z); geos.push(g);
  }
  const pos = [], uv = [], idx = [];
  for (const g of geos) { const b = pos.length / 3; pos.push(...g.attributes.position.array); uv.push(...g.attributes.uv.array); for (let i = 0; i < g.index.count; i++) idx.push(b + g.index.getX(i)); g.dispose(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.MeshBasicMaterial({ map: glyphTexture(), color, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 4;
  mesh.userData.tick = (t) => { m.opacity = 0.16 + 0.1 * (0.5 + 0.5 * Math.sin(t * 0.6)); };
  mesh.userData.ownMaterial = true;
  return mesh;
}
